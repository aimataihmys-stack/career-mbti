import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { hasSupabase } from './handler.js';

const BUCKET = 'moodboards';
const SONGS_BUCKET = 'songs';

let _admin = null;

function notConfigured() {
  return { status: 500, code: 'INTERNAL', message: '서버 저장소가 설정되지 않았어요.' };
}

// service role 클라이언트 싱글턴.
export function getAdmin() {
  if (!hasSupabase()) throw notConfigured();
  if (!_admin) {
    _admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return _admin;
}

const MOODBOARD_JPEG_QUALITY = 90;
const QR_POSTER_JPEG_QUALITY = 92;

const JPEG_CHROMA = '4:4:4';

export async function toJpeg(buffer, quality) {
  try {
    const sharp = (await import('sharp')).default;
    const out = await sharp(buffer).jpeg({ quality, chromaSubsampling: JPEG_CHROMA }).toBuffer();
    return { buffer: out, ext: 'jpg', contentType: 'image/jpeg' };
  } catch {
    console.warn('[supabase] jpeg re-encode failed, storing PNG');
    return { buffer, ext: 'png', contentType: 'image/png' };
  }
}

export const THUMB_SUFFIX = '.thumb.jpg';
export const THUMB_WIDTH = 640;
export const THUMB_QUALITY = 82;
// 키가 UUID 기반 불변이라 장기 캐시가 안전하다(30일).
const THUMB_CACHE_CONTROL = '2592000';

/**
 * 원본 저장 경로 → 파생 썸네일 경로(순수함수·멱등).
 * @param {unknown} storagePath 'moodboards/{classId}/{uuid}.jpg' 또는 접두사 없는 키.
 * @returns {string|null} 문자열이 아니거나 빈값이면 null. 이미 썸네일 경로면 그대로(멱등).
 */
export function thumbPathFor(storagePath) {
  if (typeof storagePath !== 'string') return null;
  const trimmed = storagePath.trim();
  if (!trimmed) return null;
  return trimmed.endsWith(THUMB_SUFFIX) ? trimmed : `${trimmed}${THUMB_SUFFIX}`;
}

async function uploadThumbnailFor(bucketKey, sourceBuffer) {
  try {
    const sharp = (await import('sharp')).default;
    const thumb = await sharp(sourceBuffer)
      .resize({ width: THUMB_WIDTH, withoutEnlargement: true })
      .jpeg({ quality: THUMB_QUALITY, chromaSubsampling: '4:2:0', mozjpeg: true })
      .toBuffer();
    const admin = getAdmin();
    const { error } = await admin.storage.from(BUCKET).upload(`${bucketKey}${THUMB_SUFFIX}`, thumb, {
      contentType: 'image/jpeg',
      upsert: true, // 같은 원본 키에 대해 재생성 가능(멱등)
      cacheControl: THUMB_CACHE_CONTROL,
    });
    if (error) {
      console.warn('[supabase] thumbnail skipped (upload)');
    }
  } catch {
    console.warn('[supabase] thumbnail skipped');
  }
}

// 무드보드 이미지 업로드(JPEG q90 재인코딩) → { path } (moodboards/{classId}/{uuid}.jpg)
// 업로드 성공 직후 파생 썸네일(`<path>.thumb.jpg`)도 함께 굽는다(실패해도 본 업로드는 성공).
export async function uploadMoodboard(classId, pngBuffer) {
  const admin = getAdmin();
  const { buffer, ext, contentType } = await toJpeg(pngBuffer, MOODBOARD_JPEG_QUALITY);
  const key = `${classId}/${randomUUID()}.${ext}`;
  const { error } = await admin.storage.from(BUCKET).upload(key, buffer, {
    contentType,
    upsert: false,
  });
  if (error) {
    throw { status: 500, code: 'INTERNAL', message: '무드보드 이미지를 저장하지 못했어요.' };
  }
  // 초크포인트: 포스터를 스토리지에 쓰는 경로는 uploadMoodboard/uploadQrPoster 둘뿐이므로
  //   여기 넣으면 moodboard·regenerate-photo·deploy-qr·rebake-qr 네 경로가 자동으로 커버된다
  //   ("누락 경로"가 구조적으로 존재할 수 없다).
  await uploadThumbnailFor(key, pngBuffer);
  return { path: `${BUCKET}/${key}` };
}

// 저장 경로 → signed URL(기본 7일). 버킷 접두사 유무 모두 허용.
export async function signUrl(path, expiresSec = 604800) {
  const admin = getAdmin();
  const key = path.startsWith(`${BUCKET}/`) ? path.slice(BUCKET.length + 1) : path;
  const { data, error } = await admin.storage.from(BUCKET).createSignedUrl(key, expiresSec);
  if (error || !data?.signedUrl) {
    throw { status: 500, code: 'INTERNAL', message: '이미지 링크를 만들지 못했어요.' };
  }
  return data.signedUrl;
}

const SIGNED_URL_MEMO_TTL_MS = 3_600_000;
const SIGNED_URL_MEMO_MAX = 500;
const signedUrlMemo = new Map(); // `${bucket}:${path}` → {url, expiresAt}

function signedMemoEnabled() {
  return String(process.env.SIGNED_URL_MEMO ?? '').trim().toLowerCase() !== 'off';
}

// 테스트/운영 진단용 — 메모를 비운다(서명 계약에는 영향 없음).

function memoGet(bucket, path) {
  if (!signedMemoEnabled()) return null;
  const hit = signedUrlMemo.get(`${bucket}:${path}`);
  if (!hit) return null;
  if (hit.expiresAt <= Date.now()) {
    signedUrlMemo.delete(`${bucket}:${path}`);
    return null;
  }
  return hit.url;
}

function memoSet(bucket, path, url, expiresSec) {
  if (!signedMemoEnabled() || !url) return;
  // 서명 자체의 수명을 넘겨 캐싱하지 않는다(짧은 expiresSec 호출 대비).
  const ttl = Math.min(SIGNED_URL_MEMO_TTL_MS, Math.max(0, Number(expiresSec) || 0) * 850);
  if (ttl <= 0) return;
  const key = `${bucket}:${path}`;
  signedUrlMemo.delete(key); // 재삽입으로 삽입 순서 갱신(FIFO 축출용)
  signedUrlMemo.set(key, { url, expiresAt: Date.now() + ttl });
  while (signedUrlMemo.size > SIGNED_URL_MEMO_MAX) {
    const oldest = signedUrlMemo.keys().next().value;
    if (oldest === undefined) break;
    signedUrlMemo.delete(oldest);
  }
}

export async function createSignedUrls(bucket, paths, expiresSec = 604800) {
  const map = new Map();
  const allUnique = [...new Set((Array.isArray(paths) ? paths : []).filter(Boolean))];
  if (allUnique.length === 0) return map;

  // 메모 히트는 배치 요청에서 제외 — 전부 히트면 네트워크 호출 자체를 생략한다.
  const unique = [];
  for (const p of allUnique) {
    const cached = memoGet(bucket, p);
    if (cached) map.set(p, cached);
    else unique.push(p);
  }
  if (unique.length === 0) return map;

  const admin = getAdmin();
  // 버킷 접두사 유무 모두 허용(signUrl과 동일 규칙) — 서명 요청 키는 접두사 제거본.
  const keys = unique.map((p) => (p.startsWith(`${bucket}/`) ? p.slice(bucket.length + 1) : p));
  // 키 충돌 방어: 서로 다른 원본 경로('moodboards/a.png'와 'a.png')가 접두사 제거 후
  // 같은 키가 될 수 있다 — 키당 원본 "배열"을 유지해 같은 키의 모든 원본에 결과를 채운다.
  const keyToOriginals = new Map();
  keys.forEach((k, i) => {
    const list = keyToOriginals.get(k);
    if (list) list.push(unique[i]);
    else keyToOriginals.set(k, [unique[i]]);
  });

  const { data, error } = await admin.storage.from(bucket).createSignedUrls(keys, expiresSec);
  if (error || !Array.isArray(data)) {
    for (const p of unique) map.set(p, null); // 배치 전체 실패 → 전부 null
    return map;
  }
  data.forEach((row, i) => {
    const originals =
      (row && keyToOriginals.get(row.path)) ?? (unique[i] !== undefined ? [unique[i]] : []);
    const value = row && !row.error && row.signedUrl ? row.signedUrl : null;
    for (const original of originals) {
      map.set(original, value);
      memoSet(bucket, original, value, expiresSec);
    }
  });
  // 응답에 누락된 경로도 null로 채워 호출부의 get() 결과를 일관되게 만든다.
  for (const p of unique) if (!map.has(p)) map.set(p, null);
  return map;
}

export async function insertDreamCard({ classId, nickname, mbtiCode, dreamJob, imagePath, shareToGallery, editTokenHash }) {
  const admin = getAdmin();
  const base = {
    class_id: classId,
    nickname,
    mbti_code: mbtiCode,
    dream_job: dreamJob,
    image_path: imagePath,
    share_to_gallery: shareToGallery === true,
  };
  const payload =
    typeof editTokenHash === 'string' && editTokenHash
      ? { ...base, edit_token_hash: editTokenHash }
      : base;

  let { data, error } = await admin.from('dream_cards').insert(payload).select('id').single();
  let editTokenStored = payload !== base;

  // 배포 순서 사고 방어: 마이그레이션(edit_token_hash 컬럼 추가)이 아직 적용되지 않은
  //   상태로 코드가 먼저 배포되면 카드 **생성 자체**가 죽는다. 그 한 가지 경우에만
  //   컬럼 없이 1회 재시도해 앱을 살린다(그 카드는 토큰이 없어 편집 잠금 상태가 된다).
  if (error && payload !== base && isMissingColumnError(error, 'edit_token_hash')) {
    console.warn('[supabase] edit_token_hash column missing — insert retried without it (apply the migration!)');
    ({ data, error } = await admin.from('dream_cards').insert(base).select('id').single());
    editTokenStored = false;
  }

  if (error || !data) {
    throw { status: 500, code: 'INTERNAL', message: '카드를 저장하지 못했어요.' };
  }
  return { id: data.id, editTokenStored };
}

// PostgREST/Postgres의 "컬럼 없음" 오류인지(42703 / PGRST204 / 메시지 매칭).
function isMissingColumnError(error, column) {
  if (!error) return false;
  const code = String(error.code || '');
  const message = String(error.message || '');
  return message.includes(column) && (code === '42703' || code === 'PGRST204' || /column/i.test(message));
}

function isInvalidUuidError(error) {
  return String(error && error.code) === '22P02';
}

// PostgREST 컬럼/권한 오류(500)와 DB 호스트 접속 실패(503)는 복구 절차가 다르다.
// fetch failed는 Supabase JS의 네트워크 오류(code='')이며, 프로젝트 pause/삭제로 DNS가
// 사라진 경우도 같은 형태다. 클라이언트에 호스트·키·upstream 원문은 보내지 않는다.
export function isStorageConnectivityError(error, httpStatus) {
  // Cloudflare의 521(Web server down) 등 게이트웨이 오류는 DNS가 해소된
  // 직후에도 발생한다. PostgREST가 돌려주는 error.message는 HTML 전체이고
  // error.code는 없으므로 fetch failed 문자열만으로는 감지할 수 없다.
  if (Number.isInteger(httpStatus) && httpStatus >= 520 && httpStatus <= 530) return true;
  if (!error) return false;
  const code = String(error.code || '').toUpperCase();
  if (code && !['FETCH_ERROR', 'NETWORK_ERROR'].includes(code)) return false;
  const raw = [error.message, error.details, error.hint].filter(Boolean).join(' ');
  if (/^\s*(?:<!doctype\s+html\b|<html\b)/i.test(raw)) return true;
  return /fetch failed|failed to fetch|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ETIMEDOUT|UND_ERR_CONNECT_TIMEOUT|networkerror/i.test(raw);
}

export function galleryQueryError(error) {
  if (isStorageConnectivityError(error)) {
    return {
      status: 503,
      code: 'STORAGE_UNAVAILABLE',
      message: '갤러리 저장소에 연결할 수 없어요. 관리자에게 알려 주세요.',
    };
  }
  return { status: 500, code: 'INTERNAL', message: '갤러리를 불러오지 못했어요.' };
}

// 표준 UUID(8-4-4-4-12 hex) 형식인가. dream_cards.id의 컬럼 타입이 uuid이므로 이 형식이
// 아닌 값에 해당하는 행은 **존재할 수 없다**.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function cardCannotExist(error, cardId) {
  return isInvalidUuidError(error) || !UUID_RE.test(String(cardId ?? ''));
}

