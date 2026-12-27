import test from 'node:test';
import assert from 'node:assert/strict';
import { pickSongGenre } from '../api/_lib/song-genres.js';
import { createSong, canRetryVocal, VOCAL_TOTAL_BUDGET_MS, VOCAL_UPLOAD_RESERVE_MS } from '../api/music.js';
import {
  buildSongPromptPayload,
  SONG_PROMPT_TOTAL_BUDGET_MS,
  SONG_ATTEMPT_WORST_MS,
  canRetrySongPromptLyrics,
} from '../api/song-prompt.js';
import { LYRIA3_ATTEMPT_TIMEOUT_MS } from '../api/_lib/lyria.js';

function findCardIdForGenre(targetId) {
  for (let i = 0; i < 500; i += 1) {
    const id = `card-genre-probe-${i}`;
    if (pickSongGenre(id).id === targetId) return id;
  }
  throw new Error(`Could not find cardId for genre ${targetId}`);
}

function makeCleanSong(overrides = {}) {
  return {
    title: '꿈의 시발점',
    stylePrompt: 'warm melodic groove with electric piano and light guitars',
    moodPrompts: ['uplifting groove', 'warm chords'],
    bpm: 98,
    scale: 'C_MAJOR_A_MINOR',
    brightness: 0.7,
    density: 0.6,
    lyrics: {
      verse1: '오늘이 꿈의 시발점이 되어\n반짝이는 하루를 열어요',
      verse2: '새끼손가락 걸고 약속해요\n포기하지 않고 배워가요',
      verse3: '당당한 미래의 나를 만나\n세상을 따뜻하게 비춰요',
      hook: '내 꿈을 향해 달려가요\n오늘도 빛나는 내일을 노래해요',
    },
    ...overrides,
  };
}

function makeDirtySong(overrides = {}) {
  return makeCleanSong({
    lyrics: {
      verse1: '오늘도 열심히 걸어가요\n꿈을 향해 나아가요',
      verse2: '시발 너무 힘들어도 버텨요\n끝까지 달려가요',
      verse3: '멋진 미래를 그려요\n빛나는 내가 될래요',
      hook: '함께 꿈을 노래해요\n내일을 열어봐요',
    },
    ...overrides,
  });
}

test('music.js and song-prompt.js select the exact same genre for the same cardId', async () => {
  const cardId = findCardIdForGenre('singing-hiphop');
  const expectedGenre = pickSongGenre(cardId);
  assert.equal(expectedGenre.id, 'singing-hiphop');

  const promptCalls = [];
  const songPromptOut = await buildSongPromptPayload(
    { cardId, dreamJob: '게임개발자', nickname: '하늘', mbtiCode: 'ZDLOWR' },
    {
      generate: async (prompt) => {
        promptCalls.push(prompt);
        return makeCleanSong();
      },
      onWarn: () => {},
    },
  );

  let vocalArgs = null;
  let savedRow = null;
  const musicOut = await createSong(
    {
      cardId,
      card: { class_id: 'class-1' },
      jobForSong: '게임개발자',
      nickForSong: '하늘',
      codeForSong: 'ZDLOWR',
    },
    {
      generateJson: async () => makeCleanSong(),
      generateVocalSong: async (args) => {
        vocalArgs = args;
        return {
          buffer: Buffer.from('fake-mp3'),
          mimeType: 'audio/mpeg',
          timedLyrics: '[0.0:] 오늘이 꿈의 시발점이 되어',
          designText: 'duration_secs: 150',
          durationSecs: 150,
          bpm: 98,
          model: 'lyria-3-pro-preview',
        };
      },
      uploadSong: async () => ({ path: 'songs/class-1/song-1.mp3' }),
      updateCardSong: async (_id, row) => {
        savedRow = row;
        return { claimed: true };
      },
      signSongUrl: async () => 'https://example.supabase.co/signed/song-1.mp3',
      onWarn: () => {},
    },
  );

  assert.equal(songPromptOut.genre.id, 'singing-hiphop');
  assert.deepEqual(songPromptOut.lyrics.genre, { id: 'singing-hiphop', label: '싱잉 힙합' });
  assert.match(songPromptOut.prompt, /\[Genre: Korean Melodic Singing Hip-Hop, 98 BPM\]/);
  assert.match(promptCalls[0], /멜로디 있는 랩/);

  assert.equal(vocalArgs.genre.id, 'singing-hiphop');
  assert.deepEqual(savedRow.lyrics.genre, { id: 'singing-hiphop', label: '싱잉 힙합' });
  assert.equal(savedRow.lyrics.durationSecs, 150);
  assert.deepEqual(musicOut.lyrics.genre, { id: 'singing-hiphop', label: '싱잉 힙합' });
  assert.equal(musicOut.source, 'lyria3-vocal');
});

