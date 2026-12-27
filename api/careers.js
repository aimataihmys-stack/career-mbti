import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { sendOk, sendError, getQuery, requireMethod, checkOrigin } from './_lib/http.js';
import { checkRateLimit, clientIp } from './_lib/ratelimit.js';
import { searchJobs, getSnapshot, matchJob } from './_lib/careernet.js';

const MODULE_DIR = dirname(fileURLToPath(import.meta.url));
const MAP_PATH = join(MODULE_DIR, '..', 'data', 'field-career-map.json');

const MAX_JOBS = 8;
const MIN_JOBS = 4;
const PRIMARY_BONUS = 3; // primary 분야 가산점
const TRAIT_WEIGHT = 2; // boostTrait 1개 매칭당 점수

let mapPromise = null;
function loadMap() {
  if (!mapPromise) {
    mapPromise = readFile(MAP_PATH, 'utf8').then((raw) => JSON.parse(raw));
  }
  return mapPromise;
}

function str(v) {
  return v === undefined || v === null ? '' : String(v).trim();
}

/**
 * 개별 직업 해석: 스냅샷을 baseline으로 하고, API 키가 있으면 커리어넷으로 보강.
 * @returns {object|null} 사용 가능한 항목 또는 null(해석 실패)
 */
async function resolveCareer(entry, snapshot, hasApiKey) {
  const { job, field } = entry;
  const snapJob = (snapshot.jobs && snapshot.jobs[job.name]) || null;

  let out = {
    seq: snapJob?.seq ?? null,
    name: job.name,
    summary: str(snapJob?.summary),
    wage: str(snapJob?.wage),
    satisfaction: str(snapJob?.satisfaction),
    field,
    source: 'snapshot',
  };

  if (hasApiKey) {
    try {
      const results = await searchJobs(job.searchName);
      const match = matchJob(results, job.name); // 진짜 매칭만(맹목 폴백 없음). 없으면 null → 스냅샷 유지
      if (match && match.source === 'careernet') {
        out = {
          seq: str(match.seq) || out.seq,
          // 커리어넷 매칭 성공 시 공식 직업명 사용 → 상세 모달 제목과 일치
          name: str(match.name) || job.name,
          summary: str(match.summary) || out.summary,
          wage: str(match.wage) || out.wage,
          satisfaction: str(match.satisfaction) || out.satisfaction,
          field,
          source: 'careernet',
        };
      }
    } catch {
      // 커리어넷 미가용 → 스냅샷 baseline 유지
    }
  }

  // summary도 seq도 없으면(스냅샷 부재+API 실패) 해석 실패로 간주
  if (!out.summary && !out.seq) return null;
  return out;
}

export default async function handler(req, res) {
  if (!requireMethod(req, res, 'GET')) return;
  if (!checkOrigin(req, res)) return;

  if (checkRateLimit(`careers:${clientIp(req)}`, { limit: 120, windowMs: 60_000 }) === false) {
    return sendError(res, 429, 'QUOTA_EXCEEDED', '잠깐만요! 검색이 너무 빨라요. 잠시 후 다시 시도해 주세요.');
  }

  try {
    const q = getQuery(req);
    const map = await loadMap();
    const fieldDefs = map.fields || {};

    // fields 파싱: 유효 분야만, 최대 2개, 중복 제거(순서 = primary, secondary)
    const requested = str(q.fields)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const fields = [];
    for (const fk of requested) {
      if (Object.hasOwn(fieldDefs, fk) && !fields.includes(fk)) fields.push(fk);
      if (fields.length >= 2) break;
    }
    if (!fields.length) {
      return sendError(res, 400, 'BAD_REQUEST', '유효한 분야(fields) 정보가 필요해요.');
    }

    const code = str(q.code).toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6);
    const codeSet = new Set(code.split(''));

    // 후보 직업 점수화
    const scored = [];
    fields.forEach((fk, fieldIdx) => {
      const fieldBonus = fieldIdx === 0 ? PRIMARY_BONUS : 0;
      (fieldDefs[fk].jobs || []).forEach((job, idx) => {
        const traitHits = (job.boostTraits || []).filter((t) => codeSet.has(t)).length;
        const score = fieldBonus + traitHits * TRAIT_WEIGHT - idx * 0.01; // idx로 큐레이션 순서 타이브레이크
        scored.push({ job, field: fk, score });
      });
    });
    scored.sort((a, b) => b.score - a.score);
    const top = scored.slice(0, MAX_JOBS);

    const snapshot = await getSnapshot();
    const hasApiKey = Boolean(process.env.CAREERNET_API_KEY);
    const settled = await Promise.allSettled(
      top.map((entry) => resolveCareer(entry, snapshot, hasApiKey))
    );
    // 강등 시 스냅샷을 되찾으려면 **원본 맵 이름**이 필요하다(아래 참조) → top[i]와 zip 해서 함께 든다.
    const jobs = settled
      .map((r, i) =>
        r.status === 'fulfilled' && r.value ? { job: r.value, mapName: top[i].job.name } : null
      )
      .filter(Boolean);

    const claimedSeq = new Set();
    const deduped = [];
    for (const { job: j, mapName } of jobs) {
      if (j.source === 'careernet' && j.seq) {
        if (claimedSeq.has(j.seq)) {
          const snapJob = snapshot.jobs?.[mapName];
          const demoted = {
            seq: snapJob?.seq ?? null,
            name: mapName,
            summary: str(snapJob?.summary),
            wage: str(snapJob?.wage),
            satisfaction: str(snapJob?.satisfaction),
            field: j.field,
            source: 'snapshot',
          };
          if (!demoted.summary && !demoted.seq) continue;
          deduped.push(demoted);
          continue;
        }
        claimedSeq.add(j.seq);
      }
      deduped.push(j);
    }

    if (deduped.length < MIN_JOBS) {
      return sendError(
        res,
        503,
        'CAREERNET_UNAVAILABLE',
        '직업 정보를 지금 불러올 수 없어요. 잠시 후 다시 시도해 주세요.'
      );
    }

    return sendOk(res, { jobs: deduped });
  } catch {
    return sendError(res, 500, 'INTERNAL', '직업 추천 중 오류가 발생했어요.');
  }
}
