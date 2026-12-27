const JSON_CONTENT_TYPE = 'application/json; charset=utf-8';

export const ERROR_CODES = {
  BAD_REQUEST: 400,
  INVALID_LINK: 400, // deploy-qr: musicLink가 http/https 웹 링크가 아님
  SONG_REQUIRED: 400, // deploy-qr: musicLink 없이 배포하려는데 audio_path가 없음
  FORBIDDEN: 403, // 카드 편집 권한 없음(토큰 불일치·레거시 잠금을 구분하지 않는 단일 문구)
  JOB_NOT_FOUND: 404,
  CARD_NOT_FOUND: 404,
  SONG_NOT_FOUND: 404, // GET /api/music: 카드 없음·곡 없음·비공개(QR 미배포 + 갤러리 미공개)
  PHOTO_CHANGED: 409, // deploy-qr: QR을 굽는 사이 image_path가 바뀜(옛 포스터 QR 커밋 차단)
  PAYLOAD_TOO_LARGE: 413,
  QUOTA_EXCEEDED: 429,
  RATE_LIMITED: 429, // 업스트림(Gemini) 쿼터 — Retry-After 동반
  INTERNAL: 500,
  AI_UNAVAILABLE: 502,
  SONG_BLOCKED: 502, // 가사 거절 — 재시도가 아니라 '가사 다시 만들기'로 안내
  GALLERY_DISABLED: 503,
  STORAGE_UNAVAILABLE: 503, // Supabase 프로젝트 단절·네트워크 장애 (기존 데이터 삭제/초기화 금지)
  MUSIC_DISABLED: 503,
  PHOTOCARD_DISABLED: 503,
  ROADMAP_DISABLED: 503,
  CAREERNET_UNAVAILABLE: 503,
};

// data를 그대로 직렬화(래핑하지 않음).
export function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.statusCode = status;
  // 응답에 편집 열쇠, 서명 URL, 질문 또는 이미지가 포함될 수 있다.
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', JSON_CONTENT_TYPE);
  res.end(body);
}

// 성공: 200 + {ok:true, data}
export function sendOk(res, data) {
  sendJson(res, 200, { ok: true, data });
}

export function sendError(res, status, code, message, opts = {}) {
  if (typeof code !== 'string' || !Object.hasOwn(ERROR_CODES, code) || !Number.isInteger(status) || status < 400 || status > 599) {
    return sendJson(res, 500, { ok: false, error: { code: 'INTERNAL', message: '요청 처리 중 오류가 발생했어요.' } });
  }
  const retryAfter = Number(opts && opts.retryAfter);
  if (Number.isFinite(retryAfter) && retryAfter > 0) {
    res.setHeader('Retry-After', String(Math.round(retryAfter)));
  }
  sendJson(res, status, { ok: false, error: { code, message } });
}

export async function readJsonBody(req, maxBytes = 2 * 1024 * 1024) {
  const declared = Number((req.headers && req.headers['content-length']) ?? NaN);
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw {
      status: 413,
      code: 'PAYLOAD_TOO_LARGE',
      message: '요청이 너무 커요. 사진 용량을 줄여 다시 보내 주세요.',
    };
  }
  // Vercel에서 이미 파싱한 JSON도 요청별 바이트 제한을 적용한다.
  if (req.body !== undefined) {
    if (Buffer.byteLength(JSON.stringify(req.body)) > maxBytes) {
      throw { status: 413, code: 'PAYLOAD_TOO_LARGE' };
    }
    return req.body;
  }

  return await new Promise((resolve, reject) => {
    let size = 0;
    let settled = false;
    const chunks = [];

    const done = (fn, val) => {
      if (settled) return;
      settled = true;
      fn(val);
    };

    req.on('data', (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > maxBytes) {
        done(reject, {
          status: 413,
          code: 'PAYLOAD_TOO_LARGE',
          message: '요청이 너무 커요. 사진 용량을 줄여 다시 보내 주세요.',
        });
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      const text = Buffer.concat(chunks).toString('utf8');
      if (!text) return done(resolve, {});
      try {
        done(resolve, JSON.parse(text));
      } catch {
        done(reject, {
          status: 400,
          code: 'BAD_REQUEST',
          message: '요청 형식(JSON)이 올바르지 않아요.',
        });
      }
    });

    req.on('error', () => {
      done(reject, {
        status: 400,
        code: 'BAD_REQUEST',
        message: '요청을 읽는 중 문제가 생겼어요.',
      });
    });
  });
}

// URL 쿼리 문자열을 객체로 반환.
export function getQuery(req) {
  const url = new URL(req.url, 'http://localhost');
  return Object.fromEntries(url.searchParams.entries());
}

// 메서드가 일치하지 않으면 405 응답 후 false 반환.
export function requireMethod(req, res, method) {
  const want = String(method).toUpperCase();
  if (String(req.method || '').toUpperCase() !== want) {
    res.setHeader('Allow', want);
    sendError(res, 405, 'BAD_REQUEST', `${want} 요청만 받을 수 있어요.`);
    return false;
  }
  return true;
}

// QR에 쓰는 주소에는 경로, 쿼리, 사용자 정보를 허용하지 않는다.
export function parseOrigin(value) {
  const input = String(value ?? '').trim().replace(/\/+$/, '');
  try {
    if (!/^https?:\/\/[^\s/?#@*\\]+$/i.test(input)) return null;
    return new URL(input).origin;
  } catch {
    return null;
  }
}

export function allowedOrigins() {
  return (process.env.ALLOWED_ORIGIN || '').split(',').map(parseOrigin).filter(Boolean);
}

export function primaryAllowedOrigin() {
  return allowedOrigins()[0] || null;
}

// Origin은 브라우저 사용 범위를 제한한다. 편집 권한은 별도로 검사한다.
export function checkOrigin(req, res) {
  const header = req.headers?.origin;
  if (!header) return true;
  const origin = parseOrigin(header);
  const allowed = allowedOrigins();
  const host = req.headers?.host?.toLowerCase();
  const sameHost = origin && new URL(origin).host === host &&
    (process.env.VERCEL !== '1' || origin.startsWith('https://'));
  if (origin && (process.env.ALLOWED_ORIGIN?.trim() ? allowed.includes(origin) : sameHost)) return true;
  sendError(res, 403, 'BAD_REQUEST', '허용되지 않은 출처에서의 요청이에요.');
  return false;
}
