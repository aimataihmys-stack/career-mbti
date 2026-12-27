import assert from 'node:assert/strict';
import {
  ALPHABET_MEANING,
  CHARACTER_FIELDS,
  CHIP_ALIASES,
  FIELD_APPEARANCE_COUNT,
  FIELD_DATA,
  FIELD_KEYS,
  HOBBY_DATA,
  JOB_LIST,
  QUESTIONS,
  TRAIT_AXES,
  TRAIT_INFO,
  TRAIT_KEYS,
  calculateMbtiResult,
  getRecommendedJobNames,
  getSongGenreLabel,
  namesMatch,
  objectJosa,
  resolveChipAlias,
  resolveResultCharacter,
} from '../src/data/mbti-data.ts';
import {
  ApiClientError,
  DEFAULT_APP_CONFIG,
  apiRequest,
  editTokenStore,
  fetchConfig,
  parseEditKey,
  sessionStore,
} from '../src/lib/api.ts';

const CODE_REGEX = /^[ZCB][DIE][LHT][OFM][WSA][RKP]$/;
const HTML_TAG_REGEX = /<\/?[a-z][^>]*>/i;

// 1. Questions integrity: 10 questions (6 trait axes + 4 field questions), interleaved, 3 concise options each
assert.equal(QUESTIONS.length, 10, 'QUESTIONS must contain exactly 10 items');
const validScoreKeys = new Set([...TRAIT_KEYS, ...FIELD_KEYS]);
const traitSet = new Set(TRAIT_KEYS);
const fieldSet = new Set(FIELD_KEYS);

const traitQuestions = QUESTIONS.filter((q) => q.kind === 'trait');
const fieldQuestions = QUESTIONS.filter((q) => q.kind === 'field');
assert.equal(traitQuestions.length, 6, 'Must have exactly 6 trait questions');
assert.equal(fieldQuestions.length, 4, 'Must have exactly 4 field questions');

// Verify trait and field questions are interleaved (not all traits first then all fields)
const kindSequence = QUESTIONS.map((q) => q.kind);
const firstFieldIdx = kindSequence.indexOf('field');
const lastTraitIdx = kindSequence.lastIndexOf('trait');
assert.ok(
  firstFieldIdx < lastTraitIdx,
  'Trait and field questions must be interleaved',
);

// Verify each trait axis appears in exactly one trait question
const axisSeen = new Set();
for (const q of traitQuestions) {
  const optTypes = q.options.map((o) => o.type);
  assert.ok(
    optTypes.every((t) => traitSet.has(t)),
    `Trait Q${q.id} options must all be TraitKeys`,
  );
  const matchingAxisIdx = TRAIT_AXES.findIndex(
    (axis) =>
      axis.length === optTypes.length &&
      axis.every((k) => optTypes.includes(k)),
  );
  assert.ok(
    matchingAxisIdx >= 0,
    `Trait Q${q.id} options must match one trait axis`,
  );
  assert.ok(
    !axisSeen.has(matchingAxisIdx),
    `Trait axis ${matchingAxisIdx} duplicated`,
  );
  axisSeen.add(matchingAxisIdx);
}
assert.equal(axisSeen.size, 6, 'All 6 trait axes must appear once');

// Verify all 8 fields appear across the 4 field questions and no question repeats a field
const fieldCounts = Object.fromEntries(FIELD_KEYS.map((f) => [f, 0]));
for (const q of fieldQuestions) {
  const optTypes = q.options.map((o) => o.type);
  assert.equal(
    new Set(optTypes).size,
    3,
    `Field Q${q.id} must have 3 distinct fields`,
  );
  for (const t of optTypes) {
    assert.ok(fieldSet.has(t), `Field Q${q.id} option must be FieldKey`);
    fieldCounts[t] += 1;
  }
}
for (const field of FIELD_KEYS) {
  assert.ok(
    fieldCounts[field] >= 1,
    `Field "${field}" must appear at least once in 4 field questions`,
  );
  assert.equal(
    FIELD_APPEARANCE_COUNT[field],
    fieldCounts[field],
    `FIELD_APPEARANCE_COUNT mismatch for ${field}`,
  );
}

