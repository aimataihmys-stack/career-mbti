import { useCallback, useEffect, useRef, useState, type JSX } from 'react';
import { Avatar } from '@astryxdesign/core/Avatar';
import { Card } from '@astryxdesign/core/Card';
import { ClickableCard } from '@astryxdesign/core/ClickableCard';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { Divider } from '@astryxdesign/core/Divider';
import { HStack } from '@astryxdesign/core/HStack';
import { Heading } from '@astryxdesign/core/Heading';
import { Icon } from '@astryxdesign/core/Icon';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { Spinner } from '@astryxdesign/core/Spinner';
import { StackItem } from '@astryxdesign/core/Stack';
import { Text } from '@astryxdesign/core/Text';
import { Token } from '@astryxdesign/core/Token';
import { VStack } from '@astryxdesign/core/VStack';
import { CheckCircleIcon } from '@heroicons/react/24/solid';
import {
  ConfirmResetDialog,
  buildQuizRetakeMessage,
  getExistingWorkLabels,
} from '../../components/ConfirmResetDialog';
import {
  ALPHABET_MEANING,
  CHARACTER_FIELDS,
  FIELD_DATA,
  QUESTIONS,
  TRAIT_INFO,
  calculateMbtiResult,
  objectJosa,
  resolveResultCharacter,
} from '../../data/mbti-data';
import { useFlow } from '../../flow/FlowContext';
import { StepFrame } from '../../flow/StepFrame';
import {
  FIELD_COLOR_VARIANT,
  type FieldColorVariant,
} from '../../theme/krdsStudentTheme';
import type { FieldKey, MbtiResult, ScoreKey } from '../../types/career';
import { CodeHighlightsStrip } from '../result/CodeHighlightsStrip';
import { SchoolLifeTabPanel } from '../result/SchoolLifeTabPanel';
import { WeaponsTabPanel } from '../result/WeaponsTabPanel';

export interface QuizStepViewProps {
  /** 상단 이전 버튼이 단계 이동 전에 앞 문항으로 먼저 돌아가게 연결한다. */
  onRegisterBack: (handler: (() => boolean) | null) => void;
}

interface QuestionVisual {
  field: FieldKey;
  color: FieldColorVariant;
}

const QUESTION_VISUALS: readonly QuestionVisual[] = [
  { field: 'media', color: 'blue' },
  { field: 'tech', color: 'cyan' },
  { field: 'idea', color: 'yellow' },
  { field: 'explore', color: 'teal' },
  { field: 'nature', color: 'green' },
  { field: 'heart', color: 'orange' },
  { field: 'action', color: 'red' },
  { field: 'art', color: 'pink' },
  { field: 'media', color: 'blue' },
  { field: 'idea', color: 'yellow' },
];

const AUTO_ADVANCE_MS = 220;
const ANALYZE_DURATION_MS = 450;
const REDUCED_MOTION_DELAY_MS = 20;

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

function readQuestionIndexFromLocation(total: number): number | null {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('q');
  if (!raw) return null;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > total) return null;
  return parsed - 1;
}

function quizUrl(index: number | null): string {
  const path = typeof window !== 'undefined' ? window.location.pathname : '/';
  if (index === null || index <= 0) {
    return `${path}?step=quiz`;
  }
  return `${path}?step=quiz&q=${index + 1}`;
}

function focusStepHeading(): void {
  window.requestAnimationFrame(() => {
    const heading = document.querySelector<HTMLElement>(
      '#main-content [data-step-heading="true"], #main-content h1',
    );
    heading?.focus({ preventScroll: true });
  });
}

