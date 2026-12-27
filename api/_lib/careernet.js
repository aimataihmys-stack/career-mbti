import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { cacheGet, cacheSet } from './supabase.js';

const MODULE_DIR = dirname(fileURLToPath(import.meta.url));
const SNAPSHOT_PATH = join(MODULE_DIR, '..', '..', 'data', 'careernet-snapshot.json');
const PLACEHOLDER_PATH = join(MODULE_DIR, '..', '..', 'data', 'careernet-placeholder.json');

const BASE = 'https://www.career.go.kr';
const FETCH_TIMEOUT_MS = 10_000;
const CACHE_TTL_DAYS = 30;
// 부분 실패(일부 페이지 fetch 실패)로 잘린 결과의 TTL = 1시간. cacheSet의 ttlDays는 숫자 곱셈이라
// 분수를 그대로 받는다(supabase.js: Date.now() + ttlDays * 86400 * 1000).
const PARTIAL_CACHE_TTL_DAYS = 1 / 24;
const SEARCH_MAX_PAGES = 5;
const SEARCH_FALLBACK_PAGES = 3;
const SEARCH_PAGE_SIZE = 10;

/** 커리어넷 미가용 에러 (핸들러가 status/code로 503 응답) */
const UNAVAILABLE = { status: 503, code: 'CAREERNET_UNAVAILABLE', message: '커리어넷 직업 정보를 지금 불러올 수 없어요. 잠시 후 다시 시도해 주세요.' };
const NOT_FOUND = { status: 404, code: 'JOB_NOT_FOUND', message: '해당 직업 정보를 찾을 수 없어요.' };

// ---------- 소형 유틸 ----------

/** 후보 키를 순서대로 시도해 빈값이 아닌 첫 값을 반환 */
function pick(obj, ...keys) {
  if (!obj || typeof obj !== 'object') return undefined;
  for (const k of keys) {
    const v = obj[k];
    if (v !== undefined && v !== null && v !== '') return v;
  }
  return undefined;
}

/** 문자열로 정규화(숫자·객체 방어) */
function str(v) {
  if (v === undefined || v === null) return '';
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'number') return String(v);
  return '';
}

/** 매칭용 정규화: 공백·괄호·중점·마침표 제거 */
function norm(v) {
  return str(v).replace(/[\s()·・.]/g, '');
}

/** 배열 후보 키 중 첫 배열을 반환(없으면 []) */
function pickArray(obj, ...keys) {
  if (!obj || typeof obj !== 'object') return [];
  for (const k of keys) {
    const v = obj[k];
    if (Array.isArray(v)) return v;
  }
  return [];
}

/** 연봉 표기: 상세 baseInfo.wage는 만원 단위 숫자(예 "4,376")→"평균 4,376만원", 목록 wage는 이미 사람용(예 "4천만원↑") */
function formatWage(raw) {
  const s = str(raw);
  if (!s) return '';
  if (/^[\d,]+(\.\d+)?$/.test(s)) return `평균 ${s}만원`;
  return s;
}

/** 만족도 표기: 상세 baseInfo.satisfication은 숫자(예 74.5)→"만족도 74.5%", 없으면 social 텍스트 폴백 */
function formatSatisfaction(satisfication, social) {
  const s = str(satisfication);
  if (s && /^[\d.]+$/.test(s)) return `만족도 ${s}%`;
  if (s) return s;
  return str(social);
}

/** 항목 배열을 문자열 배열로 매핑(문자열이면 그대로, 객체면 후보 키에서 이름 추출) */
function toStringList(arr, ...nameKeys) {
  if (!Array.isArray(arr)) return [];
  return arr
    .map((item) => {
      if (typeof item === 'string') return item.trim();
      if (item && typeof item === 'object') return str(pick(item, ...nameKeys));
      return '';
    })
    .filter(Boolean);
}

async function fetchJsonWithStatus(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return { responded: false, data: null };
    const text = await res.text();
    if (!text) return { responded: false, data: null };
    try {
      return { responded: true, data: JSON.parse(text) };
    } catch {
      return { responded: false, data: null }; // HTML 오류 페이지 등
    }
  } catch {
    return { responded: false, data: null }; // 타임아웃/네트워크 오류
  } finally {
    clearTimeout(timer);
  }
}