// Verify question and option conciseness & cleanliness
QUESTIONS.forEach((q, idx) => {
  assert.equal(q.id, idx + 1, `Question ${idx} id must be ${idx + 1}`);
  assert.ok(q.categoryLabel.length > 0, `Question ${q.id} must have categoryLabel`);
  assert.ok(q.qEmoji.length > 0, `Question ${q.id} must have qEmoji`);
  assert.ok(q.text.length > 0 && q.text.length <= 48, `Question ${q.id} text should be concise`);
  assert.ok(!HTML_TAG_REGEX.test(q.text), `Question ${q.id} text must not contain HTML tags`);
  assert.equal(q.options.length, 3, `Question ${q.id} must have exactly 3 options`);

  q.options.forEach((opt, optIdx) => {
    assert.ok(
      opt.text.length > 0 && opt.text.length <= 44,
      `Q${q.id} option ${optIdx} text should stay 1-2 short lines`,
    );
    assert.ok(opt.emoji.length > 0, `Q${q.id} option ${optIdx} must have emoji`);
    assert.ok(validScoreKeys.has(opt.type), `Q${q.id} option ${optIdx} invalid type: ${opt.type}`);
    assert.ok(!HTML_TAG_REGEX.test(opt.text), `Q${q.id} option ${optIdx} contains HTML tags`);
    if (opt.highlight !== undefined) {
      assert.ok(!HTML_TAG_REGEX.test(opt.highlight), `Q${q.id} option ${optIdx} highlight contains HTML`);
      assert.ok(
        opt.text.includes(opt.highlight),
        `Q${q.id} option ${optIdx} text must contain highlight substring`,
      );
    }
  });
});

// 2. All 18 trait keys present in TRAIT_INFO, ALPHABET_MEANING, HOBBY_DATA
assert.equal(TRAIT_AXES.length, 6);
assert.equal(TRAIT_KEYS.length, 18);
for (const trait of TRAIT_KEYS) {
  const info = TRAIT_INFO[trait];
  assert.ok(info && info.title && info.desc && info.tip, `Missing TRAIT_INFO for ${trait}`);
  const alpha = ALPHABET_MEANING[trait];
  assert.ok(alpha && alpha.name && alpha.full && alpha.tip, `Missing ALPHABET_MEANING for ${trait}`);
  const hobby = HOBBY_DATA[trait];
  assert.ok(hobby && hobby.hobby && hobby.item, `Missing HOBBY_DATA for ${trait}`);
}

// 3. All 8 field keys present in FIELD_DATA, JOB_LIST, CHARACTER_FIELDS
assert.equal(FIELD_KEYS.length, 8);
for (const field of FIELD_KEYS) {
  const fd = FIELD_DATA[field];
  assert.ok(
    fd && fd.emoji && fd.title && fd.desc && fd.clubs.length === 3 && fd.keywords.length === 4 && fd.imageUrl,
    `Invalid FIELD_DATA for ${field}`,
  );
  const jobs = JOB_LIST[field];
  assert.equal(jobs.length, 4, `JOB_LIST.${field} must have 4 jobs`);
  for (const jobName of jobs) {
    assert.ok(CHIP_ALIASES[jobName], `Missing CHIP_ALIASES entry for "${jobName}"`);
    assert.equal(CHIP_ALIASES[jobName].field, field, `CHIP_ALIASES field mismatch for "${jobName}"`);
  }
  const ch = CHARACTER_FIELDS[field];
  assert.ok(ch && ch.field === field, `Missing CHARACTER_FIELDS.${field}`);
  assert.equal(ch.src, `/img/characters/${field}.webp`);
  assert.ok(ch.emoji && ch.label && ch.alt);
  assert.equal(resolveResultCharacter(field).field, field);
}
assert.equal(resolveResultCharacter('unknown-field').field, 'idea');
assert.equal(resolveChipAlias('인공지능(AI) 전문가').name, '인공지능엔지니어');
assert.equal(namesMatch('소프트웨어개발자', '소프트웨어 개발자'), true);

// 4. Empty/undefined fallback check
const emptyResult = calculateMbtiResult(new Array(10).fill(undefined));
assert.equal(emptyResult.finalCode, 'ZDLOWR');
assert.equal(emptyResult.primaryField, 'tech');
assert.equal(emptyResult.secondaryField, 'art');
assert.equal(emptyResult.primaryTrait, 'Z');
assert.equal(emptyResult.secondaryTrait, 'D');
assert.equal(emptyResult.tertiaryTrait, 'L');
assert.deepEqual(emptyResult.letters, ['Z', 'D', 'L', 'O', 'W', 'R']);
assert.deepEqual(emptyResult.matchTraits, ['C', 'I']);

