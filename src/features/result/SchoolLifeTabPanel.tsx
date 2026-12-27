import type { ReactElement } from 'react';
import { Avatar } from '@astryxdesign/core/Avatar';
import { Card } from '@astryxdesign/core/Card';
import { Divider } from '@astryxdesign/core/Divider';
import { HStack } from '@astryxdesign/core/HStack';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { Token } from '@astryxdesign/core/Token';
import { VStack } from '@astryxdesign/core/VStack';
import { CHARACTER_FIELDS, FIELD_DATA, HOBBY_DATA } from '../../data/mbti-data';
import { FIELD_COLOR_VARIANT } from '../../theme/krdsStudentTheme';
import type { MbtiResult } from '../../types/career';

export interface SchoolLifeTabPanelProps {
  result: MbtiResult;
}

export function SchoolLifeTabPanel({
  result,
}: SchoolLifeTabPanelProps): ReactElement {
  const field1 = FIELD_DATA[result.primaryField];
  const field2 = FIELD_DATA[result.secondaryField];
  const char1 = CHARACTER_FIELDS[result.primaryField];
  const char2 = CHARACTER_FIELDS[result.secondaryField];
  const color1 = FIELD_COLOR_VARIANT[result.primaryField];
  const color2 = FIELD_COLOR_VARIANT[result.secondaryField];
  const hobbyInfo = HOBBY_DATA[result.primaryTrait];

  return (
    <VStack gap={4} width="100%">
      <VStack gap={3} width="100%">
        <Heading level={3}>어울리는 활동 분야 1·2순위</Heading>

        <Card variant={color1} padding={4} width="100%">
          <VStack gap={2} width="100%">
            <HStack justify="between" align="center" gap={2} width="100%">
              <Token color={color1} size="sm" label="1순위 메인 분야" />
              <Avatar src={char1.src} name={char1.label} alt={char1.alt} size={40} tooltip={false} />
            </HStack>
            <Heading level={4}>{field1.title}</Heading>
            <Text type="body" color="primary" as="p">
              {field1.desc}
            </Text>
          </VStack>
        </Card>

        <Card variant="default" padding={4} width="100%">
          <VStack gap={2} width="100%">
            <HStack justify="between" align="center" gap={2} width="100%">
              <Token color={color2} size="sm" label="2순위 보조 분야" />
              <Avatar src={char2.src} name={char2.label} alt={char2.alt} size={40} tooltip={false} />
            </HStack>
            <Heading level={4}>{field2.title}</Heading>
            <Text type="body" color="secondary" as="p">
              {field2.desc}
            </Text>
          </VStack>
        </Card>
      </VStack>

      <Card padding={4} width="100%">
        <VStack gap={4} width="100%">
          <VStack gap={2} width="100%">
            <Heading level={4}>추천 학교 동아리</Heading>
            <HStack gap={1.5} wrap="wrap">
              {field1.clubs.map((club) => (
                <Token key={club} color="blue" size="md" label={club} />
              ))}
            </HStack>
          </VStack>

          <Divider variant="subtle" />

          <VStack gap={2} width="100%">
            <Heading level={4}>진로 · 생기부 핵심 키워드</Heading>
            <HStack gap={1.5} wrap="wrap">
              {field1.keywords.map((keyword) => (
                <Token key={keyword} color="default" size="md" label={keyword} />
              ))}
            </HStack>
          </VStack>

          <Divider variant="subtle" />

          <HStack justify="between" align="center" wrap="wrap" gap={2} width="100%">
            <VStack gap={0.5}>
              <Text type="label" weight="bold">
                에너지 충전 취미
              </Text>
              <Text type="supporting" color="secondary">
                {hobbyInfo.hobby}
              </Text>
            </VStack>
            <Token
              color="teal"
              size="sm"
              label={`추천 아이템 · ${hobbyInfo.item}`}
            />
          </HStack>
        </VStack>
      </Card>
    </VStack>
  );
}
