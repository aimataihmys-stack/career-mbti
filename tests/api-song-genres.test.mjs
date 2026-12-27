import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  SONG_GENRES,
  pickSongGenre,
  getSongGenreById,
  toSongGenreMeta,
  checkTextProfanity,
  checkLyricsProfanity,
} from '../api/_lib/song-genres.js';
import {
  buildSongPrompt,
  buildVocalSongPrompt,
  TARGET_SONG_SECONDS,
} from '../api/_lib/prompts.js';

test('SONG_GENRES defines exactly 6 genres with all required fields', () => {
  assert.equal(SONG_GENRES.length, 6);
  const expectedIds = [
    'city-pop',
    'singing-hiphop',
    'kpop-synthpop',
    'band-poprock',
    'acoustic-indie',
    'rnb-lofi',
  ];
  assert.deepEqual(
    SONG_GENRES.map((g) => g.id),
    expectedIds,
  );

  for (const g of SONG_GENRES) {
    assert.ok(g.id && typeof g.id === 'string');
    assert.ok(g.label && typeof g.label === 'string');
    assert.ok(g.genreTag && typeof g.genreTag === 'string');
    assert.ok(g.arrangementHint && typeof g.arrangementHint === 'string');
    assert.ok(g.vocalHint && typeof g.vocalHint === 'string');
    assert.ok(Array.isArray(g.bpmRange) && g.bpmRange.length === 2);
    assert.ok(g.bpmRange[0] > 60 && g.bpmRange[1] > g.bpmRange[0] && g.bpmRange[1] <= 160);
    assert.deepEqual(toSongGenreMeta(g), { id: g.id, label: g.label });
  }
});

test('pickSongGenre is deterministic for same cardId and distributes evenly across all 6 genres', () => {
  // Determinism across repeated calls
  const sampleId = '550e8400-e29b-41d4-a716-446655440000';
  const picked1 = pickSongGenre(sampleId);
  const picked2 = pickSongGenre(sampleId);
  assert.equal(picked1.id, picked2.id);

  // Distribution over 600 deterministic sequential IDs
  const seqCounts = new Map(SONG_GENRES.map((g) => [g.id, 0]));
  for (let i = 0; i < 600; i += 1) {
    const g = pickSongGenre(`card-seq-${i}`);
    seqCounts.set(g.id, seqCounts.get(g.id) + 1);
  }
  for (const [id, count] of seqCounts) {
    assert.ok(count >= 70 && count <= 130, `Sequential distribution skewed for ${id}: ${count}/600`);
  }

  // Distribution over 600 random UUIDs (expected = 100 each, chi-squared df=5 critical p=0.001 is 20.5)
  const uuidCounts = new Map(SONG_GENRES.map((g) => [g.id, 0]));
  for (let i = 0; i < 600; i += 1) {
    const g = pickSongGenre(randomUUID());
    uuidCounts.set(g.id, uuidCounts.get(g.id) + 1);
  }
  let chiSq = 0;
  for (const [id, count] of uuidCounts) {
    assert.ok(count >= 65 && count <= 140, `UUID distribution skewed for ${id}: ${count}/600`);
    chiSq += ((count - 100) ** 2) / 100;
  }
  assert.ok(chiSq < 25, `Chi-squared too high (${chiSq.toFixed(2)}), counts=${JSON.stringify([...uuidCounts])}`);
});

test('buildSongPrompt and buildVocalSongPrompt remove city-pop hardcoding and respect each genre', () => {
  const sampleLyrics = {
    verse1: '별처럼 빛나는 꿈을 그려요\n오늘도 한 걸음 나아가요',
    verse2: '차근차근 배우고 연습해요\n넘어져도 다시 일어나요',
    verse3: '멋진 미래의 나를 만나요\n환하게 웃으며 일할 거예요',
    hook: '나의 꿈을 향해 달려가요\n세상을 밝게 비출 거예요',
  };

  for (const genre of SONG_GENRES) {
    const songPrompt = buildSongPrompt({ dreamJob: '수의사', genre });
    assert.ok(songPrompt.includes(genre.genreTag), `buildSongPrompt missing genreTag for ${genre.id}`);
    assert.ok(songPrompt.includes(genre.arrangementHint), `buildSongPrompt missing arrangementHint for ${genre.id}`);
    assert.ok(songPrompt.includes(genre.vocalHint), `buildSongPrompt missing vocalHint for ${genre.id}`);
    assert.ok(songPrompt.includes(`${genre.bpmRange[0]} to ${genre.bpmRange[1]}`), `missing bpmRange for ${genre.id}`);
    if (genre.id !== 'city-pop') {
      assert.ok(!/city pop/i.test(songPrompt), `buildSongPrompt leaked city pop into ${genre.id}`);
    }

    const vocalPrompt = buildVocalSongPrompt({
      dreamJob: '수의사',
      lyrics: sampleLyrics,
      bpm: genre.bpmRange[0],
      genre,
    });
    assert.ok(vocalPrompt.includes(`[Genre: ${genre.genreTag}, ${genre.bpmRange[0]} BPM]`));
    assert.ok(vocalPrompt.includes(`[Vocals: ${genre.vocalHint}]`));
    assert.ok(vocalPrompt.includes(`[Length: about ${TARGET_SONG_SECONDS} seconds]`));
    assert.ok(vocalPrompt.includes('[Theme: dream job 수의사]'));
    if (genre.id !== 'city-pop') {
      assert.ok(!/city pop/i.test(vocalPrompt), `buildVocalSongPrompt leaked city pop into ${genre.id}`);
    }

    // Verify 8-section structure (+ Intro/Outro markers) stays untouched
    const markers = vocalPrompt.match(/^\[(?:Intro|Verse|Pre-Chorus|Chorus|Bridge|Outro)\]$/gm);
    assert.deepEqual(markers, [
      '[Intro]',
      '[Verse]',
      '[Pre-Chorus]',
      '[Chorus]',
      '[Verse]',
      '[Chorus]',
      '[Bridge]',
      '[Chorus]',
      '[Outro]',
    ]);
  }
});