test('profanity on 1st draft regenerates lyrics once; clean 2nd draft proceeds to Lyria without leaking dirty lyrics', async () => {
  const cardId = findCardIdForGenre('band-poprock');
  const geminiPrompts = [];
  let vocalCalls = 0;
  let vocalLyricsSeen = null;

  const out = await createSong(
    {
      cardId,
      card: { class_id: 'class-1' },
      jobForSong: '로봇공학자',
      nickForSong: '민수',
      codeForSong: 'CDHOWK',
    },
    {
      generateJson: async (prompt) => {
        geminiPrompts.push(prompt);
        if (geminiPrompts.length === 1) return makeDirtySong();
        return makeCleanSong({
          lyrics: {
            verse1: 'CDHOWK 코드의 설렘으로 로봇을 만들어요\n오늘도 꿈의 시발점에 섰어요',
            verse2: '새끼손가락 걸고 약속한 내일\n한 걸음씩 배워가요',
            verse3: '멋진 로봇공학자가 되어\n세상을 도울 거예요',
            hook: '꿈을 향해 힘차게 달려요\n우리의 내일이 빛나요',
          },
        });
      },
      generateVocalSong: async (args) => {
        vocalCalls += 1;
        vocalLyricsSeen = args.lyrics;
        return {
          buffer: Buffer.from('fake-mp3'),
          mimeType: 'audio/mpeg',
          timedLyrics: '[0.0:] 로봇을 만들어요',
          designText: 'duration_secs: 148',
          durationSecs: 148,
          bpm: 124,
          model: 'lyria-3-pro-preview',
        };
      },
      uploadSong: async () => ({ path: 'songs/class-1/song-2.mp3' }),
      updateCardSong: async () => ({ claimed: true }),
      signSongUrl: async () => 'https://example.supabase.co/signed/song-2.mp3',
      onWarn: () => {},
    },
  );

  assert.equal(geminiPrompts.length, 2);
  assert.doesNotMatch(geminiPrompts[0], /STRICT RETRY NOTICE/);
  assert.match(geminiPrompts[1], /STRICT RETRY NOTICE/);
  assert.equal(vocalCalls, 1);
  assert.ok(!JSON.stringify(vocalLyricsSeen).includes('시발 너무'));
  // Personal trait code scrubbed before Lyria & storage
  assert.ok(!vocalLyricsSeen.verse1.includes('CDHOWK'));
  assert.ok(vocalLyricsSeen.verse1.includes('시발점'));
  assert.deepEqual(out.lyrics.genre, { id: 'band-poprock', label: '밴드·팝록' });
});

