import type { ReactElement } from 'react';
import { Card } from '@astryxdesign/core/Card';
import { HStack } from '@astryxdesign/core/HStack';
import { Heading } from '@astryxdesign/core/Heading';
import { Icon } from '@astryxdesign/core/Icon';
import { List, ListItem } from '@astryxdesign/core/List';
import { Text } from '@astryxdesign/core/Text';
import { Token } from '@astryxdesign/core/Token';
import { VStack } from '@astryxdesign/core/VStack';
import {
  LightBulbIcon,
  UserGroupIcon,
} from '@heroicons/react/24/outline';
import { ALPHABET_MEANING, TRAIT_INFO } from '../../data/mbti-data';
import type { MbtiResult } from '../../types/career';

export interface WeaponsTabPanelProps {
  result: MbtiResult;
}

function waGwaParticle(word: string): '과' | '와' {
  if (!word.length) return '과';
  const code = word.charCodeAt(word.length - 1);
  if (code < 0xac00 || code > 0xd7a3) return '과';
  return (code - 0xac00) % 28 === 0 ? '와' : '과';
}

export function WeaponsTabPanel({ result }: WeaponsTabPanelProps): ReactElement {
  const topTraits = [
    { rank: 1, key: result.primaryTrait, color: 'blue' as const },
    { rank: 2, key: result.secondaryTrait, color: 'teal' as const },
    { rank: 3, key: result.tertiaryTrait, color: 'default' as const },
  ];

  const primaryInfo = TRAIT_INFO[result.primaryTrait];
  const [match1, match2] = result.matchTraits;
  const matchName1 = ALPHABET_MEANING[match1].name;
  const matchName2 = ALPHABET_MEANING[match2].name;

  return (
    <VStack gap={4} width="100%">
      <VStack gap={2} width="100%">
        <Heading level={3}>핵심 강점 상위 3가지</Heading>
        <Card padding={2} width="100%">
          <List hasDividers density="spacious">
            {topTraits.map(({ rank, key, color }) => {
              const info = TRAIT_INFO[key];
              const meaning = ALPHABET_MEANING[key];

              return (
                <ListItem
                  key={`${rank}-${key}`}
                  itemKey={`${rank}-${key}`}
                  align="start"
                  startContent={
                    <Token
                      color={color}
                      size="sm"
                      label={`${rank}위 · ${key}`}
                    />
                  }
                  label={
                    <HStack gap={1.5} align="center" wrap="wrap">
                      <Text type="label" weight="bold">
                        {info.title}
                      </Text>
                      <Text type="supporting" color="secondary">
                        ({meaning.full})
                      </Text>
                    </HStack>
                  }
                  description={
                    <Text type="supporting" color="secondary">
                      {info.desc}
                    </Text>
                  }
                />
              );
            })}
          </List>
        </Card>
      </VStack>

      <Card variant="muted" padding={4} width="100%">
        <VStack gap={2} width="100%">
          <HStack gap={1.5} align="center">
            <Icon icon={LightBulbIcon} color="accent" size="sm" />
            <Heading level={3}>성장 팁</Heading>
          </HStack>
          <Text type="body" color="primary" as="p">
            {primaryInfo.tip}
          </Text>
        </VStack>
      </Card>

      <Card variant="default" padding={4} width="100%">
        <VStack gap={2} width="100%">
          <HStack gap={1.5} align="center">
            <Icon icon={UserGroupIcon} color="accent" size="sm" />
            <Heading level={3}>잘 맞는 협업 파트너</Heading>
          </HStack>
          <HStack gap={1.5} wrap="wrap">
            <Token
              color="blue"
              size="sm"
              label={`${match1} · ${matchName1}`}
            />
            <Token
              color="teal"
              size="sm"
              label={`${match2} · ${matchName2}`}
            />
          </HStack>
          <Text type="body" color="secondary" as="p">
            [{matchName1}]{waGwaParticle(matchName1)} [{matchName2}] 성향의
            파트너와 함께하면 서로의 빈틈을 채워 더 큰 시너지를 만들어 내요.
          </Text>
        </VStack>
      </Card>
    </VStack>
  );
}
