import { GoogleGenAI } from "@google/genai";
import { buildVocalSongPrompt } from "./prompts.js";
import { parseServiceAccount, vocalSongConfigured } from "./handler.js";
import { VOCAL_MODEL } from "./model-policy.js";

// 가창 설정 판정은 handler.js가 단일 출처다(config.js가 SDK를 끌어오지 않게 하기 위함).
// 이 모듈을 쓰는 호출부가 한 곳에서 다 가져갈 수 있도록 그대로 재수출한다.
export { vocalSongConfigured };
import { pcmToWav } from "./wav.js";

// Vertex 동기 음악 모델. lyria-3-*(preview)는 현재 Express 키 미허용(404), lyria-002는 허용.
const MUSIC_MODEL = process.env.GEMINI_MUSIC_MODEL || "lyria-002";
const PREDICT_BASE = "https://aiplatform.googleapis.com/v1/publishers/google/models";

// (롤백 분기) Lyria-002용으로 사용할 키가 아예 없음 — 상위에서 폴백 트리거용.
const LYRIA_UNSUPPORTED = {
  status: 502,
  code: "LYRIA_UNSUPPORTED",
  message: "이 배포에는 Lyria용 키가 없어요.",
};

const AI_UNAVAILABLE = {
  status: 502,
  code: "AI_UNAVAILABLE",
  message: "진로송을 만들지 못했어요. 잠시 후 다시 시도해 주세요.",
};

// Lyria 전용 키 우선, 없으면 메인 키(AQ Express 키도 predict 표면에서 동작).
function resolveKey() {
  const key = (process.env.GEMINI_MUSIC_API_KEY || process.env.GEMINI_API_KEY || "").trim();
  if (!key) throw LYRIA_UNSUPPORTED;
  return key;
}

/**
 * 시티팝 반주 WAV 생성 — Vertex `lyria-002:predict` 호출.
 * @param {{stylePrompt:string, moodPrompts?:string[], bpm?:number, seed?:number}} params
 *   (scale/brightness/density/seconds는 live 전용 파라미터라 예측 엔드포인트에선 무시된다.)
 * @returns {Promise<{buffer:Buffer, mimeType:'audio/wav'}>}
 * @throws {{status:502, code:'AI_UNAVAILABLE'|'LYRIA_UNSUPPORTED'}} 실패 시(상위가 폴백).
 */
export async function generateCityPopWav({ stylePrompt, moodPrompts = [], bpm, seed } = {}) {
  const key = resolveKey();

  // 프롬프트 조립: 스타일 + 무드 + BPM 힌트(있으면). 시티팝은 기본적으로 보컬 없는 반주.
  const prompt = [
    String(stylePrompt || "Japanese city pop, warm analog synths, groovy bass"),
    Array.isArray(moodPrompts) && moodPrompts.length ? moodPrompts.join(", ") : "",
    Number.isFinite(bpm) ? `around ${Math.round(bpm)} BPM` : "",
  ]
    .filter(Boolean)
    .join(". ");

  const url = `${PREDICT_BASE}/${MUSIC_MODEL}:predict?key=${encodeURIComponent(key)}`;
  const body = {
    instances: [{ prompt }],
    parameters: {
      sampleCount: 1,
      ...(Number.isInteger(seed) ? { seed } : {}),
    },
  };

  let resp;
  try {
    resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    console.warn(`[lyria] predict network error`);
    throw AI_UNAVAILABLE;
  }

  if (!resp.ok) {
    console.warn(`[lyria] predict status=${resp.status}`);
    throw AI_UNAVAILABLE;
  }

  let json;
  try {
    json = await resp.json();
  } catch {
    throw AI_UNAVAILABLE;
  }

  const b64 = json && json.predictions && json.predictions[0] && json.predictions[0].bytesBase64Encoded;
  if (!b64 || typeof b64 !== "string") {
    console.warn(`[lyria] predict returned no audio`);
    throw AI_UNAVAILABLE;
  }

  const buffer = Buffer.from(b64, "base64");
  // 완결된 WAV(RIFF/WAVE) 검증 — 아니면 폴백.
  if (buffer.length < 44 || buffer.subarray(0, 4).toString("latin1") !== "RIFF") {
    console.warn(`[lyria] predict audio not WAV (len=${buffer.length})`);
    throw AI_UNAVAILABLE;
  }

  return { buffer, mimeType: "audio/wav" };
}

