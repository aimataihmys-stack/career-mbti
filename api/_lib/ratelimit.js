import { isIP } from 'node:net';

const MAX_KEYS = 10_000; // 맵 크기 상한(메모리 폭주 방지)
const store = new Map(); // key → number[] (윈도우 내 요청 타임스탬프)

// 윈도우 내 허용량을 넘지 않으면 true(허용), 넘으면 false(거부).
export function checkRateLimit(key, { limit = 30, windowMs = 60_000 } = {}) {
  const now = Date.now();
  const cutoff = now - windowMs;

  const hits = (store.get(key) || []).filter((t) => t > cutoff);

  if (hits.length >= limit) {
    store.set(key, hits); // 가지치기 결과 반영
    return false;
  }

  hits.push(now);
  // 키마다 제한 시간이 다르다. 메모리가 찼을 때 가장 오래 쓰지 않은 항목 하나만 내보낸다.
  store.delete(key);
  store.set(key, hits);
  if (store.size > MAX_KEYS) store.delete(store.keys().next().value);
  return true;
}

export const SHARED_RPC_TIMEOUT_MS = 1500;

/** 기본 RPC 호출자 — Supabase env가 없으면 null(페일오픈). supabase.js는 지연 import(콜드스타트 보호). */
async function defaultSharedRpc(bucket, limit, windowSeconds) {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  const { getAdmin } = await import('./supabase.js');
  let query = getAdmin().rpc('consume_rate_bucket', {
    p_bucket: bucket,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  // 아래 withRpcTimeout이 await를 풀어 주더라도 **소켓은 그대로 살아 있다**. supabase-js가
  // abortSignal을 지원하면 실제 fetch까지 끊어 스톨된 연결을 붙잡아 두지 않는다(있을 때만).
  if (typeof query?.abortSignal === 'function' && typeof AbortSignal?.timeout === 'function') {
    try {
      query = query.abortSignal(AbortSignal.timeout(SHARED_RPC_TIMEOUT_MS));
    } catch {
      /* 구버전 SDK — 아래 벽시계 상한만으로 간다 */
    }
  }
  const { data, error } = await query;
  if (error) {
    console.warn('[ratelimit] shared bucket rpc failed');
    return null;
  }
  return Array.isArray(data) ? data[0] || null : data || null;
}

// 벽시계 상한 래퍼. {ok:true,value} | {ok:false,error} | {ok:false,timedOut:true}.
// 진 promise의 거부는 여기서 삼킨다(unhandledRejection 0). 타이머는 unref해 테스트·서버의
//   이벤트 루프를 붙잡지 않는다(handler.js withBudget과 같은 관용구 — 순환 import를 피해 별도 구현).
function withRpcTimeout(started, ms) {
  const settled = Promise.resolve(started).then(
    (value) => ({ ok: true, value }),
    (error) => ({ ok: false, error }),
  );
  if (!Number.isFinite(ms) || ms <= 0) return settled;
  let timer;
  return Promise.race([
    settled.then((r) => {
      clearTimeout(timer);
      return r;
    }),
    new Promise((resolve) => {
      timer = setTimeout(() => resolve({ ok: false, timedOut: true }), ms);
      if (typeof timer.unref === 'function') timer.unref();
    }),
  ]);
}

export async function consumeSharedLimit(bucket, { limit, windowSeconds } = {}, { rpc, timeoutMs } = {}) {
  const lim = Number(limit);
  const win = Number(windowSeconds);
  if (!bucket || !Number.isFinite(lim) || lim <= 0 || !Number.isFinite(win) || win <= 0) {
    return { allowed: true, enforced: false };
  }
  // 동기 throw(잘못된 주입·SDK 초기화 실패)도 '실패=페일오픈' 계약에 맞춘다.
  let started;
  try {
    started = (rpc || defaultSharedRpc)(String(bucket), Math.floor(lim), Math.floor(win));
  } catch {
    console.warn('[ratelimit] shared bucket unavailable');
    return { allowed: true, enforced: false };
  }
  const budget = Number.isFinite(Number(timeoutMs)) ? Number(timeoutMs) : SHARED_RPC_TIMEOUT_MS;
  const settled = await withRpcTimeout(started, budget);
  if (settled.timedOut) {
    // 스톨 = '미가용'. 유료 호출 앞에서 무한 대기하지 않는다(플랫폼 타임아웃 방지).
    console.warn(`[ratelimit] shared bucket timeout after ${budget}ms — fail-open`);
    return { allowed: true, enforced: false };
  }
  if (!settled.ok) {
    console.warn('[ratelimit] shared bucket unavailable');
    return { allowed: true, enforced: false };
  }
  const row = settled.value;
  if (!row || typeof row !== 'object') return { allowed: true, enforced: false };
  const retryAfter = Number(row.retry_after ?? row.retryAfter);
  return {
    allowed: row.allowed !== false,
    enforced: true,
    retryAfter: Number.isFinite(retryAfter) && retryAfter > 0 ? Math.ceil(retryAfter) : undefined,
  };
}

export function clientIp(req) {
  // Vercel에서 관리하는 헤더만 신뢰한다. 로컬에서는 직접 연결된 클라이언트 주소를 쓴다.
  if (process.env.VERCEL === '1') {
    const ip = String(req.headers?.['x-forwarded-for'] || '').split(',').at(-1).trim();
    if (isIP(ip)) return ip;
  }
  return req.socket?.remoteAddress || 'unknown';
}
