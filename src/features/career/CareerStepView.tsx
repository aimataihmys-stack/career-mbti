import { Fragment, useEffect, useState, type JSX } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Divider } from '@astryxdesign/core/Divider';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack } from '@astryxdesign/core/HStack';
import { Icon } from '@astryxdesign/core/Icon';
import { Spinner } from '@astryxdesign/core/Spinner';
import { StackItem } from '@astryxdesign/core/Stack';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Token } from '@astryxdesign/core/Token';
import { VStack } from '@astryxdesign/core/VStack';
import { MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import { CheckCircleIcon } from '@heroicons/react/24/solid';
import {
  ConfirmResetDialog,
  buildCareerChangeMessage,
  getExistingWorkLabels,
} from '../../components/ConfirmResetDialog';
import { getRecommendedJobNames } from '../../data/mbti-data';
import { useFlow } from '../../flow/FlowContext';
import { StepFrame } from '../../flow/StepFrame';
import { useCareers } from '../../flow/jobs';
import type { StepId } from '../../flow/steps';
import { JobDetailDialog } from './JobDetailDialog';

interface PendingCareerChange {
  career: string;
  target: Extract<StepId, 'coach' | 'board'>;
}

export function CareerStepView(): JSX.Element {
  const { data, update, go } = useFlow();
  const {
    careers,
    isLoading,
    error,
    retry,
    search,
    clearSearch,
    lastQuery,
    searchResult,
    isSearching,
    searchError,
    openDetail,
    closeDetail,
    detailTarget,
    detail,
    isDetailLoading,
    detailError,
  } = useCareers();

  const [selectedCareer, setSelectedCareer] = useState<string>(data.career);
  const [query, setQuery] = useState<string>(lastQuery);
  const [pendingChange, setPendingChange] =
    useState<PendingCareerChange | null>(null);

  useEffect(() => {
    setSelectedCareer(data.career);
  }, [data.career]);

  const result = data.result;
  if (!result) {
    return (
      <StepFrame title="진로 선택" description="먼저 검사를 완료해 주세요.">
        <EmptyState
          isCompact
          title="검사 결과가 필요해요"
          description="10문항 검사를 마치면 어울리는 직업을 추천해 드려요."
        />
      </StepFrame>
    );
  }

  const quickRecommended = getRecommendedJobNames(result);
  const trimmedSelection = selectedCareer.trim();
  const existingWorkLabels = getExistingWorkLabels(data);

  const requestProceed = (target: Extract<StepId, 'coach' | 'board'>) => {
    if (!trimmedSelection) return;
    const confirmedCareer = data.career.trim();
    const isChangingWithWork =
      Boolean(confirmedCareer) &&
      trimmedSelection !== confirmedCareer &&
      existingWorkLabels.length > 0;

    if (isChangingWithWork) {
      setPendingChange({ career: trimmedSelection, target });
      return;
    }

    update({ career: trimmedSelection });
    go(target);
  };

  const handleConfirmChange = () => {
    if (!pendingChange) return;
    const { career, target } = pendingChange;
    setPendingChange(null);
    update({ career });
    go(target);
  };

  const handleKeepCurrent = () => {
    setPendingChange(null);
    setSelectedCareer(data.career);
  };

  const handleSearch = () => {
    const clean = query.trim();
    if (!clean) return;
    void search(clean);
  };

  const handleClearSearch = () => {
    setQuery('');
    clearSearch();
  };

  const hasSearchPanel = Boolean(
    lastQuery || isSearching || searchError || searchResult,
  );
  const searchJobs = searchResult?.jobs ?? [];
  const searchSuggestions = searchResult?.suggestions ?? [];

  return (
    <StepFrame
      title="어떤 직업을 알아볼까요?"
      description={`${result.fieldTitle1} 맞춤 추천 직업에서 하나를 눌러 골라 보세요.`}
      disabledHint={
        !trimmedSelection ? '직업을 하나 고르면 넘어갈 수 있어요.' : undefined
      }
      footStatus={trimmedSelection ? `고른 직업: ${trimmedSelection}` : undefined}
      secondary={{
        label: '꿈보드 만들기',
        isDisabled: !trimmedSelection,
        onClick: () => requestProceed('board'),
      }}
      primary={{
        label: 'AI 코치에게 묻기',
        isDisabled: !trimmedSelection,
        onClick: () => requestProceed('coach'),
      }}
    >
      {/* Recommended Jobs FIRST: whole-card selectable list */}
      <VStack gap={3} width="100%">
        {isLoading ? (
          <Card padding={5} width="100%">
            <VStack align="center" gap={3}>
              <Spinner
                size="md"
                label="어울리는 추천 직업을 불러오고 있어요..."
              />
            </VStack>
          </Card>
        ) : error ? (
          <Banner
            status="error"
            title="추천 직업을 불러오지 못했어요"
            description={error}
            endContent={
              <Button
                variant="secondary"
                size="sm"
                label="다시 시도"
                onClick={() => void retry()}
              />
            }
          />
        ) : careers.length === 0 ? (
          <EmptyState
            isCompact
            title="표시할 추천 직업이 아직 없어요"
            description="아래 다른 직업 찾기에서 관심 직업을 바로 골라 보세요."
            actions={
              <Button
                variant="secondary"
                size="sm"
                label="다시 불러오기"
                onClick={() => void retry()}
              />
            }
          />
        ) : (
          <VStack gap={2} width="100%">
            {careers.map((job) => {
              const isPicked = trimmedSelection === job.name;
              const oneLineSummary =
                job.summary ||
                '상세 보기에서 하는 일과 준비 방법을 확인할 수 있어요.';

              return (
                <div
                  key={`${job.seq ?? 'snap'}-${job.name}`}
                  className={
                    isPicked ? 'career-card career-card--selected' : 'career-card'
                  }
                >
                  <button
                    type="button"
                    className="career-card__select"
                    aria-pressed={isPicked}
                    onClick={() => setSelectedCareer(job.name)}
                  >
                    <span className="career-card__head">
                      <span className="career-card__name">{job.name}</span>
                      {isPicked ? (
                        <span className="career-card__picked">
                          <Icon icon={CheckCircleIcon} size="sm" color="inherit" />
                          <span>선택됨</span>
                        </span>
                      ) : null}
                    </span>
                    <p className="career-card__summary">{oneLineSummary}</p>
                  </button>

                  <button
                    type="button"
                    className="career-card__detail"
                    aria-label={`${job.name} 상세 보기`}
                    onClick={() =>
                      void openDetail({ seq: job.seq, name: job.name })
                    }
                  >
                    상세 보기
                  </button>
                </div>
              );
            })}
          </VStack>
        )}
      </VStack>

      {/* Search Section BELOW Recommended Jobs (keyword chips inside search) */}
      <Card variant="default" padding={4} width="100%">
        <VStack gap={3} width="100%">
          <Heading level={2}>다른 직업 찾기</Heading>

          <HStack gap={2} align="end" width="100%">
            <StackItem size="fill">
              <TextInput
                type="search"
                label="다른 직업 검색"
                isLabelHidden
                placeholder="직업 검색 (예: 웹툰 작가)"
                value={query}
                onChange={setQuery}
                onEnter={handleSearch}
                startIcon="search"
                hasClear
                enterKeyHint="search"
                width="100%"
              />
            </StackItem>
            <Button
              variant="secondary"
              label="검색"
              isLoading={isSearching}
              isDisabled={!query.trim()}
              onClick={handleSearch}
            />
          </HStack>

          <HStack wrap="wrap" gap={1.5}>
            {quickRecommended.map((jobName) => {
              const isPicked = trimmedSelection === jobName;
              return (
                <Token
                  key={jobName}
                  size="sm"
                  color={isPicked ? 'blue' : 'default'}
                  label={jobName}
                  onClick={() => setSelectedCareer(jobName)}
                />
              );
            })}
          </HStack>

          {hasSearchPanel ? (
            <VStack gap={3} width="100%">
              <Divider variant="subtle" />
              <HStack justify="between" align="center" gap={2} wrap="wrap">
                <HStack gap={1.5} align="center">
                  <Icon icon={MagnifyingGlassIcon} size="sm" color="accent" />
                  <Heading level={3}>&ldquo;{lastQuery}&rdquo; 검색 결과</Heading>
                </HStack>
                <Button
                  variant="ghost"
                  size="sm"
                  label="닫기"
                  onClick={handleClearSearch}
                />
              </HStack>

              {isSearching ? (
                <VStack align="center" paddingBlock={3}>
                  <Spinner
                    size="md"
                    label="커리어넷에서 직업을 찾고 있어요..."
                  />
                </VStack>
              ) : searchError ? (
                <Banner
                  status="error"
                  title="직업을 찾지 못했어요"
                  description={searchError}
                  endContent={
                    <Button
                      variant="secondary"
                      size="sm"
                      label="다시 시도"
                      onClick={() => void search(lastQuery)}
                    />
                  }
                />
              ) : searchResult ? (
                <VStack gap={2} width="100%">
                  {searchJobs.map((item) => {
                    const isPicked = trimmedSelection === item.name;
                    return (
                      <div
                        key={`${item.seq ?? 'job'}-${item.name}`}
                        className={
                          isPicked
                            ? 'career-card career-card--selected'
                            : 'career-card'
                        }
                      >
                        <button
                          type="button"
                          className="career-card__select"
                          aria-pressed={isPicked}
                          onClick={() => setSelectedCareer(item.name)}
                        >
                          <span className="career-card__head">
                            <span className="career-card__name">
                              {item.name}
                            </span>
                            {isPicked ? (
                              <span className="career-card__picked">
                                <Icon
                                  icon={CheckCircleIcon}
                                  size="sm"
                                  color="inherit"
                                />
                                <span>선택됨</span>
                              </span>
                            ) : null}
                          </span>
                        </button>
                        <button
                          type="button"
                          className="career-card__detail"
                          aria-label={`${item.name} 상세 보기`}
                          onClick={() =>
                            void openDetail({
                              seq: item.seq,
                              name: item.name,
                            })
                          }
                        >
                          상세 보기
                        </button>
                      </div>
                    );
                  })}

                  {searchSuggestions.length > 0 ? (
                    <VStack gap={2} width="100%">
                      {searchJobs.length > 0 ? (
                        <Divider variant="subtle" />
                      ) : null}
                      <Text type="label" weight="bold" color="secondary">
                        비슷한 직업 제안
                      </Text>
                      {searchSuggestions.map((sug, idx) => {
                        const isPicked = trimmedSelection === sug.name;
                        return (
                          <Fragment key={`${sug.seq ?? 'sug'}-${sug.name}-${idx}`}>
                            <div
                              className={
                                isPicked
                                  ? 'career-card career-card--selected'
                                  : 'career-card'
                              }
                            >
                              <button
                                type="button"
                                className="career-card__select"
                                aria-pressed={isPicked}
                                onClick={() => setSelectedCareer(sug.name)}
                              >
                                <span className="career-card__head">
                                  <span className="career-card__name">
                                    {sug.name}
                                  </span>
                                  {isPicked ? (
                                    <span className="career-card__picked">
                                      <Icon
                                        icon={CheckCircleIcon}
                                        size="sm"
                                        color="inherit"
                                      />
                                      <span>선택됨</span>
                                    </span>
                                  ) : null}
                                </span>
                                {sug.reason ? (
                                  <p className="career-card__summary">
                                    {sug.reason}
                                  </p>
                                ) : null}
                              </button>
                              <button
                                type="button"
                                className="career-card__detail"
                                aria-label={`${sug.name} 상세 보기`}
                                onClick={() =>
                                  void openDetail({
                                    seq: sug.seq,
                                    name: sug.name,
                                  })
                                }
                              >
                                상세 보기
                              </button>
                            </div>
                          </Fragment>
                        );
                      })}
                    </VStack>
                  ) : null}

                  {searchJobs.length === 0 && searchSuggestions.length === 0 ? (
                    <EmptyState
                      isCompact
                      title="커리어넷에서 딱 맞는 직업을 못 찾았어요"
                      description="검색한 이름을 그대로 골라 다음 단계로 갈 수도 있어요."
                      actions={
                        <Button
                          variant="secondary"
                          size="sm"
                          label={`"${lastQuery}" 그대로 고르기`}
                          onClick={() => setSelectedCareer(lastQuery)}
                        />
                      }
                    />
                  ) : null}
                </VStack>
              ) : null}
            </VStack>
          ) : null}
        </VStack>
      </Card>

      <JobDetailDialog
        isOpen={Boolean(detailTarget)}
        targetLabel={detailTarget?.name ?? ''}
        detail={detail}
        isLoading={isDetailLoading}
        error={detailError}
        onOpenChange={(open) => {
          if (!open) closeDetail();
        }}
        onRetry={() => {
          if (detailTarget) void openDetail(detailTarget);
        }}
        onChooseCareer={(jobName) => {
          closeDetail();
          setSelectedCareer(jobName);
        }}
      />

      <ConfirmResetDialog
        isOpen={pendingChange !== null}
        title="직업을 바꿀까요?"
        message={buildCareerChangeMessage(data)}
        onKeep={handleKeepCurrent}
        onConfirm={handleConfirmChange}
      />
    </StepFrame>
  );
}
