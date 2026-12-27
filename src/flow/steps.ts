import type {
  CoachMessage,
  ExploreRoadmap,
  MbtiResult,
  MoodboardResponse,
  MusicResponse,
} from '../types/career';

/** 학생이 지나가는 순서. 화면에는 언제나 이 중 한 단계만 보인다. */
export const STEP_IDS = ['quiz', 'career', 'coach', 'roadmap', 'board', 'song'] as const;
export type StepId = (typeof STEP_IDS)[number];

export const STEP_LABELS: Record<StepId, string> = {
  quiz: '검사',
  career: '진로 선택',
  coach: 'AI에게 묻기',
  roadmap: '로드맵',
  board: '꿈보드',
  song: '진로송',
};

export interface FlowData {
  result: MbtiResult | null;
  /** 진로 선택 단계에서 고른 직업. 이후 모든 단계가 이 값을 쓴다. */
  career: string;
  messages: CoachMessage[];
  roadmap: ExploreRoadmap | null;
  /** 완성된 꿈보드 카드 */
  board: MoodboardResponse | null;
  song: MusicResponse | null;
}

export const EMPTY_FLOW: FlowData = {
  result: null,
  career: '',
  messages: [],
  roadmap: null,
  board: null,
  song: null,
};

/** 단계에 들어가려면 필요한 것. AI 질문과 로드맵은 건너뛸 수 있다. */
export function canEnter(step: StepId, data: FlowData): boolean {
  switch (step) {
    case 'quiz':
      return true;
    case 'career':
      return data.result !== null;
    case 'coach':
    case 'roadmap':
    case 'board':
      return data.result !== null && data.career.trim() !== '';
    case 'song':
      return data.board !== null;
  }
}

export function isDone(step: StepId, data: FlowData): boolean {
  switch (step) {
    case 'quiz':
      return data.result !== null;
    case 'career':
      return data.career.trim() !== '';
    case 'coach':
      return data.messages.some((message) => message.role === 'coach');
    case 'roadmap':
      return data.roadmap !== null;
    case 'board':
      return data.board !== null;
    case 'song':
      return data.song !== null;
  }
}

export function stepAfter(step: StepId): StepId | null {
  return STEP_IDS[STEP_IDS.indexOf(step) + 1] ?? null;
}

export function stepBefore(step: StepId): StepId | null {
  return STEP_IDS[STEP_IDS.indexOf(step) - 1] ?? null;
}

/** 들어갈 수 없는 단계를 요청하면 갈 수 있는 가장 가까운 앞 단계를 준다. */
export function nearestStep(step: StepId, data: FlowData): StepId {
  let current: StepId = step;
  while (!canEnter(current, data)) {
    const previous = stepBefore(current);
    if (!previous) return 'quiz';
    current = previous;
  }
  return current;
}

/**
 * 앞 단계를 고치면 그 값으로 만든 뒤 단계 결과를 비운다.
 * 이미 만든 카드와 노래는 서버와 갤러리에 남고, 이 화면의 연결만 끊는다.
 */
export function applyPatch(data: FlowData, patch: Partial<FlowData>): FlowData {
  const next = { ...data, ...patch };
  const resultChanged = 'result' in patch && patch.result?.finalCode !== data.result?.finalCode;
  const careerChanged = 'career' in patch && patch.career !== data.career;
  if (resultChanged && !('career' in patch)) next.career = '';
  if (resultChanged || careerChanged) {
    if (!('messages' in patch)) next.messages = [];
    if (!('roadmap' in patch)) next.roadmap = null;
    if (!('board' in patch)) next.board = null;
    if (!('song' in patch)) next.song = null;
  }
  if ('board' in patch && patch.board?.cardId !== data.board?.cardId && !('song' in patch)) {
    next.song = null;
  }
  return next;
}
