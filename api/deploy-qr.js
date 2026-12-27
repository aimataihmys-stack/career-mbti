import sharp from "sharp";
import { sendOk, sendError, primaryAllowedOrigin } from "./_lib/http.js";
import {
  sendFailure,
  hasSupabase,
  guardMethodAndOrigin,
  guardRateLimit,
  readGuardedBody,
} from "./_lib/handler.js";
import {
  makeQrBuffer,
  bakeQrIntoPoster,
  bakeQrIntoBox,
  sampleBoxTone,
  paintReservedArea,
  BOX_PAD_RATIO,
} from "./_lib/qr.js";
import { locateEmptyBox } from "./_lib/qr-locate.js";
import { normalizeMusicLink } from "./_lib/music-link.js";
import { guardCardEdit } from "./_lib/card-auth.js";
import { cleanRoadmap, decodeRoadmapPdf } from "./_lib/roadmap.js";

// 바디 상한: QR 경로는 수 KB지만 roadmap 서브모드가 PDF base64(≤2MB×4/3)+로드맵 16KB를 싣는다.
// 레이트리밋 30/min·memory 1024 안에서 수용(Vercel 요청 바디 상한 4.5MB 미만).
const BODY_LIMIT = 3 * 1024 * 1024;

// 정규화 목표 크기(모델에 요청하는 portrait 3:4 표준 해상도).
const POSTER_WIDTH = 1536;
const POSTER_HEIGHT = 2048;
// qr.js bakeQrIntoPoster와 공유하는 기하 상수(카드 = 폭의 24%, 안쪽 여백 = 카드의 8%).
const CARD_RATIO = 0.24;
const CARD_PAD_RATIO = 0.08;

async function normalizePosterAspect(posterBuffer) {
  const meta = await sharp(posterBuffer).metadata();
  const w = meta.width;
  const h = meta.height;
  if (!w || !h) {
    // 크기를 못 읽으면 그대로 넘김 — bakeQrIntoPoster가 같은 조건을 검증해 에러 처리.
    return { buffer: posterBuffer, width: null, normalized: false };
  }
  // 목표 비율 3:4 = 0.75, 허용 오차 ±1%.
  if (Math.abs(w / h - 0.75) <= 0.0075) {
    return { buffer: posterBuffer, width: w, normalized: false };
  }
  console.warn(
    `[deploy-qr] poster ${w}x${h} is not 3:4 — normalizing to ${POSTER_WIDTH}x${POSTER_HEIGHT} (cover)`,
  );
  const buffer = await sharp(posterBuffer)
    .resize(POSTER_WIDTH, POSTER_HEIGHT, { fit: "cover", position: "centre" })
    .png()
    .toBuffer();
  return { buffer, width: POSTER_WIDTH, normalized: true };
}

export function buildCardPageLink(origin, cardId) {
  return `${origin}/m.html?id=${encodeURIComponent(cardId)}`;
}

export async function bakeQrForPoster(rawPoster, link) {
  const { buffer: posterBuffer, width: posterWidth, normalized } = await normalizePosterAspect(rawPoster);

  let located = { found: false };
  if (normalized) {
    console.warn(
      "[deploy-qr] poster was aspect-normalized (cover crop) — skipping box detection, using fixed-coordinate fallback",
    );
  } else {
    try {
      located = await locateEmptyBox(posterBuffer);
    } catch {
      // 탐지 실패가 배포 자체를 막으면 안 된다 — 경고만 남기고 고정 좌표로 진행.
      console.warn("[deploy-qr] box detection failed, falling back");
    }
  }

  // QR 크기를 실제로 들어갈 안쪽 크기에 맞춰 업스케일 없이 선명하게 굽는다.
  //  - 상자 탐지됨: 상자 크기 − 균등 여백(qr.js bakeQrIntoBox 산식과 동일, 상자×0.10×2).
  //  - 폴백: 고정 카드 안쪽 크기(qr.js bakeQrIntoPoster 산식: 카드=폭×0.24, 패딩=카드×0.08).
  //    폭을 못 읽었으면 makeQrBuffer 기본값 사용.
  let qrSize;
  if (located.found) {
    const pad = Math.max(4, Math.round(located.box.size * BOX_PAD_RATIO));
    qrSize = Math.max(16, located.box.size - pad * 2);
  } else if (posterWidth) {
    const cardSize = Math.round(posterWidth * CARD_RATIO);
    const pad = Math.max(4, Math.round(cardSize * CARD_PAD_RATIO));
    qrSize = Math.max(16, cardSize - pad * 2);
  }

  let baked;
  if (located.found) {
    // 상자 톤 매칭: QR light 색을 상자 내부 평균색으로 — 순백 사각이 웜톤 상자
    // 안에서 도드라지는 이음새 제거(실패 시 sampleBoxTone이 순백 폴백).
    const light = await sampleBoxTone(posterBuffer, located.box);
    const qrBuffer = await makeQrBuffer(link, { ...(qrSize ? { size: qrSize } : {}), light });
    const { left, top, size } = located.box;
    console.log(
      `[deploy-qr] box detected at left=${left} top=${top} size=${size} light=${light} — baking QR inside drawn box`,
    );
    baked = await bakeQrIntoBox(posterBuffer, qrBuffer, located.box);
  } else {
    const cleaned = await paintReservedArea(posterBuffer);
    if (cleaned.painted) {
      console.log(
        `[deploy-qr] box not detected — painted reserved area over ${cleaned.rect.width}x${cleaned.rect.height} at (${cleaned.rect.left},${cleaned.rect.top}) before baking fallback card`,
      );
    }
    const qrBuffer = await makeQrBuffer(link, qrSize ? { size: qrSize } : undefined);
    baked = await bakeQrIntoPoster(cleaned.buffer, qrBuffer);
  }

  return { baked, located, normalized, posterWidth };
}

