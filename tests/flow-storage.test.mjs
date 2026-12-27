import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QUESTIONS, calculateMbtiResult } from '../src/data/mbti-data.ts';
import { EMPTY_FLOW, nearestStep } from '../src/flow/steps.ts';
import { loadFlow, saveFlow } from '../src/flow/storage.ts';

const result = calculateMbtiResult(QUESTIONS.map((q) => q.options[0].type));
const full = {
  result, career: '소방관',
  messages: [{ role: 'coach', text: '안녕하세요' }],
  roadmap: {
    summary: '계획', recommendedMajors: [], certifications: [], encouragement: '함께 해요',
    highSchoolRoadmap: [{ stage: '중3', activities: ['탐방'] }],
  },
  board: {
    cardId: 'abc', imageUrl: '/poster', remainingToday: 1, nickname: '내일', shareToGallery: false,
    qrImageUrl: '/qr', musicLink: '/m.html?id=abc',
  },
  song: { cardId: 'abc', title: '제목', lyrics: null, audioUrl: '/audio' },
};

function session(t) {
  let raw = null;
  const storage = {
    getItem: () => raw,
    setItem: (_key, input) => { raw = input; },
    removeItem: () => { raw = null; },
  };
  globalThis.window = { sessionStorage: storage };
  t.after(() => { delete globalThis.window; });
  return storage;
}

test('사진과 편집 열쇠를 빼고 같은 카드의 대화·로드맵·포스터·QR·노래만 복원', (t) => {
  const storage = session(t);
  saveFlow({
    ...full, photos: ['raw-image'],
    board: { ...full.board, editToken: 'mock-key', photos: [{ base64: 'raw-image' }], previewUrl: 'blob:preview' },
  });
  assert.doesNotMatch(storage.getItem(), /mock-key|editToken|photos|raw-image|blob:preview/);
  assert.deepEqual(JSON.parse(JSON.stringify(loadFlow())), full);
  assert.equal(nearestStep('song', loadFlow()), 'song');
});

test('손상된 세션이 후속 단계의 진입 조건을 만족시키지 않는다', (t) => {
  const storage = session(t);
  for (const bad of ['{', 'null', '[]', '{}', JSON.stringify({ ...full, result: { ...result, letters: [] } })]) {
    storage.setItem('', bad);
    assert.deepEqual(loadFlow(), EMPTY_FLOW);
  }
  storage.setItem('', JSON.stringify({ ...full, career: ' ' }));
  assert.equal(nearestStep('song', loadFlow()), 'career');
  storage.setItem('', JSON.stringify({
    ...full, messages: [null, { role: 'coach', text: {} }, ...full.messages],
    roadmap: { ...full.roadmap, highSchoolRoadmap: [null] },
    board: { cardId: 'abc', imageUrl: 'javascript:invalid' },
  }));
  const restored = loadFlow();
  assert.equal(nearestStep('song', restored), 'board');
  assert.deepEqual(restored.messages, full.messages);
  assert.equal(restored.roadmap, null);
  assert.equal(restored.song, null);
  storage.setItem('', JSON.stringify({ ...full, song: { ...full.song, cardId: 'other' } }));
  assert.equal(loadFlow().song, null);
});

test('용량 초과 시 작은 상태로 재시도하고 그것도 안 되면 옛 직업을 지운다', (t) => {
  const storage = session(t);
  const write = storage.setItem;
  saveFlow(full);
  storage.setItem = (key, raw) => {
    if (raw.includes('imageDataUrl')) throw new Error('quota');
    write(key, raw);
  };
  saveFlow({ ...full, career: '과학자', board: { imageDataUrl: 'data:image/png;base64,large' } });
  assert.equal(loadFlow().career, '과학자');
  assert.equal(loadFlow().board, null);
  assert.equal(loadFlow().song, null);
  storage.setItem = () => { throw new Error('quota'); };
  saveFlow(EMPTY_FLOW);
  assert.deepEqual(loadFlow(), EMPTY_FLOW);
  globalThis.window = { get sessionStorage() { throw new Error('denied'); } };
  assert.doesNotThrow(() => saveFlow(full));
  assert.deepEqual(loadFlow(), EMPTY_FLOW);
});
