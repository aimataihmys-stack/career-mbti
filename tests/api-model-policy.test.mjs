import test from 'node:test';
import assert from 'node:assert/strict';

// Process isolation: zero real credentials, zero paid API calls.
const SAMPLE_SERVICE_ACCOUNT = {
  type: 'service_account',
  project_id: 'example-vertex-project',
  client_email: 'example@example-vertex-project.iam.gserviceaccount.com',
  private_key: '-----BEGIN PRIVATE KEY-----\nTEST-ONLY\n-----END PRIVATE KEY-----\n',
  token_uri: 'https://oauth2.googleapis.com/token',
};

function withEnv(env, work) {
  const names = [
    'GEMINI_API_KEY',
    'GOOGLE_VERTEX_PROJECT',
    'GOOGLE_VERTEX_SA_KEY',
    'GOOGLE_VERTEX_LOCATION',
    'SUPABASE_URL',
    'SUPABASE_SERVICE_ROLE_KEY',
    'GEMINI_IMAGE_MODEL',
    'GEMINI_CARD_IMAGE_MODEL',
    'GEMINI_VOCAL_MODEL',
    'GEMINI_FALLBACK_DEADLINE_MS',
  ];
  const prev = Object.fromEntries(names.map((key) => [key, process.env[key]]));
  for (const key of names) {
    if (Object.hasOwn(env, key)) process.env[key] = env[key];
    else delete process.env[key];
  }
  const restore = () => {
    for (const key of names) {
      if (prev[key] === undefined) delete process.env[key];
      else process.env[key] = prev[key];
    }
  };
  let result;
  try {
    result = work();
  } catch (error) {
    restore();
    throw error;
  }
  if (result && typeof result.then === 'function') return result.finally(restore);
  restore();
  return result;
}

function fakeResponse() {
  return {
    statusCode: 200,
    headers: {},
    setHeader(k, v) {
      this.headers[k.toLowerCase()] = v;
    },
    end(text) {
      this.body = JSON.parse(text);
    },
  };
}

delete process.env.GOOGLE_VERTEX_PROJECT;
delete process.env.GOOGLE_VERTEX_SA_KEY;
delete process.env.GEMINI_IMAGE_MODEL;
delete process.env.GEMINI_CARD_IMAGE_MODEL;
delete process.env.GEMINI_VOCAL_MODEL;
process.env.GEMINI_API_KEY = 'unit-test-nonsecret';
process.env.GEMINI_FALLBACK_DEADLINE_MS = '100';

const { TEXT_MODEL, IMAGE_MODEL, VOCAL_MODEL, effectiveModels } = await import('../api/_lib/model-policy.js');
const { EXPLORE_GEN_OPTIONS, SUGGEST_GEN_OPTIONS } = await import('../api/explore.js');
const { COACH_GEN_OPTIONS } = await import('../api/coach.js');
const { SONG_GEN_OPTIONS, SCENEBRIEF_GEN_OPTIONS } = await import('../api/_lib/prompts.js');
const { LYRIA3_DEFAULT_MODEL, LYRIA3_DEFAULT_LOCATION, generateVocalSong } = await import('../api/_lib/lyria.js');
const {
  DEFAULT_TEXT_MODEL,
  DEFAULT_PRO_TEXT_MODEL,
  crossPoolModel,
  resolveFallback,
  getClient,
  generateJson,
  generateImage,
  finalImagePart,
} = await import('../api/_lib/gemini.js');
const { parseServiceAccount, hasAiCredentials, vocalSongConfigured } = await import('../api/_lib/handler.js');
const { isStorageConnectivityError, galleryQueryError } = await import('../api/_lib/supabase.js');
const { ERROR_CODES } = await import('../api/_lib/http.js');
const { default: configHandler } = await import('../api/config.js');
const { getSongGenreById } = await import('../api/_lib/song-genres.js');

const ai = getClient();
const schema = { type: 'OBJECT', properties: { ok: { type: 'BOOLEAN' } }, required: ['ok'] };