// 업스트림 e.message를 클라이언트에 노출하지 않음 — code별 고정 한국어 문구만 응답.
// 이 핸들러는 AI_UNAVAILABLE만 특화 문구(기존 switch와 동일 집합 — 다른 code는 DEFAULT).
const MESSAGES = {
  AI_UNAVAILABLE: "QR 포스터를 만들지 못했어요. 잠시 후 다시 시도해 주세요.",
  ROADMAP_DISABLED: "지금은 로드맵 저장 기능을 사용할 수 없어요.",
  // QR을 굽는 2~5초 사이에 사진 재생성이 끝나 image_path가 바뀐 경우(409). qr_deployed는
  // false로 남으므로 프런트의 '🔳 포스터에 QR 다시 넣기' 버튼이 살아 있고, 한 번 더 누르면
  // 새 사진으로 정상 배포된다.
  PHOTO_CHANGED: "사진이 바뀌었어요. QR을 다시 넣어 주세요.",
};

function resolveOrigin(req) {
  const allowed = primaryAllowedOrigin();
  if (allowed || process.env.ALLOWED_ORIGIN?.trim()) return allowed;
  const host = String((req.headers && req.headers.host) || "").trim();
  if (/^localhost(:\d+)?$/i.test(host) || /^127\.0\.0\.1(:\d+)?$/.test(host)) {
    return `http://${host}`;
  }
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)*\.vercel\.app$/i.test(host)) {
    return `https://${host}`;
  }
  return null; // 신뢰할 수 없는 Host → QR 배포 거부(ALLOWED_ORIGIN 설정 유도)
}

async function saveRoadmap(res, card, { roadmap, roadmapPdf }) {
  const cleaned = cleanRoadmap(roadmap);
  if (!cleaned) {
    return sendError(res, 400, "BAD_REQUEST", "로드맵 정보가 올바르지 않아요.");
  }
  let pdfBuffer = null;
  if (roadmapPdf !== undefined && roadmapPdf !== null && roadmapPdf !== "") {
    const decoded = decodeRoadmapPdf(roadmapPdf);
    if (decoded.error === "PAYLOAD_TOO_LARGE") {
      return sendError(res, 413, "PAYLOAD_TOO_LARGE", "로드맵 PDF가 너무 커요(2MB 이하).");
    }
    if (decoded.error) {
      return sendError(res, 400, "BAD_REQUEST", "로드맵 PDF 파일이 올바르지 않아요.");
    }
    pdfBuffer = decoded.buffer;
  }

  const { uploadRoadmapPdf, updateCardRoadmap, signRoadmapPdfUrl, ensureOpenClass } =
    await import("./_lib/supabase.js");

  let pdfPath = null;
  if (pdfBuffer) {
    const classId = card.class_id || (await ensureOpenClass()).id;
    ({ path: pdfPath } = await uploadRoadmapPdf(classId, card.id, pdfBuffer));
  }
  const { roadmapPdfAt } = await updateCardRoadmap(card.id, {
    roadmap: cleaned,
    ...(pdfPath ? { roadmapPdfPath: pdfPath } : {}),
  });

  // 응답의 PDF 링크: 이번에 올린 파일, 없으면 카드에 이미 있던 파일(재서명). 서명 실패는 null(저장은 성공).
  const effectivePath = pdfPath || card.roadmap_pdf_path || null;
  let roadmapPdfUrl = null;
  if (effectivePath) {
    try {
      roadmapPdfUrl = await signRoadmapPdfUrl(effectivePath);
    } catch {
      console.warn("[deploy-qr:roadmap] pdf sign failed");
    }
  }
  return sendOk(res, {
    cardId: card.id,
    hasRoadmap: true,
    roadmapPdfUrl,
    roadmapPdfAt: pdfPath ? roadmapPdfAt : (card.roadmap_pdf_at || null),
  });
}

