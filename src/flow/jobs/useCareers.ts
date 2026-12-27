import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { resolveChipAlias } from '../../data/mbti-data';
import { fetchCareers, fetchJobDetail, searchJobs, suggestJobs } from '../../lib/explore';
import { useFlow, useJobSignals } from '../FlowContext';
import { fieldsFor } from './conversation';
import { useJobs } from './context';
import { useRequest } from './useRequest';
import type { CareerJob, JobDetail, JobSearchResponse } from '../../types/career';

export interface JobDetailTarget {
  name: string;
  seq?: string | number | null;
}

export interface CareersJob {
  careers: CareerJob[];
  isLoading: boolean;
  error: string | null;
  retry: () => Promise<void>;
  search: (query: string) => Promise<void>;
  clearSearch: () => void;
  lastQuery: string;
  searchResult: JobSearchResponse | null;
  isSearching: boolean;
  searchError: string | null;
  openDetail: (target: JobDetailTarget | string) => Promise<void>;
  closeDetail: () => void;
  detailTarget: JobDetailTarget | null;
  detail: JobDetail | null;
  isDetailLoading: boolean;
  detailError: string | null;
}

export function useCareers(): CareersJob {
  return useJobs().careers;
}

export function useCareersJob(): CareersJob {
  const { data: { result }, step } = useFlow();
  const { profile } = useJobSignals();
  const { run: load, isLoading, error } = useRequest(profile);
  const lookup = useRequest(profile);
  const details = useRequest(profile);
  const [careers, setCareers] = useState<CareerJob[] | null>(null);
  const [lastQuery, setLastQuery] = useState('');
  const [searchResult, setSearchResult] = useState<JobSearchResponse | null>(null);
  const [detailTarget, setDetailTarget] = useState<JobDetailTarget | null>(null);
  const [detail, setDetail] = useState<JobDetail | null>(null);
  const pendingQuery = useRef('');

  useLayoutEffect(() => {
    setCareers(null);
    setSearchResult(null);
    setLastQuery('');
    pendingQuery.current = '';
    setDetailTarget(null);
    setDetail(null);
  }, [profile]);

  const retry = useCallback(async () => {
    if (!result) return;
    await load(
      (signal) => fetchCareers(fieldsFor(result), result.finalCode, signal),
      ({ jobs }) => setCareers(Array.isArray(jobs) ? jobs : []),
      '추천 직업을 불러오지 못했어요. 다시 시도해 주세요.',
    );
  }, [load, result]);

  useEffect(() => {
    if (step !== 'career' || careers || error) return;
    let cancelled = false;
    queueMicrotask(() => { if (!cancelled) void retry(); });
    return () => { cancelled = true; };
  }, [step, careers, error, retry]);

  function clearSearch() {
    lookup.cancel();
    pendingQuery.current = '';
    setLastQuery('');
    setSearchResult(null);
  }

  async function search(raw: string) {
    const query = raw.trim().slice(0, 40);
    if (!query) return clearSearch();
    if (pendingQuery.current === query) return;
    lookup.cancel();
    pendingQuery.current = query;
    setLastQuery(query);
    setSearchResult(null);
    await lookup.run(async (signal) => {
      const response = await searchJobs(query, signal);
      if (response.matched === false && !response.suggestions?.length && query.length >= 2) {
        try {
          const { suggestions } = await suggestJobs(query, signal);
          return { ...response, suggestions };
        } catch {
          // 추가 제안이 없어도 원래 검색 결과는 보여 준다.
        }
      }
      return response;
    }, setSearchResult, '직업을 검색하지 못했어요. 다시 시도해 주세요.');
    if (pendingQuery.current === query) pendingQuery.current = '';
  }

  function closeDetail() {
    details.cancel();
    setDetailTarget(null);
    setDetail(null);
  }

  async function openDetail(input: JobDetailTarget | string) {
    const target = typeof input === 'string' ? { name: input } : input;
    details.cancel();
    setDetailTarget(target);
    setDetail(null);
    const name = resolveChipAlias(target.name).name || target.name;
    await details.run(
      (signal) => fetchJobDetail({ name, seq: target.seq }, signal),
      ({ job }) => setDetail(job),
      '직업 정보를 불러오지 못했어요. 다시 시도해 주세요.',
    );
  }

  return {
    careers: careers ?? [], isLoading, error, retry,
    search, clearSearch, lastQuery, searchResult, isSearching: lookup.isLoading, searchError: lookup.error,
    openDetail, closeDetail, detailTarget, detail, isDetailLoading: details.isLoading, detailError: details.error,
  };
}
