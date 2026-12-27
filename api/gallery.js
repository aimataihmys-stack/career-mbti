import { requireMethod, checkOrigin, sendOk, sendError } from './_lib/http.js';
import { listAllGalleryCards, getCardById, createSignedUrls, thumbPathFor, ROADMAP_PDF_SIGN_SEC } from './_lib/supabase.js';
import { checkRateLimit, clientIp } from './_lib/ratelimit.js';
import { galleryFeatureEnabled, readGuardedBody, galleryRetentionDays, galleryCutoffIso } from './_lib/handler.js';
import { guardCardEdit } from './_lib/card-auth.js';

const OPEN_CLASS_NAME = '우리 학교';
const GALLERY_LIMIT = 60;

// 카드 행 배열 → 프런트 카드 객체 배열. 서명은 버킷별 배치 3회(원본/음원/썸네일)로 고정이다.
// GET 목록과 POST 단건이 **같은** 카드 형태를 돌려주도록 조립은 한 곳에만 둔다.
async function buildCards(rows) {
  const moodboardPaths = []; // 대표 이미지 + QR 포스터(둘 다 moodboards 버킷)
  const songPaths = [];
  // 그리드용 파생 썸네일(`<표시 대상 경로>.thumb.jpg`). 표시 대상은 qr_image_path || image_path.
  const thumbPaths = [];
  const roadmapPdfPaths = [];
  for (const r of rows) {
    if (r.image_path) moodboardPaths.push(r.image_path);
    if (r.qr_image_path) moodboardPaths.push(r.qr_image_path);
    if (r.audio_path) songPaths.push(r.audio_path);
    const thumbPath = thumbPathFor(r.qr_image_path || r.image_path);
    if (thumbPath) thumbPaths.push(thumbPath);
    if (r.roadmap_pdf_path) roadmapPdfPaths.push(r.roadmap_pdf_path);
  }
  const [moodboardUrls, songUrls, thumbUrls, roadmapPdfUrls] = await Promise.all([
    createSignedUrls('moodboards', moodboardPaths),
    createSignedUrls('songs', songPaths),
    createSignedUrls('moodboards', thumbPaths),
    createSignedUrls('moodboards', roadmapPdfPaths, ROADMAP_PDF_SIGN_SEC),
  ]);

  return rows
    .map((r) => {
      const originalUrl = moodboardUrls.get(r.image_path) || null;

      // 오디오/QR 서명 실패는 카드를 버리지 않고 개별 null 처리(카드는 유지)
      const audioUrl = (r.audio_path && songUrls.get(r.audio_path)) || null;
      const qrImageUrl = (r.qr_image_path && moodboardUrls.get(r.qr_image_path)) || null;

      // 드롭 판정은 **실제 표시 대상**(ui-utils.displayUrl = qrImageUrl || imageUrl) 기준이다.
      //   QR을 배포한 카드는 화면에 qr_image_path만 보이는데, 아무도 보지 않는 원본의 서명만
      //   실패했다고 카드를 통째로 버리면 학생에게는 "내 카드가 없어졌다"가 된다.
      if (!originalUrl && !qrImageUrl) return null;
      const imageUrl = originalUrl || qrImageUrl;

      const chosenPath = qrImageUrl ? r.qr_image_path : r.image_path;
      const thumbUrl = thumbUrls.get(thumbPathFor(chosenPath)) || null;

      return {
        id: r.id,
        nickname: r.nickname,
        dreamJob: r.dream_job,
        mbtiCode: r.mbti_code,
        imageUrl,
        // 그리드 표시용 640px JPEG 썸네일(약 65KB). 모달·라이트박스·인쇄는 원본을 쓴다.
        thumbUrl,
        createdAt: r.created_at,
        songTitle: r.song_title,
        // hasSong은 실제로 재생 가능한(서명된) audioUrl 기준 — 서명 실패 시 죽은 ▶ 버튼 방지
        hasSong: Boolean(audioUrl),
        audioUrl,
        qrDeployed: Boolean(r.qr_deployed),
        qrImageUrl,
        // 사용자가 붙여넣은 외부 웹 링크(QR로 구워진 실제 목적지). 없으면 null.
        musicLink: r.music_link || null,
        ...(typeof r.share_to_gallery === 'boolean' ? { shareToGallery: r.share_to_gallery } : {}),
        // lyrics(표시용 4블록 + timed·durationSecs)는 **행에 실려 온 경우에만**(POST 단건 — getCardById가 select)
        // 동봉한다. GET 목록(listAllGalleryCards)은 크기 때문에 lyrics를 select하지 않으며, 모달은
        // 저장곡이 있는데 lyrics가 없으면 공개 조회 GET /api/music?id=로 지연 조회한다(card-modal ensureSongLyrics).
        ...(r.lyrics && typeof r.lyrics === 'object' ? { lyrics: r.lyrics } : {}),
        hasRoadmap: Boolean((r.roadmap && typeof r.roadmap === 'object') || r.roadmap_v),
        hasRoadmapPdf: Boolean(r.roadmap_pdf_path),
        roadmapPdfUrl: (r.roadmap_pdf_path && roadmapPdfUrls.get(r.roadmap_pdf_path)) || null,
        roadmapPdfAt: r.roadmap_pdf_at || null,
        ...(r.roadmap && typeof r.roadmap === 'object' ? { roadmap: r.roadmap } : {}),
      };
    })
    .filter(Boolean);
}