export const LYRIA3_DEFAULT_LOCATION = "global";
export const LYRIA3_DEFAULT_MODEL = VOCAL_MODEL;
/** 응답 모달리티 — ["AUDIO"] 단독은 400이다. TEXT가 있어야 가사·설계 파트가 온다. */
export const LYRIA3_RESPONSE_MODALITIES = Object.freeze(["AUDIO", "TEXT"]);
export const LYRIA3_ATTEMPT_TIMEOUT_MS = 100000;
/** MP3 192kbps CBR = 24,000 B/s. duration_secs 파싱 실패 시 길이 추정에만 쓴다.
 *  검증: 2,341,422B ↔ 97.5초, 3,540,755B ↔ 147.5초. */
export const MP3_BYTES_PER_SEC = 24000;

// 실패 분류 — 상위(music.js)가 '재시도할 가치'와 '가사 문제'와 '설정 문제'를 구분할 수 있어야
// 학생에게 무슨 일이 일어났는지 정직하게 말할 수 있다. blanket catch로 뭉치면 전부
// AI_UNAVAILABLE 한 덩어리가 되어 조용한 반주 강등밖에 선택지가 없어진다.
const VOCAL_ERRORS = {
  // 자격 미설정(project/SA 없음) — 배포 설정 문제. 재시도 무의미.
  VOCAL_UNCONFIGURED: { retryable: false, message: "이 배포에는 가창 진로송(Vertex OAuth)이 설정돼 있지 않아요." },
  VOCAL_UNSUPPORTED: { retryable: false, message: "가창 모델을 찾지 못했어요(모델·리전 설정 확인)." },
  // 접근권 없음(401/403/PERMISSION_DENIED) — 서비스계정 역할 문제.
  VOCAL_FORBIDDEN: { retryable: false, message: "가창 모델에 접근할 권한이 없어요(서비스계정 권한 확인)." },
  // 가사/프롬프트가 거절됨(400 INVALID_ARGUMENT, finishReason SAFETY/RECITATION/PROHIBITED_CONTENT).
  VOCAL_BLOCKED: { retryable: false, message: "가사에 노래로 만들기 어려운 표현이 있어요." },
  // 쿼터(429/RESOURCE_EXHAUSTED) — 잠시 후 재시도 가치 있음.
  VOCAL_QUOTA: { retryable: true, retryAfter: 60, message: "가창 요청이 몰려 있어요." },
  // 시도 타임아웃(100초 초과 / abort).
  VOCAL_TIMEOUT: { retryable: true, message: "노래를 만드는 데 너무 오래 걸렸어요." },
  // 5xx·네트워크·오디오 파트 없음 등 일시적 실패.
  VOCAL_TRANSIENT: { retryable: true, message: "노래를 만들지 못했어요." },
};

export function vocalError(code) {
  const spec = VOCAL_ERRORS[code] || VOCAL_ERRORS.VOCAL_TRANSIENT;
  const err = {
    status: 502,
    code: VOCAL_ERRORS[code] ? code : "VOCAL_TRANSIENT",
    message: spec.message,
    retryable: spec.retryable,
  };
  if (spec.retryAfter) err.retryAfter = spec.retryAfter;
  return err;
}

/** 이 실패를 다시 시도할 가치가 있는가(분류 표 단일 출처). */
export function isRetryableVocalError(e) {
  const spec = VOCAL_ERRORS[e && e.code];
  return Boolean(spec && spec.retryable);
}

// SDK/HTTP 에러에서 상태코드를 최대한 복원. ApiError는 .status를 주지만, 래핑된 경우
// 메시지 앞머리에 "got status: 429 ..." 형태로만 남기도 한다.
function statusOf(e) {
  const direct = Number(e && e.status);
  if (Number.isFinite(direct) && direct >= 100 && direct < 600) return direct;
  const m = /\b(?:status|code)\D{0,12}(\d{3})\b/i.exec(String((e && e.message) || ""));
  const parsed = m ? Number(m[1]) : NaN;
  return Number.isFinite(parsed) && parsed >= 100 && parsed < 600 ? parsed : 0;
}