/** 타임아웃 fetch → JSON. 실패 시 null 반환(throw 안 함) — 기존 호출부 계약 그대로 */
async function fetchJson(url) {
  const { data } = await fetchJsonWithStatus(url);
  return data;
}

// ---------- 스냅샷 (메모리 1회 로드) ----------
let snapshotPromise = null;
async function loadSnapshot() {
  if (!snapshotPromise) {
    // 스냅샷을 배포하지 않는 경우 직접 작성한 직업 자료를 쓴다.
    snapshotPromise = readFile(SNAPSHOT_PATH, 'utf8')
      .then((raw) => JSON.parse(raw))
      .catch(() =>
        readFile(PLACEHOLDER_PATH, 'utf8')
          .then((raw) => JSON.parse(raw))
          .catch(() => ({ jobs: {}, majorsByField: {} }))
      );
  }
  return snapshotPromise;
}

// ---------- 응답 매핑 ----------

/** 목록 응답 컨테이너에서 직업 배열 추출(여러 응답 형태 방어) */
function extractJobList(data) {
  if (!data || typeof data !== 'object') return [];
  const direct = pickArray(data, 'jobs', 'content', 'jobList', 'list', 'items');
  if (direct.length) return direct;
  if (data.dataSearch && typeof data.dataSearch === 'object') {
    const nested = pickArray(data.dataSearch, 'content', 'jobs', 'list');
    if (nested.length) return nested;
  }
  return [];
}

function mapJobSummary(j, source) {
  const relRaw = str(pick(j, 'rel_job_nm', 'relJobNm', 'rel_job', 'relatedJobNm'));
  return {
    seq: str(pick(j, 'job_cd', 'jobCd', 'job_id', 'jobId')) || null,
    name: str(pick(j, 'job_nm', 'jobNm', 'name', 'job_name', 'jobName')),
    summary: str(pick(j, 'work', 'jobWork', 'summary', 'aptit_name', 'job_desc', 'abstract', 'summ')),
    wage: str(pick(j, 'wage', 'sal', 'salary', 'income')),
    satisfaction: str(pick(j, 'satisfication', 'satisfaction', 'social', 'wlb', 'satis', 'satisfy')),
    // rel_job_nm(관련직업명, 콤마 구분) — 내부 매칭 보조용. careers.js 최종 응답 계약엔 포함되지 않음.
    relNames: relRaw ? relRaw.split(',').map((s) => s.trim()).filter(Boolean) : [],
    source,
  };
}

function mapJobDetail(data, seqHint, source) {
  const d = (data && (data.job || data.jobsDetail || data.content || data.detail)) || data || {};
  const base = d.baseInfo && typeof d.baseInfo === 'object' ? d.baseInfo : d;
  const ready =
    d.jobReadyList && typeof d.jobReadyList === 'object' && !Array.isArray(d.jobReadyList)
      ? d.jobReadyList
      : {};

  const works = toStringList(
    pickArray(d, 'workList', 'doWork', 'works', 'jobWorkList', 'work_list'),
    'work', 'work_nm', 'name', 'title', 'contents'
  );
  const majors = toStringList(
    pickArray(d, 'departList', 'relateMajor', 'majors', 'majorList', 'relate_major'),
    'depart_name', 'depart_nm', 'major_nm', 'majorNm', 'name', 'major', 'title'
  );
  let certs = toStringList(
    pickArray(d, 'certiList', 'relateCerti', 'certs', 'certList', 'relate_certi'),
    'certi', 'certi_nm', 'certiNm', 'cert_nm', 'name', 'title'
  );
  if (!certs.length) certs = toStringList(pickArray(ready, 'certificate'), 'certificate');

  let readySteps = toStringList(
    pickArray(d, 'prepareList', 'readyList', 'readySteps', 'career_ready', 'prepare'),
    'prepare', 'ready', 'name', 'contents', 'title'
  );
  if (!readySteps.length) {
    readySteps = [
      ...toStringList(pickArray(ready, 'curriculum'), 'curriculum'),
      ...toStringList(pickArray(ready, 'recruit'), 'recruit'),
      ...toStringList(pickArray(ready, 'training'), 'training'),
    ];
  }

  const forecastArr = toStringList(
    pickArray(d, 'forecastList', 'prospectList', 'forecast_list'),
    'forecast', 'prospect', 'contents', 'name'
  );
  const forecast = forecastArr.length
    ? forecastArr.join(' ')
    : str(pick(base, 'forecast', 'prospect', 'outlook', 'jobProspect'));

  const wage = formatWage(pick(base, 'wage', 'sal', 'salary', 'income'));
  const satisfaction = formatSatisfaction(
    pick(base, 'satisfication', 'satisfaction', 'satis', 'satisfy'),
    pick(base, 'social', 'wlb')
  );

  return {
    seq: str(pick(base, 'job_cd', 'jobCd')) || (seqHint != null ? String(seqHint) : null),
    name: str(pick(base, 'job_nm', 'jobNm', 'name', 'job_name')),
    summary:
      str(pick(base, 'work', 'jobWork', 'summary', 'job_desc', 'abstract', 'summ')) ||
      (works.length ? works[0] : ''),
    works,
    majors,
    certs,
    readySteps,
    forecast,
    wage,
    satisfaction,
    source,
  };
}