test('singing hip-hop prompt requires melodic rap and strictly clean lyrics', () => {
  const hiphop = getSongGenreById('singing-hiphop');
  const prompt = buildSongPrompt({ dreamJob: '음악프로듀서', genre: hiphop });
  assert.match(prompt, /멜로디 있는 랩|멜로디 있는 싱잉 랩/);
  assert.match(prompt, /욕설/);
  assert.match(prompt, /비하/);
  assert.match(prompt, /폭력/);
  assert.match(prompt, /술/);
  assert.match(prompt, /약물/);
  assert.match(prompt, /과시/);

  const retryPrompt = buildSongPrompt({ dreamJob: '음악프로듀서', genre: hiphop, retryStrict: true });
  assert.match(retryPrompt, /STRICT RETRY NOTICE/);
});

test('profanity filter catches Korean/English profanity, obfuscation, violence, and alcohol/drugs', () => {
  const blockedCases = [
    '시발 진짜 힘들어',
    '씨발 다 비켜',
    '시.발 뭐야 이게',
    '아 시 발 짜증나',
    '시1발 진짜 왜 이래',
    '씨1발 다 망했어',
    '병1신 같아',
    '지1랄 하네',
    '존1나 멋있어',
    '개새',
    '야 개새 진짜',
    '개새야 비켜',
    '개새들 다 가라',
    '개새끼들아 비켜라',
    '야 이 새끼야 뭐해',
    '병신처럼 굴지 마',
    '병.신 같아',
    '이 등신아 뭐해',
    '존나 멋있게 flex',
    '지랄하지 마라',
    'ㅅㅂ 오늘도 망했어',
    'ㅂㅅ 같은 소리',
    '한남충 꺼져',
    '너 그냥 꺼져라',
    '눈앞에서 꺼져버려',
    '소주 한 잔 마시고 잊자',
    '양주 한 잔 마시고 취하자',
    '맥주 마시며 밤을 새워',
    '담배 연기 속에 서서',
    '마약 같은 중독이야',
    '자살하고 싶어 다 끝내',
    '너를 살해할게',
    '죽여버려 다 끝내',
    'fuck this boring day',
    'no bullshit allowed here',
    'f*ck everything now',
    'sh*t happens every day',
    'smoking weed all night',
  ];

  for (const sample of blockedCases) {
    const res = checkTextProfanity(sample);
    assert.equal(res.ok, false, `Expected profanity filter to block: "${sample}"`);
    assert.ok(res.categories.length > 0);
  }
});

