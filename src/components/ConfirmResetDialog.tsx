import type { JSX } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { HStack } from '@astryxdesign/core/HStack';
import { Layout, LayoutContent, LayoutFooter } from '@astryxdesign/core/Layout';
import { Text } from '@astryxdesign/core/Text';
import type { FlowData } from '../flow/steps';

function hasBatchim(word: string): boolean {
  const clean = word.trim();
  if (!clean) return false;
  const code = clean.charCodeAt(clean.length - 1);
  if (code < 0xac00 || code > 0xd7a3) return false;
  return (code - 0xac00) % 28 !== 0;
}

function euroJosa(word: string): '로' | '으로' {
  const clean = word.trim();
  if (!clean) return '로';
  const code = clean.charCodeAt(clean.length - 1);
  if (code < 0xac00 || code > 0xd7a3) return '로';
  const jong = (code - 0xac00) % 28;
  return jong === 0 || jong === 8 ? '로' : '으로';
}

function gwaWa(word: string): '과' | '와' {
  return hasBatchim(word) ? '과' : '와';
}

function iGa(word: string): '이' | '가' {
  return hasBatchim(word) ? '이' : '가';
}

export function getExistingWorkLabels(data: FlowData): string[] {
  const items: string[] = [];
  if (data.messages.some((msg) => msg.role === 'coach')) {
    items.push('AI 답변');
  }
  if (data.roadmap !== null) {
    items.push('로드맵');
  }
  if (data.board !== null) {
    items.push('꿈보드');
  }
  if (data.song !== null) {
    items.push('노래');
  }
  return items;
}

function formatKoreanListWithSubject(items: readonly string[]): string {
  if (items.length === 0) return '';
  if (items.length === 1) {
    return `${items[0]}${iGa(items[0])}`;
  }
  if (items.length === 2) {
    return `${items[0]}${gwaWa(items[0])} ${items[1]}${iGa(items[1])}`;
  }
  const head = items.slice(0, -1).join(', ');
  const tail = items[items.length - 1];
  return `${head}, ${tail}${iGa(tail)}`;
}

export function buildCareerChangeMessage(data: FlowData): string {
  const items = getExistingWorkLabels(data);
  const career = data.career.trim();
  const listText = formatKoreanListWithSubject(items);
  return `직업을 바꾸면 '${career}'${euroJosa(career)} 만든 ${listText} 이 화면에서 사라져요.`;
}

export function buildQuizRetakeMessage(data: FlowData): string {
  const items = getExistingWorkLabels(data);
  const career = data.career.trim();
  if (items.length > 0 && career) {
    const listText = formatKoreanListWithSubject(items);
    return `검사를 다시 하면 '${career}'${euroJosa(career)} 만든 ${listText} 이 화면에서 사라져요.`;
  }
  if (items.length > 0) {
    const listText = formatKoreanListWithSubject(items);
    return `검사를 다시 하면 지금까지 만든 ${listText} 이 화면에서 사라져요.`;
  }
  return `검사를 다시 해서 성향 코드가 바뀌면 고른 직업('${career}')이 이 화면에서 사라져요.`;
}

export interface ConfirmResetDialogProps {
  isOpen: boolean;
  title: string;
  message: string;
  onKeep: () => void;
  onConfirm: () => void;
}

export function ConfirmResetDialog({
  isOpen,
  title,
  message,
  onKeep,
  onConfirm,
}: ConfirmResetDialogProps): JSX.Element {
  return (
    <Dialog
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) onKeep();
      }}
      width={420}
      purpose="info"
    >
      <Layout
        header={
          <DialogHeader
            title={title}
            onOpenChange={(open) => {
              if (!open) onKeep();
            }}
          />
        }
        content={
          <LayoutContent>
            <Text type="body" color="primary" textWrap="pretty">
              {message}
            </Text>
          </LayoutContent>
        }
        footer={
          <LayoutFooter hasDivider>
            <HStack justify="end" gap={2} wrap="wrap">
              <Button variant="secondary" label="그대로 두기" onClick={onKeep} />
              <Button variant="primary" label="바꾸기" onClick={onConfirm} />
            </HStack>
          </LayoutFooter>
        }
      />
    </Dialog>
  );
}
