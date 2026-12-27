export const ROADMAP_MAX_BYTES = 16 * 1024;
export const ROADMAP_PDF_MAX_BYTES = 2 * 1024 * 1024;
export const ROADMAP_VERSION = 1;

export const ROADMAP_LIMITS = Object.freeze({
  summary: 800, whyFit: 400, encouragement: 400, activity: 200, name: 80, tag: 60, stage: 40,
  typeName: 40, focusJob: 80,
  majors: 8, list: 12, stages: 8, activities: 10, certs: 16,
});

// 문자열 강제 → 제어문자 제거 → 공백 정규화 → 길이 상한. 문자열이 아니면 ''.
function text(v, max) {
  if (typeof v !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return v.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function textList(arr, n, max) {
  return (Array.isArray(arr) ? arr : []).map((x) => text(x, max)).filter(Boolean).slice(0, n);
}

/**
 * 요청 바디의 roadmap → 저장용 안전 객체 | null(형식 불량).
 *   null 조건: 객체가 아님 / 배열 / 씻은 뒤 내용이 전부 비었음 / 직렬화 길이 > 16KB.
 * 반환 형태(평탄, 저장·응답 동일):
 *   { v:1, typeName, focusJob, summary, recommendedMajors:[{majorName,isFromCareerNet,whyFit,mainSubjects,relatedJobs}],
 *     highSchoolRoadmap:[{stage, activities}], certifications:[], encouragement }
 */
export function cleanRoadmap(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const L = ROADMAP_LIMITS;
  const majors = (Array.isArray(input.recommendedMajors) ? input.recommendedMajors : [])
    .filter((mj) => mj && typeof mj === 'object' && !Array.isArray(mj))
    .map((mj) => ({
      majorName: text(mj.majorName, L.name),
      isFromCareerNet: mj.isFromCareerNet === true,
      whyFit: text(mj.whyFit, L.whyFit),
      mainSubjects: textList(mj.mainSubjects, L.list, L.tag),
      relatedJobs: textList(mj.relatedJobs, L.list, L.tag),
    }))
    .filter((mj) => mj.majorName || mj.whyFit || mj.mainSubjects.length || mj.relatedJobs.length)
    .slice(0, L.majors);
  const stages = (Array.isArray(input.highSchoolRoadmap) ? input.highSchoolRoadmap : [])
    .filter((s) => s && typeof s === 'object' && !Array.isArray(s))
    .map((s) => ({
      stage: text(s.stage, L.stage),
      activities: textList(s.activities, L.activities, L.activity),
    }))
    .filter((s) => s.stage || s.activities.length)
    .slice(0, L.stages);
  const out = {
    v: ROADMAP_VERSION,
    typeName: text(input.typeName, L.typeName),
    focusJob: text(input.focusJob, L.focusJob),
    summary: text(input.summary, L.summary),
    recommendedMajors: majors,
    highSchoolRoadmap: stages,
    certifications: textList(input.certifications, L.certs, L.tag),
    encouragement: text(input.encouragement, L.encouragement),
  };
  const hasContent = out.summary || out.recommendedMajors.length || out.highSchoolRoadmap.length
    || out.certifications.length || out.encouragement;
  if (!hasContent) return null;
  if (Buffer.byteLength(JSON.stringify(out), 'utf8') > ROADMAP_MAX_BYTES) return null;
  return out;
}

/**
 * base64 PDF 문자열 → Buffer | {error}.
 *   문자열 아님·빈값 → {error:'BAD_REQUEST'} / 디코드 후 > 2MB → {error:'PAYLOAD_TOO_LARGE'}
 *   / 앞 5바이트가 '%PDF-'가 아님 → {error:'BAD_REQUEST'}.
 * data:application/pdf;base64, 접두사는 허용(잘라낸다).
 */
export function decodeRoadmapPdf(b64) {
  if (typeof b64 !== 'string') return { error: 'BAD_REQUEST' };
  const raw = b64.replace(/^data:application\/pdf;base64,/i, '').trim();
  if (!raw) return { error: 'BAD_REQUEST' };
  // 디코드 전 길이로 먼저 거른다(2MB × 4/3 + 여유) — 거대 문자열을 Buffer로 만들지 않는다.
  if (raw.length > Math.ceil(ROADMAP_PDF_MAX_BYTES * 4 / 3) + 16) return { error: 'PAYLOAD_TOO_LARGE' };
  if (!/^[A-Za-z0-9+/=\s]+$/.test(raw)) return { error: 'BAD_REQUEST' };
  const compact = raw.replace(/\s+/g, '');
  const buf = Buffer.from(compact, 'base64');
  if (buf.toString('base64') !== compact) return { error: 'BAD_REQUEST' };
  if (buf.length > ROADMAP_PDF_MAX_BYTES) return { error: 'PAYLOAD_TOO_LARGE' };
  // 형식 확인만 담당한다. PDF를 렌더링하거나 내부 콘텐츠를 검사하지 않는다.
  if (!/^%PDF-\d\.\d/.test(buf.subarray(0, 8).toString('latin1')) ||
      !/%%EOF\s*$/.test(buf.subarray(-1024).toString('latin1'))) {
    return { error: 'BAD_REQUEST' };
  }
  return { buffer: buf };
}