// 5. All option-1 and option-2 deterministic code + partner match checks
const opt1Answers = QUESTIONS.map((q) => q.options[1].type);
const opt1Result = calculateMbtiResult(opt1Answers);
const opt1ResultRepeat = calculateMbtiResult(opt1Answers);
assert.deepEqual(opt1Result, opt1ResultRepeat, 'Same answers must always return identical result');
assert.match(opt1Result.finalCode, CODE_REGEX);
assert.equal(opt1Result.finalCode, 'CIHFSK');
assert.deepEqual(opt1Result.letters, ['C', 'I', 'H', 'F', 'S', 'K']);
assert.deepEqual(opt1Result.matchTraits, ['Z', 'D']);

const opt2Answers = QUESTIONS.map((q) => q.options[2].type);
const opt2Result = calculateMbtiResult(opt2Answers);
assert.match(opt2Result.finalCode, CODE_REGEX);
assert.equal(opt2Result.finalCode, 'BETMAP');
assert.deepEqual(opt2Result.matchTraits, ['C', 'I']);

// 6. Legacy multi-score priority check (higher raw score still wins first)
const boostedP = calculateMbtiResult(['P', 'P', 'R', 'K', 'S', 'S', 'S', 'nature', 'nature', 'explore']);
assert.equal(boostedP.finalCode, 'ZDLOSP');
assert.equal(boostedP.primaryTrait, 'S');
assert.equal(boostedP.secondaryTrait, 'P');
assert.equal(boostedP.primaryField, 'nature');
assert.equal(boostedP.secondaryField, 'explore');

// 7. EXHAUSTIVE 3^10 = 59,049 combinations distribution test
const TOTAL_COMBOS = 3 ** QUESTIONS.length;
assert.equal(TOTAL_COMBOS, 59049);

const primaryFieldDist = Object.fromEntries(FIELD_KEYS.map((f) => [f, 0]));
const primaryTraitDist = Object.fromEntries(TRAIT_KEYS.map((t) => [t, 0]));
const codeDist = new Map();
const optionMatrix = QUESTIONS.map((q) => q.options.map((o) => o.type));

for (let mask = 0; mask < TOTAL_COMBOS; mask += 1) {
  let rem = mask;
  const answers = new Array(QUESTIONS.length);
  for (let i = 0; i < QUESTIONS.length; i += 1) {
    answers[i] = optionMatrix[i][rem % 3];
    rem = Math.floor(rem / 3);
  }
  const res = calculateMbtiResult(answers);
  assert.match(res.finalCode, CODE_REGEX);
  assert.notEqual(res.primaryField, res.secondaryField);
  assert.equal(
    new Set([res.primaryTrait, res.secondaryTrait, res.tertiaryTrait]).size,
    3,
    'Top 3 traits must be distinct',
  );
  assert.ok(
    res.scores[res.primaryField] >= 1,
    'primaryField must be a field actually chosen by the user',
  );

  primaryFieldDist[res.primaryField] += 1;
  primaryTraitDist[res.primaryTrait] += 1;
  codeDist.set(res.finalCode, (codeDist.get(res.finalCode) ?? 0) + 1);
}

// Determinism spot check across 200 spread combinations
for (let mask = 0; mask < TOTAL_COMBOS; mask += 293) {
  let rem = mask;
  const answers = new Array(QUESTIONS.length);
  for (let i = 0; i < QUESTIONS.length; i += 1) {
    answers[i] = optionMatrix[i][rem % 3];
    rem = Math.floor(rem / 3);
  }
  assert.deepEqual(calculateMbtiResult(answers), calculateMbtiResult(answers));
}

// All 729 distinct 6-letter codes must appear equally (81 times each = 3^4)
assert.equal(codeDist.size, 729, 'All 729 6-letter MBTI codes must be reachable');
for (const [code, count] of codeDist.entries()) {
  assert.equal(count, 81, `Code ${code} must appear 81 times across 3^10 combinations`);
}

// Primary field distribution: all 8 fields reachable and balanced around 12.5% (10.0% ~ 15.0%)
const fieldSummary = {};
for (const field of FIELD_KEYS) {
  const count = primaryFieldDist[field];
  const pct = Number(((count / TOTAL_COMBOS) * 100).toFixed(2));
  fieldSummary[field] = { count, pct };
  assert.ok(count > 0, `Field ${field} can never become primaryField`);
  assert.ok(
    pct >= 10.0 && pct <= 15.0,
    `Field ${field} primaryField share out of balanced range [10%, 15%]: ${pct}% (${count})`,
  );
}