async function handleKeyedCard(req, res) {
  if (!checkOrigin(req, res)) return;

  // 목록과 같은 버킷·같은 예산(IP당 분당 60회).
  if (!checkRateLimit(`gallery:${clientIp(req)}`, { limit: 60, windowMs: 60_000 })) {
    return sendError(res, 429, 'QUOTA_EXCEEDED', '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.');
  }
  if (!galleryFeatureEnabled()) {
    return sendError(res, 503, 'GALLERY_DISABLED', '갤러리는 준비 중이에요');
  }

  const body = await readGuardedBody(req, res, 64 * 1024, '요청이 너무 커요. 다시 시도해 주세요.');
  if (body === undefined) return;
  const { cardId, editToken } = body || {};
  if (typeof cardId !== 'string' || !cardId) {
    return sendError(res, 400, 'BAD_REQUEST', '카드 정보가 필요해요.');
  }

  try {
    const card = await getCardById(cardId);
    if (!card) {
      return sendError(res, 404, 'CARD_NOT_FOUND', '카드를 찾을 수 없어요.');
    }
    if (!(await guardCardEdit(req, res, cardId, editToken, { ignoreKillSwitch: true }))) return;

    const [built] = await buildCards([card]);
    if (!built) {
      const hasAnyImage = Boolean(card.image_path || card.qr_image_path);
      if (hasAnyImage) {
        console.warn(`[gallery] keyed card image signing failed`);
        return sendError(res, 500, 'INTERNAL', '갤러리를 불러오지 못했어요.');
      }
      console.warn(`[gallery] keyed card has no image path`);
      return sendError(res, 404, 'CARD_NOT_FOUND', '카드를 찾을 수 없어요.');
    }
    return sendOk(res, { className: OPEN_CLASS_NAME, card: built });
  } catch (e) {
    return sendError(res, e.status || 500, e.code || 'INTERNAL',
      e.code === 'STORAGE_UNAVAILABLE' ? '갤러리 저장소에 연결할 수 없어요. 관리자에게 알려 주세요.' : '갤러리를 불러오지 못했어요.');
  }
}

export default async function handler(req, res) {
  if (String(req.method || '').toUpperCase() === 'POST') return await handleKeyedCard(req, res);
  if (!requireMethod(req, res, 'GET')) return;
  if (!checkOrigin(req, res)) return;

  if (!checkRateLimit(`gallery:${clientIp(req)}`, { limit: 60, windowMs: 60_000 })) {
    return sendError(res, 429, 'QUOTA_EXCEEDED', '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.');
  }

  // Supabase 미연결이거나 GALLERY_ENABLED='false' 킬스위치 → 기능 비활성(게이트가 아니라 기능 플래그)
  if (!galleryFeatureEnabled()) {
    return sendError(res, 503, 'GALLERY_DISABLED', '갤러리는 준비 중이에요');
  }

  try {
    // 노출 기간(기본 7일) — **DB 쿼리 단계**에서 건다. 여기서 걸지 않고 응답을 받아 거르면
    // 상한 60장이 만료 카드로 먼저 채워져 최신 공개 카드가 목록에서 밀려난다.
    // 기간이 지난 카드는 '비공개 카드'와 같은 취급으로 목록에서만 빠질 뿐, 데이터·사진·음원은
    // 그대로 있고 열쇠 링크(POST)·QR 재생(GET /api/music)은 계속 열린다.
    const rows = await listAllGalleryCards(GALLERY_LIMIT, { since: galleryCutoffIso() });

    const cards = await buildCards(rows);

    if (rows.length > cards.length) {
      console.warn(`[gallery] ${rows.length - cards.length}/${rows.length} cards dropped (image signing failed)`);
    }
    return sendOk(res, { className: OPEN_CLASS_NAME, limit: GALLERY_LIMIT, retentionDays: galleryRetentionDays(), cards });
  } catch (e) {
    return sendError(res, e.status || 500, e.code || 'INTERNAL',
      e.code === 'STORAGE_UNAVAILABLE' ? '갤러리 저장소에 연결할 수 없어요. 관리자에게 알려 주세요.' : '갤러리를 불러오지 못했어요.');
  }
}