export default async function handler(req, res) {
  if (!guardMethodAndOrigin(req, res)) return;
  if (
    !guardRateLimit(req, res, {
      keyPrefix: "deployqr",
      limit: 30,
      message: "잠깐만요! QR 배포는 조금 천천히 해주세요. 잠시 후 다시 시도해 주세요.",
    })
  ) {
    return;
  }

  // 음악/QR 기능은 Supabase 저장 모드 전용.
  if (!hasSupabase()) {
    return sendError(res, 503, "MUSIC_DISABLED", "지금은 진로송 배포 기능을 사용할 수 없어요.");
  }

  const body = await readGuardedBody(req, res, BODY_LIMIT);
  if (body === undefined) return;

  const { cardId, musicLink, editToken, mode, roadmap, roadmapPdf } = body || {};
  if (typeof cardId !== "string" || !cardId) {
    return sendError(res, 400, "BAD_REQUEST", "카드 정보가 올바르지 않아요.");
  }

  // musicLink가 온 경우(v2 흐름 ③~④): 사용자 붙여넣기 링크 QR 경로.
  const hasMusicLink = typeof musicLink === "string" && musicLink.trim() !== "";
  const normalizedMusicLink = hasMusicLink ? normalizeMusicLink(musicLink) : null;
  if (hasMusicLink && !normalizedMusicLink) {
    return sendError(
      res,
      400,
      "INVALID_LINK",
      "http 또는 https로 시작하는 올바른 웹 링크를 붙여넣어 주세요.",
    );
  }

  try {
    // 동적 import: Supabase 접근 계층(다른 인라인 경로가 없어도 QR은 저장 모드 전용).
    const { getCardById, downloadStorage, uploadQrPoster, updateCardQr, signUrl, ensureOpenClass } =
      await import("./_lib/supabase.js");

    const card = await getCardById(cardId);
    if (!card) {
      return sendError(res, 404, "CARD_NOT_FOUND", "카드를 찾을 수 없어요.");
    }

    // 소유권 검사 — 404 판정 직후, 포스터 다운로드·QR 합성·업로드 **이전**.
    //   실패 시 guardCardEdit이 403 FORBIDDEN(또는 실패 누적 시 429)을 이미 보냈다.
    //   멱등 반환 분기(이미 배포됨)도 이 뒤에 오므로, 남의 카드는 기존 QR URL조차 새로 받을 수 없다.
    if (!(await guardCardEdit(req, res, cardId, editToken))) return;

    // 서브모드 mode:"roadmap" — 소유권 검증 뒤, QR 경로(musicLink 분기·포스터 다운로드) 앞에서 갈라진다.
    //   QR 재굽기 없이 로드맵(+PDF)만 저장한다(오디오·QR 배포 여부와 무관).
    if (mode === "roadmap") {
      return await saveRoadmap(res, card, { roadmap, roadmapPdf });
    }

    // QR에 구울 내용 결정:
    //  - musicLink 있으면: 그 링크를 그대로 굽는다(오디오 불필요, audio_path 요구 스킵).
    //    이미 배포됐더라도 새 링크면 재굽기(멱등 단축 반환하지 않음).
    //  - musicLink 없으면(하위호환): audio_path 필요 + /m.html?id= 링크 + 멱등 반환.
    let link;
    if (hasMusicLink) {
      link = normalizedMusicLink;
    } else {
      if (!card.audio_path) {
        return sendError(res, 400, "SONG_REQUIRED", "먼저 진로송을 만들어 주세요.");
      }
      const origin = resolveOrigin(req);
      if (!origin) {
        return sendError(res, 503, "MUSIC_DISABLED", "지금은 진로송 배포 기능을 사용할 수 없어요.");
      }
      link = buildCardPageLink(origin, cardId);

      // 이미 배포됨 → 재굽기 없이 기존 QR 포스터 signed URL로 멱등 반환.
      if (card.qr_deployed && card.qr_image_path) {
        const qrImageUrl = await signUrl(card.qr_image_path);
        return sendOk(res, { cardId, qrImageUrl, musicLink: link });
      }
    }

    // (A) 원본 포스터 로드 → (B) 공유 파이프라인(bakeQrForPoster):
    //     3:4 정규화 → 상자 탐지(정규화 크롭 발동 시 불신·스킵) → 톤 매칭 QR
    //     → 상자 안 굽기 / 고정 좌표(카드+그림자) 폴백.
    const rawPoster = await downloadStorage("moodboards", card.image_path);
    const { baked } = await bakeQrForPoster(rawPoster, link);

    // classId는 카드에서 얻거나 오픈 학급을 보장.
    const classId = card.class_id || (await ensureOpenClass()).id;

    const { path } = await uploadQrPoster(classId, baked);
    await updateCardQr(cardId, {
      qrImagePath: path,
      ...(hasMusicLink ? { musicLink: link } : {}),
      expectedImagePath: card.image_path,
      prevPath: card.qr_image_path,
    });

    const qrImageUrl = await signUrl(path);
    return sendOk(res, { cardId, qrImageUrl, musicLink: link });
  } catch (e) {
    return sendFailure(res, e, MESSAGES, "deploy-qr");
  }
}