/**
 * Lyria 3 호출 실패를 4축(자격 미설정 / 접근권 없음 / 쿼터 / 타임아웃)+@로 분류한다.
 * 반환값은 VOCAL_ERRORS의 키. 미분류는 VOCAL_TRANSIENT(재시도 가치 있음).
 * @param {unknown} e
 * @returns {'VOCAL_UNCONFIGURED'|'VOCAL_UNSUPPORTED'|'VOCAL_FORBIDDEN'|'VOCAL_BLOCKED'|'VOCAL_QUOTA'|'VOCAL_TIMEOUT'|'VOCAL_TRANSIENT'}
 */
export function classifyVocalError(e) {
  // 이미 분류된 우리 에러는 그대로 통과(재분류 금지).
  if (e && typeof e.code === "string" && VOCAL_ERRORS[e.code]) return e.code;

  const name = String((e && e.name) || "");
  const msg = String((e && e.message) || "");
  const status = statusOf(e);

  if (
    /AbortError|TimeoutError|HeadersTimeoutError|ConnectTimeoutError/i.test(name) ||
    /timed?\s*out|timeout|aborted|DEADLINE_EXCEEDED|Deadline expired/i.test(msg) ||
    status === 504
  ) {
    return "VOCAL_TIMEOUT";
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|\bquota\b|rate limit/i.test(msg)) return "VOCAL_QUOTA";
  if (status === 401 || status === 403 || /PERMISSION_DENIED|UNAUTHENTICATED|forbidden/i.test(msg)) {
    return "VOCAL_FORBIDDEN";
  }
  if (status === 404 || /NOT_FOUND|was not found|is not supported/i.test(msg)) return "VOCAL_UNSUPPORTED";
  if (status === 400 || /INVALID_ARGUMENT|SAFETY|RECITATION|PROHIBITED_CONTENT|BLOCKLIST|blocked/i.test(msg)) {
    return "VOCAL_BLOCKED";
  }
  return "VOCAL_TRANSIENT";
}

export function splitTextParts(texts) {
  const list = (Array.isArray(texts) ? texts : []).filter((t) => typeof t === "string" && t.trim());
  let timedLyrics = "";
  let designText = "";
  for (const t of list) {
    const isDesign = /duration_secs\s*:/i.test(t) || /^\s*mosic\s*:/im.test(t);
    if (isDesign && !designText) designText = t;
    else if (!timedLyrics) timedLyrics = t;
    else designText += (designText ? "\n" : "") + t;
  }
  return { timedLyrics, designText };
}

export function parseDurationSecs(designText, byteLength = 0, mimeType = "") {
  let declared = 0;
  const m = /duration_secs\s*:\s*([\d.]+)/i.exec(String(designText || ""));
  if (m) {
    const n = Number(m[1]);
    if (Number.isFinite(n) && n > 0) declared = Math.round(n * 10) / 10;
  }
  let estimated = 0;
  const isMp3 = /^audio\/(mpeg|mp3)\b/i.test(String(mimeType || ""));
  if (isMp3 && Number.isFinite(byteLength) && byteLength > 0) {
    estimated = Math.round((byteLength / MP3_BYTES_PER_SEC) * 10) / 10;
  }
  if (declared && estimated) return Math.min(declared, estimated);
  return declared || estimated || 0;
}