test('profanity filter never false-positives on normal words like 시발점, 새끼손가락, 예술, 전염병, 다시 발견', () => {
  const safeCases = [
    '오늘이 내 꿈의 시발점이 되어 반짝여요',
    '새로운 도전의 시발역에서 기차를 타요',
    '새끼손가락 걸고 미래의 나와 약속해요',
    '새끼발가락이 아파도 끝까지 뛰어봐요',
    '수의사가 되어 새끼강아지와 새끼고양이를 돌봐요',
    '새끼 동물들의 아픔을 따뜻하게 치료해요',
    '다시 발견한 나의 가능성을 믿어요',
    '도시 발전과 친환경 기술을 연구해요',
    '전염병과 감염병을 막아내는 의사가 될래요',
    '신발끈을 졸라매고 힘차게 달려가요',
    '불빛이 꺼져도 희망의 별을 다시 켜요',
    '예술과 기술, 미술과 마술이 술술 풀려요',
    '도서관에서 자료를 뒤져 보며 진실을 찾아요',
    '아직 해보지 않은 길도 용기 내어 걸어 보지',
    '나는 멋진 과학자지 세상을 탐구해요',
    '작은 소주제를 정해 발표를 준비해요',
    '음식을 꼭꼭 씹어 먹으며 레시피를 연구해요',
    '한남동 골목을 걸으며 건축을 스케치해요',
    '양주 목장에서 동물들과 아침을 열어요',
    '어린 시절 나를 잘 살해 주던 따뜻한 손길',
    '두려운 어둠아 꺼져라 빛으로 나아가요',
    '작은 불빛이 꺼져버려도 다시 켜 볼래요',
    '용감한 마약 탐지견과 함께 안전을 지켜요',
    '거리의 담배꽁초를 줍는 작은 실천을 해요',
    '전시장에 멋진 등신대를 디자인해 세워요',
    '따뜻한 자살 예방 상담사가 되어 마음을 지켜요',
    '범죄와 살인 사건을 밝혀 진실을 찾아내요',
    '개새벽에 일어나 열심히 공부해요',
    '바닷속 개새우 생태를 관찰해요',
    '무지개 새가 하늘을 날아요',
    'warm bass line, classic passion, bright skills, hello future',
  ];

  for (const sample of safeCases) {
    const res = checkTextProfanity(sample);
    assert.equal(
      res.ok,
      true,
      `Expected normal lyric to pass, but blocked (${res.categories.join(',')}): "${sample}"`,
    );
  }

  // Career songs for 마약수사관, 범죄수사관, 자살예방상담사, 프로파일러 must pass cleanly
  const careerSongCases = [
    {
      title: '안전한 내일을 지키는 마약수사관',
      lyrics: {
        verse1: '마약 탐지견과 함께 첫걸음을 내디뎌요\n깨끗한 세상을 꿈꾸는 마음이에요',
        verse2: '마약 없는 안전한 거리를 만들기 위해\n치밀하게 수사 기법을 배워가요',
        verse3: '당당한 마약수사관이 되어\n우리 이웃의 미소를 지켜낼 거예요',
        hook: '정의의 빛으로 어둠아 꺼져라\n더 안전한 내일을 열어갈래요',
      },
    },
    {
      title: '마음을 지키는 자살예방상담사',
      lyrics: {
        verse1: '힘든 친구의 이야기에 귀를 기울여요\n자살 예방 상담사의 꿈을 키워요',
        verse2: '따뜻한 말 한마디로 생명을 지켜요\n심리학과 상담을 차근차근 배워가요',
        verse3: '희망의 불빛이 꺼져버려도 다시 켜 주며\n누군가의 내일을 함께 걸을 거예요',
        hook: '당신은 혼자가 아니에요\n내일이 더 따뜻하게 빛날 거예요',
      },
    },
    {
      title: '진실을 찾는 프로파일러',
      lyrics: {
        verse1: '작은 단서 하나도 놓치지 않아요\n범죄와 살인 사건을 밝혀내는 꿈을 꿔요',
        verse2: '과학수사와 심리 분석을 공부하며\n범죄수사관의 길을 묵묵히 걸어가요',
        verse3: '피해자의 아픔을 보듬는 프로파일러가 되어\n세상에 정의와 진실을 세울 거예요',
        hook: '진실은 언제나 빛을 향해 나아가요\n끝까지 포기하지 않고 밝혀낼래요',
      },
    },
  ];
  for (const c of careerSongCases) {
    const res = checkLyricsProfanity(c.lyrics, { title: c.title });
    assert.equal(
      res.ok,
      true,
      `Career song "${c.title}" should pass, but blocked: ${JSON.stringify(res)}`,
    );
  }

  const fullLyricsResult = checkLyricsProfanity(
    {
      verse1: '오늘이 내 꿈의 시발점이 되어\n설레는 마음으로 출발해요',
      verse2: '새끼손가락 걸고 약속한 꿈\n신발끈을 졸라매고 달려가요',
      verse3: '수의사가 되어 새끼강아지를 돌보며\n전염병을 막는 의사가 될래요',
      hook: '예술과 기술이 술술 풀리는 날\n다시 발견한 나를 응원해요',
    },
    { title: '꿈의 시발점' },
  );
  assert.equal(fullLyricsResult.ok, true);
  assert.deepEqual(fullLyricsResult.fields, []);
});

test("술 마시는 표현은 막고 술술·미술·예술은 막지 않는다", () => {
  for (const bad of ["술 한잔 마셔", "술을 마시며", "술에 취해"]) assert.equal(checkTextProfanity(bad).ok, false, bad);
  for (const good of ["술술 풀려가", "미술 한 작품", "예술을 마음에", "마술 한 번", "기술도 익혀"]) assert.equal(checkTextProfanity(good).ok, true, good);
});
