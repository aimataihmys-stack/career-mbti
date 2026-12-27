import { resolveChipAlias } from '../../data/mbti-data';
import { requestRoadmap } from '../../lib/explore';
import { validRoadmap } from '../storage';
import { conversation, fieldsFor } from './conversation';
import { useJobs } from './context';
import { useRequest } from './useRequest';
import type { ExploreRoadmap } from '../../types/career';
import { useFlow, useJobSignals } from '../FlowContext';

export interface RoadmapJob {
  roadmap: ExploreRoadmap | null;
  isLoading: boolean;
  error: string | null;
  generate: () => Promise<void>;
}

export function useRoadmap(): RoadmapJob {
  return useJobs().roadmap;
}

export function useRoadmapJob(): RoadmapJob {
  const { data: { result, career, messages, roadmap }, update } = useFlow();
  const { isLoading, error, run } = useRequest(useJobSignals().career);

  async function generate() {
    if (!result || !career) return;
    const { pairs, question } = conversation(messages);
    await run((signal) => requestRoadmap({
      code: result.finalCode, fields: fieldsFor(result),
      jobName: resolveChipAlias(career).name || career, question,
      qa: pairs.length ? pairs.slice(-10) : undefined,
    }, signal), (response) => {
      if (!validRoadmap(response)) throw new Error('로드맵을 읽지 못했어요. 다시 시도해 주세요.');
      update({ roadmap: { ...response, focusJob: response.focusJob || career } });
    }, '진로 로드맵을 만들지 못했어요. 다시 시도해 주세요.');
  }

  return { roadmap, isLoading, error, generate };
}