// Primary trait distribution: all 18 traits reachable and balanced around 5.56% (4.5% ~ 6.8%)
const traitSummary = {};
for (const trait of TRAIT_KEYS) {
  const count = primaryTraitDist[trait];
  const pct = Number(((count / TOTAL_COMBOS) * 100).toFixed(2));
  traitSummary[trait] = { count, pct };
  assert.ok(count > 0, `Trait ${trait} can never become primaryTrait`);
  assert.ok(
    pct >= 4.5 && pct <= 6.8,
    `Trait ${trait} primaryTrait share out of balanced range [4.5%, 6.8%]: ${pct}% (${count})`,
  );
}

// 8. Song genre helper (optional lyrics.genre compatibility for old & new songs)
assert.equal(
  getSongGenreLabel({
    verse1: 'a',
    verse2: 'b',
    verse3: 'c',
    hook: 'd',
    genre: { id: 'band-pop-rock', label: '밴드·팝록' },
  }),
  '밴드·팝록',
);
assert.equal(
  getSongGenreLabel({
    verse1: 'a',
    verse2: 'b',
    verse3: 'c',
    hook: 'd',
  }),
  null,
);
assert.equal(getSongGenreLabel(null), null);
assert.equal(
  getSongGenreLabel({
    verse1: 'a',
    verse2: 'b',
    verse3: 'c',
    hook: 'd',
    genre: { id: 'empty', label: '   ' },
  }),
  null,
);

// 9. Recommended job names helper
const recJobs = getRecommendedJobNames(emptyResult);
assert.equal(recJobs.length, 6);
assert.deepEqual(recJobs, [
  ...JOB_LIST.tech,
  JOB_LIST.art[0],
  JOB_LIST.art[1],
]);

// 10. objectJosa checks
assert.equal(objectJosa('창의력'), '을');
assert.equal(objectJosa('아이디어'), '를');
assert.equal(objectJosa('외향 에너지'), '를');
assert.equal(objectJosa('내향 집중력'), '을');
assert.equal(objectJosa('마이페이스'), '를');
assert.equal(objectJosa('냉철한 논리'), '를');
assert.equal(objectJosa('AI'), '을');
assert.equal(objectJosa(''), '을');

// 11. API client, error handling, token & session stores (Node-safe smoke tests)
assert.equal(DEFAULT_APP_CONFIG.imageEnabled, true);
assert.equal(DEFAULT_APP_CONFIG.galleryRetentionDays, 7);
assert.deepEqual(parseEditKey('#k=card-1.tok-abc'), { kind: 'card', cardId: 'card-1', token: 'tok-abc' });
assert.deepEqual(parseEditKey('#admin=secret-key'), { kind: 'admin', token: 'secret-key' });
assert.equal(parseEditKey('#k=bad%ZZ.tok'), null);

editTokenStore.saveEditToken('card-smoke-1', 'secret-token-1');
assert.equal(editTokenStore.getEditToken('card-smoke-1'), 'secret-token-1');
assert.equal(editTokenStore.hasEditToken('card-smoke-1'), true);
assert.equal(editTokenStore.canEditCard('card-smoke-1', true), true);
assert.equal(editTokenStore.canEditCard('other-card', true), false);
assert.equal(editTokenStore.canEditCard('other-card', false), true);
editTokenStore.forgetEditToken('card-smoke-1');
assert.equal(editTokenStore.hasEditToken('card-smoke-1'), false);

// sessionStore roundtrip with mocked browser window.sessionStorage + safe no-window fallback
assert.equal(sessionStore.loadResult(), null);
assert.deepEqual(sessionStore.loadInterestJobs(), []);

const createMemoryStorage = () => {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => { map.clear(); },
  };
};