function hasApiKey() {
  return Boolean(process.env.CAREERNET_API_KEY);
}

export function matchJob(results, targetName) {
  const target = norm(targetName);
  if (!target || !Array.isArray(results) || !results.length) return null;

  const overlaps = (a, b) => {
    const x = norm(a);
    const y = norm(b);
    if (!x || !y) return false;
    if (Math.min(x.length, y.length) < 3) return false; // 1~2자 부분일치는 오매칭 유발 → 배제
    return x.includes(y) || y.includes(x);
  };

  // (a) 정확일치
  const exact = results.find((r) => norm(r.name) === target);
  if (exact) return exact;

  // (b) 이름 포함관계(여럿이면 relNames로 target을 명시한 후보 우선)
  const containers = results.filter((r) => overlaps(r.name, target));
  if (containers.length) {
    const corroborated = containers.find(
      (r) => Array.isArray(r.relNames) && r.relNames.some((rel) => norm(rel) === target)
    );
    return corroborated || containers[0];
  }

  return null;
}

export function nameTierOf(r, query) {
  const q = norm(query).toLowerCase();
  const n = norm(r && r.name).toLowerCase();
  if (!q || !n) return 6;
  if (n === q) return 0;
  if (n.startsWith(q)) return 1;
  const rels = Array.isArray(r.relNames) ? r.relNames.map((x) => norm(x).toLowerCase()).filter(Boolean) : [];
  if (rels.some((x) => x === q)) return 2;
  const contains = (a, b) => Math.min(a.length, b.length) >= 2 && (a.includes(b) || b.includes(a));
  if (contains(n, q)) return 3;
  if (rels.some((x) => contains(x, q))) return 4;
  if (q.length >= 2 && norm(r.summary).toLowerCase().includes(q)) return 5;
  return 6;
}

// grounding에 채택할 수 있는 최대 이름 티어(0 이름 정확 / 1 이름 접두).
// suggest 재검증(explore.js SUGGEST_VERIFY_MAX_TIER)·job-detail 이름 해석과 같은 눈금이다.
export const GROUNDING_MAX_TIER = 1;

export function matchGroundingJob(hits, jobName) {
  const list = Array.isArray(hits) ? hits : [];
  const key = str(jobName);
  if (!list.length || !key) return null;
  const matched = matchJob(list, key);
  if (matched) return matched;
  return list.find((h) => h && h.name && nameTierOf(h, key) <= GROUNDING_MAX_TIER) || null;
}

/**
 * 검색 결과를 query 관련도 순으로 정렬한 새 배열을 반환(원소는 동일 객체, 입력 불변).
 * 티어 오름차순 → 동률은 이름(정규화) 짧은 순 → 그래도 동률이면 원 순서(안정 정렬).
 * searchJobs의 세 반환 경로(캐시·실 API·스냅샷)가 모두 반환 직전에 적용한다(캐시 payload는 비랭킹 원본).
 * @param {Array<{name?:string, relNames?:string[], summary?:string}>} results
 * @param {string} query
 */
