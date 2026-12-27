import { GoogleGenAI } from "@google/genai";
import { parseServiceAccount } from "./handler.js";
import { TEXT_MODEL, imageModelFor } from "./model-policy.js";

export const DEFAULT_TEXT_MODEL = TEXT_MODEL;
export const DEFAULT_PRO_TEXT_MODEL = TEXT_MODEL;

let _legacyTextModelWarned = false;
function warnLegacyTextModelOnce() {
  if (_legacyTextModelWarned) return;
  _legacyTextModelWarned = true;
  if (String(process.env.GEMINI_TEXT_MODEL ?? "").trim() === "") return;
  console.warn(
    "[gemini] GEMINI_TEXT_MODEL is legacy and IGNORED — explore/coach/sceneBrief/song use per-endpoint models. Remove it from the environment."
  );
}

export const DEFAULT_THINKING_LEVEL = "low";
// 미부착을 뜻하는 내부 토큰. env/옵션에 'off'/'none'을 **명시**했을 때만 여기로 온다.
export const THINKING_OFF = "off";

export function resolveThinkingLevel(override) {
  const hasOverride =
    override !== undefined && override !== null && String(override).trim() !== "";
  const raw = hasOverride ? override : process.env.GEMINI_THINKING_LEVEL;
  const v = String(raw ?? "").trim().toLowerCase();
  if (!v) return DEFAULT_THINKING_LEVEL; // 빈값 = 성능 붕괴 방지용 low 폴백
  if (v === "off" || v === "none") return THINKING_OFF;
  return v;
}

export const DEFAULT_DEADLINE_MS = 20000;
export const DEFAULT_FALLBACK_DEADLINE_MS = 25000;
export const DEFAULT_IMAGE_DEADLINE_MS = 140000;
export const DEFAULT_CARD_IMAGE_DEADLINE_MS = 40000;

export const TEXT_RETRY_AFTER_SEC = 60;
export const IMAGE_RETRY_AFTER_SEC = 60;

const DEADLINE_MARK = Symbol("gemini.deadlineExceeded");

class DeadlineExceededError extends Error {
  constructor(model, deadlineMs) {
    super(`deadline ${deadlineMs}ms exceeded for ${model}`);
    this.name = "DeadlineExceededError";
    this[DEADLINE_MARK] = true;
  }
}
const isDeadlineExceeded = (e) => !!(e && e[DEADLINE_MARK]);

/** env는 모듈 로드 시점이 아니라 호출 시점에 읽는다(테스트·런타임 재설정 모두에서 예측 가능). */
function envNumber(key, fallback) {
  const raw = process.env[key];
  if (raw === undefined || raw === null || String(raw).trim() === "") return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback; // 오타 등 → 안전한 기본값
  return n > 0 ? n : 0; // 0 → 비활성(비상 스위치)
}

export function resolveDeadlineMs(override) {
  const envRaw = process.env.GEMINI_DEADLINE_MS;
  if (envRaw !== undefined && envRaw !== null && String(envRaw).trim() !== "") {
    const envN = Number(envRaw);
    // 오타 등 파싱 불가 값은 스위치로 인정하지 않고 아래 호출부/기본값 경로로 흘린다.
    if (Number.isFinite(envN)) return envN > 0 ? envN : 0;
  }
  if (override !== undefined && override !== null && override !== "") {
    const n = Number(override);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }
  return DEFAULT_DEADLINE_MS;
}

/** 폴백 모델 시도의 벽시계 예산(ms). 1차 예산이 꺼져 있으면 폴백도 예산 없이 간다. */
export function resolveFallbackDeadlineMs(primaryBudgetMs) {
  if (!Number.isFinite(primaryBudgetMs) || primaryBudgetMs <= 0) return 0;
  return envNumber("GEMINI_FALLBACK_DEADLINE_MS", DEFAULT_FALLBACK_DEADLINE_MS);
}

