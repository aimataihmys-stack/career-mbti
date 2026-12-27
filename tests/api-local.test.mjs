import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import sharp from 'sharp';

// node --test는 이 파일을 별도 프로세스에서 실행한다. 실제 서비스에 연결하지 않는다.
for (const name of [
  'ALLOWED_ORIGIN', 'VERCEL', 'GEMINI_API_KEY', 'GOOGLE_VERTEX_PROJECT', 'GOOGLE_VERTEX_SA_KEY',
  'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'CAREERNET_API_KEY',
  'CARD_ADMIN_TOKEN', 'CARD_EDIT_ENFORCE', 'GALLERY_RETENTION_DAYS',
]) delete process.env[name];

process.env.AI_DAILY_CAP_IMAGE = '2';
process.env.AI_DAILY_CAP_MUSIC = '';
process.env.AI_MIN_CAP_REGEN = 'oops';
const { checkCardEdit, hashEditToken, mintEditToken } = await import('../api/_lib/card-auth.js');
const { guardSharedQuota, SHARED_BURST_CAPS, SHARED_DAILY_CAPS, sendFailure } = await import('../api/_lib/handler.js');
const { checkOrigin, primaryAllowedOrigin, readJsonBody } = await import('../api/_lib/http.js');
const { guardPhotos } = await import('../api/_lib/photos.js');
const { buildExplorePrompt } = await import('../api/_lib/prompts.js');
const { decodeRoadmapPdf } = await import('../api/_lib/roadmap.js');
const { clientIp } = await import('../api/_lib/ratelimit.js');

function response() {
  return {
    headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    end(data) { this.body = JSON.parse(data); },
  };
}

async function request(endpoint, method = 'GET') {
  const res = response();
  const { default: handler } = await import('../api/' + endpoint.split('?')[0] + '.js');
  await handler({ url: '/api/' + endpoint, method, headers: {}, body: {} }, res);
  assert.equal(res.headers['Cache-Control'], 'no-store');
  return res;
}

test('키 없이 8개 분야 추천, 이름 검색, 상세 조회 및 기능 안내까지 외부 호출이 없다', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw new Error('offline'); });
  const config = (await request('config')).body.data;
  for (const key of ['imageEnabled', 'galleryEnabled', 'musicEnabled', 'vocalSongEnabled']) {
    assert.equal(config[key], false);
  }
  for (const field of ['tech', 'art', 'idea', 'nature', 'heart', 'explore', 'action', 'media']) {
    const { jobs } = (await request('careers?fields=' + field + '&code=ZDLOWR')).body.data;
    assert.ok(jobs.length >= 4 && jobs.every(job => job.source === 'snapshot' && job.summary));
  }
  const name = '소프트웨어개발자';
  const result = await request('job-search?q=' + encodeURIComponent(name));
  assert.equal(result.body.data.jobs[0].name, name);
  const detail = await request('job-detail?name=' + encodeURIComponent(name));
  assert.ok(detail.body.data.job.works.length);
  for (const route of ['coach', 'explore', 'moodboard', 'music', 'regenerate-photo', 'song-prompt']) {
    const res = await request(route, 'POST');
    assert.equal(res.statusCode, 503, route);
    assert.match(res.body.error.message, /GOOGLE_VERTEX_PROJECT.*GOOGLE_VERTEX_SA_KEY.*npm run doctor/);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test('doctor는 누락된 설정 이름만 알리고 부분 설정을 구분한다', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'career-config-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const doctor = fileURLToPath(new URL('../scripts/doctor.mjs', import.meta.url));
  for (const [env, exit] of [[{}, 0], [{ SUPABASE_URL: 'sample-input' }, 1],
    [{ ALLOWED_ORIGIN: 'https://example.org/invalid-input' }, 1],
    [{ GOOGLE_VERTEX_PROJECT: 'sample-input', GOOGLE_VERTEX_SA_KEY: 'invalid-input' }, 1]]) {
    const result = spawnSync(process.execPath, [doctor], { cwd, env, encoding: 'utf8' });
    assert.equal(result.status, exit);
    assert.doesNotMatch(result.stdout + result.stderr, /sample-input|invalid-input/);
    assert.match(result.stdout, /SUPABASE_SERVICE_ROLE_KEY/);
  }
});

