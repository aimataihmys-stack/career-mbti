import { createContext, useContext } from 'react';
import type { BoardJob } from './useBoard';
import type { CareersJob } from './useCareers';
import type { CoachJob } from './useCoach';
import type { RoadmapJob } from './useRoadmap';
import type { SongJob } from './useSong';

interface Jobs {
  careers: CareersJob;
  coach: CoachJob;
  roadmap: RoadmapJob;
  board: BoardJob;
  song: SongJob;
}

export const JobsContext = createContext<Jobs | null>(null);

export function useJobs(): Jobs {
  const jobs = useContext(JobsContext);
  if (!jobs) throw new Error('단계별 작업은 JobsProvider 안에서만 쓸 수 있어요.');
  return jobs;
}
