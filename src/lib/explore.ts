import type {
  CareersResponse,
  CoachRequest,
  CoachResponse,
  ExploreRoadmap,
  ExploreRoadmapRequest,
  FieldKey,
  JobDetailResponse,
  JobSearchResponse,
  SuggestJobsResponse,
} from '../types/career';
import { API_TIMEOUTS, apiRequest } from './http.ts';

export async function fetchCareers(
  fields: readonly FieldKey[],
  code?: string,
  signal?: AbortSignal,
): Promise<CareersResponse> {
  const uniqueFields = Array.from(new Set(fields)).slice(0, 2);
  const queryParts = [`fields=${uniqueFields.map(encodeURIComponent).join(',')}`];
  if (code && code.trim()) {
    queryParts.push(`code=${encodeURIComponent(code.trim())}`);
  }
  return apiRequest<CareersResponse>(`/api/careers?${queryParts.join('&')}`, {
    method: 'GET',
    timeoutMs: API_TIMEOUTS.careers,
    signal,
  });
}

export async function fetchJobDetail(
  params: { seq?: string | number | null; name?: string },
  signal?: AbortSignal,
): Promise<JobDetailResponse> {
  const search = new URLSearchParams();
  if (params.seq !== undefined && params.seq !== null && String(params.seq).trim() !== '') {
    search.set('seq', String(params.seq).trim());
  }
  if (params.name && params.name.trim() !== '') {
    search.set('name', params.name.trim());
  }
  const qs = search.toString();
  return apiRequest<JobDetailResponse>(qs ? `/api/job-detail?${qs}` : '/api/job-detail', {
    method: 'GET',
    timeoutMs: API_TIMEOUTS.jobDetail,
    signal,
  });
}

export async function searchJobs(q: string, signal?: AbortSignal): Promise<JobSearchResponse> {
  const query = String(q || '').trim().slice(0, 40);
  if (!query) {
    return { jobs: [], matched: false, suggestions: [] };
  }
  const data = await apiRequest<JobSearchResponse>(
    `/api/job-search?q=${encodeURIComponent(query)}`,
    {
      method: 'GET',
      timeoutMs: API_TIMEOUTS.jobSearch,
      signal,
    },
  );
  return {
    jobs: Array.isArray(data?.jobs) ? data.jobs : [],
    matched: Boolean(data?.matched),
    suggestions: Array.isArray(data?.suggestions) ? data.suggestions : [],
  };
}

export async function suggestJobs(q: string, signal?: AbortSignal): Promise<SuggestJobsResponse> {
  const query = String(q || '').trim().slice(0, 40);
  if (query.length < 2) {
    return { suggestions: [] };
  }
  const data = await apiRequest<SuggestJobsResponse>('/api/explore', {
    method: 'POST',
    body: { mode: 'suggest', q: query },
    timeoutMs: API_TIMEOUTS.suggest,
    signal,
  });
  return {
    suggestions: Array.isArray(data?.suggestions) ? data.suggestions : [],
  };
}

export async function requestRoadmap(
  payload: ExploreRoadmapRequest,
  signal?: AbortSignal,
): Promise<ExploreRoadmap> {
  return apiRequest<ExploreRoadmap>('/api/explore', {
    method: 'POST',
    body: payload,
    timeoutMs: API_TIMEOUTS.explore,
    signal,
  });
}

export async function askCoach(
  payload: CoachRequest,
  signal?: AbortSignal,
): Promise<CoachResponse> {
  const data = await apiRequest<CoachResponse>('/api/coach', {
    method: 'POST',
    body: payload,
    timeoutMs: API_TIMEOUTS.coach,
    signal,
  });
  return {
    answer: typeof data?.answer === 'string' ? data.answer : '',
    followups: Array.isArray(data?.followups) ? data.followups : [],
  };
}
