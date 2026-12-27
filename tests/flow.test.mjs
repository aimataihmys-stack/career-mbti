import test from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_FLOW, STEP_IDS, applyPatch, canEnter, nearestStep } from '../src/flow/steps.ts';

const result = { finalCode: 'ZDLOWR' };
const full = {
  result,
  career: '제빵사',
  messages: [{ role: 'coach', text: '안녕' }],
  roadmap: { summary: '' },
  board: { cardId: 'a' },
  song: { title: '노래' },
};

test('단계 순서와 진입 조건', () => {
  assert.deepEqual([...STEP_IDS], ['quiz', 'career', 'coach', 'roadmap', 'board', 'song']);
  assert.equal(canEnter('career', EMPTY_FLOW), false);
  assert.equal(canEnter('board', { ...EMPTY_FLOW, result, career: '제빵사' }), true);
  assert.equal(canEnter('song', { ...EMPTY_FLOW, result, career: '제빵사' }), false);
  for (const step of STEP_IDS) assert.equal(canEnter(step, full), true);
});

test('갈 수 없는 단계는 가장 가까운 앞 단계로', () => {
  assert.equal(nearestStep('song', EMPTY_FLOW), 'quiz');
  assert.equal(nearestStep('song', { ...EMPTY_FLOW, result }), 'career');
  assert.equal(nearestStep('song', { ...full, board: null }), 'board');
});

test('직업을 바꾸면 뒤 단계가 비고, 같은 직업이면 남는다', () => {
  const changed = applyPatch(full, { career: '간호사' });
  assert.deepEqual([changed.messages.length, changed.roadmap, changed.board, changed.song], [0, null, null, null]);
  assert.deepEqual(applyPatch(full, { career: '제빵사' }), full);
});

test('다시 검사해 코드가 바뀌면 직업부터 비고, 새 카드면 노래만 빈다', () => {
  assert.equal(applyPatch(full, { result: { finalCode: 'CDLOWR' } }).career, '');
  const card = applyPatch(full, { board: { cardId: 'b' } });
  assert.equal(card.song, null);
  assert.equal(card.career, '제빵사');
});

test('건너뛴 AI 질문이나 로드맵을 나중에 채워도 꿈보드와 진로송은 남는다', () => {
  const skipped = { ...full, messages: [], roadmap: null };
  const question = { role: 'user', text: '어떻게 준비하나요?' };
  const answer = { role: 'coach', text: '학교 동아리를 찾아보세요.' };
  const asked = applyPatch(skipped, { messages: [question] });
  const answered = applyPatch(asked, { messages: [question, answer] });
  const planned = applyPatch(answered, { roadmap: { summary: '제빵 동아리 활동' } });
  const planOnly = applyPatch(skipped, { roadmap: planned.roadmap });

  for (const data of [asked, answered, planned, planOnly]) {
    assert.equal(data.board, full.board);
    assert.equal(data.song, full.song);
    assert.equal(canEnter('song', data), true);
  }
  assert.deepEqual(planned.messages, [question, answer]);
  assert.equal(planned.roadmap.summary, '제빵 동아리 활동');
});