/** 포스터 이미지 데드라인(ms). */
export function resolveImageDeadlineMs(override) {
  if (override !== undefined && override !== null && override !== "") {
    const n = Number(override);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }
  return envNumber("GEMINI_IMAGE_DEADLINE_MS", DEFAULT_IMAGE_DEADLINE_MS);
}

/** 보너스 포토카드 이미지 데드라인(ms) — 포스터와 다른 모델·다른 풀이라 예산도 분리. */
export function resolveCardImageDeadlineMs(override) {
  if (override !== undefined && override !== null && override !== "") {
    const n = Number(override);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }
  return envNumber("GEMINI_CARD_IMAGE_DEADLINE_MS", DEFAULT_CARD_IMAGE_DEADLINE_MS);
}

const OFF_RE = /^(off|none|false|0)$/i;

export function crossPoolModel(primaryModel) {
  // Legacy function name retained for callers. Unified text policy uses one pool.
  return DEFAULT_TEXT_MODEL;
}

export function resolveFallback(primaryModel, primaryThinking, opts = {}) {
  const envRaw = String(process.env.GEMINI_TEXT_MODEL_FALLBACK ?? "").trim();
  if (OFF_RE.test(envRaw)) return null;

  const optRaw =
    opts.fallbackModel === undefined || opts.fallbackModel === null
      ? ""
      : String(opts.fallbackModel).trim();
  if (OFF_RE.test(optRaw)) return null;

  const model = optRaw || envRaw || crossPoolModel(primaryModel);
  const thinkingLevel =
    opts.fallbackThinkingLevel === undefined || opts.fallbackThinkingLevel === null
      ? primaryThinking
      : resolveThinkingLevel(opts.fallbackThinkingLevel);

  if (model === primaryModel && thinkingLevel === primaryThinking) return null;
  return { model, thinkingLevel };
}

export const DEFAULT_HEDGE_DELAY_MS = 1500;

const HEDGE_429_STREAK_LIMIT = 3;
const HEDGE_SUPPRESS_MS = 30000;

let _hedge429Streak = 0;
let _hedgeSuppressedUntil = 0;

/** 테스트 전용: 모듈 스코프 브레이커 상태 초기화(프로덕션 호출 금지). */
export function __resetHedgeState() {
  _hedge429Streak = 0;
  _hedgeSuppressedUntil = 0;
}

const hedgeSuppressed = () => Date.now() < _hedgeSuppressedUntil;

/**
 * 헤지 팔의 **정보가 있는** 결과만 카운터에 기록한다.
 * - 429 → 폴백 풀 포화 신호(연속 카운트 +1).
 * - 성공 → 풀이 건강하다는 신호(카운터·억제 클리어).
 * - abort(진 헤지)·데드라인 → admission에 대한 정보가 없다(무기록).
 */
function noteHedgeOutcome(was429) {
  if (!was429) {
    _hedge429Streak = 0;
    _hedgeSuppressedUntil = 0;
    return;
  }
  _hedge429Streak += 1;
  if (_hedge429Streak >= HEDGE_429_STREAK_LIMIT) {
    _hedgeSuppressedUntil = Date.now() + HEDGE_SUPPRESS_MS;
    _hedge429Streak = 0;
    // 드물게(최대 30초에 1회) 남는 라인 — 헤지가 꺼진 이유를 로그에서 찾을 수 있어야 한다.
    console.warn(
      `[gemini] hedge suppressed for ${HEDGE_SUPPRESS_MS}ms — hedge arm hit 429 ${HEDGE_429_STREAK_LIMIT}x (falling back to sequential)`
    );
  }
}

const hedgeGloballyEnabled = () => !OFF_RE.test(String(process.env.GEMINI_HEDGE ?? "").trim());

