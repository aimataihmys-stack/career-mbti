import type { CoachMessage, MbtiResult } from '../../types/career';

export function fieldsFor(result: MbtiResult) {
  return [...new Set([result.primaryField, result.secondaryField])];
}

export function conversation(messages: readonly CoachMessage[]) {
  const pairs: Array<{ q: string; a: string }> = [];
  let question: string | undefined;
  for (const [i, message] of messages.entries()) {
    if (message.role === 'user') question = message.text.trim();
    else if (question && messages[i - 1]?.role === 'user') pairs.push({ q: question, a: message.text });
  }
  return { pairs, question };
}
