import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { sendOk, sendError, getQuery, requireMethod, checkOrigin } from "./_lib/http.js";
import { checkRateLimit, clientIp } from "./_lib/ratelimit.js";
import { withBudget } from "./_lib/handler.js";
import { searchJobs, nameTierOf } from "./_lib/careernet.js";

const MODULE_DIR = dirname(fileURLToPath(import.meta.url));
const SYNONYMS_PATH = join(MODULE_DIR, "..", "data", "job-synonyms.json");

export const NAME_HIT_MAX_TIER = 3;
/** 제안 후보 재검증 시 채택하는 최대 티어(이름 정확/접두만 — 환각·오매칭 차단) */
export const SUGGEST_VERIFY_MAX_TIER = 1;
const SUGGEST_MAX = 5;
const SUGGEST_MIN_TOKEN = 2;
/** 후보 총 상한(후보당 searchJobs 1회 → 커리어넷 호출 수를 묶는다). 사전 후보는 큐레이션된 정확 직업명(최대 5). */
export const SUGGEST_MAX_CANDIDATES = 6;
/** 어절 토큰 후보 상한 — 토큰은 사용자가 임의로 만들 수 있는 증폭 벡터('aa bb cc dd ee ff')라 사전 히트와 무관하게 2개까지만.
 *  무히트 1요청 최악 = 1차 검색(≤5페이지) + 토큰 2건(각 ≤5페이지) = 커리어넷 fetch ≤15회(사전 히트 시 후보 ≤6). */
export const SUGGEST_MAX_TOKEN_CANDIDATES = 2;
/** 제안 경로(후보 재검색) 전용 IP 버킷 — 초과 시 429가 아니라 suggestions=[]로 조용히 생략(jobs/matched는 정상 응답). */
export const SUGGEST_RATE = Object.freeze({ limit: 60, windowMs: 60_000 });
/** 제안 경로 벽시계 예산(ms). 1차 검색 최악 20초 + 이 예산 8초 = 28초 < maxDuration 30초. */
export const SUGGEST_BUDGET_MS = 8000;

function str(v) {
  return v === undefined || v === null ? "" : String(v).trim();
}

/** 사전 키·비교용 정규화: 공백·괄호·중점·마침표 제거 + 소문자 */
function normKey(v) {
  return str(v).replace(/[\s()·・.]/g, "").toLowerCase();
}

export function normalizeJobHits(hits) {
  const seen = new Set();
  const jobs = [];
  for (const j of Array.isArray(hits) ? hits : []) {
    const name = str(j && j.name);
    if (!name) continue;
    const key = name.replace(/\s+/g, "");
    if (seen.has(key)) continue;
    seen.add(key);
    jobs.push({ seq: (j && j.seq) ?? null, name });
    if (jobs.length >= 8) break;
  }
  return jobs;
}

/** hits 중 query에 대한 '이름 히트'(티어 0~3)가 하나라도 있는가 — 유사직업 제안 트리거의 반대 조건 */
export function hasNameHit(hits, query) {
  return (Array.isArray(hits) ? hits : []).some((h) => nameTierOf(h, query) <= NAME_HIT_MAX_TIER);
}

// 커리어넷 미가용/무결과여도 자동완성은 조용히 빈 목록(입력 자체는 막지 않음).
// search 파라미터는 테스트 주입용(기본은 실제 careernet.searchJobs). 반환은 jobs 배열(구 계약 유지).
export async function searchJobsSafe(query, search = searchJobs) {
  try {
    return normalizeJobHits(await search(query));
  } catch (e) {
    return [];
  }
}

// ---------- 유사 직업 제안(1차: 사전 + 토큰 재검색) ----------

let synonymsPromise = null;
/** data/job-synonyms.json → Map(정규화 키 → [후보 검색어]) (1회 로드, 없으면 빈 Map) */
export async function loadSynonyms(path = SYNONYMS_PATH) {
  if (path !== SYNONYMS_PATH) return readSynonyms(path);
  if (!synonymsPromise) synonymsPromise = readSynonyms(path);
  return synonymsPromise;
}
async function readSynonyms(path) {
  try {
    const raw = JSON.parse(await readFile(path, "utf8"));
    const entries = raw && typeof raw.entries === "object" ? raw.entries : {};
    const map = new Map();
    for (const [k, v] of Object.entries(entries)) {
      const key = normKey(k);
      if (!key || !Array.isArray(v)) continue;
      map.set(key, v.map((x) => str(x).replace(/\s+/g, "")).filter(Boolean));
    }
    return map;
  } catch {
    return new Map();
  }
}