export function resolveHedgeDelayMs(override) {
  const optIn = Number(override);
  if (!Number.isFinite(optIn) || optIn <= 0) return null; // 미지정·0·음수 = 헤지 없음
  if (!hedgeGloballyEnabled()) return null;
  const envRaw = process.env.GEMINI_HEDGE_DELAY_MS;
  if (envRaw !== undefined && envRaw !== null && String(envRaw).trim() !== "") {
    const n = Number(envRaw);
    if (Number.isFinite(n) && n >= 0) return n;
  }
  return optIn;
}

// 런타임 중 "이 모델은 thinking 미지원"으로 판명된 모델 캐시(람다 인스턴스 수명).
const _noThinkingModels = new Set();

/**
 * 모델 ID 접두로 계열을 판별해 thinkingConfig를 만든다(env로 2.5 계열을 다시 주입해도 안전).
 * 부착하지 않아야 하면 null.
 */
function thinkingConfigFor(model, level) {
  if (!/^gemini-3/.test(String(model || ""))) return null;
  if (!level || level === THINKING_OFF) return null;
  if (_noThinkingModels.has(model)) return null;
  return { thinkingLevel: level };
}

// Vertex Express 키 429(RESOURCE_EXHAUSTED) 판정.
const is429 = (e) =>
  !isDeadlineExceeded(e) &&
  ((e && e.status === 429) || /\b429\b|RESOURCE_EXHAUSTED/.test(String((e && e.message) || e)));

const isModelMissing = (e) => {
  if (isDeadlineExceeded(e) || is429(e)) return false;
  const msg = String((e && e.message) || e);
  if (e && e.status === 404) return true;
  return /NOT_FOUND|is not found|was not found|Invalid Endpoint|Publisher Model/i.test(msg);
};

// thinking 미지원 모델이 뱉는 400. thinkingConfig를 실제로 붙였을 때만 판정하므로,
// 다른 이유의 400을 잘못 잡아도 영향은 "thinking 없이 1회 더 호출한 뒤 원래 에러가 그대로
// 올라감"으로 한정된다.
// ※ 데드라인 초과와 429는 어떤 재시도 층에도 걸리지 않아야 하므로 맨 앞에서 배제한다.
const isThinkingUnsupported = (e) => {
  if (isDeadlineExceeded(e) || is429(e)) return false;
  // 모델 자체가 없어서 난 400/404를 thinking 문제로 오인하면 "thinking 빼고 1회 더" 호출이
  // 통째로 낭비된다(그 모델은 어차피 없다). 모델 부재 신호가 먼저다.
  if (isModelMissing(e)) return false;
  const msg = String((e && e.message) || e);
  return (e && e.status === 400) || /thinking[_ ]?level|INVALID_ARGUMENT|\b400\b/i.test(msg);
};

// 캐시(이후 요청에서 아예 미부착)는 thinking 때문임이 메시지로 확실할 때만 latch 한다.
const mentionsThinking = (e) => /thinking[_ ]?level/i.test(String((e && e.message) || e));

let _client = null;

/** Vertex SA 우선, 미설정일 때만 GEMINI_API_KEY 폴백. */
export function getClient() {
  if (_client) return _client;
  warnLegacyTextModelOnce();
  const saProject = String(process.env.GOOGLE_VERTEX_PROJECT || "").trim();
  const saCredentials = parseServiceAccount(process.env.GOOGLE_VERTEX_SA_KEY);
  // 한쪽만 설정됐거나 잘못된 SA JSON이라면 다른 과금 계정의 Developer API로
  // 침묵 폴백하지 않는다(클라이언트 /api/config와 같은 기준).
  const vertexRequested = Boolean(saProject || String(process.env.GOOGLE_VERTEX_SA_KEY || '').trim());
  if (vertexRequested && (!saProject || !saCredentials)) {
    throw {
      status: 503,
      code: "AI_UNAVAILABLE",
      message: "Vertex AI 연결 설정을 확인하고 있어요. 관리자에게 알려 주세요.",
    };
  }
  if (saProject && saCredentials) {
    const location =
      (process.env.GOOGLE_VERTEX_LOCATION || "global").trim() || "global";
    _client = new GoogleGenAI({
      vertexai: true,
      project: saProject,
      location,
      googleAuthOptions: { credentials: saCredentials },
    });
    return _client;
  }
  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw {
      status: 502,
      code: "AI_UNAVAILABLE",
      message: "AI 기능이 아직 준비되지 않았어요. 잠시 후 다시 시도해 주세요.",
    };
  }
  _client = apiKey.startsWith("AQ.")
    ? new GoogleGenAI({ vertexai: true, apiKey })
    : new GoogleGenAI({ apiKey });
  return _client;
}

