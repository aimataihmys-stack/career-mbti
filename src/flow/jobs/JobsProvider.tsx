import type { JSX, ReactNode } from 'react';
import type { AppConfig } from '../../types/career';

import { JobsContext } from './context';
import { useCareersJob } from './useCareers';
import { useCoachJob } from './useCoach';
import { useRoadmapJob } from './useRoadmap';
import { useCardMedia } from './useCardMedia';
import { useBoardJob } from './useBoard';
import { useSongJob } from './useSong';

export interface JobsProviderProps {
  children: ReactNode;
  config?: AppConfig;
}

/** FlowProvider 안에서 모든 단계 화면을 한 번만 감싼다. 단계별 key를 주지 않는다. */
export function JobsProvider({ children, config }: JobsProviderProps): JSX.Element {
  const careers = useCareersJob();
  const coach = useCoachJob();
  const roadmap = useRoadmapJob();
  const media = useCardMedia();
  const board = useBoardJob(media, config?.galleryEnabled ?? true);
  const song = useSongJob(media);
  return (
    <JobsContext.Provider value={{ careers, coach, roadmap, board, song }}>
      {children}
    </JobsContext.Provider>
  );
}