test('model policy uses gemini-3.8-flash, gemini-nano-banana-3, and lyria-3-pro-preview', () => {
  assert.equal(TEXT_MODEL, 'gemini-3.8-flash');
  assert.equal(IMAGE_MODEL, 'gemini-nano-banana-3');
  assert.equal(VOCAL_MODEL, 'lyria-3-pro-preview');
  assert.equal(LYRIA3_DEFAULT_MODEL, 'lyria-3-pro-preview');
  assert.equal(LYRIA3_DEFAULT_LOCATION, 'global');

  for (const p of [
    EXPLORE_GEN_OPTIONS,
    SUGGEST_GEN_OPTIONS,
    COACH_GEN_OPTIONS,
    SONG_GEN_OPTIONS,
    SCENEBRIEF_GEN_OPTIONS,
  ]) {
    assert.equal(p.model, TEXT_MODEL);
  }
  assert.equal(DEFAULT_TEXT_MODEL, 'gemini-3.8-flash');
  assert.equal(DEFAULT_PRO_TEXT_MODEL, TEXT_MODEL);
  assert.equal(crossPoolModel(TEXT_MODEL), TEXT_MODEL);

  const models = effectiveModels();
  assert.equal(models.moodboardImage, 'gemini-nano-banana-3');
  assert.equal(models.photocardImage, 'gemini-nano-banana-3');
  assert.equal(models.vocal, 'lyria-3-pro-preview');
});

test('thinking levels and no same-pool parallel hedge remain intact', () => {
  assert.equal(COACH_GEN_OPTIONS.thinkingLevel, 'low');
  assert.equal(SUGGEST_GEN_OPTIONS.thinkingLevel, 'low');
  assert.equal(EXPLORE_GEN_OPTIONS.thinkingLevel, 'medium');
  assert.equal(SONG_GEN_OPTIONS.thinkingLevel, 'high');
  assert.equal(SCENEBRIEF_GEN_OPTIONS.thinkingLevel, 'high');
  assert.equal(EXPLORE_GEN_OPTIONS.hedgeDelayMs, 0);
  assert.equal(resolveFallback(TEXT_MODEL, 'low'), null);
  for (const p of [EXPLORE_GEN_OPTIONS, SONG_GEN_OPTIONS, SCENEBRIEF_GEN_OPTIONS]) {
    assert.equal(resolveFallback(p.model, p.thinkingLevel, p).model, TEXT_MODEL);
  }
});

test('generateImage sends gemini-nano-banana-3 with valid imageConfig and zero unsupported sampling params', async () => {
  let sent;
  ai.models.generateContent = async (arg) => {
    sent = arg;
    return {
      candidates: [
        {
          content: {
            parts: [{ inlineData: { data: Buffer.from('fake-img').toString('base64'), mimeType: 'image/png' } }],
          },
        },
      ],
    };
  };

  const out2K = await generateImage([{ text: 'career poster' }], { imageSize: '2K', aspectRatio: '3:4' });
  assert.equal(sent.model, 'gemini-nano-banana-3');
  assert.deepEqual(sent.config.responseModalities, ['TEXT', 'IMAGE']);
  assert.deepEqual(sent.config.imageConfig, { aspectRatio: '3:4', imageSize: '2K' });
  for (const forbidden of [
    'temperature',
    'topP',
    'topK',
    'seed',
    'logprobs',
    'responseLogprobs',
    'urlContext',
    'functionDeclarations',
  ]) {
    assert.equal(sent.config[forbidden], undefined, `Nano Banana 3 rejects ${forbidden} with HTTP 400`);
  }
  assert.equal(out2K.buffer.toString(), 'fake-img');

  const out1K = await generateImage([{ text: 'bonus photocard' }], { imageSize: '1K', aspectRatio: '3:4' });
  assert.equal(sent.model, 'gemini-nano-banana-3');
  assert.deepEqual(sent.config.imageConfig, { aspectRatio: '3:4', imageSize: '1K' });
  assert.equal(out1K.mimeType, 'image/png');
});