export async function getCardEditHash(cardId) {
  const admin = getAdmin();
  const { data, error } = await admin
    .from('dream_cards')
    .select('edit_token_hash')
    .eq('id', cardId)
    .maybeSingle();
  if (error) {
    // cardId가 uuid로 해석되지 않으면 그 행은 존재할 수 없다 → 기존 '해시 없음'(locked)과 같은
    // fail-closed 관용구로 합류한다(호출부 guardCardEdit이 403, 카드 조회는 404로 수렴).
    // 22P02(PostgREST)든 게이트웨이 차단이든 동일하게 흡수한다(cardCannotExist 주석 참조).
    if (cardCannotExist(error, cardId)) return null;
    // 마이그레이션 미적용이면 '편집 잠금'으로 fail-closed(편집만 막히고 조회·생성은 산다).
    if (isMissingColumnError(error, 'edit_token_hash')) {
      console.warn('[supabase] edit_token_hash column missing — treating card as locked (apply the migration!)');
      return null;
    }
    const storageError = galleryQueryError(error);
    throw {
      ...storageError,
      message: storageError.code === 'STORAGE_UNAVAILABLE'
        ? '카드 저장소에 연결할 수 없어요. 관리자에게 알려 주세요.'
        : '카드를 확인하지 못했어요.',
    };
  }
  return (data && data.edit_token_hash) || null;
}