export function suggestCandidates(query, synonyms) {
  const q = str(query);
  const qk = normKey(q);
  const out = [];
  const seen = new Set([qk]);
  const push = (c) => {
    const k = normKey(c);
    if (!k || seen.has(k) || out.length >= SUGGEST_MAX_CANDIDATES) return;
    seen.add(k);
    out.push(c);
  };
  const dict = synonyms instanceof Map ? synonyms : new Map();
  if (dict.has(qk)) for (const c of dict.get(qk)) push(c);
  if (!out.length && qk.length >= SUGGEST_MIN_TOKEN) {
    const keys = [...dict.keys()].filter((k) => k.length >= SUGGEST_MIN_TOKEN && k !== qk && qk.includes(k));
    keys.sort((a, b) => b.length - a.length);
    for (const k of keys) for (const c of dict.get(k)) push(c);
  }
  let tokens = 0;
  for (const tok of q.split(/[\s/,·・]+/)) {
    if (tokens >= SUGGEST_MAX_TOKEN_CANDIDATES) break;
    const t = tok.replace(/[()]/g, "");
    if (normKey(t).length < SUGGEST_MIN_TOKEN) continue;
    const before = out.length;
    push(t);
    if (out.length > before) tokens += 1;
  }
  return out;
}

export async function suggestJobs(query, search = searchJobs, synonyms) {
  const dict = synonyms instanceof Map ? synonyms : await loadSynonyms();
  const candidates = suggestCandidates(query, dict);
  const out = [];
  const seen = new Set();
  // 후보별 검색은 병렬(커리어넷 1회당 최대 5페이지 fetch·10s 타임아웃이라 순차면 꼬리가 길어진다)
  const results = await Promise.all(
    candidates.map((cand) => Promise.resolve().then(() => search(cand)).catch(() => null))
  );
  for (let ci = 0; ci < candidates.length; ci += 1) {
    if (out.length >= SUGGEST_MAX) break;
    const cand = candidates[ci];
    const hits = results[ci];
    if (!hits) continue;
    let took = 0;
    for (const h of Array.isArray(hits) ? hits : []) {
      if (took >= 2 || out.length >= SUGGEST_MAX) break;
      const name = str(h && h.name);
      if (!name || nameTierOf(h, cand) > SUGGEST_VERIFY_MAX_TIER) continue;
      const key = name.replace(/\s+/g, "");
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ seq: (h && h.seq) ?? null, name, reason: `'${cand}' 검색 결과` });
      took += 1;
    }
  }
  return out;
}

export async function searchWithSuggestions(
  query,
  search = searchJobs,
  synonyms,
  { canSuggest = () => true, suggestBudgetMs = SUGGEST_BUDGET_MS } = {},
) {
  let hits = [];
  try {
    hits = await search(query);
  } catch {
    hits = [];
  }
  const jobs = normalizeJobHits(hits);
  const matched = hasNameHit(hits, query);
  // 제안 경로에 벽시계 예산을 씌운다. 커리어넷이 '느림'(10초 타임아웃 직전)일 때 1차 검색
  //   ≤20초 + 후보 재검색 ≤20초 = 40초로 maxDuration 30초를 넘겨 함수가 통째로 죽는다
  //   (한국어 JSON 에러조차 못 내려간다). 제안은 부가 기능이라 빈 배열로 떨어져도 계약 유지.
  const suggestions =
    matched || canSuggest() === false
      ? []
      // 팩토리로 넘긴다 — 예산이 0/음수면 suggestJobs를 **호출하지 않고** 빈 배열이 된다.
      : (await withBudget(() => suggestJobs(query, search, synonyms), suggestBudgetMs)) || [];
  return { jobs, matched, suggestions };
}

export default async function handler(req, res) {
  if (!requireMethod(req, res, "GET")) return;
  if (!checkOrigin(req, res)) return;

  // IP당 분당 240회 — 학급 전체가 NAT 공유 IP 하나로 동시에 타이핑하는 상황을 흡수. 초과 시 429.
  if (checkRateLimit(`jobsearch:${clientIp(req)}`, { limit: 240, windowMs: 60_000 }) === false) {
    return sendError(res, 429, "QUOTA_EXCEEDED", "잠깐만요! 검색이 너무 빨라요. 잠시 후 다시 시도해 주세요.");
  }

  const { q } = getQuery(req);
  const query = str(q).slice(0, 40);
  if (query.length < 1) {
    return sendOk(res, { jobs: [] });
  }

  // 제안 경로는 요청 1건이 커리어넷 호출 여러 번으로 증폭되므로 별도의 좁은 버킷(60/min)으로 묶는다.
  // 버킷은 조회 뒤 matched=false일 때만 소비(지연 평가); 초과 시 429가 아니라 suggestions=[].
  const ip = clientIp(req);
  const canSuggest = () => checkRateLimit(`jobsuggest:${ip}`, SUGGEST_RATE) !== false;
  return sendOk(res, await searchWithSuggestions(query, searchJobs, undefined, { canSuggest }));
}