test('finalImagePart excludes thought drafts and non-image parts', () => {
  const parts = [
    { thought: true, inlineData: { data: 'draft', mimeType: 'image/png' } },
    { inlineData: { data: 'first-final', mimeType: 'image/png' } },
    { inlineData: { data: 'final-poster', mimeType: 'image/jpeg' } },
    { inlineData: { data: 'audio-bytes', mimeType: 'audio/mpeg' } },
  ];
  assert.equal(finalImagePart(parts).data, 'final-poster');
  assert.equal(finalImagePart([parts[0]]), null);
});

test('generateJson sends explicit thinking, blocks same-pool 429 retry, and retries deadline at low thinking', async () => {
  let sent;
  ai.models.generateContent = async (arg) => {
    sent = arg;
    return { text: '{"ok":true}' };
  };
  assert.deepEqual(await generateJson('qa', schema, { thinkingLevel: 'low' }), { ok: true });
  assert.equal(sent.model, TEXT_MODEL);
  assert.equal(sent.config.thinkingConfig.thinkingLevel, 'low');

  let calls429 = 0;
  ai.models.generateContent = async () => {
    calls429 += 1;
    throw Object.assign(new Error('RESOURCE_EXHAUSTED'), { status: 429 });
  };
  await assert.rejects(
    () =>
      generateJson('qa', schema, {
        model: TEXT_MODEL,
        thinkingLevel: 'high',
        deadlineMs: 50,
        fallbackModel: TEXT_MODEL,
        fallbackThinkingLevel: 'low',
        hedgeDelayMs: 1,
      }),
    (e) => e.status === 429 && e.code === 'RATE_LIMITED',
  );
  assert.equal(calls429, 1);

  const deadlineCalls = [];
  ai.models.generateContent = async (args) => {
    deadlineCalls.push(args);
    if (deadlineCalls.length === 1) return new Promise(() => {});
    return { text: '{"ok":true}' };
  };
  const result = await generateJson('qa', schema, {
    model: TEXT_MODEL,
    thinkingLevel: 'high',
    deadlineMs: 12,
    fallbackModel: TEXT_MODEL,
    fallbackThinkingLevel: 'low',
  });
  assert.equal(result.ok, true);
  assert.equal(deadlineCalls.length, 2);
  assert.equal(deadlineCalls[0].config.abortSignal.aborted, true);
  assert.equal(deadlineCalls[1].config.thinkingConfig.thinkingLevel, 'low');
});

test('generateVocalSong uses lyria-3-pro-preview with injected fake client and genre tags', async () => {
  await withEnv(
    {
      GOOGLE_VERTEX_PROJECT: SAMPLE_SERVICE_ACCOUNT.project_id,
      GOOGLE_VERTEX_SA_KEY: JSON.stringify(SAMPLE_SERVICE_ACCOUNT),
    },
    async () => {
      let sent;
      const fakeMp3 = Buffer.alloc(24000 * 145, 0xaa);
      const fakeClient = {
        models: {
          generateContent: async (args) => {
            sent = args;
            return {
              candidates: [
                {
                  content: {
                    parts: [
                      { text: '[[A0]]\n[0.0:] 별빛을 따라 달려요' },
                      { text: 'duration_secs: 148.0\nbpm: 96' },
                      { inlineData: { mimeType: 'audio/mpeg', data: fakeMp3.toString('base64') } },
                    ],
                  },
                },
              ],
            };
          },
        },
      };

      const genre = getSongGenreById('singing-hiphop');
      const out = await generateVocalSong({
        dreamJob: '소프트웨어개발자',
        lyrics: {
          verse1: '코드를 쓰며 꿈을 그려요\n반짝이는 내일을 열어요',
          verse2: '하나씩 배워 걸어가요\n포기하지 않고 나아가요',
          verse3: '세상을 돕는 개발자 되어\n당당하게 빛날 거예요',
          hook: '리듬을 타고 꿈을 향해\n오늘도 힘차게 달려요',
        },
        stylePrompt: 'warm melodic hip-hop beat with jazzy Rhodes chords',
        bpm: 96,
        genre,
        client: fakeClient,
      });

      assert.equal(sent.model, 'lyria-3-pro-preview');
      assert.deepEqual(sent.config.responseModalities, ['AUDIO', 'TEXT']);
      assert.match(sent.contents, /\[Genre: Korean Melodic Singing Hip-Hop, 96 BPM\]/);
      assert.match(sent.contents, /\[Length: about 150 seconds\]/);
      assert.equal(out.model, 'lyria-3-pro-preview');
      assert.equal(out.mimeType, 'audio/mpeg');
      assert.equal(out.durationSecs, 145);
      assert.equal(out.bpm, 96);
    },
  );
});