// 오디오 MIME → 확장자 (가창 Lyria 3은 wav가 아닐 수 있어 실제 mime로 저장한다).
const AUDIO_EXT = {
  'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav',
  'audio/mpeg': 'mp3', 'audio/mp3': 'mp3',
  'audio/ogg': 'ogg', 'audio/webm': 'webm', 'audio/aac': 'aac', 'audio/flac': 'flac',
};

export async function uploadSong(classId, audioBuffer, mimeType = 'audio/wav') {
  const admin = getAdmin();
  const base = String(mimeType || 'audio/wav').split(';')[0].trim().toLowerCase();
  const ext = AUDIO_EXT[base] || 'wav';
  const contentType = AUDIO_EXT[base] ? base : 'audio/wav';
  const key = `${classId}/${randomUUID()}.${ext}`;
  const { error } = await admin.storage.from(SONGS_BUCKET).upload(key, audioBuffer, {
    contentType,
    upsert: false,
  });
  if (error) {
    throw { status: 500, code: 'INTERNAL', message: '진로송을 저장하지 못했어요.' };
  }
  return { path: `${SONGS_BUCKET}/${key}` };
}

// QR 구운 포스터 업로드(JPEG q92 재인코딩) → { path } (moodboards/{classId}/{uuid}_qr.jpg)
// q92는 무드보드(q90)보다 한 단계 높다 — QR 다크 모듈 경계의 링잉을 줄여 스캔 안정성을 지킨다.
export async function uploadQrPoster(classId, pngBuffer) {
  const admin = getAdmin();
  const { buffer, ext, contentType } = await toJpeg(pngBuffer, QR_POSTER_JPEG_QUALITY);
  const key = `${classId}/${randomUUID()}_qr.${ext}`;
  const { error } = await admin.storage.from(BUCKET).upload(key, buffer, {
    contentType,
    upsert: false,
  });
  if (error) {
    throw { status: 500, code: 'INTERNAL', message: 'QR 포스터를 저장하지 못했어요.' };
  }
  // QR을 구우면 표시 대상이 qr_image_path로 바뀐다 → 그 키의 썸네일도 같이 만들어 둔다
  // (표시 대상이 바뀌는 순간 신선한 썸네일이 이미 존재한다).
  await uploadThumbnailFor(key, pngBuffer);
  return { path: `${BUCKET}/${key}` };
}