export function QuizStepView({ onRegisterBack }: QuizStepViewProps): JSX.Element {
  const { data, update, go } = useFlow();
  const totalQuestions = QUESTIONS.length;

  const [currentIndex, setCurrentIndex] = useState<number>(
    () => readQuestionIndexFromLocation(totalQuestions) ?? 0,
  );
  const [answers, setAnswers] = useState<Array<ScoreKey | undefined>>(() =>
    Array.from({ length: totalQuestions }, () => undefined),
  );
  const [isRetaking, setIsRetaking] = useState<boolean>(
    () =>
      data.result === null ||
      readQuestionIndexFromLocation(totalQuestions) !== null,
  );
  const [hasSessionAnswers, setHasSessionAnswers] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [reactNonce, setReactNonce] = useState(0);
  const [isReacting, setIsReacting] = useState(false);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [confirmRetakeOpen, setConfirmRetakeOpen] = useState(false);
  const [pendingResult, setPendingResult] = useState<MbtiResult | null>(null);

  const advanceTimerRef = useRef<number | null>(null);
  const analyzeTimerRef = useRef<number | null>(null);
  const retakeConfirmedRef = useRef(false);
  const dataRef = useRef(data);
  dataRef.current = data;

  const showingResult = data.result !== null && !isRetaking && !isAnalyzing;
  const hasDownstreamWork =
    getExistingWorkLabels(data).length > 0 || data.career.trim() !== '';

  const clearPendingTimers = useCallback(() => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    if (analyzeTimerRef.current !== null) {
      window.clearTimeout(analyzeTimerRef.current);
      analyzeTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearPendingTimers, [clearPendingTimers]);

  useEffect(() => {
    if (data.result === null) {
      setIsRetaking(true);
      setIsDetailOpen(false);
      retakeConfirmedRef.current = false;
      if (readQuestionIndexFromLocation(totalQuestions) === null) {
        setCurrentIndex(0);
        setAnswers(Array.from({ length: totalQuestions }, () => undefined));
        setHasSessionAnswers(false);
      }
    }
  }, [data.result, totalQuestions]);

  const moveToQuestion = useCallback((nextIndex: number, pushHistory: boolean) => {
    setCurrentIndex(nextIndex);
    if (pushHistory) {
      window.history.pushState(
        { quizIndex: nextIndex },
        '',
        quizUrl(nextIndex),
      );
    }
    focusStepHeading();
  }, []);

  const commitQuizResult = useCallback(
    (computed: MbtiResult) => {
      update({ result: computed });
      retakeConfirmedRef.current = false;
      setHasSessionAnswers(true);
      setIsRetaking(false);
      setIsAnalyzing(false);
      setIsDetailOpen(false);
      setPendingResult(null);
      window.history.pushState({ quizView: 'result' }, '', quizUrl(null));
      focusStepHeading();
    },
    [update],
  );

  const triggerAnalysis = useCallback(
    (finalAnswers: readonly (ScoreKey | undefined)[]) => {
      clearPendingTimers();
      setIsAnalyzing(true);
      const waitMs = prefersReducedMotion()
        ? REDUCED_MOTION_DELAY_MS
        : ANALYZE_DURATION_MS;
      analyzeTimerRef.current = window.setTimeout(() => {
        analyzeTimerRef.current = null;
        const computed: MbtiResult = calculateMbtiResult(finalAnswers);
        const current = dataRef.current;
        const wouldResetExisting =
          current.result !== null &&
          computed.finalCode !== current.result.finalCode &&
          (getExistingWorkLabels(current).length > 0 ||
            current.career.trim() !== '');

        if (wouldResetExisting && !retakeConfirmedRef.current) {
          setIsAnalyzing(false);
          setPendingResult(computed);
          return;
        }
        commitQuizResult(computed);
      }, waitMs);
    },
    [clearPendingTimers, commitQuizResult],
  );

  // Sync browser/phone back button across Q1..Q10 and Result within Step 1.
  useEffect(() => {
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      if (params.get('step') !== 'quiz') return;

      clearPendingTimers();
      setIsAnalyzing(false);
      setIsReacting(false);

      const qIdx = readQuestionIndexFromLocation(totalQuestions);
      const historyState = window.history.state as {
        quizView?: unknown;
        quizIndex?: unknown;
      } | null;

      if (qIdx !== null) {
        setIsRetaking(true);
        setCurrentIndex(qIdx);
        focusStepHeading();
        return;
      }

      if (dataRef.current.result !== null && historyState?.quizView === 'result') {
        setIsRetaking(false);
        focusStepHeading();
        return;
      }

      if (
        dataRef.current.result !== null &&
        historyState?.quizIndex === undefined
      ) {
        setIsRetaking(false);
        focusStepHeading();
        return;
      }

      setCurrentIndex(0);
      focusStepHeading();
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [clearPendingTimers, totalQuestions]);

  const handlePrevQuestion = useCallback((): boolean => {
    if (isAnalyzing) return true;

    if (showingResult) {
      if (!hasSessionAnswers) return false;
      const state = window.history.state as { quizView?: unknown } | null;
      if (state?.quizView === 'result') {
        window.history.back();
      } else {
        setIsRetaking(true);
        setCurrentIndex(totalQuestions - 1);
        window.history.replaceState(
          { quizIndex: totalQuestions - 1 },
          '',
          quizUrl(totalQuestions - 1),
        );
        focusStepHeading();
      }
      return true;
    }

    if (currentIndex <= 0) return false;

    clearPendingTimers();
    setIsReacting(false);
    const prevIdx = currentIndex - 1;
    const state = window.history.state as { quizIndex?: unknown } | null;
    if (state?.quizIndex === currentIndex) {
      window.history.back();
    } else {
      window.history.replaceState(
        { quizIndex: prevIdx },
        '',
        quizUrl(prevIdx),
      );
      setCurrentIndex(prevIdx);
      focusStepHeading();
    }
    return true;
  }, [
    clearPendingTimers,
    currentIndex,
    hasSessionAnswers,
    isAnalyzing,
    showingResult,
    totalQuestions,
  ]);

  useEffect(() => {
    onRegisterBack(handlePrevQuestion);
    return () => onRegisterBack(null);
  }, [handlePrevQuestion, onRegisterBack]);

  const question = QUESTIONS[currentIndex];
  const visual = QUESTION_VISUALS[currentIndex % QUESTION_VISUALS.length];
  const character = CHARACTER_FIELDS[visual.field];
  const selectedType = answers[currentIndex];
  const isLastQuestion = currentIndex === totalQuestions - 1;
  const isHalfway = currentIndex === 5;
  const progressPercent = Math.round(((currentIndex + 1) / totalQuestions) * 100);

  const handleSelectOption = useCallback(
    (optionType: ScoreKey) => {
      if (isAnalyzing) return;
      clearPendingTimers();

      const nextAnswers = [...answers];
      nextAnswers[currentIndex] = optionType;
      setAnswers(nextAnswers);
      setHasSessionAnswers(true);

      const reduced = prefersReducedMotion();
      if (!reduced) {
        setIsReacting(true);
        setReactNonce((n) => n + 1);
      }

      if (isLastQuestion) {
        advanceTimerRef.current = window.setTimeout(() => {
          advanceTimerRef.current = null;
          setIsReacting(false);
          triggerAnalysis(nextAnswers);
        }, reduced ? 0 : AUTO_ADVANCE_MS);
        return;
      }

      const nextIndex = Math.min(currentIndex + 1, totalQuestions - 1);
      advanceTimerRef.current = window.setTimeout(() => {
        advanceTimerRef.current = null;
        setIsReacting(false);
        moveToQuestion(nextIndex, true);
      }, reduced ? 0 : AUTO_ADVANCE_MS);
    },
    [
      answers,
      clearPendingTimers,
      currentIndex,
      isAnalyzing,
      isLastQuestion,
      moveToQuestion,
      totalQuestions,
      triggerAnalysis,
    ],
  );

  const handleNextQuestion = useCallback(() => {
    if (isAnalyzing || !answers[currentIndex]) return;
    clearPendingTimers();
    setIsReacting(false);
    if (isLastQuestion) {
      triggerAnalysis(answers);
      return;
    }
    moveToQuestion(Math.min(currentIndex + 1, totalQuestions - 1), true);
  }, [
    answers,
    clearPendingTimers,
    currentIndex,
    isAnalyzing,
    isLastQuestion,
    moveToQuestion,
    totalQuestions,
    triggerAnalysis,
  ]);

  const beginRetake = useCallback(() => {
    clearPendingTimers();
    setAnswers(Array.from({ length: totalQuestions }, () => undefined));
    setHasSessionAnswers(false);
    setIsDetailOpen(false);
    setIsRetaking(true);
    setCurrentIndex(0);
    window.history.pushState(
      { quizIndex: 0 },
      '',
      `${window.location.pathname}?step=quiz&q=1`,
    );
    focusStepHeading();
  }, [clearPendingTimers, totalQuestions]);

  const handleRequestRetake = useCallback(() => {
    if (hasDownstreamWork) {
      setConfirmRetakeOpen(true);
      return;
    }
    beginRetake();
  }, [beginRetake, hasDownstreamWork]);

  // Keyboard shortcuts (1/2/3, Left/Right) during questions
  useEffect(() => {
    if (isAnalyzing || showingResult || confirmRetakeOpen || pendingResult) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        isEditableEventTarget(event.target)
      ) {
        return;
      }

      if (event.key === 'ArrowLeft') {
        if (currentIndex > 0) {
          event.preventDefault();
          handlePrevQuestion();
        }
      } else if (event.key === 'ArrowRight') {
        if (answers[currentIndex]) {
          event.preventDefault();
          handleNextQuestion();
        }
      } else if (event.key === '1' || event.key === '2' || event.key === '3') {
        const option = QUESTIONS[currentIndex]?.options[Number(event.key) - 1];
        if (option) {
          event.preventDefault();
          handleSelectOption(option.type);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    answers,
    confirmRetakeOpen,
    currentIndex,
    handleNextQuestion,
    handlePrevQuestion,
    handleSelectOption,
    isAnalyzing,
    pendingResult,
    showingResult,
  ]);

  if (isAnalyzing) {
    return (
      <StepFrame
        title="나의 6자리 직업 코드를 정리하고 있어요"
        description="10개 응답을 바탕으로 대표 강점과 어울리는 직업을 바로 보여 드릴게요."
      >
        <Card variant="blue" padding={5} width="100%">
          <VStack align="center" justify="center" gap={4} paddingBlock={4}>
            <Spinner size="lg" aria-label="직업 코드 분석 중" />
            <VStack width="100%" maxWidth="18rem">
              <ProgressBar
                label="직업 코드 분석 진행 중"
                isIndeterminate
                variant="accent"
                isLabelHidden
              />
            </VStack>
          </VStack>
        </Card>
      </StepFrame>
    );
  }

  if (showingResult && data.result) {
    const result = data.result;
    const resultChar = resolveResultCharacter(result.primaryField);
    const fieldColor = FIELD_COLOR_VARIANT[result.primaryField];
    const field1 = FIELD_DATA[result.primaryField];
    const primaryMeaning = ALPHABET_MEANING[result.primaryTrait];
    const primaryInfo = TRAIT_INFO[result.primaryTrait];
    const oneLineHeadline = `${primaryMeaning.full}${objectJosa(primaryMeaning.full)} 지닌 ${field1.title}`;

    const topStrengths = [
      { rank: 1, key: result.primaryTrait, color: fieldColor },
      { rank: 2, key: result.secondaryTrait, color: 'blue' as const },
      { rank: 3, key: result.tertiaryTrait, color: 'teal' as const },
    ];

    return (
      <StepFrame
        title={result.finalCode}
        description={oneLineHeadline}
        secondary={{
          label: '다시 검사',
          onClick: handleRequestRetake,
        }}
        primary={{
          label: '어울리는 직업 보기',
          onClick: () => go('career'),
        }}
      >
        <Card variant={fieldColor} padding={4} elevation="low" width="100%">
          <VStack gap={3} width="100%">
            <HStack gap={3} align="center" width="100%">
              <StackItem size="static">
                <Avatar
                  size={72}
                  shape="circle"
                  src={resultChar.src}
                  name={resultChar.label}
                  alt={resultChar.alt}
                  tooltip={false}
                />
              </StackItem>
              <StackItem size="fill">
                <VStack gap={1} width="100%">
                  <HStack gap={1.5} align="center" wrap="wrap">
                    <Token color={fieldColor} size="sm" label={resultChar.label} />
                    <Token color="default" size="sm" label={result.finalCode} />
                  </HStack>
                  <Heading level={2} textWrap="balance">
                    {field1.title}
                  </Heading>
                </VStack>
              </StackItem>
            </HStack>

            <Text type="body" color="primary" as="p" textWrap="pretty">
              {primaryInfo.desc}
            </Text>

            <VStack gap={1.5} width="100%">
              <Text type="label" weight="bold" color="primary">
                나의 강점 3가지
              </Text>
              <HStack gap={1.5} wrap="wrap">
                {topStrengths.map(({ rank, key, color }) => (
                  <Token
                    key={`${rank}-${key}`}
                    size="sm"
                    color={color}
                    label={`${rank}위 ${ALPHABET_MEANING[key].name} (${key})`}
                  />
                ))}
              </HStack>
            </VStack>
          </VStack>
        </Card>

        <Card padding={3} width="100%">
          <Collapsible
            isOpen={isDetailOpen}
            onOpenChange={setIsDetailOpen}
            trigger={
              <VStack gap={0.5} width="100%">
                <Text type="label" weight="bold" color="primary">
                  자세한 결과 펼쳐 보기
                </Text>
                <Text type="supporting" color="secondary">
                  6자리 코드 풀이 · 강점 설명 · 추천 동아리
                </Text>
              </VStack>
            }
          >
            <VStack gap={4} paddingBlockStart={3} width="100%">
              <CodeHighlightsStrip result={result} />
              <Divider variant="subtle" />
              <WeaponsTabPanel result={result} />
              <Divider variant="subtle" />
              <SchoolLifeTabPanel result={result} />
            </VStack>
          </Collapsible>
        </Card>

        <ConfirmResetDialog
          isOpen={confirmRetakeOpen}
          title="검사를 다시 할까요?"
          message={buildQuizRetakeMessage(data)}
          onKeep={() => setConfirmRetakeOpen(false)}
          onConfirm={() => {
            setConfirmRetakeOpen(false);
            retakeConfirmedRef.current = true;
            beginRetake();
          }}
        />
      </StepFrame>
    );
  }

  return (
    <StepFrame title="">
      <VStack gap={2} width="100%">
        <HStack justify="between" align="center" gap={2} width="100%">
          <Text type="large" weight="bold" color="accent" hasTabularNumbers>
            {`${currentIndex + 1} / ${totalQuestions}`}
          </Text>
          <Token
            label={isHalfway ? '절반 왔어요!' : question.categoryLabel}
            size="sm"
            color={isHalfway ? 'green' : visual.color}
          />
        </HStack>
        <ProgressBar
          label={`직업 MBTI 진행률 ${currentIndex + 1} / ${totalQuestions}`}
          value={progressPercent}
          max={100}
          variant="accent"
          isLabelHidden
        />
      </VStack>

      <Card variant={visual.color} padding={4} elevation="low" width="100%">
        <VStack align="center" gap={3} width="100%">
          <VStack
            key={`char-${currentIndex}-${reactNonce}`}
            align="center"
            className={isReacting ? 'krds-quiz-char-react' : undefined}
          >
            <Avatar
              src={character.src}
              name={character.label}
              alt={character.alt}
              size={128}
              shape="circle"
              tooltip={false}
            />
          </VStack>
          <h1
            className="quiz-hero__title"
            tabIndex={-1}
            data-step-heading="true"
          >
            {question.text}
          </h1>
          {currentIndex === 0 ? (
            <p className="quiz-hero__tip">보기를 누르면 바로 넘어가요.</p>
          ) : null}
        </VStack>
      </Card>

      <VStack gap={3} width="100%">
        {question.options.map((option, idx) => {
          const isSelected = selectedType === option.type;

          return (
            <ClickableCard
              key={`${question.id}-${option.type}`}
              label={`${idx + 1}번 선택: ${option.text}${isSelected ? ' (선택됨)' : ''}`}
              variant={isSelected ? visual.color : 'default'}
              elevation={isSelected ? 'low' : 'none'}
              padding={4}
              width="100%"
              onClick={() => handleSelectOption(option.type)}
            >
              <HStack align="center" gap={3} width="100%">
                <StackItem size="static">
                  <Text type="display-3" aria-hidden="true">
                    {option.emoji}
                  </Text>
                </StackItem>
                <StackItem size="fill">
                  <Text
                    type="large"
                    weight={isSelected ? 'bold' : 'semibold'}
                    color={isSelected ? 'accent' : 'primary'}
                    textWrap="pretty"
                  >
                    {option.text}
                  </Text>
                </StackItem>
                {isSelected ? (
                  <StackItem size="static">
                    <Icon icon={CheckCircleIcon} size="lg" color="accent" />
                  </StackItem>
                ) : null}
              </HStack>
            </ClickableCard>
          );
        })}
      </VStack>

      <ConfirmResetDialog
        isOpen={pendingResult !== null}
        title="검사 결과를 바꿀까요?"
        message={buildQuizRetakeMessage(data)}
        onKeep={() => {
          setPendingResult(null);
          setIsRetaking(false);
          window.history.replaceState({ quizView: 'result' }, '', quizUrl(null));
          focusStepHeading();
        }}
        onConfirm={() => {
          if (pendingResult) {
            commitQuizResult(pendingResult);
          }
        }}
      />
    </StepFrame>
  );
}