test('profanity persisting across retry blocks with SONG_BLOCKED and NEVER calls Lyria', async () => {
  const cardId = findCardIdForGenre('city-pop');
  let geminiCalls = 0;
  let vocalCalls = 0;

  await assert.rejects(
    () =>
      createSong(
        {
          cardId,
          card: { class_id: 'class-1' },
          jobForSong: '수의사',
          nickForSong: '지우',
          codeForSong: 'ZDLOWR',
        },
        {
          generateJson: async () => {
            geminiCalls += 1;
            return makeDirtySong();
          },
          generateVocalSong: async () => {
            vocalCalls += 1;
            throw new Error('Lyria MUST NOT be called on blocked lyrics');
          },
          onWarn: () => {},
        },
      ),
    (err) => err?.status === 502 && err?.code === 'SONG_BLOCKED',
  );

  assert.equal(geminiCalls, 2);
  assert.equal(vocalCalls, 0, 'Profane lyrics must NEVER reach Lyria');

  // Same SONG_BLOCKED contract in api/song-prompt.js (including title profanity)
  let promptGenCalls = 0;
  await assert.rejects(
    () =>
      buildSongPromptPayload(
        { cardId, dreamJob: '수의사', nickname: '지우', mbtiCode: 'ZDLOWR' },
        {
          generate: async () => {
            promptGenCalls += 1;
            return makeCleanSong({ title: '개새끼 꿈' });
          },
          onWarn: () => {},
        },
      ),
    (err) => err?.status === 502 && err?.code === 'SONG_BLOCKED',
  );
  assert.equal(promptGenCalls, 2);
});

test('atomic claim loss cleans up orphan upload and returns stored take', async () => {
  const cardId = findCardIdForGenre('rnb-lofi');
  const removed = [];
  const storedLyrics = {
    verse1: '기존 1절',
    verse2: '기존 2절',
    verse3: '기존 3절',
    hook: '기존 후렴',
    genre: { id: 'rnb-lofi', label: 'R&B·로파이' },
  };

  const out = await createSong(
    {
      cardId,
      card: { class_id: 'class-1' },
      jobForSong: '건축가',
      nickForSong: '서연',
      codeForSong: 'ZDLOWR',
    },
    {
      generateJson: async () => makeCleanSong(),
      generateVocalSong: async () => ({
        buffer: Buffer.from('fake-mp3'),
        mimeType: 'audio/mpeg',
        timedLyrics: '',
        designText: 'duration_secs: 150',
        durationSecs: 150,
        bpm: 85,
        model: 'lyria-3-pro-preview',
      }),
      uploadSong: async () => ({ path: 'songs/class-1/orphan.mp3' }),
      updateCardSong: async () => ({ claimed: false }),
      getCardById: async () => ({
        id: cardId,
        audio_path: 'songs/class-1/winner.mp3',
        song_title: '먼저 저장된 곡',
        lyrics: storedLyrics,
      }),
      removeSong: async (p) => {
        removed.push(p);
        return true;
      },
      signSongUrl: async (p) => `https://example.supabase.co/signed/${p}`,
      onWarn: () => {},
    },
  );

  assert.deepEqual(removed, ['songs/class-1/orphan.mp3']);
  assert.equal(out.source, 'stored');
  assert.equal(out.title, '먼저 저장된 곡');
  assert.match(out.audioUrl, /winner\.mp3$/);
  assert.deepEqual(out.lyrics.genre, { id: 'rnb-lofi', label: 'R&B·로파이' });
});

