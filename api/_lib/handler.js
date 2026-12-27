import { ERROR_CODES, sendError, readJsonBody, requireMethod, checkOrigin } from './http.js';
import { checkRateLimit, clientIp, consumeSharedLimit } from './ratelimit.js';

// 진로 성향 코드(자체 MBTI) 형식 — coach/explore/moodboard 공통.
export const MBTI_CODE_RE = /^[ZCB][DIE][LHT][OFM][WSA][RKP]$/;

// Supabase(저장 모드) 사용 가능 여부 — URL/SERVICE_ROLE_KEY 둘 다 있어야 storage 경로.
export function hasSupabase() {
  return Boolean(process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
}

export function galleryFeatureEnabled() {
  if (String(process.env.GALLERY_ENABLED ?? '').trim().toLowerCase() === 'false') return false;
  return hasSupabase();
}

export const GALLERY_RETENTION_DEFAULT_DAYS = 7;

// 명시적 '끄기' 토큰(다른 킬스위치와 같은 어휘). 이 값들만 '기간 제한 없음'이 된다.
const RETENTION_DISABLED = new Set(['0', 'off', 'none', 'false', 'no', 'unlimited']);

/**
 * 갤러리 노출 기간(일). 0이면 **제한 없음**(운영자 비상 스위치).
 * - 미설정 → 기본 7일
 * - '0' / 'off' / 'none' / 'false' / 'no' / 'unlimited' → 0(제한 없음)
 * - 그 밖의 값이 숫자로 읽히지 않거나 1일 미만이면 **기본값을 지킨다** — 오타 하나로 노출 기간이
 *   조용히 사라지는 것보다, 의도한 비활성만 위 토큰으로 명시하게 하는 편이 안전하다.
 */
export function galleryRetentionDays() {
  const raw = String(process.env.GALLERY_RETENTION_DAYS ?? '').trim().toLowerCase();
  if (!raw) return GALLERY_RETENTION_DEFAULT_DAYS;
  if (RETENTION_DISABLED.has(raw)) return 0;
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n) || n < 1 || n > 100_000_000) return GALLERY_RETENTION_DEFAULT_DAYS;
  return n;
}

export function galleryCutoffIso(now = Date.now()) {
  const days = galleryRetentionDays();
  if (!days) return null;
  const base = now instanceof Date ? now.getTime() : Number(now);
  if (!Number.isFinite(base)) return null;
  return new Date(base - days * 86_400_000).toISOString();
}

export function photocardEnabled() {
  return String(process.env.PHOTOCARD_ENABLED ?? '').trim().toLowerCase() !== 'false';
}

// 설정 조회 시 모델 SDK를 로드하지 않고 서비스 계정 형식만 확인한다.
export function parseServiceAccount(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  // JSON으로 파싱된다는 것만으로는 서비스계정이 아니다. 빈 객체 등 오설정이
  // 'Vertex 사용 가능'으로 표시되면 실제 수업에서만 401/500이 발생한다.
  const valid = (obj) => Boolean(
    obj && !Array.isArray(obj) && obj.type === 'service_account' &&
    typeof obj.client_email === 'string' && obj.client_email.endsWith('.gserviceaccount.com') &&
    typeof obj.private_key === 'string' && obj.private_key.includes('BEGIN PRIVATE KEY') &&
    typeof obj.project_id === 'string' && obj.project_id.trim() &&
    typeof obj.token_uri === 'string' && obj.token_uri.startsWith('https://')
  );
  try {
    const obj = JSON.parse(s);
    if (valid(obj)) return obj;
  } catch {
    /* raw JSON 아님 — base64 시도 */
  }
  try {
    const decoded = Buffer.from(s, 'base64').toString('utf8').trim();
    const obj = JSON.parse(decoded);
    if (valid(obj)) return obj;
  } catch {
    /* base64도 아님 */
  }
  return null;
}

// AI 인증 경로: Vertex를 조금이라도 설정했다면 반드시 유효한 SA 쌍이 필요하다.
// 오설정 시 유료 Developer API 키로 조용히 돌아가 잘못된 계정에 과금되지 않게 한다.
// Vertex SA만으로도 실행 가능하므로 GEMINI_API_KEY는 필수가 아니다.
export function hasAiCredentials() {
  const vertexRequested = Boolean(
    String(process.env.GOOGLE_VERTEX_PROJECT || '').trim() ||
    String(process.env.GOOGLE_VERTEX_SA_KEY || '').trim()
  );
  if (vertexRequested) return vocalSongConfigured();
  return Boolean(String(process.env.GEMINI_API_KEY || '').trim());
}