// songs 버킷 저장 경로 → signed URL(기본 7일). 버킷 접두사 유무 모두 허용.
export async function signSongUrl(path, expiresSec = 604800) {
  const admin = getAdmin();
  const key = path.startsWith(`${SONGS_BUCKET}/`) ? path.slice(SONGS_BUCKET.length + 1) : path;
  const { data, error } = await admin.storage.from(SONGS_BUCKET).createSignedUrl(key, expiresSec);
  if (error || !data?.signedUrl) {
    throw { status: 500, code: 'INTERNAL', message: '음악 링크를 만들지 못했어요.' };
  }
  return data.signedUrl;
}

const CARD_SELECT_BASE = 'id, class_id, nickname, mbti_code, dream_job, image_path, audio_path, song_title, lyrics, qr_image_path, qr_deployed, music_link, share_to_gallery, created_at';
const CARD_SELECT_ROADMAP = `${CARD_SELECT_BASE}, roadmap, roadmap_pdf_path, roadmap_pdf_at`;
const ROADMAP_COLUMNS = ['roadmap', 'roadmap_pdf_path', 'roadmap_pdf_at'];
const ROADMAP_MISSING_TTL_MS = 300_000;
let _roadmapMissingUntil = 0;
const roadmapColumnsMissing = () => _roadmapMissingUntil > Date.now();
function markRoadmapColumnsMissing(where) {
  _roadmapMissingUntil = Date.now() + ROADMAP_MISSING_TTL_MS;
  console.warn(`[supabase] roadmap columns missing — ${where}`);
}
// 테스트용: 폴백 메모 초기화.