function rateLimited(retryAfter) {
  return {
    status: 429,
    code: "RATE_LIMITED",
    message: "지금 이용자가 많아요. 1분 후 다시 시도해 주세요!",
    retryAfter,
  };
}

async function withThinkingFallback(run, model, level) {
  const thinking = thinkingConfigFor(model, level);
  if (!thinking) return run(null);
  try {
    return await run(thinking);
  } catch (e) {
    if (!isThinkingUnsupported(e)) throw e;
    if (mentionsThinking(e)) _noThinkingModels.add(model); // 이후 요청은 처음부터 미부착
    return run(null);
  }
}

/**
 * run(signal)을 벽시계 예산 안에서 수행한다. 예산 초과 시
 *  1) AbortController.abort()로 in-flight fetch를 실제로 취소하고,
 *  2) Promise.race로 즉시 DeadlineExceededError를 던진다.
 * race를 병행하는 이유: SDK가 abort를 늦게 전파하더라도 예산은 반드시 지켜야 하기 때문.
 * deadlineMs가 0 이하/비유한이면 예산 없이 그대로 실행한다(signal=undefined).
 */
function startWithDeadline(run, deadlineMs, model) {
  if (!Number.isFinite(deadlineMs) || deadlineMs <= 0) {
    let promise;
    try {
      promise = Promise.resolve(run(undefined));
    } catch (e) {
      promise = Promise.reject(e);
    }
    return { promise, abort: () => {} };
  }
  const controller = new AbortController();
  let timer = null;
  const expiry = new Promise((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new DeadlineExceededError(model, deadlineMs));
    }, deadlineMs);
  });
  let started;
  try {
    started = run(controller.signal);
  } catch (e) {
    started = Promise.reject(e);
  }
  // 타이머는 반드시 finally에서 회수한다. 1차가 먼저 끝났는데 타이머가 살아 있으면
  //   응답을 이미 내려보낸 뒤 abort가 발화하거나(무해하지만 로그 오염) 람다가 늦게 잠든다.
  const promise = Promise.race([started, expiry]).finally(() => {
    if (timer) clearTimeout(timer);
    timer = null;
  });
  return { promise, abort: () => controller.abort() };
}

async function runWithDeadline(run, deadlineMs, model) {
  return startWithDeadline(run, deadlineMs, model).promise;
}

/**
 * 실패 원인이 "다른 모델 풀로 재발행할 가치가 있는" 종류인가.
 * 데드라인 초과 · 429 · 1차 모델 부재(preview 은퇴) 세 가지뿐이다(순차 경로와 동일 기준).
 */
const isRefireable = (e) => isDeadlineExceeded(e) || is429(e) || isModelMissing(e);

function finalErrorFor(err) {
  if (is429(err)) return rateLimited(TEXT_RETRY_AFTER_SEC);
  if (isDeadlineExceeded(err)) {
    return {
      status: 502,
      code: "AI_UNAVAILABLE",
      message: "AI 응답이 너무 늦어지고 있어요. 잠시 후 다시 시도해 주세요.",
    };
  }
  if (err && err.status && err.code) return err; // 우리 계약 객체(파싱 실패 502 등)는 그대로
  return null;
}

