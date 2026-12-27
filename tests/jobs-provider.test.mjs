import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { parseHTML } from 'linkedom';
import { act, createElement as h, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import ts from 'typescript';
import { JOB_LIST, QUESTIONS, calculateMbtiResult } from '../src/data/mbti-data.ts';

// Node는 JSX를 직접 읽지 못하므로 앱과 동일한 react-jsx 설정으로 두 Provider만 변환한다.
const loader = registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('.') && context.parentURL?.includes('/src/')) {
      for (const ext of ['.ts', '.tsx']) {
        const url = new URL(specifier + ext, context.parentURL);
        if (existsSync(url)) return next(url.href, context);
      }
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.endsWith('.tsx')) return next(url, context);
    const { outputText } = ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
      fileName: url,
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
    });
    return { format: 'module', shortCircuit: true, source: outputText };
  },
});
const { FlowProvider, useFlow } = await import('../src/flow/FlowContext.tsx');
const { JobsProvider, useBoard, useSong, useCareers, useCoach, useRoadmap } =
  await import('../src/flow/jobs/index.ts');
loader.deregister();

const result = calculateMbtiResult(QUESTIONS.map((q) => q.options[0].type));
const selected = { result, career: '소방관' };
const board = { cardId: 'c1', imageUrl: '/poster', remainingToday: 3 };
const song = { cardId: 'c1', title: '제목', audioUrl: '/audio', lyrics: null };
const roadmap = {
  summary: '계획', recommendedMajors: [], certifications: [], encouragement: '응원',
  highSchoolRoadmap: [{ stage: '중3', activities: ['탐방'] }],
};

