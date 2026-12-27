import { sendOk, sendError, getQuery, requireMethod, checkOrigin } from './_lib/http.js';
import { checkRateLimit, clientIp } from './_lib/ratelimit.js';
import { withBudget } from './_lib/handler.js';
import {
  getJobDetail,
  getSnapshot,
  snapshotJobToDetail,
  searchJobs,
  rankJobs,
  nameTierOf,
} from './_lib/careernet.js';

/** 이름 폴백에서 채택하는 최대 티어(0 정확·1 접두·2 rel 정확·3 이름 포함). 4(rel 포함)는 오매칭 위험('AI'→회계사) */
const NAME_RESOLVE_MAX_TIER = 3;

const SEQ_DETAIL_BUDGET_MS = 8000;
const NAME_RESOLVE_BUDGET_MS = 12000;

function str(v) {
  return v === undefined || v === null ? '' : String(v).trim();
}

/** 계약 형태로 정리(source 등 내부 필드 제거, 없는 항목은 빈배열/빈문자열) */
function toContract(job) {
  return {
    seq: job.seq ?? null,
    name: str(job.name),
    summary: str(job.summary),
    works: Array.isArray(job.works) ? job.works : [],
    majors: Array.isArray(job.majors) ? job.majors : [],
    certs: Array.isArray(job.certs) ? job.certs : [],
    readySteps: Array.isArray(job.readySteps) ? job.readySteps : [],
    forecast: str(job.forecast),
    wage: str(job.wage),
    satisfaction: str(job.satisfaction),
  };
}

/** 이름으로 스냅샷 직업 조회: 키 정확일치 → rankJobs 1위(이름 티어 ≤3). 현행 includes 선착순의 '의사→수의사' 오매칭 제거 */
export function findSnapshotByName(snapshot, name) {
  const jobs = (snapshot && snapshot.jobs) || {};
  if (Object.hasOwn(jobs, name)) return jobs[name];
  const key = str(name);
  if (!key) return null;
  const ranked = rankJobs(Object.values(jobs), key);
  const top = ranked[0];
  return top && nameTierOf(top, key) <= NAME_RESOLVE_MAX_TIER ? top : null;
}

export async function resolveByName(name, { search = searchJobs, detail = getJobDetail } = {}) {
  const key = str(name);
  if (!key) return null;
  let hits = [];
  try {
    hits = await search(key);
  } catch {
    return null;
  }
  const top = rankJobs(Array.isArray(hits) ? hits : [], key)[0];
  if (!top || top.seq == null || str(top.seq) === '' || nameTierOf(top, key) > NAME_RESOLVE_MAX_TIER) return null;
  try {
    const d = await detail(top.seq);
    return d && (d.name || d.summary) ? d : null;
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  if (!requireMethod(req, res, 'GET')) return;
  if (!checkOrigin(req, res)) return;

  if (checkRateLimit(`jobdetail:${clientIp(req)}`, { limit: 240, windowMs: 60_000 }) === false) {
    return sendError(res, 429, 'QUOTA_EXCEEDED', '잠깐만요! 검색이 너무 빨라요. 잠시 후 다시 시도해 주세요.');
  }

  try {
    const q = getQuery(req);
    // 입력 상한 — cacheKey·커리어넷 URL을 만들기 전에 자른다(job-search.js의 `slice(0,40)`과 동일 눈금).
    // seq: 스냅샷·커리어넷 job_cd는 전건 숫자라 숫자만 남기고 12자리로 절단(무손실).
    // name: 스냅샷 최장 직업명이 12자라 40자 절단도 무손실.
    const seq = str(q.seq).replace(/\D/g, '').slice(0, 12);
    const name = str(q.name).slice(0, 40);

    if (!seq && !name) {
      return sendError(res, 400, 'BAD_REQUEST', '직업 코드(seq) 또는 이름(name)이 필요해요.');
    }

    // 1) seq 있으면 커리어넷 상세 조회(내부적으로 캐시→API→스냅샷 폴백)
    if (seq) {
      // 실패 원인(status/code/문구)은 그대로 보존하고 **지연에만** 상한을 씌운다:
      // 예산 초과는 detailErr가 없는 null → 아래에서 503 CAREERNET_UNAVAILABLE.
      let detailErr = null;
      const detail = await withBudget(
        () =>
          getJobDetail(seq).catch((err) => {
            detailErr = err;
            return null;
          }),
        SEQ_DETAIL_BUDGET_MS,
      );
      if (detail) return sendOk(res, { job: toContract(detail) });
      // seq로 실패했지만 name이 있으면 이름 폴백으로 진행
      if (!name) {
        const status = detailErr?.status || 503;
        const code = detailErr?.code || 'CAREERNET_UNAVAILABLE';
        return sendError(res, status, code, code === 'JOB_NOT_FOUND' ? '해당 직업 정보를 찾을 수 없어요.' : '직업 상세 정보를 불러올 수 없어요.');
      }
    }

    // 2) name 폴백: 커리어넷 검색 랭킹 1위 → job_cd 상세(캐시→API→스냅샷 seq)
    //    resolveByName은 어떤 실패도 null로 흡수하므로 예산 초과도 같은 모양이다(하위 로직 변화 0).
    if (name) {
      const resolved = await withBudget(() => resolveByName(name), NAME_RESOLVE_BUDGET_MS);
      if (resolved) return sendOk(res, { job: toContract(resolved) });
    }

    // 3) 스냅샷 이름 매칭(rankJobs)
    const snapshot = await getSnapshot();
    const snapJob = findSnapshotByName(snapshot, name || seq);
    if (snapJob) {
      return sendOk(res, { job: toContract(snapshotJobToDetail(snapJob)) });
    }

    return sendError(res, 404, 'JOB_NOT_FOUND', '해당 직업 정보를 찾을 수 없어요.');
  } catch {
    return sendError(res, 500, 'INTERNAL', '직업 상세 조회 중 오류가 발생했어요.');
  }
}