test('service account parsing, Vertex SA-only auth, and /api/config reflect v3 models', async () => {
  assert.equal(parseServiceAccount('{}'), null);
  assert.equal(parseServiceAccount('not-a-key'), null);
  const raw = JSON.stringify(SAMPLE_SERVICE_ACCOUNT);
  assert.equal(parseServiceAccount(raw)?.client_email, SAMPLE_SERVICE_ACCOUNT.client_email);
  assert.equal(parseServiceAccount(Buffer.from(raw).toString('base64'))?.project_id, SAMPLE_SERVICE_ACCOUNT.project_id);

  withEnv({ GEMINI_API_KEY: 'demo-key', GOOGLE_VERTEX_PROJECT: 'wrong', GOOGLE_VERTEX_SA_KEY: '{}' }, () => {
    assert.equal(hasAiCredentials(), false);
    assert.equal(vocalSongConfigured(), false);
  });

  await withEnv(
    {
      GOOGLE_VERTEX_PROJECT: SAMPLE_SERVICE_ACCOUNT.project_id,
      GOOGLE_VERTEX_SA_KEY: raw,
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'test-nonsecret',
    },
    async () => {
      assert.equal(hasAiCredentials(), true);
      assert.equal(vocalSongConfigured(), true);
      const res = fakeResponse();
      await configHandler({ method: 'GET', headers: {} }, res);
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.data.models.moodboardImage, 'gemini-nano-banana-3');
      assert.equal(res.body.data.models.photocardImage, 'gemini-nano-banana-3');
      assert.equal(res.body.data.models.vocal, 'lyria-3-pro-preview');
      assert.equal(res.body.data.imageEnabled, true);
      assert.equal(res.body.data.vocalSongEnabled, true);
    },
  );

  // Partial SA refuses developer-key fallback; valid SA constructs Vertex client offline without network calls.
  await withEnv({ GEMINI_API_KEY: 'demo-key', GOOGLE_VERTEX_PROJECT: 'example-vertex-project' }, async () => {
    const { getClient: getClientBad } = await import('../api/_lib/gemini.js?invalid-sa-v3');
    assert.throws(() => getClientBad(), (err) => err?.status === 503 && err?.code === 'AI_UNAVAILABLE');
  });

  await withEnv(
    { GOOGLE_VERTEX_PROJECT: SAMPLE_SERVICE_ACCOUNT.project_id, GOOGLE_VERTEX_SA_KEY: raw },
    async () => {
      const { getClient: getClientOk } = await import('../api/_lib/gemini.js?valid-sa-v3');
      assert.ok(getClientOk());
    },
  );

  // Storage connectivity classification stays intact
  assert.equal(isStorageConnectivityError({ code: '', message: 'TypeError: fetch failed' }), true);
  assert.equal(isStorageConnectivityError({ code: '42703', message: 'column does not exist' }), false);
  assert.equal(galleryQueryError({ code: '', message: 'TypeError: fetch failed' }).status, 503);
  assert.equal(ERROR_CODES.STORAGE_UNAVAILABLE, 503);
});
