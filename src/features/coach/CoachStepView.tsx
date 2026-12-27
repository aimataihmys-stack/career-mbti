import { useEffect, useRef, useState, type JSX } from 'react';
import { Avatar } from '@astryxdesign/core/Avatar';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { HStack } from '@astryxdesign/core/HStack';
import { Icon } from '@astryxdesign/core/Icon';
import { Spinner } from '@astryxdesign/core/Spinner';
import { StackItem } from '@astryxdesign/core/Stack';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import { PaperAirplaneIcon } from '@heroicons/react/24/outline';
import { CHARACTER_FIELDS, objectJosa } from '../../data/mbti-data';
import { useFlow } from '../../flow/FlowContext';
import { StepFrame } from '../../flow/StepFrame';
import { useCoach } from '../../flow/jobs';

function buildCareerQuestions(career: string): readonly [string, string, string] {
  const clean = career.trim();
  const josa = objectJosa(clean);
  return [
    `${clean} 직업을 가진 사람은 하루에 어떤 일을 하나요?`,
    `중학생 때부터 ${clean}${josa} 준비하려면 무엇부터 하면 좋을까요?`,
    `${clean}에 도움이 되는 고등학교 동아리와 선택 과목이 궁금해요`,
  ];
}

function splitParagraphs(text: string): string[] {
  return String(text || '')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
}

export function CoachStepView(): JSX.Element {
  const { data, go } = useFlow();
  const { messages, isSending, error, send, retry } = useCoach();
  const [draft, setDraft] = useState('');
  const threadEndRef = useRef<HTMLElement | null>(null);

  const result = data.result;
  const career = data.career.trim();
  const primaryChar = result
    ? CHARACTER_FIELDS[result.primaryField] ?? CHARACTER_FIELDS.idea
    : CHARACTER_FIELDS.idea;
  const starterQuestions = buildCareerQuestions(career || '관심 직업');

  const latestCoachIndex = (() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'coach') return i;
    }
    return -1;
  })();

  useEffect(() => {
    if (messages.length > 0 || isSending) {
      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      threadEndRef.current?.scrollIntoView({
        behavior: reduced ? 'auto' : 'smooth',
        block: 'nearest',
      });
    }
  }, [messages.length, isSending]);

  const handleSubmit = () => {
    const trimmed = draft.trim();
    if (!trimmed || isSending) return;
    setDraft('');
    void send(trimmed);
  };

  return (
    <StepFrame
      title="AI에게 묻기"
      description={`${career}에 대해 궁금한 점을 편하게 물어보세요. 질문하지 않고 바로 다음으로 갈 수도 있어요.`}
      secondary={{
        label: '꿈보드 만들기',
        onClick: () => go('board'),
      }}
      primary={{
        label: '로드맵 만들기',
        onClick: () => go('roadmap'),
      }}
    >
      {/* Greeting + 3 Starter Questions */}
      <VStack gap={3} width="100%">
        <HStack justify="start" align="start" gap={2} width="100%">
          <Avatar
            src={primaryChar.src}
            name="AI 진로 코치"
            size="sm"
            tooltip={false}
          />
          <VStack gap={2} maxWidth="88%">
            <Card variant="default" padding={3}>
              <Text type="body" textWrap="pretty">
                안녕! &ldquo;{career}&rdquo;에 대해 궁금한 점이 있나요? 아래
                추천 질문을 누르거나 직접 물어보면 알기 쉽게 답해 줄게요.
              </Text>
            </Card>

            {messages.length === 0 ? (
              <VStack gap={1.5} width="100%">
                {starterQuestions.map((question) => (
                  <Button
                    key={question}
                    variant="secondary"
                    size="sm"
                    width="100%"
                    label={question}
                    isDisabled={isSending}
                    onClick={() => void send(question)}
                  />
                ))}
              </VStack>
            ) : null}
          </VStack>
        </HStack>

        {/* Conversation Thread */}
        {messages.map((msg, index) => {
          const key = msg.id ?? `${msg.role}-${index}`;
          if (msg.role === 'user') {
            return (
              <HStack key={key} justify="end" width="100%">
                <Card variant="blue" padding={3} maxWidth="85%">
                  <Text type="body" textWrap="pretty">
                    {msg.text}
                  </Text>
                </Card>
              </HStack>
            );
          }

          const paragraphs = splitParagraphs(msg.text);
          const followups =
            index === latestCoachIndex && !isSending
              ? (msg.followups ?? []).slice(0, 3)
              : [];

          return (
            <HStack key={key} justify="start" align="start" gap={2} width="100%">
              <Avatar
                src={primaryChar.src}
                name="AI 진로 코치"
                size="sm"
                tooltip={false}
              />
              <VStack gap={2} maxWidth="88%">
                <Card variant="default" padding={3}>
                  <VStack gap={1.5}>
                    {paragraphs.length > 0 ? (
                      paragraphs.map((line, lineIdx) => (
                        <Text
                          key={`${key}-p-${lineIdx}`}
                          type="body"
                          textWrap="pretty"
                        >
                          {line}
                        </Text>
                      ))
                    ) : (
                      <Text type="body" textWrap="pretty">
                        {msg.text}
                      </Text>
                    )}
                  </VStack>
                </Card>

                {followups.length > 0 ? (
                  <VStack gap={1.5} width="100%">
                    {followups.map((followup) => (
                      <Button
                        key={followup}
                        variant="secondary"
                        size="sm"
                        width="100%"
                        label={followup}
                        onClick={() => void send(followup)}
                      />
                    ))}
                  </VStack>
                ) : null}
              </VStack>
            </HStack>
          );
        })}

        {isSending ? (
          <HStack justify="start" align="start" gap={2}>
            <Avatar
              src={primaryChar.src}
              name="AI 진로 코치"
              size="sm"
              tooltip={false}
            />
            <Card variant="muted" padding={3}>
              <VStack gap={1}>
                <HStack gap={2} align="center">
                  <Spinner size="sm" aria-label="AI 답변 생성 중" />
                  <Text type="supporting" color="primary" weight="semibold">
                    코치가 답변을 정리하고 있어요...
                  </Text>
                </HStack>
                <Text type="supporting" color="secondary">
                  기다리는 동안 다른 단계를 보고 와도 답변이 이어져요.
                </Text>
              </VStack>
            </Card>
          </HStack>
        ) : null}

        {error ? (
          <Banner
            status="error"
            title="답변을 불러오지 못했어요"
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
        ) : null}

        <VStack ref={threadEndRef} gap={0} />
      </VStack>

      {/* Question Input Composer */}
      <div className="coach-composer">
        <HStack gap={2} align="end" width="100%">
          <StackItem size="fill">
            <TextInput
              label="AI 코치에게 보낼 질문"
              isLabelHidden
              placeholder={`${career}에 대해 궁금한 점을 적어 보세요`}
              value={draft}
              onChange={setDraft}
              onEnter={handleSubmit}
              isDisabled={isSending}
              enterKeyHint="send"
              width="100%"
            />
          </StackItem>
          <Button
            variant="primary"
            label="보내기"
            icon={<Icon icon={PaperAirplaneIcon} size="sm" />}
            isLoading={isSending}
            isDisabled={!draft.trim() || isSending}
            onClick={handleSubmit}
          />
        </HStack>
      </div>
    </StepFrame>
  );
}
