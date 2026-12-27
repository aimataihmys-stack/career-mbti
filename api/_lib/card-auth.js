import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { sendError } from './http.js';
import { checkRateLimit, clientIp } from './ratelimit.js';
import { CODE_MESSAGES } from './handler.js';

// 상한을 넘는 열쇠는 잘라서 비교하지 않는다.
const MAX_TOKEN_LEN = 200;

const EDIT_FAIL_LIMIT = 10;
const EDIT_FAIL_WINDOW_MS = 600_000; // 10분

/** 새 편집 토큰(43자 base64url = 256bit). 응답으로 1회만 나가고 서버는 보관하지 않는다. */
export function mintEditToken() {
  return randomBytes(32).toString('base64url');
}

/**
 * 편집 토큰 → SHA-256 hex(64자). 문자열이 아니거나 빈값이면 null.
 * @param {unknown} token
 * @returns {string|null}
 */
export function hashEditToken(token) {
  if (typeof token !== 'string') return null;
  const trimmed = token.trim();
  if (!trimmed || trimmed.length > MAX_TOKEN_LEN) return null;
  return createHash('sha256').update(trimmed).digest('hex');
}

export function editEnforcementOn() {
  return String(process.env.CARD_EDIT_ENFORCE ?? '').trim().toLowerCase() !== 'false';
}

// 64자 hex 두 개를 상수시간 비교. 형식이 어긋나면(길이 불일치 포함) 그냥 false —
// timingSafeEqual은 길이가 다르면 throw하므로 반드시 길이를 먼저 맞춘다.
function hexEquals(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length || a.length === 0) return false;
  try {
    return timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
}

// 교사용 공유 비밀(CARD_ADMIN_TOKEN)과 일치하는지. 미설정이면 항상 false.
// /api/config에 이 값의 설정 여부를 노출하지 말 것 — 오라클이 된다.
function isAdminToken(token) {
  const admin = process.env.CARD_ADMIN_TOKEN;
  if (typeof admin !== 'string' || admin.trim() === '') return false;
  return hexEquals(hashEditToken(token), hashEditToken(admin));
}

export function checkCardEdit(storedHash, token, { ignoreKillSwitch = false } = {}) {
  if (!ignoreKillSwitch && !editEnforcementOn()) return 'ok';
  if (isAdminToken(token)) return 'ok';
  if (typeof storedHash !== 'string' || storedHash.trim() === '') return 'locked';
  const provided = hashEditToken(token);
  if (!provided) return 'forbidden';
  return hexEquals(provided, storedHash.trim().toLowerCase()) ? 'ok' : 'forbidden';
}

export async function guardCardEdit(req, res, cardId, token, { ignoreKillSwitch = false } = {}) {
  if (!ignoreKillSwitch && !editEnforcementOn()) return true;

  const { getCardEditHash } = await import('./supabase.js');
  const storedHash = await getCardEditHash(cardId);
  const verdict = checkCardEdit(storedHash, token, { ignoreKillSwitch });
  if (verdict === 'ok') return true;

  // 실패 시에만 소비하는 별도 버킷(심층 방어). 소진되면 403 대신 429 —
  // 문구는 원인을 특정하지 않는다.
  const failKey = `editauth:${clientIp(req)}:${String(cardId ?? '').slice(0, 64)}`;
  if (!checkRateLimit(failKey, { limit: EDIT_FAIL_LIMIT, windowMs: EDIT_FAIL_WINDOW_MS })) {
    sendError(res, 429, 'QUOTA_EXCEEDED', '잠시 후 다시 시도해 주세요.', {
      retryAfter: Math.ceil(EDIT_FAIL_WINDOW_MS / 1000),
    });
    return false;
  }

  sendError(res, 403, 'FORBIDDEN', CODE_MESSAGES.FORBIDDEN);
  return false;
}