const hadWindow = Object.prototype.hasOwnProperty.call(globalThis, 'window');
const prevWindow = globalThis.window;
try {
  globalThis.window = {
    localStorage: createMemoryStorage(),
    sessionStorage: createMemoryStorage(),
  };

  sessionStore.saveResult(emptyResult);
  assert.deepEqual(sessionStore.loadResult(), emptyResult);
  sessionStore.clearResult();
  assert.equal(sessionStore.loadResult(), null);

  // Corrupted result JSON is safely rejected
  globalThis.window.sessionStorage.setItem('careerMbti.v2.result', JSON.stringify({ finalCode: 'BAD' }));
  assert.equal(sessionStore.loadResult(), null);

  sessionStore.saveInterestJobs(['소프트웨어개발자', '  웹툰작가  ', '소프트웨어개발자', '']);
  assert.deepEqual(sessionStore.loadInterestJobs(), ['소프트웨어개발자', '웹툰작가']);
  sessionStore.saveInterestJobs([]);
  assert.deepEqual(sessionStore.loadInterestJobs(), []);

  // Browser localStorage admin & card token roundtrip
  assert.equal(editTokenStore.importEditKey('#k=card-browser.tok-123'), 'card');
  assert.equal(editTokenStore.getEditToken('card-browser'), 'tok-123');
  assert.equal(editTokenStore.importEditKey('#admin=teacher-pass'), 'admin');
  assert.equal(editTokenStore.getEditToken('any-card'), 'teacher-pass');
  editTokenStore.clearAdminToken();
  assert.equal(editTokenStore.getEditToken('card-browser'), 'tok-123');
} finally {
  if (hadWindow) {
    globalThis.window = prevWindow;
  } else {
    delete globalThis.window;
  }
}

// Mock fetch to verify apiRequest envelope + error handling + timeout + 413 + fetchConfig offline fallback
const originalFetch = globalThis.fetch;
try {
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ ok: true, data: { ping: 'pong' } }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  const okData = await apiRequest('/api/test');
  assert.deepEqual(okData, { ping: 'pong' });

  globalThis.fetch = async () =>
    new Response(JSON.stringify({ ok: false, error: { code: 'QUOTA_EXCEEDED', message: '느리게 요청해요' } }), {
      status: 429,
      headers: { 'Content-Type': 'application/json', 'Retry-After': '15' },
    });
  await assert.rejects(
    () => apiRequest('/api/test'),
    (err) =>
      err instanceof ApiClientError &&
      err.code === 'QUOTA_EXCEEDED' &&
      err.status === 429 &&
      err.retryAfter === 15 &&
      err.message === '느리게 요청해요',
  );

  // Non-JSON 413 platform error
  globalThis.fetch = async () =>
    new Response('Payload Too Large', {
      status: 413,
      headers: { 'Content-Type': 'text/plain' },
    });
  await assert.rejects(
    () => apiRequest('/api/moodboard', { method: 'POST', body: {} }),
    (err) => err instanceof ApiClientError && err.code === 'PAYLOAD_TOO_LARGE' && err.status === 413,
  );

  // AbortController timeout
  globalThis.fetch = (_url, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        const abortErr = new Error('The operation was aborted.');
        abortErr.name = 'AbortError';
        reject(abortErr);
      });
    });
  await assert.rejects(
    () => apiRequest('/api/slow', { timeoutMs: 25 }),
    (err) => err instanceof ApiClientError && err.code === 'TIMEOUT' && err.status === 408,
  );

  // Offline fetchConfig returns safe defaults
  globalThis.fetch = async () => {
    throw new TypeError('network down');
  };
  const fallbackCfg = await fetchConfig();
  assert.deepEqual(fallbackCfg, DEFAULT_APP_CONFIG);

  // Online fetchConfig preserves galleryRetentionDays = 0
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        ok: true,
        data: {
          imageEnabled: false,
          galleryEnabled: true,
          musicEnabled: true,
          vocalSongEnabled: true,
          cardEditEnforced: false,
          galleryRetentionDays: 0,
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  const liveCfg = await fetchConfig();
  assert.equal(liveCfg.imageEnabled, false);
  assert.equal(liveCfg.galleryEnabled, true);
  assert.equal(liveCfg.galleryRetentionDays, 0);
  assert.equal(liveCfg.cardEditEnforced, false);
} finally {
  globalThis.fetch = originalFetch;
}

console.log(
  JSON.stringify(
    {
      totalCombinations: TOTAL_COMBOS,
      distinctCodes: codeDist.size,
      primaryFieldDistribution: fieldSummary,
      primaryTraitDistribution: traitSummary,
    },
    null,
    2,
  ),
);
console.log('MBTI_ENGINE_VERIFIED');