function isMissingRoadmapColumnError(error) {
  return ROADMAP_COLUMNS.some((c) => isMissingColumnError(error, c));
}

/**
 * dream_cards.lyrics는 운영 DB에서 text 열이라 저장한 객체가 JSON 문자열로 돌아온다.
 * 화면은 verse1~hook 객체를 기대하므로 읽을 때 되돌린다. 객체는 그대로, 못 읽는 값은 null.
 */
export function parseStoredLyrics(value) {
  let v = value;
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      return null;
    }
  }
  return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
}

export async function getCardById(cardId) {
  const admin = getAdmin();
  const query = (select) => admin.from('dream_cards').select(select).eq('id', cardId).maybeSingle();
  const fallback = roadmapColumnsMissing();
  let { data, error } = await query(fallback ? CARD_SELECT_BASE : CARD_SELECT_ROADMAP);
  if (error && !fallback && isMissingRoadmapColumnError(error)) {
    markRoadmapColumnsMissing('card select retried without them');
    ({ data, error } = await query(CARD_SELECT_BASE));
  }
  if (error) {
    // 비UUID cardId → 각 핸들러의 기존 404 분기(CARD_NOT_FOUND / SONG_NOT_FOUND)로 합류.
    // 22P02(PostgREST)뿐 아니라 **게이트웨이 차단 등 코드 없는 에러**도 같이 흡수한다 —
    // 형식이 UUID가 아니면 그 행은 존재할 수 없기 때문이다(cardCannotExist 주석 참조).
    if (cardCannotExist(error, cardId)) return null;
    throw { status: 500, code: 'INTERNAL', message: '카드를 확인하지 못했어요.' };
  }
  if (!data) return null;
  return { roadmap: null, roadmap_pdf_path: null, roadmap_pdf_at: null, ...data, lyrics: parseStoredLyrics(data.lyrics) };
}