export async function generateJson(
  prompt,
  schema,
  {
    model,
    thinkingLevel,
    deadlineMs,
    fallbackModel,
    fallbackThinkingLevel,
    hedgeDelayMs,
    hedgeLabel,
  } = {}
) {
  const ai = getClient();
  const primaryModel = model || DEFAULT_TEXT_MODEL;
  const primaryThinking = resolveThinkingLevel(thinkingLevel);
  const budgetMs = resolveDeadlineMs(deadlineMs);
  const fallback =
    budgetMs > 0
      ? resolveFallback(primaryModel, primaryThinking, {
          fallbackModel,
          fallbackThinkingLevel,
        })
      : null;
  const baseConfig = {
    responseMimeType: "application/json",
    responseSchema: schema,
  };

  // 한 모델에 대해 "파싱된 JSON까지" 얻는 시도. signal은 데드라인 취소용(없을 수 있음).
  const attempt = async (useModel, useThinking, signal) => {
    const callOnce = async (thinking) => {
      // thinking 400 폴백 재호출 직전에 데드라인이 지났을 수 있다. 이미 abort된 signal로 SDK를
      // 부르면 abort 리스너가 다시 발화하지 않아 요청이 취소되지 않고 새로 나간다 → 여기서 차단.
      if (signal && signal.aborted) throw new DeadlineExceededError(useModel, budgetMs);
      const response = await ai.models.generateContent({
        model: useModel,
        contents: prompt,
        config: {
          ...baseConfig,
          ...(thinking ? { thinkingConfig: thinking } : null),
          ...(signal ? { abortSignal: signal } : null),
        },
      });
      return response;
    };

    const response = await withThinkingFallback(callOnce, useModel, useThinking);
    try {
      return JSON.parse(response.text);
    } catch {
      const finishReason = response?.candidates?.[0]?.finishReason || "unknown";
      console.error(`[gemini] JSON parse failed model=${useModel} finishReason=${finishReason}`);
      throw {
        status: 502,
        code: "AI_UNAVAILABLE",
        message: "AI 응답을 이해하지 못했어요. 잠시 후 다시 시도해 주세요.",
      };
    }
  };

  const startedAt = Date.now();

  const hedgeDelay = resolveHedgeDelayMs(hedgeDelayMs);
  const hedgeFallbackBudgetMs = resolveFallbackDeadlineMs(budgetMs);
  if (
    hedgeDelay !== null &&
    fallback &&
    fallback.model !== primaryModel &&
    budgetMs > 0 &&
    hedgeFallbackBudgetMs > 0 &&
    !hedgeSuppressed()
  ) {
    const fallbackBudgetMs = hedgeFallbackBudgetMs;
    // 팔은 **절대 reject하지 않는 Promise**로 정규화한다. 패자를 abort한 뒤 아무도 그 팔을
    // await하지 않으면 Node가 unhandledRejection을 띄워 로그를 오염시키고 인스턴스를 죽인다.
    const armFor = (useModel, useThinking, armBudget) => {
      const { promise, abort } = startWithDeadline(
        (signal) => attempt(useModel, useThinking, signal),
        armBudget,
        useModel
      );
      return {
        abort,
        promise: promise.then(
          (value) => ({ ok: true, value }),
          (error) => ({ ok: false, error })
        ),
      };
    };

    const primaryArm = armFor(primaryModel, primaryThinking, budgetMs);
    const primaryTagged = primaryArm.promise.then((r) => ({ tag: "primary", ...r }));
    let fireTimer = null;
    try {
      // 발사 시점 = min(hedgeDelay 경과, 1차 종국). 1차가 먼저 성공하면 헤지는 나가지 않는다.
      const fireGate = new Promise((resolve) => {
        fireTimer = setTimeout(() => resolve("delay"), hedgeDelay);
      });
      const first = await Promise.race([primaryTagged, fireGate]);

      let primaryOut = null;
      let firedReason = "delay";
      if (first !== "delay") {
        primaryOut = first;
        if (primaryOut.ok) return primaryOut.value; // 헤지 미발사 = 오늘과 완전히 동일(신규 로그 0건)
        if (!isRefireable(primaryOut.error)) {
          // 재발행해도 회복되지 않는 실패는 순차 경로와 똑같이 즉시 끝낸다.
          if (primaryOut.error && primaryOut.error.status && primaryOut.error.code) {
            throw primaryOut.error;
          }
          console.error(
            `[gemini] primary failed model=${primaryModel} status=${primaryOut.error && primaryOut.error.status}`
          );
          throw {
            status: 502,
            code: "AI_UNAVAILABLE",
            message: "AI 기능이 잠시 불안정해요. 잠시 후 다시 시도해 주세요.",
          };
        }
        firedReason = "primary-fail";
        if (isModelMissing(primaryOut.error)) {
          console.error(
            `[gemini] primary model may be retired model=${primaryModel} status=${primaryOut.error && primaryOut.error.status} — falling back to ${fallback.model}`
          );
        }
      }

      const firedAtMs = Date.now() - startedAt;
      const hedgeArm = armFor(fallback.model, fallback.thinkingLevel, fallbackBudgetMs);
      // 브레이커 기록은 레이스 승패와 무관하게 팔 자체의 결과로 한다(패자여도 429는 429다).
      hedgeArm.promise.then((r) => {
        if (r.ok) noteHedgeOutcome(false);
        else if (is429(r.error)) noteHedgeOutcome(true);
      });
      const hedgeTagged = hedgeArm.promise.then((r) => ({ tag: "hedge", ...r }));

      let hedgeOut = null;
      let winner = null;
      // 먼저 '유효'(attempt가 JSON.parse까지 끝낸)한 쪽이 이긴다. 진 쪽은 계속 기다리지 않는다.
      while (!winner) {
        const racers = [];
        if (!primaryOut) racers.push(primaryTagged);
        if (!hedgeOut) racers.push(hedgeTagged);
        if (racers.length === 0) break;
        const settled = await Promise.race(racers);
        if (settled.tag === "primary") primaryOut = settled;
        else hedgeOut = settled;
        if (settled.ok) winner = settled.tag;
      }

      // loser= 값은 로그만 보고 원인이 갈리도록 실패 종류를 그대로 노출한다.
      // model-missing을 'error'로 뭉뚱그리면 preview 모델 은퇴(404)가 파싱 실패·업스트림 5xx와
      //   구분되지 않는다 — 위의 은퇴 경보와 짝을 이루는 필드다.
      const loserOf = (out) =>
        !out
          ? "aborted"
          : out.ok
            ? "won"
            : is429(out.error)
              ? "429"
              : isDeadlineExceeded(out.error)
                ? "deadline"
                : isModelMissing(out.error)
                  ? "model-missing"
                  : "error";
      const logLine = (winnerTag, loserState) =>
        console.warn(
          `[gemini] hedge path=${hedgeLabel || "text"} primary=${primaryModel}/${primaryThinking} ` +
            `hedge=${fallback.model}/${fallback.thinkingLevel} fired=${firedReason} firedAtMs=${firedAtMs} ` +
            `winner=${winnerTag} winnerMs=${Date.now() - startedAt} loser=${loserState} ` +
            `suppressed=${hedgeSuppressed() ? 1 : 0}`
        );

      if (winner === "primary") {
        if (!hedgeOut) hedgeArm.abort();
        logLine("primary", loserOf(hedgeOut));
        return primaryOut.value;
      }
      if (winner === "hedge") {
        if (!primaryOut) primaryArm.abort();
        logLine("hedge", loserOf(primaryOut));
        return hedgeOut.value;
      }

      // 두 팔 모두 실패 — **1차의 분류가 우선**(1차가 분류 불가일 때만 헤지 분류를 쓴다).
      logLine("none", loserOf(hedgeOut));
      throw (
        finalErrorFor(primaryOut && primaryOut.error) ||
        finalErrorFor(hedgeOut && hedgeOut.error) || {
          status: 502,
          code: "AI_UNAVAILABLE",
          message: "AI 기능이 잠시 불안정해요. 잠시 후 다시 시도해 주세요.",
        }
      );
    } finally {
      if (fireTimer) clearTimeout(fireTimer);
    }
  }

  let primaryFailure = null;
  try {
    return await runWithDeadline(
      (signal) => attempt(primaryModel, primaryThinking, signal),
      budgetMs,
      primaryModel
    );
  } catch (e) {
    // 폴백 대상: 데드라인 초과 · 429 · 1차 모델 부재(preview 은퇴).
    if (!isDeadlineExceeded(e) && !is429(e) && !isModelMissing(e)) {
      // 우리 계약 객체({status, code})는 그대로, 그 외 업스트림 원시 에러는 502로 정규화한다.
      // 폴백 경로는 이미 그렇게 하고 있었는데 1차 경로만 원시 status를 흘려, SDK의 400/404가
      // 그대로 학생 응답 상태가 됐다(explore.js의 `(e&&e.status)||502`).
      if (e && e.status && e.code) throw e;
      console.error(`[gemini] primary failed model=${primaryModel} status=${e && e.status}`);
      throw {
        status: 502,
        code: "AI_UNAVAILABLE",
        message: "AI 기능이 잠시 불안정해요. 잠시 후 다시 시도해 주세요.",
      };
    }
    primaryFailure = e;
  }

  const elapsedMs = Date.now() - startedAt;
  const reason = isDeadlineExceeded(primaryFailure)
    ? `deadline ${budgetMs}ms`
    : is429(primaryFailure)
      ? "429"
      : `model-missing(status=${primaryFailure && primaryFailure.status})`;

  // Retrying the same model on 429 or 404 is not an independent fallback pool.
  // Only a timed-out high/medium attempt may retry sequentially at low thinking.
  if (!fallback || (fallback.model === primaryModel && !isDeadlineExceeded(primaryFailure))) {
    // 관측성: 모델명·경과시간만 남긴다(프롬프트·키 금지).
    console.warn(
      `[gemini] ${reason} model=${primaryModel} elapsed=${elapsedMs}ms fallback=disabled`
    );
    if (isModelMissing(primaryFailure)) {
      console.error(
        `[gemini] primary model may be retired model=${primaryModel} — set GEMINI_*_MODEL to a live model`
      );
    }
    if (is429(primaryFailure)) throw rateLimited(TEXT_RETRY_AFTER_SEC);
    throw {
      status: 502,
      code: "AI_UNAVAILABLE",
      message: "AI 응답이 너무 늦어지고 있어요. 잠시 후 다시 시도해 주세요.",
    };
  }

  console.warn(
    `[gemini] ${reason} model=${primaryModel} elapsed=${elapsedMs}ms → refiring on ${fallback.model} (thinking=${fallback.thinkingLevel})`
  );
  if (isModelMissing(primaryFailure)) {
    // 은퇴 의심은 폴백이 성공해도 반드시 남긴다 — 로그에 안 남으면 아무도 모른 채
    // 전 요청이 폴백 모델로만 도는 상태가 굳어진다.
    console.error(
      `[gemini] primary model may be retired model=${primaryModel} status=${primaryFailure && primaryFailure.status} — falling back to ${fallback.model}`
    );
  }
  const fallbackBudgetMs = resolveFallbackDeadlineMs(budgetMs);
  try {
    return await runWithDeadline(
      (signal) => attempt(fallback.model, fallback.thinkingLevel, signal),
      fallbackBudgetMs,
      fallback.model
    );
  } catch (e2) {
    if (is429(e2)) {
      console.warn(`[gemini] fallback also 429 model=${fallback.model}`);
      throw rateLimited(TEXT_RETRY_AFTER_SEC);
    }
    if (isDeadlineExceeded(e2)) {
      console.warn(`[gemini] fallback deadline ${fallbackBudgetMs}ms exceeded model=${fallback.model}`);
      throw {
        status: 502,
        code: "AI_UNAVAILABLE",
        message: "AI 응답이 너무 늦어지고 있어요. 잠시 후 다시 시도해 주세요.",
      };
    }
    // 폴백 모델명이 잘못 설정되면 SDK의 원시 status(404 등)가 그대로 HTTP 응답 상태가 되어
    // 프런트가 "리소스 없음"으로 오해한다. 업스트림 상태는 우리 계약 외에는 502로 정규화.
    if (e2 && e2.status === 502 && e2.code) throw e2;
    console.error(`[gemini] fallback failed model=${fallback.model} status=${e2 && e2.status}`);
    throw {
      status: 502,
      code: "AI_UNAVAILABLE",
      message: "AI 기능이 잠시 불안정해요. 잠시 후 다시 시도해 주세요.",
    };
  }
}

