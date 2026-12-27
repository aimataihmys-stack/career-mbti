import type { JSX } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack } from '@astryxdesign/core/HStack';
import { Layout, LayoutContent, LayoutFooter } from '@astryxdesign/core/Layout';
import { List, ListItem } from '@astryxdesign/core/List';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Text } from '@astryxdesign/core/Text';
import { Token } from '@astryxdesign/core/Token';
import { VStack } from '@astryxdesign/core/VStack';
import type { JobDetail } from '../../types/career';

export interface JobDetailDialogProps {
  isOpen: boolean;
  targetLabel: string;
  detail: JobDetail | null;
  isLoading: boolean;
  error: string | null;
  onOpenChange: (isOpen: boolean) => void;
  onRetry: () => void;
  onChooseCareer: (jobName: string) => void;
}

export function JobDetailDialog({
  isOpen,
  targetLabel,
  detail,
  isLoading,
  error,
  onOpenChange,
  onRetry,
  onChooseCareer,
}: JobDetailDialogProps): JSX.Element {
  const displayName = detail?.name || targetLabel || '직업 상세 정보';
  const hasMetrics = Boolean(
    detail && (detail.wage || detail.satisfaction || detail.forecast),
  );
  const works = Array.isArray(detail?.works) ? detail.works : [];
  const majors = Array.isArray(detail?.majors) ? detail.majors : [];
  const certs = Array.isArray(detail?.certs) ? detail.certs : [];
  const readySteps = Array.isArray(detail?.readySteps) ? detail.readySteps : [];

  return (
    <Dialog
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      width={520}
      maxHeight="84dvh"
      purpose="info"
    >
      <Layout
        header={
          <DialogHeader
            title={displayName}
            subtitle={detail ? '커리어넷 직업 정보' : '직업 상세 정보를 확인해요'}
            onOpenChange={onOpenChange}
          />
        }
        content={
          <LayoutContent>
            {isLoading ? (
              <VStack align="center" gap={3} paddingBlock={6}>
                <Spinner
                  size="md"
                  label="커리어넷 직업 상세를 불러오고 있어요..."
                />
              </VStack>
            ) : error ? (
              <Banner
                status="error"
                title="직업 상세 정보를 불러오지 못했어요"
                description={error}
                endContent={
                  <Button
                    variant="secondary"
                    size="sm"
                    label="다시 시도"
                    onClick={onRetry}
                  />
                }
              />
            ) : detail ? (
              <VStack gap={4}>
                {detail.summary ? (
                  <Text type="body" textWrap="pretty">
                    {detail.summary}
                  </Text>
                ) : null}

                {hasMetrics ? (
                  <Card variant="muted" padding={3}>
                    <VStack gap={2}>
                      {detail.wage ? (
                        <HStack
                          justify="between"
                          align="center"
                          gap={2}
                          wrap="wrap"
                        >
                          <Text
                            type="supporting"
                            color="secondary"
                            weight="medium"
                          >
                            평균 연봉
                          </Text>
                          <Text type="label" weight="semibold">
                            {detail.wage}
                          </Text>
                        </HStack>
                      ) : null}
                      {detail.satisfaction ? (
                        <HStack
                          justify="between"
                          align="center"
                          gap={2}
                          wrap="wrap"
                        >
                          <Text
                            type="supporting"
                            color="secondary"
                            weight="medium"
                          >
                            직업 만족도
                          </Text>
                          <Text type="label" weight="semibold">
                            {detail.satisfaction}
                          </Text>
                        </HStack>
                      ) : null}
                      {detail.forecast ? (
                        <VStack gap={0.5}>
                          <Text
                            type="supporting"
                            color="secondary"
                            weight="medium"
                          >
                            향후 전망
                          </Text>
                          <Text type="supporting" textWrap="pretty">
                            {detail.forecast}
                          </Text>
                        </VStack>
                      ) : null}
                    </VStack>
                  </Card>
                ) : null}

                {works.length > 0 ? (
                  <VStack gap={1.5}>
                    <Heading level={4}>하는 일</Heading>
                    <List density="compact" listStyle="disc" edge="flush">
                      {works.map((work, idx) => (
                        <ListItem
                          key={`${work}-${idx}`}
                          label={
                            <Text type="body" textWrap="pretty">
                              {work}
                            </Text>
                          }
                        />
                      ))}
                    </List>
                  </VStack>
                ) : null}

                {majors.length > 0 ? (
                  <VStack gap={1.5}>
                    <Heading level={4}>관련 학과</Heading>
                    <HStack wrap="wrap" gap={1.5}>
                      {majors.map((major) => (
                        <Token
                          key={major}
                          size="sm"
                          color="blue"
                          label={major}
                        />
                      ))}
                    </HStack>
                  </VStack>
                ) : null}

                {certs.length > 0 ? (
                  <VStack gap={1.5}>
                    <Heading level={4}>관련 자격</Heading>
                    <HStack wrap="wrap" gap={1.5}>
                      {certs.map((cert) => (
                        <Token key={cert} size="sm" color="teal" label={cert} />
                      ))}
                    </HStack>
                  </VStack>
                ) : null}

                {readySteps.length > 0 ? (
                  <VStack gap={1.5}>
                    <Heading level={4}>준비 방법</Heading>
                    <List density="compact" listStyle="decimal" edge="flush">
                      {readySteps.map((step, idx) => (
                        <ListItem
                          key={`${step}-${idx}`}
                          label={
                            <Text type="body" textWrap="pretty">
                              {step}
                            </Text>
                          }
                        />
                      ))}
                    </List>
                  </VStack>
                ) : null}
              </VStack>
            ) : null}
          </LayoutContent>
        }
        footer={
          <LayoutFooter hasDivider>
            <HStack justify="end" gap={2} wrap="wrap">
              <Button
                variant="secondary"
                label="닫기"
                onClick={() => onOpenChange(false)}
              />
              <Button
                variant="primary"
                label="이 직업 고르기"
                isDisabled={!displayName}
                onClick={() => onChooseCareer(displayName)}
              />
            </HStack>
          </LayoutFooter>
        }
      />
    </Dialog>
  );
}