export function vocalSongConfigured() {
  return (
    Boolean(String(process.env.GOOGLE_VERTEX_PROJECT || '').trim()) &&
    Boolean(parseServiceAccount(process.env.GOOGLE_VERTEX_SA_KEY))
  );
}

// 여러 핸들러가 공유하는 공통 문구 상수(중복 문자열 1곳 관리).
export const CODE_MESSAGES = {
  DEFAULT: '일시적인 오류가 발생했어요. 잠시 후 다시 시도해 주세요.',
  RATE_LIMITED: '지금 이용자가 많아요. 1분 후 다시 시도해 주세요!',
  CAREERNET_UNAVAILABLE: '진로 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.',
  // 카드 편집 권한 실패(403 FORBIDDEN) 공통 문구 — deploy-qr·regenerate-photo가 같은 문자열을 쓴다.
  // 토큰 불일치('forbidden')와 레거시 카드('locked')를 구분하지 않는다(오라클 방지, card-auth.js 주석 참조).
  FORBIDDEN: '이 카드는 만든 친구만 수정할 수 있어요.',
  // 전역 일일 상한(guardSharedQuota) 도달 — 분당 버킷의 '조금 천천히'와 달리 오늘은 더 못 만든다.
  DAILY_CAP_REACHED: '오늘은 만들기가 많아서 잠시 쉬어야 해요. 내일 다시 만들어 주세요!',
};

// 외부 서비스의 원문, 요청 본문, URL은 응답이나 로그에 복사하지 않는다.
export function sendFailure(res, error, messages, endpoint) {
  const known = typeof error?.code === 'string' && Object.hasOwn(ERROR_CODES, error.code);
  const code = known ? error.code : 'AI_UNAVAILABLE';
  const status = known ? error.status ?? ERROR_CODES[code] : 502;
  const message = Object.hasOwn(messages, code) ? messages[code] : CODE_MESSAGES.DEFAULT;
  console.error(`[${endpoint}] ${code}`);
  return sendError(res, status, code, message, { retryAfter: error?.retryAfter });
}

// 메서드 + Origin 프리앰블. 실패 시 이미 405/403 응답을 보냈으므로 false 반환.
export function guardMethodAndOrigin(req, res, method = 'POST') {
  if (!requireMethod(req, res, method)) return false;
  if (!checkOrigin(req, res)) return false;
  return true;
}

// 설정이 빠지면 직업 조회, 공유 한도 소진, 유료 호출 전에 안내한다.
export function guardAiSetup(res, { storage = false } = {}) {
  const missing = [];
  if (!hasAiCredentials()) missing.push('GOOGLE_VERTEX_PROJECT와 GOOGLE_VERTEX_SA_KEY');
  if (storage && !hasSupabase()) missing.push('SUPABASE_URL과 SUPABASE_SERVICE_ROLE_KEY');
  if (!missing.length) return true;
  sendError(res, 503, storage ? 'MUSIC_DISABLED' : 'AI_UNAVAILABLE',
    `서버에 ${missing.join(', ')} 설정이 필요해요. 관리자는 npm run doctor로 확인해 주세요.`);
  return false;
}

export function withBudget(work, ms) {
  // 예산 검사가 **먼저**다 — 남은 예산이 없으면 팩토리를 아예 호출하지 않는다.
  if (!Number.isFinite(ms) || ms <= 0) return Promise.resolve(null);
  let started;
  try {
    started = typeof work === 'function' ? work() : work;
  } catch {
    return Promise.resolve(null); // 동기 throw도 '실패=null' 계약에 맞춘다
  }
  const settled = Promise.resolve(started).then(
    (v) => v,
    () => null,
  );
  let timer;
  return Promise.race([
    settled.then((v) => {
      clearTimeout(timer);
      return v;
    }),
    new Promise((resolve) => {
      timer = setTimeout(() => resolve(null), ms);
      if (typeof timer.unref === 'function') timer.unref();
    }),
  ]);
}