export function rankJobs(results, query) {
  if (!Array.isArray(results)) return [];
  const q = str(query);
  if (!q) return results.slice();
  return results
    .map((r, i) => ({ r, i, t: nameTierOf(r, q), len: norm(r && r.name).length }))
    .sort((a, b) => a.t - b.t || a.len - b.len || a.i - b.i)
    .map((x) => x.r);
}

// ---------- 공개 API ----------

/**
 * 직업명으로 검색 → [{seq, name, summary, wage, satisfaction, relNames, source}] (항상 rankJobs 적용본 — 관련도 순)
 * cacheGet → 커리어넷 jobs.json → cacheSet → 스냅샷 폴백 → throw 503
 * @param {string} name 검색어(searchJobNm)
 */
export async function searchJobs(name) {
  const query = str(name).slice(0, 40);
  if (!query) return [];
  const cacheKey = `jobsearch:${query}`;

  const cached = await cacheGet(cacheKey);
  if (Array.isArray(cached)) return rankJobs(cached, query);

  if (hasApiKey()) {
    // 1페이지로 count를 읽고 필요한 페이지(최대 SEARCH_MAX_PAGES)를 병렬로 모아 매칭 후보를 넓힌다.
    const pageUrl = (page) =>
      `${BASE}/cnet/front/openapi/jobs.json` +
      `?apiKey=${encodeURIComponent(process.env.CAREERNET_API_KEY)}` +
      `&searchJobNm=${encodeURIComponent(query)}` +
      `&pageIndex=${page}`;
    const mapped = [];
    // 수집 완결 여부 — 2페이지 이후 중 하나라도 요청이 실패하면 false(짧은 TTL로만 캐시).
    let complete = true;
    const pushList = (list) => {
      for (const j of list) {
        const m = mapJobSummary(j, 'careernet');
        if (m.name) mapped.push(m);
      }
    };
    const first = await fetchJson(pageUrl(1));
    const firstList = extractJobList(first);
    if (firstList.length) {
      pushList(firstList);
      const count = Number(first && (first.count ?? first.totalCount ?? first.total));
      let pages;
      if (Number.isFinite(count) && count > 0) {
        pages = Math.min(SEARCH_MAX_PAGES, Math.ceil(count / SEARCH_PAGE_SIZE));
      } else {
        pages = firstList.length < SEARCH_PAGE_SIZE ? 1 : SEARCH_FALLBACK_PAGES;
      }
      if (pages > 1) {
        const rest = await Promise.all(
          Array.from({ length: pages - 1 }, (_, k) =>
            fetchJson(pageUrl(k + 2)).then((j) => (j === null ? null : extractJobList(j)))
          )
        );
        for (const list of rest) {
          if (list === null) {
            complete = false; // 이 페이지만 실패 — 뒤 페이지는 살린다(break가 아니라 continue)
            continue;
          }
          if (!list.length) continue;
          pushList(list);
          // ※ 옛 `if (list.length < SEARCH_PAGE_SIZE) break`(마지막 페이지 조기 종료)는 제거했다.
          //   페이지들은 이미 **병렬로 전부 받아 둔 상태**라 조기 종료가 절약하는 요청이 없고,
          //   중간 한 페이지가 짧다는 이유로 뒤 페이지를 버리면 위와 같은 절단이 재발한다.
          //   (부분 페이지는 count 없는 폴백 경로에서만 나오고, 그때도 뒤 페이지는 빈 배열이다.)
        }
      }
    }
    if (mapped.length) {
      // 불완전 수집분은 30일이 아니라 1시간만 캐시한다 — 잘린 결과를 한 달 동안 되먹이지 않는다.
      if (complete) {
        await cacheSet(cacheKey, mapped, CACHE_TTL_DAYS);
      } else {
        console.warn(`[careernet] partial search — short TTL cache`);
        await cacheSet(cacheKey, mapped, PARTIAL_CACHE_TTL_DAYS);
      }
      return rankJobs(mapped, query);
    }
  }

  // 스냅샷 폴백: 이름에 검색어가 포함되는 직업들
  const snap = await loadSnapshot();
  const jobs = snap.jobs || {};
  const key = query.replace(/\s+/g, '');
  const matches = Object.values(jobs)
    .filter((j) => {
      const nm = str(j.name).replace(/\s+/g, '');
      return nm && (nm.includes(key) || key.includes(nm));
    })
    .map((j) => ({
      seq: j.seq ?? null,
      name: str(j.name),
      summary: str(j.summary),
      wage: str(j.wage),
      satisfaction: str(j.satisfaction),
      source: 'snapshot',
    }));
  if (matches.length) return rankJobs(matches, query);

  throw UNAVAILABLE;
}