// Thinking-enabled image models can return draft images before the final image.
// Never expose an internal thought image as the student's finished poster.
export function finalImagePart(parts) {
  const images = (Array.isArray(parts) ? parts : []).filter(p =>
    !p?.thought && p?.inlineData?.data &&
    (!p.inlineData.mimeType || /^image\//i.test(p.inlineData.mimeType))
  );
  return images.length ? images[images.length - 1].inlineData : null;
}

export async function generateImage(
  parts,
  { aspectRatio = "3:4", imageSize = "2K", model, deadlineMs } = {}
) {
  const ai = getClient();
  const useModel = model || imageModelFor('GEMINI_IMAGE_MODEL');
  const budgetMs = resolveImageDeadlineMs(deadlineMs);
  const config = {
    responseModalities: ["TEXT", "IMAGE"],
    imageConfig: { aspectRatio, imageSize },
  };

  const run = async (signal) => {
    const response = await ai.models.generateContent({
      model: useModel,
      contents: [{ role: "user", parts }],
      config: signal ? { ...config, abortSignal: signal } : config,
    });
    const candidateParts = response?.candidates?.[0]?.content?.parts || [];
    const inline = finalImagePart(candidateParts);
    return inline ? {
      buffer: Buffer.from(inline.data, "base64"),
      mimeType: inline.mimeType || "image/png",
    } : null;
  };

  let result;
  try {
    result = await runWithDeadline(run, budgetMs, useModel);
  } catch (e) {
    if (is429(e)) {
      console.warn(`[gemini] image 429 model=${useModel} — no retry`);
      throw rateLimited(IMAGE_RETRY_AFTER_SEC);
    }
    if (isDeadlineExceeded(e)) {
      console.warn(`[gemini] image deadline ${budgetMs}ms exceeded model=${useModel}`);
      throw {
        status: 502,
        code: "AI_UNAVAILABLE",
        message: "이미지 생성이 너무 오래 걸려요. 잠시 후 다시 시도해 주세요.",
      };
    }
    if (e && e.status && e.code) throw e;
    console.error(`[gemini] image failed model=${useModel} status=${e && e.status}`);
    throw {
      status: 502,
      code: "AI_UNAVAILABLE",
      message: "이미지 생성에 실패했어요. 잠시 후 다시 시도해 주세요.",
    };
  }

  if (!result) {
    console.error(`[gemini] image response had no inlineData part model=${useModel}`);
    throw {
      status: 502,
      code: "AI_UNAVAILABLE",
      message: "이미지 생성에 실패했어요. 잠시 후 다시 시도해 주세요.",
    };
  }
  return result;
}
