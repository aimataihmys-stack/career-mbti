import { sendOk, sendError } from "./_lib/http.js";
import {
  MBTI_CODE_RE,
  CODE_MESSAGES,
  sendFailure,
  guardMethodAndOrigin,
  guardRateLimit,
  guardAiSetup,
  readGuardedBody,
} from "./_lib/handler.js";
import { searchJobs, getJobDetail, getMajorsForField, nameTierOf, matchGroundingJob } from "./_lib/careernet.js";
import { generateJson } from "./_lib/gemini.js";
import { textModelFor } from "./_lib/model-policy.js";
import {
  exploreSchema, buildExplorePrompt, suggestJobsSchema, buildSuggestPrompt, sanitizeRoadmapSubjects,
} from "./_lib/prompts.js";

const MESSAGES = {
  CAREERNET_UNAVAILABLE: CODE_MESSAGES.CAREERNET_UNAVAILABLE,
  AI_UNAVAILABLE: "AI 진로 탐색에 실패했어요. 잠시 후 다시 시도해 주세요.",
  RATE_LIMITED: CODE_MESSAGES.RATE_LIMITED,
};

const EXPLORE_MODEL = textModelFor('GEMINI_EXPLORE_MODEL');
const EXPLORE_DEADLINE_MS = 30000;

// 관심 분야 문자열 1개의 길이 상한(개수 8개 상한과 짝). coach.js와 같은 값·같은 근거.
const MAX_FIELD_LEN = 40;

export const EXPLORE_GEN_OPTIONS = Object.freeze({
  model: EXPLORE_MODEL,
  thinkingLevel: process.env.GEMINI_THINKING_LEVEL_EXPLORE || "medium",
  deadlineMs: EXPLORE_DEADLINE_MS,
  hedgeDelayMs: 0, // One text model: do not spend a second parallel request in the same pool.
  fallbackModel: EXPLORE_MODEL,
  fallbackThinkingLevel: "low",
});

export const SUGGEST_GEN_OPTIONS = Object.freeze({
  model: textModelFor('GEMINI_SUGGEST_MODEL'),
  thinkingLevel: "low",
  deadlineMs: 15000,
  fallbackModel: "off",
});
const SUGGEST_VERIFY_MAX_TIER = 1;
const SUGGEST_MAX = 5;
const SUGGEST_Q_MAX = 40;

/**
 * Gemini 제안 이름들을 커리어넷에서 재검증해 {seq,name,reason} 목록으로 — 순수 조립(generate/search 주입 가능, 테스트 대상).
 * 모델이 낸 이름은 그대로 노출하지 않는다: searchJobs(이름) 결과 중 이름 티어 ≤1인 항목만 채택(환각 차단).
 */
export async function suggestJobsViaGemini(q, { generate = generateJson, search = searchJobs } = {}) {
  const query = String(q == null ? "" : q).trim().slice(0, SUGGEST_Q_MAX);
  if (query.length < 2) return [];
  let names = [];
  try {
    const out = await generate(buildSuggestPrompt(query), suggestJobsSchema, SUGGEST_GEN_OPTIONS);
    names = Array.isArray(out && out.names) ? out.names : [];
  } catch (e) {
    console.error("[explore:suggest] generate failed");
    return [];
  }
  const terms = [];
  const seenTerm = new Set();
  for (const n of names) {
    const t = String(n == null ? "" : n).replace(/\s+/g, "").replace(/[^\w가-힣()·]/g, "").slice(0, 30);
    if (t.length < 2 || seenTerm.has(t)) continue;
    seenTerm.add(t);
    terms.push(t);
    if (terms.length >= 6) break;
  }
  const results = await Promise.all(
    terms.map((t) => Promise.resolve().then(() => search(t)).catch(() => null))
  );
  const out = [];
  const seen = new Set();
  for (let i = 0; i < terms.length && out.length < SUGGEST_MAX; i += 1) {
    const hits = Array.isArray(results[i]) ? results[i] : [];
    const hit = hits.find((h) => h && h.name && nameTierOf(h, terms[i]) <= SUGGEST_VERIFY_MAX_TIER);
    if (!hit) continue;
    const key = String(hit.name).replace(/\s+/g, "");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ seq: hit.seq ?? null, name: String(hit.name).trim(), reason: "AI 제안(커리어넷 확인)" });
  }
  return out;
}

