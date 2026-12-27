import test from 'node:test';
import assert from 'node:assert/strict';
import { parseStoredLyrics } from '../api/_lib/supabase.js';

const lyrics = { verse1: '별\n빛', hook: '꿈', genre: { id: 'band-poprock', label: '밴드·팝록' } };

test('text 열에서 온 JSON 문자열과 객체를 같은 가사로 읽는다', () => {
  assert.deepEqual(parseStoredLyrics(JSON.stringify(lyrics)), lyrics);
  assert.deepEqual(parseStoredLyrics(lyrics), lyrics);
});

test('비었거나 읽을 수 없는 값은 null', () => {
  for (const v of [null, undefined, '', '그냥 글', '[1]', '"글"', 3]) assert.equal(parseStoredLyrics(v), null);
});