// IP 레이트리밋 프리앰블(인스턴스 로컬 슬라이딩 윈도우). 초과 시 429 QUOTA_EXCEEDED 응답 후 false.
// 윈도우가 곧 재시도 가능 시점이므로 Retry-After = windowMs를 초로 환산해 함께 내린다.
export function guardRateLimit(req, res, { keyPrefix, limit, windowMs = 60_000, message }) {
  if (checkRateLimit(`${keyPrefix}:${clientIp(req)}`, { limit, windowMs }) === false) {
    sendError(res, 429, 'QUOTA_EXCEEDED', message, { retryAfter: Math.ceil(windowMs / 1000) });
    return false;
  }
  return true;
}

// 빈 값 또는 잘못된 정수로 한도가 꺼지지 않게 한다. 명시적 0만 해제다.
function cap(raw, fallback) {
  const value = String(raw ?? '').trim();
  return /^(0|[1-9]\d*)$/.test(value) && Number(value) <= 2147483647 ? Number(value) : fallback;
}

export const SHARED_BURST_CAPS = Object.freeze({
  // 무드보드 포스터 POST — in-memory 30/min의 3배.
  moodboard: cap(process.env.AI_MIN_CAP_MOODBOARD, 90),
  // 진로송 POST — in-memory 30/min의 3배.
  music: cap(process.env.AI_MIN_CAP_MUSIC, 90),
  // 사진 재생성 — in-memory 30/min의 3배.
  regen: cap(process.env.AI_MIN_CAP_REGEN, 90),
  // 보너스 포토카드 — in-memory 150/hour의 2배(시간 윈도우라 배수를 낮게 잡는다).
  photocard: cap(process.env.AI_MIN_CAP_PHOTOCARD, 300),
});

export const SHARED_DAILY_CAPS = Object.freeze({
  // 이미지 생성(무드보드 꿈사진 · 보너스 포토카드 · 사진 재생성)이 함께 쓰는 하루 상한.
  image: cap(process.env.AI_DAILY_CAP_IMAGE, 1200),
  // 진로송(가사 생성 + Lyria 3 가창) 하루 상한 — 1건당 비용이 가장 큰 경로.
  music: cap(process.env.AI_DAILY_CAP_MUSIC, 400),
});

export async function guardSharedQuota(
  req,
  res,
  { keyPrefix, limit, windowMs = 60_000, dailyBucket, message, deps },
) {
  const perIp = await consumeSharedLimit(
    `${keyPrefix}:${clientIp(req)}`,
    { limit, windowSeconds: Math.ceil(windowMs / 1000) },
    deps || {},
  );
  if (!perIp.allowed) {
    sendError(res, 429, 'QUOTA_EXCEEDED', message, {
      retryAfter: perIp.retryAfter || Math.ceil(windowMs / 1000),
    });
    return false;
  }
  const dailyLimit = dailyBucket ? Number(SHARED_DAILY_CAPS[dailyBucket]) : 0;
  if (dailyBucket && Number.isFinite(dailyLimit) && dailyLimit > 0) {
    const daily = await consumeSharedLimit(
      `day:${dailyBucket}`,
      { limit: dailyLimit, windowSeconds: 86_400 },
      deps || {},
    );
    if (!daily.allowed) {
      sendError(res, 429, 'QUOTA_EXCEEDED', CODE_MESSAGES.DAILY_CAP_REACHED, {
        retryAfter: daily.retryAfter || 3600,
      });
      return false;
    }
  }
  return true;
}

// JSON 바디 프리앰블 — 413(용량 초과)/400(파싱 실패) 분기 응답 후 undefined 반환.
// 성공 시 파싱된 body를 반환한다(JSON.parse는 undefined를 만들 수 없어 undefined가 실패 신호).
export async function readGuardedBody(
  req,
  res,
  maxBytes,
  tooLargeMessage = '요청이 너무 커요. 다시 시도해 주세요.',
) {
  try {
    return await readJsonBody(req, maxBytes);
  } catch (e) {
    if (e && e.status === 413) sendError(res, 413, 'PAYLOAD_TOO_LARGE', tooLargeMessage);
    else sendError(res, 400, 'BAD_REQUEST', '요청을 읽지 못했어요. 다시 시도해 주세요.');
    return undefined;
  }
}