/**
 * 직업코드(seq)로 상세 조회 → {seq,name,summary,works,majors,certs,readySteps,forecast,wage,satisfaction,source}
 * cacheGet → 커리어넷 job.json → cacheSet → 스냅샷(seq 일치) 폴백 → throw 503
 * @param {string|number} seq 직업코드
 */
export async function getJobDetail(seq) {
  const id = str(seq);
  if (!id) throw { status: 400, code: 'BAD_REQUEST', message: '직업 코드가 필요해요.' };
  const cacheKey = `job:${id}`;

  const cached = await cacheGet(cacheKey);
  if (cached && typeof cached === 'object') return cached;

  // 커리어넷이 정상 JSON으로 답했는데 그 안에 직업이 없었는가(= 없는 직업코드) — 아래 404 판정 신호.
  let respondedWithoutJob = false;
  if (hasApiKey()) {
    const url =
      `${BASE}/cnet/front/openapi/job.json` +
      `?apiKey=${encodeURIComponent(process.env.CAREERNET_API_KEY)}` +
      `&seq=${encodeURIComponent(id)}`;
    const { responded, data } = await fetchJsonWithStatus(url);
    if (data) {
      const detail = mapJobDetail(data, id, 'careernet');
      if (detail.name || detail.summary || detail.works.length) {
        await cacheSet(cacheKey, detail, CACHE_TTL_DAYS);
        return detail;
      }
    }
    respondedWithoutJob = responded;
  }

  // 스냅샷 폴백: seq가 일치하는 직업
  const snap = await loadSnapshot();
  const jobs = snap.jobs || {};
  const found = Object.values(jobs).find((j) => j.seq != null && str(j.seq) === id);
  if (found) return snapshotJobToDetail(found);

  // '없음'과 '못 불러옴'을 구분해 던진다 — 커리어넷이 정상 JSON을 줬는데 그 코드의 직업이 없고
  //   스냅샷에도 없으면 그건 장애가 아니라 잘못된 직업코드다(404). 그 외(타임아웃·비2xx·키 없음)는
  //   기존 그대로 503. 호출부(job-detail.js)는 이 status/code를 그대로 응답에 싣는다.
  if (respondedWithoutJob) throw NOT_FOUND;
  throw UNAVAILABLE;
}

export async function getMajorsForField(fieldKey) {
  const key = str(fieldKey);
  if (!key) return [];
  const cacheKey = `majors:${key}`;

  const cached = await cacheGet(cacheKey);
  if (Array.isArray(cached)) return cached;

  const snap = await loadSnapshot();
  const list = (snap.majorsByField && snap.majorsByField[key]) || [];
  return list.map((m) => ({
    majorSeq: m.majorSeq ?? null,
    majorName: str(m.majorName),
    lClass: str(m.lClass),
  }));
}

/** 스냅샷 직업 항목을 상세(getJobDetail) 계약 형태로 변환 — job-detail.js의 name 폴백에서도 사용 */
export function snapshotJobToDetail(j) {
  return {
    seq: j.seq ?? null,
    name: str(j.name),
    summary: str(j.summary),
    works: Array.isArray(j.works) ? j.works.map(str).filter(Boolean) : [],
    majors: Array.isArray(j.majors) ? j.majors.map(str).filter(Boolean) : [],
    certs: Array.isArray(j.certs) ? j.certs.map(str).filter(Boolean) : [],
    readySteps: Array.isArray(j.readySteps) ? j.readySteps.map(str).filter(Boolean) : [],
    forecast: str(j.forecast),
    wage: str(j.wage),
    satisfaction: str(j.satisfaction),
    source: 'snapshot',
  };
}

/** 스냅샷 원본 접근(careers.js/job-detail.js가 이름 기반 폴백에 사용) */
export async function getSnapshot() {
  return loadSnapshot();
}
