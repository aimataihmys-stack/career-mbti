import { useEffect, useRef, type JSX, type ReactNode } from 'react';
import { Icon } from '@astryxdesign/core/Icon';
import { Link } from '@astryxdesign/core/Link';
import { ChevronLeftIcon } from '@heroicons/react/24/outline';
import { useFlow } from '../../flow/FlowContext';
import { useBoard, useRoadmap, useSong } from '../../flow/jobs';
import {
  STEP_IDS,
  STEP_LABELS,
  canEnter,
  isDone,
  type StepId,
} from '../../flow/steps';

const SHORT_STEP_LABELS: Record<StepId, string> = {
  quiz: '검사',
  career: '진로',
  coach: 'AI',
  roadmap: '로드맵',
  board: '꿈보드',
  song: '진로송',
};

export interface FlowShellProps {
  galleryEnabled: boolean;
  /** 단계 내부 뒤로가기(예: 검사 앞 문항)가 우선 처리되면 true를 반환한다. */
  onBack: () => void;
  onOpenGallery: () => void;
  /** 첫 화면(LandingView)에서 방금 넘어왔을 때 첫 단계 제목으로 초점을 옮긴다. */
  focusOnMount?: boolean;
  children: ReactNode;
}

export function FlowShell({
  galleryEnabled,
  onBack,
  onOpenGallery,
  focusOnMount = false,
  children,
}: FlowShellProps): JSX.Element {
  const { step, data, go } = useFlow();
  const roadmapJob = useRoadmap();
  const boardJob = useBoard();
  const songJob = useSong();

  const mainRef = useRef<HTMLElement | null>(null);
  const prevStepRef = useRef<StepId | null>(null);

  const stepIndex = STEP_IDS.indexOf(step);

  // Move keyboard/screen-reader focus to the step heading whenever the step changes.
  useEffect(() => {
    const isInitialMount = prevStepRef.current === null;
    const stepChanged = prevStepRef.current !== null && prevStepRef.current !== step;
    prevStepRef.current = step;

    const main = mainRef.current;
    if (!main) return;

    const body = main.querySelector<HTMLElement>('.step-frame__body');
    if (body && stepChanged) {
      body.scrollTop = 0;
    }

    if (stepChanged || (isInitialMount && focusOnMount)) {
      const heading = main.querySelector<HTMLElement>(
        '[data-step-heading="true"], h1',
      );
      heading?.focus({ preventScroll: true });
    }
  }, [focusOnMount, step]);

  // Identify background generation running on another step so the user can jump back in one tap.
  const activeBackgroundJob: { targetStep: StepId; label: string } | null =
    boardJob.isGenerating && step !== 'board'
      ? { targetStep: 'board', label: '꿈보드 포스터를 만드는 중이에요' }
      : (songJob.isGenerating || songJob.isAttachingQr) && step !== 'song'
        ? {
            targetStep: 'song',
            label: songJob.isAttachingQr
              ? '포스터에 노래 QR을 넣는 중이에요'
              : '나만의 진로송을 만드는 중이에요',
          }
        : roadmapJob.isLoading && step !== 'roadmap'
          ? { targetStep: 'roadmap', label: '진로 로드맵을 만드는 중이에요' }
          : null;

  const busySteps = new Set<StepId>();
  if (roadmapJob.isLoading) busySteps.add('roadmap');
  if (boardJob.isGenerating) busySteps.add('board');
  if (songJob.isGenerating || songJob.isAttachingQr) busySteps.add('song');

  return (
    <div className="flow-shell">
      <Link href="#main-content" isStandalone>
        본문 바로가기
      </Link>

      <header className="flow-topbar">
        <div className="flow-topbar__inner">
          <div className="flow-topbar__row">
            <button
              type="button"
              className="flow-topbar__back"
              onClick={onBack}
            >
              <Icon icon={ChevronLeftIcon} size="sm" color="inherit" />
              <span>이전</span>
            </button>

            <span className="flow-topbar__step-label" aria-live="polite">
              {stepIndex + 1} / {STEP_IDS.length} · {STEP_LABELS[step]}
            </span>

            {galleryEnabled ? (
              <a
                href="#gallery"
                className="flow-topbar__gallery"
                onClick={(event) => {
                  event.preventDefault();
                  onOpenGallery();
                }}
              >
                갤러리
              </a>
            ) : (
              <span className="flow-topbar__spacer" aria-hidden="true" />
            )}
          </div>

          <nav className="flow-stepper" aria-label="6단계 진행 표시">
            <ol className="flow-stepper__list">
              {STEP_IDS.map((id, idx) => {
                const isCurrent = id === step;
                const completed = isDone(id, data);
                const reachable = canEnter(id, data);
                const isBusy = busySteps.has(id);

                const statusText = isCurrent
                  ? '현재 단계'
                  : isBusy
                    ? '진행 중'
                    : completed
                      ? '완료'
                      : reachable
                        ? '이동 가능'
                        : '앞 단계 필요';

                const className = [
                  'flow-stepper__btn',
                  isCurrent
                    ? 'flow-stepper__btn--current'
                    : reachable
                      ? 'flow-stepper__btn--reachable'
                      : '',
                ]
                  .filter(Boolean)
                  .join(' ');

                return (
                  <li key={id} className="flow-stepper__item">
                    <button
                      type="button"
                      className={className}
                      disabled={!reachable}
                      aria-current={isCurrent ? 'step' : undefined}
                      aria-label={`${idx + 1}단계 ${STEP_LABELS[id]} (${statusText})`}
                      onClick={() => {
                        if (!isCurrent && reachable) {
                          go(id);
                        }
                      }}
                    >
                      <span className="flow-stepper__num" aria-hidden="true">
                        {completed && !isCurrent ? '✓' : idx + 1}
                      </span>
                      <span
                        className="flow-stepper__text flow-stepper__text--short"
                        aria-hidden="true"
                      >
                        {SHORT_STEP_LABELS[id]}
                      </span>
                      <span
                        className="flow-stepper__text flow-stepper__text--full"
                        aria-hidden="true"
                      >
                        {STEP_LABELS[id]}
                      </span>
                      {isBusy ? (
                        <span
                          className="flow-stepper__busy-dot"
                          aria-hidden="true"
                        />
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>
        </div>

        {activeBackgroundJob ? (
          <div className="flow-bg-bar" role="status" aria-live="polite">
            <button
              type="button"
              className="flow-bg-bar__btn"
              onClick={() => go(activeBackgroundJob.targetStep)}
            >
              <span>{activeBackgroundJob.label}</span>
              <span className="flow-bg-bar__cta">
                {STEP_LABELS[activeBackgroundJob.targetStep]} 보기
              </span>
            </button>
          </div>
        ) : null}
      </header>

      <main id="main-content" className="flow-main" ref={mainRef}>
        {children}
      </main>
    </div>
  );
}
