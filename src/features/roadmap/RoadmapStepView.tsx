import type { JSX } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack } from '@astryxdesign/core/HStack';
import { Icon } from '@astryxdesign/core/Icon';
import { List, ListItem } from '@astryxdesign/core/List';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Text } from '@astryxdesign/core/Text';
import { Token } from '@astryxdesign/core/Token';
import { VStack } from '@astryxdesign/core/VStack';
import { PrinterIcon } from '@heroicons/react/24/outline';
import { useFlow } from '../../flow/FlowContext';
import { StepFrame } from '../../flow/StepFrame';
import { useRoadmap } from '../../flow/jobs';

const STAGE_ORDER = ['중3', '고1', '고2', '고3'] as const;

function getStageSubtitle(stage: string): string {
  switch (stage.trim()) {
    case '중3':
      return '진로 기초 탐색 · 고교 선택 준비';
    case '고1':
      return '핵심 과목 파악 · 동아리 시작';
    case '고2':
      return '선택 과목 심화 · 탐구 활동';
    case '고3':
      return '학과·전형 확정 · 최종 마무리';
    default:
      return '단계별 실천 활동';
  }
}

export function RoadmapStepView(): JSX.Element {
  const { data, go } = useFlow();
  const { roadmap, isLoading, error, generate } = useRoadmap();

  const career = data.career.trim();
  const hasChatHistory = data.messages.some((msg) => msg.role === 'coach');

  const orderedStages = Array.isArray(roadmap?.highSchoolRoadmap)
    ? [...roadmap.highSchoolRoadmap].sort((a, b) => {
        const idxA = STAGE_ORDER.indexOf(
          a.stage.trim() as (typeof STAGE_ORDER)[number],
        );
        const idxB = STAGE_ORDER.indexOf(
          b.stage.trim() as (typeof STAGE_ORDER)[number],
        );
        const safeA = idxA === -1 ? 99 : idxA;
        const safeB = idxB === -1 ? 99 : idxB;
        return safeA - safeB;
      })
    : [];
  const majors = Array.isArray(roadmap?.recommendedMajors)
    ? roadmap.recommendedMajors
    : [];
  const certifications = Array.isArray(roadmap?.certifications)
    ? roadmap.certifications
    : [];

  const disabledHint = isLoading
    ? '로드맵을 만들고 있어요. 기다리는 동안 꿈보드로 먼저 가도 돼요.'
    : !roadmap
      ? '먼저 위에서 로드맵을 만들면 다시 만들 수 있어요.'
      : undefined;

  return (
    <StepFrame
      title={`${roadmap?.focusJob || career} 진로 로드맵`}
      description={
        roadmap ? undefined : '중3부터 고3까지 학년별 준비 순서를 정리해요.'
      }
      disabledHint={disabledHint}
      secondary={{
        label: '로드맵 다시 만들기',
        isDisabled: !roadmap || isLoading,
        isLoading: Boolean(roadmap && isLoading),
        onClick: () => void generate(),
      }}
      primary={{
        label: '꿈보드 만들기',
        onClick: () => go('board'),
      }}
    >
      {error ? (
        <Banner
          status="error"
          title="로드맵을 만들지 못했어요"
          description={error}
          endContent={
            <Button
              variant="secondary"
              size="sm"
              label="다시 시도"
              onClick={() => void generate()}
            />
          }
        />
      ) : null}

      {isLoading ? (
        <Card variant="blue" padding={5} width="100%">
          <VStack align="center" gap={3} width="100%">
            <Spinner size="lg" aria-label="중3~고3 진로 로드맵 생성 중" />
            <Heading level={2} justify="center" textWrap="balance">
              {career} 로드맵을 만들고 있어요
            </Heading>
            <VStack width="100%" maxWidth="18rem">
              <ProgressBar
                label="진로 로드맵 생성 진행 중"
                isIndeterminate
                variant="accent"
                isLabelHidden
              />
            </VStack>
            <Text type="supporting" color="primary" justify="center">
              약 10~20초 걸려요.
            </Text>
            <Text
              type="supporting"
              color="secondary"
              justify="center"
              textWrap="pretty"
            >
              기다리는 동안 위 단계 표시에서 다른 단계를 보고 와도 괜찮아요.
              돌아오면 만들던 로드맵이 그대로 이어집니다.
            </Text>
          </VStack>
        </Card>
      ) : !roadmap ? (
        <Card padding={4} width="100%">
          <VStack gap={3} width="100%">
            <Text type="body" color="secondary" textWrap="pretty">
              {hasChatHistory
                ? '방금 AI 코치와 나눈 질문 내용과 커리어넷 학과 정보를 함께 담아 중3부터 고3까지 준비 순서를 정리해 드려요.'
                : '고른 직업과 성향을 바탕으로 중3부터 고3까지 학년별 실천 순서를 정리해 드려요.'}
            </Text>

            <List density="compact" listStyle="decimal" edge="flush">
              <ListItem
                label={
                  <Text type="body">중3 · 고1 · 고2 · 고3 학년별 실천 활동</Text>
                }
              />
              <ListItem
                label={
                  <Text type="body">추천 대학 학과와 고등학교 선택 과목</Text>
                }
              />
              <ListItem
                label={<Text type="body">도움이 되는 자격과 추천 활동</Text>}
              />
            </List>

            <Button
              variant="primary"
              size="lg"
              width="100%"
              label="로드맵 만들기"
              onClick={() => void generate()}
            />
          </VStack>
        </Card>
      ) : (
        <VStack gap={3} width="100%">
          {/* Single Summary Paragraph */}
          {roadmap.summary ? (
            <Card variant="blue" padding={4} width="100%">
              <Text type="body" color="primary" textWrap="pretty">
                {roadmap.summary}
              </Text>
            </Card>
          ) : null}

          {/* Ordered Grade Stages (중3 -> 고1 -> 고2 -> 고3) */}
          {orderedStages.map((step) => {
            const activities = Array.isArray(step.activities)
              ? step.activities
              : [];
            return (
              <Card key={step.stage} padding={4} width="100%">
                <VStack gap={2} width="100%">
                  <HStack gap={2} align="center" wrap="wrap">
                    <Token size="sm" color="blue" label={step.stage} />
                    <Text type="label" weight="bold">
                      {getStageSubtitle(step.stage)}
                    </Text>
                  </HStack>
                  <List density="compact" listStyle="disc" edge="flush">
                    {activities.map((activity, idx) => (
                      <ListItem
                        key={`${step.stage}-${idx}`}
                        label={
                          <Text type="body" textWrap="pretty">
                            {activity}
                          </Text>
                        }
                      />
                    ))}
                  </List>
                </VStack>
              </Card>
            );
          })}

          {/* Recommended Majors */}
          {majors.length > 0 ? (
            <VStack gap={3} width="100%">
              <Heading level={2}>추천 학과와 선택 과목</Heading>
              {majors.map((major) => {
                const mainSubjects = Array.isArray(major.mainSubjects)
                  ? major.mainSubjects
                  : [];
                return (
                  <Card key={major.majorName} padding={4} width="100%">
                    <VStack gap={2} width="100%">
                      <HStack justify="between" align="start" gap={2}>
                        <Heading level={3}>{major.majorName}</Heading>
                        {major.isFromCareerNet ? (
                          <Token size="sm" color="blue" label="커리어넷" />
                        ) : null}
                      </HStack>
                      {major.whyFit ? (
                        <Text type="body" color="secondary" textWrap="pretty">
                          {major.whyFit}
                        </Text>
                      ) : null}
                      {mainSubjects.length > 0 ? (
                        <HStack wrap="wrap" gap={1.5}>
                          {mainSubjects.map((subject) => (
                            <Token
                              key={subject}
                              size="sm"
                              color="teal"
                              label={subject}
                            />
                          ))}
                        </HStack>
                      ) : null}
                    </VStack>
                  </Card>
                );
              })}
            </VStack>
          ) : null}

          {/* Certifications */}
          {certifications.length > 0 ? (
            <Card padding={4} width="100%">
              <VStack gap={2} width="100%">
                <Heading level={3}>관련 자격 · 추천 활동</Heading>
                <HStack wrap="wrap" gap={1.5}>
                  {certifications.map((cert) => (
                    <Token key={cert} size="sm" color="teal" label={cert} />
                  ))}
                </HStack>
              </VStack>
            </Card>
          ) : null}

          {roadmap.encouragement ? (
            <Banner
              status="info"
              title="응원 한마디"
              description={roadmap.encouragement}
            />
          ) : null}

          <HStack gap={2} wrap="wrap" width="100%">
            <Button
              variant="secondary"
              size="sm"
              icon={<Icon icon={PrinterIcon} size="sm" />}
              label="인쇄 · PDF 저장"
              onClick={() => window.print()}
            />
          </HStack>
        </VStack>
      )}
    </StepFrame>
  );
}