export const ROADMAP_PDF_SIGN_SEC = 259200; // 3일

export function roadmapPdfKey(classId, cardId) {
  return `roadmaps/${classId}/${cardId}.pdf`;
}

export async function uploadRoadmapPdf(classId, cardId, pdfBuffer) {
  const admin = getAdmin();
  const key = roadmapPdfKey(classId, cardId);
  const { error } = await admin.storage.from(BUCKET).upload(key, pdfBuffer, {
    contentType: 'application/pdf',
    upsert: true,
    cacheControl: '0',
  });
  if (error) {
    throw { status: 500, code: 'INTERNAL', message: '로드맵 PDF를 저장하지 못했어요.' };
  }
  return { path: `${BUCKET}/${key}` };
}

// 로드맵 PDF 서명 URL(기본 3일 = 259200초). 버킷 접두사 유무 모두 허용.
// 서명은 요청 시점마다 새로 발급되므로, 파일이 존재하는 한 m.html·갤러리에서 '만료'는 발생하지 않는다 —
//   만료는 복사·공유된 링크 문자열에만 해당한다(3일 뒤 그 링크는 403/400).
export async function signRoadmapPdfUrl(path, expiresSec = ROADMAP_PDF_SIGN_SEC) {
  const admin = getAdmin();
  const key = path.startsWith(`${BUCKET}/`) ? path.slice(BUCKET.length + 1) : path;
  const { data, error } = await admin.storage.from(BUCKET).createSignedUrl(key, expiresSec);
  if (error || !data?.signedUrl) {
    throw { status: 500, code: 'INTERNAL', message: '로드맵 링크를 만들지 못했어요.' };
  }
  return data.signedUrl;
}

// 로드맵 JSON(+선택 PDF 경로)을 카드에 기록. roadmapPdfPath가 없으면 기존 PDF 필드는 건드리지 않는다.
// 마이그레이션 미적용(컬럼 없음) → 503 ROADMAP_DISABLED(저장만 닫히고 나머지 기능은 산다).
export async function updateCardRoadmap(cardId, { roadmap, roadmapPdfPath } = {}) {
  const admin = getAdmin();
  const patch = { roadmap };
  let roadmapPdfAt = null;
  if (roadmapPdfPath) {
    roadmapPdfAt = new Date().toISOString();
    patch.roadmap_pdf_path = roadmapPdfPath;
    patch.roadmap_pdf_at = roadmapPdfAt;
  }
  const { error } = await admin.from('dream_cards').update(patch).eq('id', cardId);
  if (error) {
    if (isMissingRoadmapColumnError(error)) {
      markRoadmapColumnsMissing('roadmap save refused');
      throw { status: 503, code: 'ROADMAP_DISABLED', message: '지금은 로드맵 저장 기능을 사용할 수 없어요.' };
    }
    throw { status: 500, code: 'INTERNAL', message: '로드맵 정보를 저장하지 못했어요.' };
  }
  return { roadmapPdfAt };
}

export async function updateCardSong(cardId, { audioPath, songTitle, lyrics }) {
  const admin = getAdmin();
  const { data, error } = await admin
    .from('dream_cards')
    .update({ audio_path: audioPath, song_title: songTitle, lyrics })
    .eq('id', cardId)
    .is('audio_path', null)
    .select('id');
  if (error) {
    throw { status: 500, code: 'INTERNAL', message: '진로송 정보를 저장하지 못했어요.' };
  }
  return { claimed: Array.isArray(data) ? data.length > 0 : Boolean(data) };
}