test('소유자의 편집 열쇠와 저장된 해시가 일치해야 한다', () => {
  const owner = mintEditToken();
  const stored = hashEditToken(owner);
  assert.equal(checkCardEdit(stored, owner), 'ok');
  assert.equal(checkCardEdit(stored, ''), 'forbidden');
  assert.equal(checkCardEdit(null, owner), 'locked');
  assert.equal(hashEditToken('a'.repeat(201)), null);
});

test('기본 브라우저 출처와 명시한 QR 기준 주소를 구분한다', () => {
  const req = { headers: { origin: 'http://localhost:4343', host: 'localhost:4343' } };
  assert.equal(checkOrigin(req, response()), true);
  const remote = { headers: { ...req.headers, origin: 'https://example.org' } };
  assert.equal(checkOrigin(remote, response()), false);
  process.env.ALLOWED_ORIGIN = 'https://example.org/,https://example.net';
  try {
    assert.equal(primaryAllowedOrigin(), 'https://example.org');
    assert.equal(checkOrigin(remote, response()), true);
    assert.equal(checkOrigin(req, response()), false);
  } finally {
    delete process.env.ALLOWED_ORIGIN;
  }
});

test('원시 스트림과 선파싱한 JSON 모두 UTF-8 바이트 기준으로 제한한다', async () => {
  const body = { name: '진로' };
  const raw = Buffer.from(JSON.stringify(body));
  for (const req of [{ body }, Readable.from([raw])]) {
    await assert.rejects(readJsonBody(req, raw.length - 1), { status: 413 });
  }
  assert.deepEqual(await readJsonBody({ body }, raw.length), body);
});

test('사진은 실제 디코딩한 형식과 일치해야 하고 PDF는 시작과 끝이 필요하다', async () => {
  const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: 'white' } }).png().toBuffer();
  const jpeg = await sharp(png).jpeg().toBuffer();
  const photo = { mimeType: 'image/png', base64: png.toString('base64') };
  assert.equal(await guardPhotos(response(), [photo, { mimeType: 'image/jpeg', base64: jpeg.toString('base64') }]), true);
  assert.equal(await guardPhotos(response(), [{ ...photo, mimeType: 'image/jpeg' }]), false);
  assert.equal(await guardPhotos(response(), [{ ...photo, base64: png.subarray(0, 12).toString('base64') }]), false);
  assert.equal(await guardPhotos(response(), Array(5).fill(photo)), false);
  const header = '%PDF-1.4\n';
  assert.equal(decodeRoadmapPdf(Buffer.from(header).toString('base64')).error, 'BAD_REQUEST');
  assert.ok(decodeRoadmapPdf(Buffer.from(header + '%%EOF\n').toString('base64')).buffer);
});

test('공유 한도는 유효한 설정만 사용하며 초과 응답에 대기 시간을 넣는다', async () => {
  assert.equal(SHARED_DAILY_CAPS.music, 400);
  assert.equal(SHARED_BURST_CAPS.regen, 90);
  const req = { socket: { remoteAddress: '127.0.0.1' }, headers: {} };
  assert.equal(clientIp(req), '127.0.0.1');
  const res = response();
  const calls = [];
  const rpc = async (...args) => {
    calls.push(args);
    return { allowed: calls.length === 1, retry_after: 45 };
  };
  assert.equal(await guardSharedQuota(req, res, {
    keyPrefix: 'regen', limit: 10, dailyBucket: 'image', deps: { rpc },
  }), false);
  assert.deepEqual(calls, [['regen:127.0.0.1', 10, 60], ['day:image', 2, 86400]]);
  assert.equal(res.statusCode, 429);
  assert.equal(res.headers['Retry-After'], '45');
});

test('요청 내용과 제공사 오류 원문은 로그나 오류 응답에 넣지 않는다', (t) => {
  const error = t.mock.method(console, 'error', () => {});
  const res = response();
  sendFailure(res, { code: 'RATE_LIMITED', message: 'sample-input', detail: 'private-input' },
    { RATE_LIMITED: '잠시 후 다시 시도해 주세요.' }, 'coach');
  assert.equal(res.statusCode, 429);
  assert.doesNotMatch(JSON.stringify([res.body, error.mock.calls[0].arguments]), /sample-input|private-input/);
});

test('학생 입력과 외부 직업 자료의 꺾쇠를 프롬프트 구분자와 분리한다', () => {
  const prompt = buildExplorePrompt({ code: 'ZDLOWR', fields: ['<관심>'], careernetData: { job: '<직업>' } });
  assert.match(prompt, /＜관심＞/);
  assert.match(prompt, /＜직업＞/);
});