export default async function handler(req, res) {
  if (!guardMethodAndOrigin(req, res) || !guardAiSetup(res)) return;
  if (
    !guardRateLimit(req, res, {
      keyPrefix: "explore",
      limit: 60,
      message: "잠깐만요! 요청이 너무 빨라요. 잠시 후 다시 시도해 주세요.",
    })
  ) {
    return;
  }
  const body = await readGuardedBody(req, res, 64 * 1024, "요청이 너무 커요.");
  if (body === undefined) return;

  // 서브모드 분기(기본 경로 검증·grounding·EXPLORE_GEN_OPTIONS 앞): {mode:'suggest', q}
  if (body && body.mode === "suggest") {
    if (
      !guardRateLimit(req, res, {
        keyPrefix: "suggest",
        limit: 30,
        message: "잠깐만요! 요청이 너무 빨라요. 잠시 후 다시 시도해 주세요.",
      })
    ) {
      return;
    }
    const q = typeof body.q === "string" ? body.q.trim().slice(0, SUGGEST_Q_MAX) : "";
    if (q.length < 2) return sendOk(res, { suggestions: [] });
    let suggestions = [];
    try {
      suggestions = await suggestJobsViaGemini(q);
    } catch {
      suggestions = [];
    }
    return sendOk(res, { suggestions });
  }

  const { code, fields, jobName, question, qa } = body || {};

  // 학생이 코치와 나눈 누적 문답 — 로드맵을 학생의 실제 궁금증에 맞춰 풍성하게 만드는 재료.
  // 클라이언트를 믿지 않고 서버에서 다시 자른다: 최근 10개 · 질문 150자 · 답 200자(프롬프트 증폭 차단).
  // \s+ 접기: 개행을 살려두면 번호 매긴 <student_conversation> 안에 가짜 '코치의 답' 행을
  // 위조해 끼울 수 있다(태그 탈출은 neutralizeAngles가 막지만 행 위조는 별개).
  const oneLine = (v, cap) =>
    typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, cap) : "";
  const cleanQa = Array.isArray(qa)
    ? qa
        .slice(-10)
        .map((x) => ({ q: oneLine(x && x.q, 150), a: oneLine(x && x.a, 200) }))
        .filter((x) => x.q)
    : [];

  if (typeof code !== "string" || !MBTI_CODE_RE.test(code)) {
    return sendError(res, 400, "BAD_REQUEST", "진로 성향 코드가 올바르지 않아요. 검사를 먼저 완료해 주세요.");
  }
  if (!Array.isArray(fields) || fields.length === 0) {
    return sendError(res, 400, "BAD_REQUEST", "관심 분야 정보가 필요해요.");
  }

  // 커리어넷 grounding (실패해도 빈 데이터로 진행)
  const careernetData = { job: null, majorsByField: {} };
  if (jobName && typeof jobName === "string") {
    try {
      const hits = await searchJobs(jobName);
      const top = matchGroundingJob(hits, jobName);
      if (top && top.seq != null) {
        careernetData.job = await getJobDetail(top.seq);
      }
    } catch {
      /* grounding 실패 무시 */
    }
  }
  const cleanFields = fields
    .filter((f) => typeof f === "string")
    .map((f) => f.slice(0, MAX_FIELD_LEN))
    .slice(0, 8);
  for (const f of cleanFields) {
    try {
      const majors = await getMajorsForField(f);
      if (majors) careernetData.majorsByField[f] = majors;
    } catch {
      /* 분야별 학과 grounding 실패 무시 */
    }
  }

  // Gemini 텍스트 생성
  let result;
  try {
    result = await generateJson(
      buildExplorePrompt({ code, fields: cleanFields, jobName, question, qa: cleanQa, careernetData }),
      exploreSchema,
      EXPLORE_GEN_OPTIONS
    );
  } catch (e) {
    return sendFailure(res, e, MESSAGES, "explore");
  }

  // 생성 경계에서 자르기(sanitizeAttire와 같은 패턴): 2022 개정 교육과정에 없는 고교 과목명이
  // 로드맵 활동에 섞여 나오는 사고를 여기서 끊는다 — 이 응답은 학생이 PDF로 인쇄해 가져간다.
  if (result && Array.isArray(result.highSchoolRoadmap)) {
    result.highSchoolRoadmap = sanitizeRoadmapSubjects(result.highSchoolRoadmap);
  }

  // 쿼터 폐지 — 프런트 호환을 위해 remainingToday는 9999 고정.
  return sendOk(res, { ...result, remainingToday: 9999 });
}