// songs 버킷 객체 1건 삭제(best-effort). 경합에서 진 요청이 방금 올린 **고아 오디오**를 되돌릴
// 때만 쓴다 — 실패는 무시한다(정리가 실패해도 학생 응답은 정상이어야 한다).
// DB가 참조 중인 경로에는 절대 부르지 않는다(호출부는 claim에 실패한 자기 업로드 경로만 넘긴다).
export async function removeSong(path) {
  if (!path) return false;
  try {
    const admin = getAdmin();
    const key = path.startsWith(`${SONGS_BUCKET}/`) ? path.slice(SONGS_BUCKET.length + 1) : path;
    await admin.storage.from(SONGS_BUCKET).remove([key]);
    return true;
  } catch {
    console.warn('[supabase] orphan song cleanup failed');
    return false;
  }
}

async function removeMoodboardObject(prevPath, keepPath) {
  if (typeof prevPath !== 'string' || !prevPath) return false;
  if (prevPath === keepPath) return false;
  try {
    const admin = getAdmin();
    const key = prevPath.startsWith(`${BUCKET}/`) ? prevPath.slice(BUCKET.length + 1) : prevPath;
    await admin.storage.from(BUCKET).remove([key, thumbPathFor(key)]);
    return true;
  } catch {
    console.warn('[supabase] orphan poster cleanup failed');
    return false;
  }
}

export async function updateCardQr(cardId, { qrImagePath, musicLink, expectedImagePath, prevPath } = {}) {
  const admin = getAdmin();
  const patch = { qr_image_path: qrImagePath, qr_deployed: true };
  if (musicLink !== undefined && musicLink !== null) {
    patch.music_link = musicLink;
  }
  let query = admin.from('dream_cards').update(patch).eq('id', cardId);
  if (expectedImagePath) query = query.eq('image_path', expectedImagePath);
  const { data, error } = await query.select('id');
  if (error) {
    throw { status: 500, code: 'INTERNAL', message: 'QR 배포 정보를 저장하지 못했어요.' };
  }
  if (expectedImagePath && !(Array.isArray(data) ? data.length : data)) {
    await removeMoodboardObject(qrImagePath, prevPath);
    throw { status: 409, code: 'PHOTO_CHANGED', message: '사진이 바뀌었어요. QR을 다시 넣어 주세요.' };
  }
  await removeMoodboardObject(prevPath, qrImagePath);
}

export async function updateCardImage(cardId, imagePath, prevPaths = []) {
  const admin = getAdmin();
  const { error } = await admin
    .from('dream_cards')
    .update({ image_path: imagePath, qr_image_path: null, qr_deployed: false })
    .eq('id', cardId);
  if (error) {
    throw { status: 500, code: 'INTERNAL', message: '사진 정보를 저장하지 못했어요.' };
  }
  for (const p of Array.isArray(prevPaths) ? prevPaths : [prevPaths]) {
    await removeMoodboardObject(p, imagePath);
  }
}

