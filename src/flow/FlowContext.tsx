import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type JSX,
  type ReactNode,
} from 'react';
import {
  EMPTY_FLOW,
  STEP_IDS,
  applyPatch,
  canEnter,
  nearestStep,
  stepAfter,
  stepBefore,
  type FlowData,
  type StepId,
} from './steps';
import { loadFlow, saveFlow } from './storage';

export interface Flow {
  step: StepId;
  data: FlowData;
  update: (patch: Partial<FlowData>) => void;
  /** 단계 이동. 브라우저 방문 기록에 쌓여 휴대폰 뒤로가기로 돌아올 수 있다. */
  go: (step: StepId) => void;
  next: () => void;
  /** 이전 단계로. 첫 단계에서는 onExit를 부른다. */
  back: () => void;
  restart: () => void;
}

function initialState() {
  return {
    data: loadFlow(),
    profile: new AbortController(),
    career: new AbortController(),
    card: new AbortController(),
  };
}

interface JobSignals {
  profile: AbortSignal;
  career: AbortSignal;
  card: AbortSignal;
}

const FlowContext = createContext<(Flow & { signals: JobSignals }) | null>(null);

function isStepId(value: unknown): value is StepId {
  return typeof value === 'string' && (STEP_IDS as readonly string[]).includes(value);
}

function readStep(): StepId | null {
  const value = new URLSearchParams(window.location.search).get('step');
  return isStepId(value) ? value : null;
}

function stepUrl(step: StepId): string {
  return `${window.location.pathname}?step=${step}`;
}

function readTrail(): StepId[] {
  const state = window.history.state;
  const trail: unknown = state?.flowTrail;
  if (Array.isArray(trail) && trail.length < STEP_IDS.length && trail.every(isStepId)) return trail;
  return isStepId(state?.previousStep) ? [state.previousStep] : [];
}

function replaceStep(step: StepId, trail = readTrail()) {
  window.history.replaceState({
    ...window.history.state, flowTrail: trail, previousStep: trail.at(-1),
  }, '', stepUrl(step));
}

export function FlowProvider({
  children,
  onExit,
}: {
  children: ReactNode;
  onExit: () => void;
}): JSX.Element {
  const [state, setState] = useState(initialState);
  const [step, setStep] = useState(() => nearestStep(readStep() ?? 'quiz', state.data));
  const current = useRef(state);
  const position = useRef(step);
  const navigatingBack = useRef(false);

  const show = useCallback((target: StepId) => {
    position.current = target;
    setStep(target);
  }, []);

  const returnTo = useCallback((target: StepId) => {
    const trail = readTrail();
    const index = trail.lastIndexOf(target);
    if (index >= 0 && !navigatingBack.current) {
      navigatingBack.current = true;
      window.history.go(index - trail.length);
    } else {
      // 바로가기로 들어왔거나 중간 단계를 건너뛴 경우에만 현재 기록을 바꾼다.
      replaceStep(target, trail.filter((id) => STEP_IDS.indexOf(id) < STEP_IDS.indexOf(target)));
    }
    show(target);
  }, [show]);

  const update = useCallback((patch: Partial<FlowData>) => {
    const previous = current.current;
    const data = applyPatch(previous.data, patch);
    const changedProfile = data.result?.finalCode !== previous.data.result?.finalCode;
    const changedCareer = changedProfile || data.career !== previous.data.career;
    const changedCard = changedCareer || data.board?.cardId !== previous.data.board?.cardId;

    // 같은 이벤트에서 직업을 A → B → A로 바꿔도 원래 A의 응답은 버린다.
    if (changedProfile) previous.profile.abort();
    if (changedCareer) previous.career.abort();
    if (changedCard) previous.card.abort();
    current.current = {
      data,
      profile: changedProfile ? new AbortController() : previous.profile,
      career: changedCareer ? new AbortController() : previous.career,
      card: changedCard ? new AbortController() : previous.card,
    };
    setState(current.current);
    saveFlow(data);

    const allowed = nearestStep(position.current, data);
    if (allowed !== position.current) returnTo(allowed);
  }, [returnTo]);

  const go = useCallback((target: StepId) => {
    const from = position.current;
    const allowed = nearestStep(target, current.current.data);
    if (allowed === from || navigatingBack.current) return;
    if (STEP_IDS.indexOf(allowed) < STEP_IDS.indexOf(from)) {
      returnTo(allowed);
      return;
    }
    window.history.pushState({ previousStep: from, flowTrail: [...readTrail(), from] }, '', stepUrl(allowed));
    show(allowed);
  }, [returnTo, show]);

  const back = useCallback(() => {
    const target = stepBefore(step);
    if (target) go(target);
    else onExit();
  }, [go, onExit, step]);

  useLayoutEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (readStep() !== position.current && !window.location.hash && !params.has('tab') &&
        !params.has('song') && !/^\/m(?:\.html)?$/.test(window.location.pathname)) {
      replaceStep(position.current);
    }
    const handlePop = () => {
      navigatingBack.current = false;
      const requested = readStep();
      if (!requested || window.location.hash === '#gallery') {
        onExit();
        return;
      }
      const allowed = nearestStep(requested, current.current.data);
      if (allowed !== requested) replaceStep(allowed);
      show(allowed);
    };
    window.addEventListener('popstate', handlePop);
    return () => window.removeEventListener('popstate', handlePop);
  }, [onExit, show]);

  const flow = useMemo(() => ({
    step, data: state.data, update, go, back,
    signals: {
      profile: state.profile.signal,
      career: state.career.signal,
      card: state.card.signal,
    },
    next: () => {
      const target = stepAfter(step);
      if (target && canEnter(target, current.current.data)) go(target);
    },
    restart: () => {
      update(EMPTY_FLOW);
    },
  }), [back, go, state, step, update]);

  return <FlowContext.Provider value={flow}>{children}</FlowContext.Provider>;
}

function useCurrentFlow() {
  const flow = useContext(FlowContext);
  if (!flow) throw new Error('useFlow는 FlowProvider 안에서만 쓸 수 있어요.');
  return flow;
}

export function useFlow(): Flow {
  return useCurrentFlow();
}

export function useJobSignals(): JobSignals {
  return useCurrentFlow().signals;
}
