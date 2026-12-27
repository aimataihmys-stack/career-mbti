import { useEffect, useState, type ReactElement } from 'react';
import { Card } from '@astryxdesign/core/Card';
import { ClickableCard } from '@astryxdesign/core/ClickableCard';
import { Grid } from '@astryxdesign/core/Grid';
import { HStack } from '@astryxdesign/core/HStack';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { Token } from '@astryxdesign/core/Token';
import { VStack } from '@astryxdesign/core/VStack';
import { ALPHABET_MEANING, TRAIT_INFO } from '../../data/mbti-data';
import type { MbtiResult } from '../../types/career';

export interface CodeHighlightsStripProps {
  result: MbtiResult;
}

const AXIS_LABELS = ['에너지', '탐구', '판단', '생활', '협업', '도전'] as const;

export function CodeHighlightsStrip({
  result,
}: CodeHighlightsStripProps): ReactElement {
  const [selectedIndex, setSelectedIndex] = useState<number>(() => {
    const idx = result.finalCode.indexOf(result.primaryTrait);
    return idx >= 0 ? idx : 0;
  });

  useEffect(() => {
    const nextPrimaryIndex = result.finalCode.indexOf(result.primaryTrait);
    setSelectedIndex(nextPrimaryIndex >= 0 ? nextPrimaryIndex : 0);
  }, [result.finalCode, result.primaryTrait]);

  const safeIndex =
    selectedIndex >= 0 && selectedIndex < result.letters.length
      ? selectedIndex
      : 0;
  const activeLetter = result.letters[safeIndex];
  const activeMeaning = ALPHABET_MEANING[activeLetter];
  const activeInfo = TRAIT_INFO[activeLetter];
  const activeAxisLabel = AXIS_LABELS[safeIndex] ?? `${safeIndex + 1}축`;
  const isPrimaryActive = activeLetter === result.primaryTrait;

  return (
    <VStack gap={3} width="100%">
      <HStack justify="between" align="center" wrap="wrap" gap={2} width="100%">
        <Heading level={2}>6자리 코드 풀이</Heading>
        <Text type="supporting" color="secondary">
          글자를 눌러 상세 의미 확인
        </Text>
      </HStack>

      <Grid columns={{ minWidth: 92, max: 3 }} gap={2} width="100%">
        {result.letters.map((letter, idx) => {
          const meaning = ALPHABET_MEANING[letter];
          const isSelected = idx === safeIndex;
          const axisName = AXIS_LABELS[idx] ?? `${idx + 1}축`;

          return (
            <ClickableCard
              key={`${idx}-${letter}`}
              label={`${axisName} ${letter} ${meaning.name}${isSelected ? ' (선택됨)' : ' 자세히 보기'}`}
              padding={2}
              variant={isSelected ? 'blue' : 'default'}
              elevation={isSelected ? 'low' : 'none'}
              onClick={() => setSelectedIndex(idx)}
            >
              <VStack gap={0.5} align="center" width="100%">
                <Text
                  type="supporting"
                  size="xsm"
                  color={isSelected ? 'accent' : 'secondary'}
                  justify="center"
                >
                  {axisName}
                </Text>
                <Heading
                  level={3}
                  weight="bold"
                  color={isSelected ? 'accent' : 'primary'}
                  justify="center"
                >
                  {letter}
                </Heading>
                <Text
                  type="supporting"
                  size="xsm"
                  weight={isSelected ? 'bold' : 'medium'}
                  color={isSelected ? 'accent' : 'secondary'}
                  justify="center"
                >
                  {meaning.name}
                </Text>
              </VStack>
            </ClickableCard>
          );
        })}
      </Grid>

      <Card variant="muted" padding={4} width="100%">
        <VStack gap={1.5} width="100%">
          <HStack gap={2} align="center" wrap="wrap">
            <Token
              color="blue"
              size="sm"
              label={`${activeAxisLabel} · ${activeLetter}`}
            />
            <Text type="label" weight="bold">
              {activeMeaning.full}
            </Text>
            {isPrimaryActive ? (
              <Token color="teal" size="sm" label="대표 성향" />
            ) : null}
          </HStack>
          <Text type="body" color="primary" as="p">
            {activeMeaning.tip}. {activeInfo.desc}
          </Text>
        </VStack>
      </Card>
    </VStack>
  );
}