test('time budget guarantees lyrics regeneration never exceeds 250s VOCAL_TOTAL_BUDGET_MS', async () => {
  // Worst-case arithmetic:
  //   Lyrics attempt 1 (30s + 25s fallback) = 55s
  //   Lyrics attempt 2 (30s + 25s fallback) = 55s -> total lyrics worst = 110s
  //   Lyria attempt 1 = 100s -> elapsed = 210s
  //   canRetryVocal(210s) = (210 + 100 + 15 <= 250) = false -> NO 2nd Lyria attempt
  //   Upload + DB + Sign reserve = 15s -> total worst = 225s <= 250s.
  const worstLyricsTwoAttemptsMs = (30000 + 25000) * 2; // 110,000ms
  const afterFirstVocalMs = worstLyricsTwoAttemptsMs + LYRIA3_ATTEMPT_TIMEOUT_MS; // 210,000ms
  assert.equal(canRetryVocal(afterFirstVocalMs), false);
  assert.ok(afterFirstVocalMs + VOCAL_UPLOAD_RESERVE_MS <= VOCAL_TOTAL_BUDGET_MS);
  assert.equal(afterFirstVocalMs + VOCAL_UPLOAD_RESERVE_MS, 225000);

  // Boundary check: retry allowed only up to 135,000ms -> 135 + 100 + 15 = 250s exactly
  assert.equal(canRetryVocal(135000), true);
  assert.equal(canRetryVocal(135001), false);

  // Runtime check with simulated clock: slow 2-attempt lyrics (110s) + timed-out 1st vocal (100s) -> NO vocal retry
  const cardId = findCardIdForGenre('acoustic-indie');
  let fakeNow = 0;
  let vocalCalls = 0;

  await assert.rejects(
    () =>
      createSong(
        {
          cardId,
          card: { class_id: 'class-1' },
          jobForSong: '작가',
          nickForSong: '윤아',
          codeForSong: 'ZDLOWR',
        },
        {
          now: () => fakeNow,
          generateJson: async () => {
            fakeNow += 55000;
            return fakeNow === 55000 ? makeDirtySong() : makeCleanSong();
          },
          generateVocalSong: async () => {
            vocalCalls += 1;
            fakeNow += 100000;
            throw { status: 502, code: 'VOCAL_TIMEOUT', message: 'timeout', retryable: true };
          },
          onWarn: () => {},
        },
      ),
    (err) => err?.status === 502 && err?.code === 'AI_UNAVAILABLE',
  );

  assert.equal(vocalCalls, 1, 'Retry gate must block 2nd Lyria attempt after 210s elapsed');
  assert.equal(fakeNow, 210000);
});

test('song-prompt 90s budget gate skips regeneration when remaining time is insufficient', async () => {
  // Arithmetic: 85s total budget (< 90s vercel maxDuration), 55s worst-case retry
  // -> retry allowed only when elapsed <= 30s (so 30s + 55s = 85s < 90s).
  assert.equal(SONG_PROMPT_TOTAL_BUDGET_MS, 85000);
  assert.equal(SONG_ATTEMPT_WORST_MS, 55000);
  assert.equal(canRetrySongPromptLyrics(30000), true);
  assert.equal(canRetrySongPromptLyrics(30001), false);

  const cardId = findCardIdForGenre('city-pop');

  // Case A: Fast 1st attempt (12s) hits profanity -> remaining 73s >= 55s -> retries once and succeeds
  let fastNow = 0;
  let fastCalls = 0;
  const okPayload = await buildSongPromptPayload(
    { cardId, dreamJob: '프로파일러', nickname: '서준', mbtiCode: 'ZDLOWR' },
    {
      startedAt: 0,
      now: () => fastNow,
      generate: async () => {
        fastCalls += 1;
        fastNow += 12000;
        return fastCalls === 1 ? makeDirtySong() : makeCleanSong();
      },
      onWarn: () => {},
    },
  );
  assert.equal(fastCalls, 2);
  assert.equal(okPayload.title, '꿈의 시발점');

  // Case B: Slow 1st attempt (35s) hits profanity -> remaining 50s < 55s -> skips retry -> 502 SONG_BLOCKED
  let slowNow = 0;
  let slowCalls = 0;
  await assert.rejects(
    () =>
      buildSongPromptPayload(
        { cardId, dreamJob: '프로파일러', nickname: '서준', mbtiCode: 'ZDLOWR' },
        {
          startedAt: 0,
          now: () => slowNow,
          generate: async () => {
            slowCalls += 1;
            slowNow += 35000;
            return makeDirtySong();
          },
          onWarn: () => {},
        },
      ),
    (err) => err?.status === 502 && err?.code === 'SONG_BLOCKED',
  );
  assert.equal(slowCalls, 1, 'Must NOT start 2nd lyrics attempt when elapsed + 55s > 85s');
  assert.equal(slowNow, 35000);
});
