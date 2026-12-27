import assert from 'node:assert/strict';
import test from 'node:test';
import {
  apiRequest, createMoodboard, deployQr, editTokenStore, fetchGalleryCard,
  generateMusic, parseEditKey, regeneratePhoto,
} from '../src/lib/api.ts';

test('편집 열쇠는 카드별로 보관하고 단건 조회·수정에만 동봉한다', async (t) => {
  const stored = new Map();
  globalThis.window = { localStorage: {
    getItem: (key) => stored.get(key),
    setItem: (key, value) => stored.set(key, value),
  } };
  t.after(() => { delete globalThis.window; });
  const calls = [];
  const payload = { cardId: 'a', editToken: 'mock-a', imageUrl: '/a.png', remainingToday: 1 };
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    calls.push([path, JSON.parse(init.body)]);
    return Response.json({ ok: true, data: payload });
  });
  assert.deepEqual(await createMoodboard({ photos: [] }), payload);
  assert.equal(JSON.parse(stored.get('careerMbti.editTokens')).a, 'mock-a');
  assert.equal(editTokenStore.importEditKey('#k=b.mock%2Db'), 'card');
  assert.equal(editTokenStore.hasEditToken('toString'), false);
  assert.equal(parseEditKey('#k=a.%20'), null);
  await fetchGalleryCard('a');
  await regeneratePhoto({ cardId: 'b', photos: [] });
  await generateMusic({ cardId: 'a' });
  await deployQr({ cardId: 'b' });
  assert.deepEqual(calls, [
    ['/api/moodboard', { photos: [] }],
    ['/api/gallery', { cardId: 'a', editToken: 'mock-a' }],
    ['/api/regenerate-photo', { cardId: 'b', editToken: 'mock-b', photos: [] }],
    ['/api/music', { cardId: 'a', editToken: 'mock-a' }],
    ['/api/deploy-qr', { cardId: 'b', editToken: 'mock-b' }],
  ]);
  for (let index = 0; index < 50; index++) editTokenStore.saveEditToken('c' + index, 'mock');
  assert.equal(editTokenStore.hasEditToken('a'), false);
  assert.equal(editTokenStore.hasEditToken('c49'), true);
});

test('저장 공간이 막힌 동안에도 같은 화면 안에서 편집할 수 있다', () => {
  globalThis.window = { get localStorage() { throw new Error('denied'); } };
  try {
    editTokenStore.importEditKey('#k=card.my-test-value');
    assert.equal(editTokenStore.getEditToken('card'), 'my-test-value');
    editTokenStore.forgetEditToken('card');
    assert.equal(editTokenStore.hasEditToken('card'), false);
  } finally {
    delete globalThis.window;
  }
});

test('시작 전 취소와 응답 본문을 읽는 도중의 취소', async (t) => {
  const request = new AbortController();
  const mock = t.mock.method(globalThis, 'fetch', async () => ({
    ok: true, headers: new Headers(), async json() {
      request.abort();
      return { ok: true, data: { cardId: 'late', editToken: 'mock' } };
    },
  }));
  await assert.rejects(apiRequest('/unused', { signal: AbortSignal.abort() }), { code: 'ABORTED' });
  assert.equal(mock.mock.callCount(), 0);
  await assert.rejects(createMoodboard({ photos: [] }, request.signal), { code: 'ABORTED' });
  assert.equal(editTokenStore.hasEditToken('late'), false);
});
