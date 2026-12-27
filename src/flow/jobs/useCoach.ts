import { askCoach } from '../../lib/explore';
import { conversation, fieldsFor } from './conversation';
import { useJobs } from './context';
import { useRequest } from './useRequest';
import type { CoachMessage } from '../../types/career';
import { useFlow, useJobSignals } from '../FlowContext';

export interface CoachJob {
  messages: CoachMessage[];
  isSending: boolean;
  error: string | null;
  send: (question: string) => Promise<void>;
  retry: () => Promise<void>;
}

export function useCoach(): CoachJob {
  return useJobs().coach;
}

export function useCoachJob(): CoachJob {
  const { data: { result, career, messages }, update } = useFlow();
  const { isLoading, error, run } = useRequest(useJobSignals().career);
  const last = messages.at(-1);
  const pending = last?.role === 'user' ? last.text : '';

  async function send(raw: string) {
    const question = raw.trim();
    if (!question || !result || !career) return;
    const now = Date.now();
    const next: CoachMessage[] = pending === question ? messages : [
      ...messages, { id: `u-${now}`, role: 'user', text: question, createdAt: now },
    ];
    await run(async (signal) => {
      if (next !== messages) update({ messages: next });
      return askCoach({
        code: result.finalCode, fields: fieldsFor(result), jobName: career, question,
        history: conversation(messages).pairs.slice(-6),
      }, signal);
    }, ({ answer, followups }) => {
      if (!answer.trim()) throw new Error('답변이 비어 있어요. 다시 시도해 주세요.');
      const createdAt = Date.now();
      update({ messages: [...next, {
        id: `c-${createdAt}`, role: 'coach', text: answer,
        followups: followups.filter((value) => typeof value === 'string').slice(0, 3), createdAt,
      }] });
    }, '진로 코치와 연결하지 못했어요. 다시 시도해 주세요.');
  }

  return {
    messages, isSending: isLoading, send, retry: () => send(pending),
    error: error ?? (pending && !isLoading ? '답변을 받지 못했어요. 다시 시도해 주세요.' : null),
  };
}