function storage() {
  const map = new Map();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

function browser(step) {
  const { document, HTMLIFrameElement } = parseHTML('<html><body><main></main></body></html>');
  const win = Object.assign(new EventTarget(), {
    document, HTMLIFrameElement, sessionStorage: storage(), localStorage: storage(),
    location: new URL('http://127.0.0.1:4342/?step=' + step),
  });
  let i = 0;
  const entries = [{ state: null, url: win.location }];
  win.history = {
    get state() { return entries[i].state; },
    get length() { return entries.length; },
    replaceState(state, _, path) {
      win.location = new URL(path, win.location);
      entries[i] = { state, url: win.location };
    },
    pushState(state, title, path) {
      entries.splice(++i);
      this.replaceState(state, title, path);
    },
    go(delta) {
      assert.ok(entries[i + delta], '방문한 단계 범위 안에서만 이동');
      i += delta;
      win.location = entries[i].url;
      queueMicrotask(() => win.dispatchEvent(new Event('popstate')));
    },
  };
  return win;
}

async function setup(t, step = 'quiz', data = {}, token) {
  const win = browser(step);
  globalThis.window = win;
  globalThis.document = win.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  win.sessionStorage.setItem('careerMbti.flow.v1', JSON.stringify(data));
  if (token) win.localStorage.setItem('careerMbti.editTokens', JSON.stringify({ c1: token }));
  const calls = [];
  // 취소 신호를 무시하고 늦게 성공하는 서버까지 재현한다.
  t.mock.method(globalThis, 'fetch', (path, { body, signal }) => new Promise((resolve) => {
    calls.push({
      path, body: body && JSON.parse(body), signal,
      ok: (data) => resolve(Response.json({ ok: true, data })),
      fail: (message) => resolve(Response.json({ ok: false, error: { message } },
        { status: 429, headers: { 'Retry-After': '5' } })),
    });
  }));

  const app = { win, calls, exits: 0 };
  function Step() {
    app.careers = useCareers();
    app.coach = useCoach();
    app.roadmap = useRoadmap();
    app.board = useBoard();
    app.song = useSong();
    return null;
  }
  function Current() {
    app.flow = useFlow();
    return h(Step, { key: app.flow.step });
  }
  let root;
  app.mount = async () => {
    root = createRoot(win.document.querySelector('main'));
    await act(async () => root.render(h(StrictMode, null,
      h(FlowProvider, { onExit: () => app.exits++ }, h(JobsProvider, null, h(Current))))));
  };
  app.unmount = async () => {
    await act(async () => root.unmount());
    root = null;
  };
  t.after(async () => {
    if (root) await app.unmount();
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  });
  await app.mount();
  return app;
}

test('StrictMode에서 다음 연속 누름, 화면 이전, 브라우저 뒤로·앞으로, 처음부터 다시', async (t) => {
  const app = await setup(t);
  const { history } = app.win;
  await act(async () => {
    app.flow.update(selected);
    app.flow.next();
    app.flow.next();
  });
  assert.equal(app.flow.step, 'career');
  assert.equal(history.length, 2);
  assert.equal(app.calls.length, 1);
  await act(async () => app.calls[0].ok({ jobs: [{ name: '소방관' }] }));
  for (const step of ['coach', 'roadmap', 'board']) {
    await act(async () => app.flow.next());
    assert.equal(app.flow.step, step);
  }
  await act(async () => app.flow.next());
  assert.equal(app.flow.step, 'board');
  await act(async () => app.flow.back());
  assert.equal(app.flow.step, 'roadmap');
  await act(async () => history.go(-1));
  assert.equal(app.flow.step, 'coach');
  await act(async () => history.go(1));
  assert.equal(app.flow.step, 'roadmap');
  await act(async () => app.flow.go('career'));
  assert.equal(app.flow.step, 'career');
  assert.equal(app.win.location.search, '?step=career');
  assert.equal(history.length, 5);
  assert.equal(app.calls.length, 1);
  await act(async () => app.flow.restart());
  assert.equal(app.flow.step, 'quiz');
  assert.equal(app.win.location.search, '?step=quiz');
  assert.equal(app.flow.data.result, null);
  await act(async () => app.flow.back());
  assert.equal(app.exits, 1);
});

test('건너뛴 단계와 잘못된 직접 링크는 접근 가능한 주소로 정정한다', async (t) => {
  const app = await setup(t, 'song', selected);
  assert.equal(app.flow.step, 'board');
  assert.equal(app.win.location.search, '?step=board');
  await act(async () => app.flow.back());
  assert.equal(app.win.location.search, '?step=roadmap');
  assert.equal(app.win.history.length, 1);
  await act(async () => app.flow.update({ career: '' }));
  assert.equal(app.flow.step, 'career');
  await act(async () => app.calls[0].ok({ jobs: [] }));
});

test('검색·상세 보기는 마지막 요청을 사용하고 닫은 창에는 결과를 남기지 않는다', async (t) => {
  const app = await setup(t, 'career', selected);
  const { calls } = app;
  assert.equal(calls.length, 1);
  await act(async () => calls[0].ok({ jobs: [{ name: '개발자' }] }));
  await act(async () => {
    void app.careers.search('교사');
    void app.careers.search('교사');
    void app.careers.search('공학');
  });
  assert.equal(calls.length, 3);
  assert.equal(calls[1].signal.aborted, true);
  await act(async () => calls[2].ok({ matched: false, jobs: [] }));
  assert.deepEqual(calls[3].body, { mode: 'suggest', q: '공학' });
  await act(async () => {
    calls[3].ok({ suggestions: [{ name: '로봇공학자' }] });
    calls[1].ok({ jobs: [{ name: '중등학교교사' }] });
  });
  assert.equal(app.careers.searchResult.suggestions[0].name, '로봇공학자');
  await act(async () => { void app.careers.openDetail('인공지능(AI) 전문가'); });
  assert.equal(new URLSearchParams(calls[4].path.split('?')[1]).get('name'), '인공지능엔지니어');
  await act(async () => {
    app.careers.closeDetail();
    calls[4].ok({ job: { name: '이전' } });
    app.careers.clearSearch();
  });
  assert.equal(app.careers.detail, null);
  assert.equal(app.careers.searchResult, null);
  assert.equal(app.careers.detailTarget, null);
});

test('코치 재시도는 질문을 복제하지 않고, 로드맵은 단계 이동 후에도 문답을 반영한다', async (t) => {
  const app = await setup(t, 'coach', selected);
  const { calls } = app;
  await act(async () => {
    void app.coach.send('  준비 방법  ');
    void app.coach.send('준비 방법');
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.jobName, '소방관');
  assert.equal(app.coach.isSending, true);
  await act(async () => calls[0].fail('잠시만요'));
  assert.match(app.coach.error, /5초/);
  await act(async () => {
    void app.coach.retry();
    void app.coach.retry();
    app.flow.next();
  });
  assert.equal(app.flow.step, 'roadmap');
  assert.equal(calls.length, 2);
  assert.equal(calls[1].signal.aborted, false);
  await act(async () => calls[1].ok({ answer: '체험', followups: ['1', '2', '3', '4'] }));
  assert.equal(app.coach.messages.length, 2);
  assert.equal(app.coach.messages[1].followups.length, 3);
  await act(async () => {
    void app.roadmap.generate();
    void app.roadmap.generate();
    app.flow.next();
  });
  assert.equal(calls.length, 3);
  assert.equal(app.flow.step, 'board');
  assert.deepEqual(calls[2].body.qa, [{ q: '준비 방법', a: '체험' }]);
  assert.equal(app.roadmap.isLoading, true);
  await act(async () => calls[2].ok(roadmap));
  await act(async () => app.flow.back());
  assert.equal(app.roadmap.roadmap.focusJob, '소방관');
  assert.equal(app.roadmap.isLoading, false);
  assert.equal(calls.length, 3);
});

test('같은 틱에 직업을 바꿨다 되돌려도 옛 질문·로드맵·노래는 붙지 않는다', async (t) => {
  const app = await setup(t, 'song', { ...selected, board });
  const { calls } = app;
  await act(async () => {
    void app.coach.send('처음 질문');
    void app.roadmap.generate();
    void app.song.generate();
    app.flow.update({ career: '교사' });
    app.flow.update(selected);
  });
  assert.equal(calls.length, 3);
  assert.ok(calls.every((call) => call.signal.aborted));
  await act(async () => {
    calls[0].ok({ answer: '처음 답변' });
    calls[1].ok(roadmap);
    calls[2].ok(song);
  });
  assert.deepEqual(app.coach.messages, []);
  assert.equal(app.roadmap.roadmap, null);
  assert.equal(app.board.board, null);
  assert.equal(app.song.song, null);
  assert.equal(app.song.isGenerating, false);
  assert.equal(app.coach.error, null);
});

function mockPhotos(t, app) {
  const released = [];
  let count = 0;
  const createElement = document.createElement.bind(document);
  t.mock.method(document, 'createElement', (tag) => tag !== 'canvas' ? createElement(tag) : ({
    getContext: () => ({ drawImage() {} }),
    toBlob: (callback) => callback(new Blob(['test'])),
  }));
  globalThis.createImageBitmap = async (file) => ({
    width: 1, height: 1, close() {}, name: file.name,
  });
  globalThis.FileReader = class {
    readAsDataURL() {
      this.result = 'data:image/jpeg;base64,privatePhoto';
      this.onload();
    }
  };
  t.mock.method(URL, 'createObjectURL', () => 'blob:preview-' + ++count);
  t.mock.method(URL, 'revokeObjectURL', (url) => released.push(url));
  t.after(() => {
    delete globalThis.createImageBitmap;
    delete globalThis.FileReader;
  });
  app.add = (n) => act(async () => app.board.addPhotos(
    Array.from({ length: n }, () => new File(['test'], 'test.jpg', { type: 'image/jpeg' })),
  ));
  return released;
}

test('연속 촬영·삭제·꿈보드 생성 중 단계 이동, 진로송과 QR 중복 방지, 사진 교체', async (t) => {
  const app = await setup(t, 'board', selected);
  const { calls } = app;
  const released = mockPhotos(t, app);
  await app.add(5);
  assert.equal(app.board.photos.length, 4);
  await act(async () => {
    app.board.removePhoto(1);
    app.board.setNickname('별');
    app.board.setPublic(true);
  });
  assert.deepEqual(released, ['blob:preview-2']);
  await act(async () => {
    void app.board.generate();
    void app.board.generate();
    app.flow.back();
  });
  assert.equal(app.flow.step, 'roadmap');
  assert.equal(app.board.isGenerating, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.photos.length, 3);
  assert.equal(calls[0].body.shareToGallery, true);
  assert.equal(calls[0].body.nickname, '별');
  assert.equal(calls[0].body.photos[0].previewUrl, undefined);
  await act(async () => calls[0].ok({ ...board, editToken: 'mock' }));
  assert.equal(app.board.photos.length, 0);
  assert.equal(new Set(released).size, 4);
  assert.equal(released.length, 4);
  await act(async () => app.flow.next());
  assert.equal(app.board.board.cardId, 'c1');
  await act(async () => app.flow.next());
  assert.equal(app.flow.step, 'song');
  await act(async () => {
    void app.song.generate();
    void app.song.generate();
    app.flow.back();
  });
  assert.equal(calls.length, 2);
  assert.equal(app.song.isGenerating, true);
  assert.equal(calls[1].body.editToken, 'mock');
  await act(async () => calls[1].ok(song));
  await act(async () => app.flow.next());
  assert.equal(app.song.song.title, song.title);
  await act(async () => {
    void app.song.attachQr();
    void app.song.attachQr();
  });
  assert.equal(calls.length, 3);
  assert.equal(calls[2].body.editToken, 'mock');
  await act(async () => calls[2].ok({ cardId: 'c1', qrImageUrl: '/qr', musicLink: '/m.html?id=c1' }));
  assert.equal(app.song.qrImageUrl, '/qr');
  assert.doesNotMatch(app.win.sessionStorage.getItem('careerMbti.flow.v1'), /privatePhoto|mock|blob:preview/);
  await act(async () => app.flow.back());
  await app.add(1);
  await act(async () => { void app.board.regenerate(); });
  assert.equal(calls[3].path, '/api/regenerate-photo');
  assert.equal(calls[3].body.editToken, 'mock');
  await act(async () => calls[3].ok({ imageUrl: '/updated' }));
  assert.equal(app.board.board.imageUrl, '/updated');
  assert.equal(app.song.qrImageUrl, null);
  assert.equal(app.song.song.audioUrl, '/audio');
  assert.equal(released.length, 5);
});

test('추천 직업 32개를 꿈보드 요청에 원문 그대로 보내고 직업명 24자·별명 12자를 구분한다', async (t) => {
  const names = Object.values(JOB_LIST).flat();
  assert.equal(names.length, 32);
  assert.equal(new Set(names).size, 32);
  const app = await setup(t, 'board', selected);
  mockPhotos(t, app);

  async function requestBoard(career) {
    await act(async () => app.flow.update({ career }));
    await app.add(1);
    await act(async () => app.board.setNickname('가'.repeat(13)));
    await act(async () => { void app.board.generate(); });
    const call = app.calls.at(-1);
    await act(async () => call.ok({ ...board, cardId: 'card-' + app.calls.length }));
    assert.equal(call.path, '/api/moodboard');
    assert.equal(call.body.nickname, '가'.repeat(12));
    return call.body.dreamJob;
  }

  for (const name of names) assert.equal(await requestBoard(name), name);
  assert.equal(app.calls.length, 32);
  assert.equal(await requestBoard('나'.repeat(25)), '나'.repeat(24));
});

test('옛 꿈보드의 늦은 성공을 무시하고 입력 사진과 URL을 정리한다', async (t) => {
  const app = await setup(t, 'board', selected);
  const released = mockPhotos(t, app);
  await app.add(2);
  await act(async () => {
    void app.board.generate();
    app.flow.update({ career: '작가' });
  });
  assert.equal(app.calls[0].signal.aborted, true);
  assert.equal(app.board.photos.length, 0);
  await act(async () => app.calls[0].ok({ ...board, editToken: 'late' }));
  assert.equal(app.board.board, null);
  assert.equal(app.board.isGenerating, false);
  assert.equal(app.win.localStorage.getItem('careerMbti.editTokens'), null);
  assert.equal(released.length, 2);
  await app.add(1);
  await app.unmount();
  assert.equal(released.length, 3);
});

test('새로고침 당 단건 조회 한 번으로 비공개 포스터와 음원·QR 주소를 갱신한다', async (t) => {
  const app = await setup(t, 'song', { ...selected, board, song }, 'mock');
  const { calls } = app;
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, '/api/gallery');
  assert.deepEqual(calls[0].body, { cardId: 'c1', editToken: 'mock' });
  assert.equal(app.board.isRestoring, true);
  assert.equal(app.song.isRestoring, true);
  const fresh = { id: 'c1', imageUrl: '/new', audioUrl: '/new-audio', qrImageUrl: '/qr', qrDeployed: true };
  await act(async () => calls[0].ok({ card: fresh }));
  assert.equal(app.board.board.imageUrl, '/new');
  assert.equal(app.song.song.audioUrl, '/new-audio');
  assert.equal(app.song.qrImageUrl, '/qr');
  await app.unmount();
  await app.mount();
  assert.equal(calls.length, 2);
  assert.equal(app.flow.step, 'song');
  assert.equal(app.song.song.audioUrl, '/new-audio');
  await act(async () => calls[1].fail('나중에 다시 시도해 주세요.'));
  assert.match(app.board.error, /5초/);
  assert.equal(app.song.song.audioUrl, '/new-audio');
  await act(async () => {
    void app.board.refresh();
    void app.song.refresh();
  });
  assert.equal(calls.length, 3);
  await act(async () => calls[2].ok({ card: { ...fresh, id: 'other', imageUrl: '/other' } }));
  assert.equal(app.board.board.imageUrl, '/new');
  assert.ok(app.board.error);
  assert.ok(calls.every((item) => item.path === '/api/gallery'));
});

test('카드가 바뀌면 이전 카드로 요청한 QR도 버린다', async (t) => {
  const app = await setup(t, 'song', { ...selected, board, song });
  await act(async () => { void app.song.attachQr(); });
  await act(async () => app.flow.update({ board: { ...board, cardId: 'c2' } }));
  assert.equal(app.calls[0].signal.aborted, true);
  await act(async () => app.calls[0].ok({ cardId: 'c1', qrImageUrl: '/stale' }));
  assert.equal(app.song.qrImageUrl, null);
  assert.equal(app.song.song, null);
  assert.equal(app.board.board.cardId, 'c2');
});