/** 설계 텍스트의 `bpm: <n>` (없으면 0). */
export function parseBpm(designText) {
  const m = /\bbpm\s*:\s*([\d.]+)/i.exec(String(designText || ""));
  const n = m ? Number(m[1]) : NaN;
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

export async function generateVocalSong({
  lyrics,
  stylePrompt,
  bpm,
  genre,
  model,
  timeoutMs,
  dreamJob,
  nickname,
  mbtiCode,
  client,
} = {}) {
  const project = (process.env.GOOGLE_VERTEX_PROJECT || "").trim();
  const location =
    (process.env.GOOGLE_VERTEX_LOCATION || LYRIA3_DEFAULT_LOCATION).trim() || LYRIA3_DEFAULT_LOCATION;
  const credentials = parseServiceAccount(process.env.GOOGLE_VERTEX_SA_KEY);
  // 게이트: 프로젝트/서비스계정 미설정이면 분류된 실패(키·SA 값은 로그 금지).
  if (!project || !credentials) throw vocalError("VOCAL_UNCONFIGURED");

  // 기본 lyria-3-pro-preview. 대안 lyria-3-clip-preview는 짧은 클립이라
  // 필요할 때만 GEMINI_VOCAL_MODEL로 교체한다.
  const useModel = model || process.env.GEMINI_VOCAL_MODEL || LYRIA3_DEFAULT_MODEL;

  const prompt = buildVocalSongPrompt({ dreamJob, nickname, mbtiCode, lyrics, stylePrompt, bpm, genre });

  const ai =
    client ||
    new GoogleGenAI({
      vertexai: true,
      project,
      location,
      googleAuthOptions: { credentials },
    });

  const attemptMs =
    Number.isFinite(timeoutMs) && timeoutMs > 0 ? Math.round(timeoutMs) : LYRIA3_ATTEMPT_TIMEOUT_MS;

  let response;
  try {
    response = await ai.models.generateContent({
      model: useModel,
      contents: prompt,
      config: {
        responseModalities: [...LYRIA3_RESPONSE_MODALITIES],
        // SDK가 undici headersTimeout까지 함께 올려 준다 — 이 값이 없으면 느린 성공이
        // 플랫폼 기본 타임아웃에 잘린다.
        httpOptions: { timeout: attemptMs },
      },
    });
  } catch (e) {
    const code = classifyVocalError(e);
    console.warn(`[lyria3] generateContent failed model=${useModel} class=${code}`);
    throw vocalError(code);
  }

  const candidate = (response && response.candidates && response.candidates[0]) || null;
  const parts = (candidate && candidate.content && candidate.content.parts) || [];
  const texts = [];
  let audioB64 = null;
  let mimeType = null;
  for (const p of parts) {
    const inline = p && p.inlineData;
    if (inline && inline.data && !audioB64) {
      audioB64 = inline.data;
      mimeType = inline.mimeType || "audio/mpeg";
    } else if (p && typeof p.text === "string" && p.text) {
      texts.push(p.text);
    }
  }

  if (!audioB64) {
    // 안전/저작권 차단은 오디오 없이 finishReason으로만 온다 — 같은 가사로 재시도하면 같은 결과다.
    const finish = String((candidate && candidate.finishReason) || "");
    const blocked = /SAFETY|RECITATION|PROHIBITED_CONTENT|BLOCKLIST|SPII/i.test(finish);
    console.warn(`[lyria3] no audio part model=${useModel} finishReason=${finish || "none"}`);
    throw vocalError(blocked ? "VOCAL_BLOCKED" : "VOCAL_TRANSIENT");
  }

  let buffer = Buffer.from(audioB64, "base64");
  let outMime = mimeType || "audio/mpeg";

  const lower = outMime.toLowerCase();
  if (lower.startsWith("audio/l16") || lower.startsWith("audio/pcm") || lower.includes("linear16")) {
    const rate = parseInt((outMime.match(/rate=(\d+)/i) || [])[1], 10) || 48000;
    const channels = parseInt((outMime.match(/channels=(\d+)/i) || [])[1], 10) || 1;
    buffer = pcmToWav(buffer, { sampleRate: rate, channels, bitDepth: 16 });
    outMime = "audio/wav";
  } else {
    // mime 파라미터(예: 'audio/mpeg; codecs=…')는 저장 확장자 판정에 방해가 되므로 잘라 낸다.
    outMime = outMime.split(";")[0].trim() || "audio/mpeg";
  }

  const { timedLyrics, designText } = splitTextParts(texts);
  const durationSecs = parseDurationSecs(designText, buffer.length, outMime);

  // 오디오 base64·프롬프트는 로그 금지 — 모델·바이트 길이·mime·길이만.
  console.log(
    `[lyria3] vocal ok model=${useModel} bytes=${buffer.length} mime=${outMime} duration=${durationSecs}s`
  );
  return {
    buffer,
    mimeType: outMime,
    timedLyrics,
    designText,
    durationSecs,
    bpm: parseBpm(designText),
    model: useModel,
  };
}