export async function downloadStorage(bucket, path) {
  const admin = getAdmin();
  const key = path.startsWith(`${bucket}/`) ? path.slice(bucket.length + 1) : path;
  const { data, error } = await admin.storage.from(bucket).download(key);
  if (error || !data) {
    throw { status: 500, code: 'INTERNAL', message: '저장된 이미지를 불러오지 못했어요.' };
  }
  const arrayBuffer = await data.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

// (죽은 코드 정리) 학급 한정 listGalleryCards는 사용처가 없어 제거 — 오픈 모드는 아래
// listAllGalleryCards만 사용한다.

const GALLERY_SELECT_BASE = 'id, nickname, dream_job, mbti_code, image_path, created_at, audio_path, song_title, qr_image_path, qr_deployed, music_link';
const GALLERY_SELECT_ROADMAP = `${GALLERY_SELECT_BASE}, roadmap_v:roadmap->>v, roadmap_pdf_path, roadmap_pdf_at`;

export async function listAllGalleryCards(limit = 60, { since = null } = {}) {
  const admin = getAdmin();
  const query = (select) => {
    let q = admin
      .from('dream_cards')
      .select(select)
      .eq('share_to_gallery', true);
    if (since) q = q.gte('created_at', since);
    return q
      .order('created_at', { ascending: false })
      .limit(limit);
  };
  const fallback = roadmapColumnsMissing();
  let { data, error } = await query(fallback ? GALLERY_SELECT_BASE : GALLERY_SELECT_ROADMAP);
  if (error && !fallback && isMissingRoadmapColumnError(error)) {
    markRoadmapColumnsMissing('gallery select retried without them');
    ({ data, error } = await query(GALLERY_SELECT_BASE));
  }
  if (error) {
    throw galleryQueryError(error);
  }
  return data || [];
}

// moodboard(storage 모드)가 class_id로 사용하는 계약: ensureOpenClass() → {id}
// 행이 없으면 만들어서라도 반환. 스키마 변경 없이 런타임 upsert로 시드한다.
const OPEN_CLASS = {
  class_code: 'PUBLIC01',
  class_name: '우리 학교',
  daily_image_quota: 999999,
  daily_text_quota: 999999,
  is_active: true,
};

// 모듈 메모이즈: 같은 인스턴스에서 두 번째 호출부터는 DB 왕복 없이 같은 {id}를 반환.
// 실패한 시도는 캐시를 무효화해 다음 호출이 새로 시도하게 한다(실패 결과 고착 방지).
let _openClassPromise = null;

export async function probeStorageLive() {
  const admin = getAdmin(); // env 미설정이면 여기서 throw
  const { error } = await admin.from('classes').select('id').limit(1);
  if (error) {
    throw { status: 500, code: 'INTERNAL', message: '저장소를 사용할 수 없어요.' };
  }
  return true;
}

export async function ensureOpenClass() {
  if (!_openClassPromise) {
    _openClassPromise = resolveOpenClass().catch((e) => {
      _openClassPromise = null; // 실패 캐시 무효화
      throw e;
    });
  }
  return _openClassPromise;
}

async function resolveOpenClass() {
  const admin = getAdmin(); // env 미설정이면 여기서 throw {status:500, code:'INTERNAL'}

  const select = () =>
    admin.from('classes').select('id').eq('class_code', OPEN_CLASS.class_code).maybeSingle();

  const { data: found, error: selError } = await select();
  if (selError) {
    throw { status: 500, code: 'INTERNAL', message: '공개 학급을 확인하지 못했어요.' };
  }
  if (found) return { id: found.id };

  // 없으면 생성 — 동시 콜드스타트 경쟁은 ignoreDuplicates upsert로 충돌 무시 후 재조회
  const { data: inserted } = await admin
    .from('classes')
    .upsert(OPEN_CLASS, { onConflict: 'class_code', ignoreDuplicates: true })
    .select('id')
    .maybeSingle();
  if (inserted) return { id: inserted.id };

  // 충돌로 insert가 스킵됐거나(다른 인스턴스가 먼저 생성) upsert 오류 → 재조회로 확정
  const { data: again, error: againError } = await select();
  if (againError || !again) {
    throw { status: 500, code: 'INTERNAL', message: '공개 학급을 준비하지 못했어요.' };
  }
  return { id: again.id };
}

export async function cacheGet(key) {
  if (!hasSupabase()) return null;
  const admin = getAdmin();
  const { data, error } = await admin
    .from('careernet_cache')
    .select('payload, expires_at')
    .eq('cache_key', key)
    .maybeSingle();
  if (error || !data) return null;
  if (new Date(data.expires_at).getTime() <= Date.now()) return null; // 만료
  return data.payload;
}

export async function cacheSet(key, payload, ttlDays = 30) {
  if (!hasSupabase()) return null;
  const admin = getAdmin();
  const expiresAt = new Date(Date.now() + ttlDays * 86400 * 1000).toISOString();
  const { error } = await admin
    .from('careernet_cache')
    .upsert({ cache_key: key, payload, expires_at: expiresAt }, { onConflict: 'cache_key' });
  if (error) return null; // 캐시 쓰기는 실패해도 조용히 진행
  return true;
}
