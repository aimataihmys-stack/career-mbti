#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = fileURLToPath(new URL('..', import.meta.url));
const OUT_DIR = join(ROOT_DIR, '.unlazy', 'v3-ui');
const SCREENSHOT_DIR = join(OUT_DIR, 'screenshots');
const PORT = Number(process.env.UI_TEST_PORT || 4341);
const BASE_URL = `http://127.0.0.1:${PORT}`;

const require = createRequire(import.meta.url);
// Playwright는 앱 의존성이 아니다. 전역 설치 등 다른 위치에 있으면 PLAYWRIGHT_PATH로 알려 준다.
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');

const VIEWPORTS = [
  { name: 'w360', width: 360, height: 740 },
  { name: 'w390', width: 390, height: 740 },
  { name: 'w768', width: 768, height: 1024 },
  { name: 'w1280', width: 1280, height: 800 },
];

const SAMPLE_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mNkYGBgAAAABAABJzQnCgAAAABJRU5ErkJggg==';
const SAMPLE_PNG_DATA_URL = `data:image/png;base64,${SAMPLE_PNG_BASE64}`;

function createSilentWavDataUrl() {
  const sampleRate = 8000;
  const numSamples = 800;
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  return `data:audio/wav;base64,${buf.toString('base64')}`;
}

const SILENT_AUDIO_DATA_URL = createSilentWavDataUrl();
const POSTER_FALLBACK_BYTES = readFileSync(
  join(ROOT_DIR, 'public', 'img', 'landing-boy-poster.jpg'),
);
const VIDEO_FALLBACK_BYTES = readFileSync(
  join(ROOT_DIR, 'public', 'img', 'landing-boy.mp4'),
);

const MOCK_CONFIG = {
  release: 'oneflow-mock',
  imageEnabled: true,
  galleryEnabled: true,
  musicEnabled: true,
  vocalSongEnabled: true,
  cardEditEnforced: true,
  galleryRetentionDays: 7,
};

const MOCK_CAREERS = {
  jobs: [
    {
      seq: 101,
      name: '소프트웨어개발자',
      summary: '문제 해결을 위한 앱과 웹 서비스를 설계하고 구현하는 직업이에요.',
      wage: '5,400만원',
      satisfaction: '78%',
      field: 'tech',
      source: 'careernet',
    },
    {
      seq: 102,
      name: '인공지능엔지니어',
      summary: '데이터를 분석해 스스로 학습하는 AI 모델을 만들고 서비스에 적용해요.',
      wage: '6,200만원',
      satisfaction: '82%',
      field: 'tech',
      source: 'careernet',
    },
    {
      seq: 103,
      name: 'UX디자인컨설턴트',
      summary: '사용자 관점에서 편하고 아름다운 디지털 화면을 설계해요.',
      wage: '4,900만원',
      satisfaction: '76%',
      field: 'art',
      source: 'careernet',
    },
  ],
};

const MOCK_GALLERY_CARDS = [
  {
    id: 'card-new-genre',
    nickname: '별빛코딩',
    dreamJob: 'AI 개발자',
    mbtiCode: 'ZDLOWR',
    imageUrl: '/img/characters/tech.webp',
    thumbUrl: '/img/characters/tech.webp',
    createdAt: '2026-12-27T08:00:00.000Z',
    songTitle: '내일의 코드를 여는 노래',
    hasSong: true,
    audioUrl: SILENT_AUDIO_DATA_URL,
    qrDeployed: true,
    qrImageUrl: '/img/characters/tech.webp',
    musicLink: `${BASE_URL}/m.html?id=card-new-genre`,
    shareToGallery: true,
    lyrics: {
      verse1: '작은 호기심으로 화면을 켜고\n나만의 규칙을 하나씩 쌓아 가',
      verse2: '막히는 문제도 끝까지 풀어 내\n친구들과 함께 더 큰 꿈을 그려',
      verse3: '어제의 고민이 오늘의 실력으로\n미래의 무대를 밝히는 개발자',
      hook: '빛나는 나의 코드 위로\n새로운 내일이 열려 가',
      genre: { id: 'kpop-synth', label: 'K-pop 댄스·신스팝' },
    },
    hasRoadmap: false,
    hasRoadmapPdf: false,
    roadmapPdfUrl: null,
    roadmapPdfAt: null,
  },
  {
    id: 'card-legacy-nogenre',
    nickname: '하늘스케치',
    dreamJob: '웹툰작가',
    mbtiCode: 'CIHFSK',
    imageUrl: '/img/characters/art.webp',
    thumbUrl: '/img/characters/art.webp',
    createdAt: '2026-11-20T08:00:00.000Z',
    songTitle: '종이 위의 이야기',
    hasSong: true,
    audioUrl: SILENT_AUDIO_DATA_URL,
    qrDeployed: false,
    qrImageUrl: null,
    musicLink: null,
    shareToGallery: true,
    lyrics: {
      verse1: '스케치북 가득 펼쳐진 상상\n선 하나에도 마음을 담아',
      verse2: '밤늦도록 그려 낸 캐릭터들이\n웃으며 나에게 말을 걸어 와',
      verse3: '한 컷 한 컷 진심을 채워서\n세상을 울리는 이야기를 써',
      hook: '내 손끝에서 시작되는 세계\n모두가 기다린 다음 화',
    },
    hasRoadmap: false,
    hasRoadmapPdf: false,
    roadmapPdfUrl: null,
    roadmapPdfAt: null,
  },
];

async function waitForServer(url, timeoutMs = 15000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Waiting for preview server
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for preview server at ${url}`);
}

function startPreviewServer() {
  const viteBin = join(ROOT_DIR, 'node_modules', '.bin', 'vite');
  const child = spawn(
    viteBin,
    ['preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'],
    {
      cwd: ROOT_DIR,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env },
    },
  );
  let stderrLog = '';
  child.stderr.on('data', (chunk) => {
    stderrLog += chunk.toString();
  });
  return { child, getStderr: () => stderrLog };
}

async function stopPreviewServer(child) {
  if (!child || child.exitCode !== null || child.killed) return;
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        // Ignore
      }
      resolve();
    }, 3000);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
    try {
      child.kill('SIGTERM');
    } catch {
      clearTimeout(timer);
      resolve();
    }
  });
}

async function installApiMocks(
  page,
  options = { mockOpeningMedia: true, moodboardDelayMs: 0 },
) {
  let moodboardCalls = 0;

  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const pathname = url.pathname;
    const method = req.method().toUpperCase();

    const ok = (data) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify({ ok: true, data }),
      });

    if (pathname === '/api/config') return ok(MOCK_CONFIG);
    if (pathname === '/api/careers') return ok(MOCK_CAREERS);
    if (pathname === '/api/job-detail') {
      const name = url.searchParams.get('name') || '소프트웨어개발자';
      return ok({
        job: {
          seq: 101,
          name,
          summary: `${name}은(는) 창의적 문제 해결과 협업을 통해 새로운 가치를 만드는 직업이에요.`,
          works: [
            '사용자 요구 분석',
            '핵심 기능 설계 및 테스트',
            '팀 협업과 지속적 개선',
            '서비스 운영 및 품질 점검',
          ],
          majors: ['컴퓨터공학과', '소프트웨어학과'],
          certs: ['정보처리기능사'],
          readySteps: [
            '기초 코딩 동아리 참여하기',
            '작은 웹·앱 프로젝트 직접 완성해 보기',
            '관련 도서 읽고 탐구 보고서 정리하기',
          ],
          forecast: '디지털 전환 가속화로 지속적 성장 전망',
          wage: '5,400만원',
          satisfaction: '78%',
        },
      });
    }
    if (pathname === '/api/job-search') {
      return ok({
        jobs: [{ seq: 101, name: '소프트웨어개발자' }],
        matched: true,
        suggestions: [],
      });
    }
    if (pathname === '/api/coach') {
      return ok({
        answer:
          '중학생 때부터 작은 프로젝트를 만들어 보며 흥미를 확인하는 것이 가장 좋아요.\n학교 정보·코딩 동아리에서 친구들과 함께 만들어 보면 큰 도움이 됩니다.',
        followups: ['고등학교 선택 과목이 궁금해요', '관련 동아리를 추천해 주세요'],
      });
    }
    if (pathname === '/api/explore') {
      const body = req.postDataJSON?.() || {};
      if (body.mode === 'suggest') {
        return ok({ suggestions: [] });
      }
      return ok({
        summary: '기초 탐구와 실전 프로젝트를 단계별로 쌓는 중3~고3 진로 로드맵이에요.',
        focusJob: body.jobName || '소프트웨어개발자',
        recommendedMajors: [
          {
            majorName: '컴퓨터공학과',
            isFromCareerNet: true,
            whyFit: '논리적 문제 해결과 디지털 설계 강점이 잘 맞아요.',
            mainSubjects: ['정보', '인공지능 기초', '확률과 통계'],
            relatedJobs: ['소프트웨어개발자', '인공지능엔지니어'],
          },
        ],
        highSchoolRoadmap: [
          { stage: '중3', activities: ['기초 코딩 체험과 진로 독서 시작하기'] },
          { stage: '고1', activities: ['정보 동아리 가입 및 첫 미니 앱 제작'] },
          { stage: '고2', activities: ['인공지능 기초·데이터 과학 선택 이수'] },
          { stage: '고3', activities: ['포트폴리오 정리 및 목표 학과 지원'] },
        ],
        certifications: ['정보처리기능사', 'SW 해커톤 참여'],
        encouragement: '한 걸음씩 직접 만들어 보는 경험이 가장 큰 힘이에요.',
      });
    }
    if (pathname === '/api/moodboard') {
      if (url.searchParams.get('kind') === 'photocard') {
        return ok({ imageDataUrl: SAMPLE_PNG_DATA_URL });
      }
      moodboardCalls += 1;
      if (options.moodboardDelayMs && options.moodboardDelayMs > 0) {
        await new Promise((r) => setTimeout(r, options.moodboardDelayMs));
      }
      return ok({
        imageUrl: '/img/characters/tech.webp',
        cardId: 'card-created-v3',
        editToken: 'tok-v3-mock-secret',
        remainingToday: 9,
        stored: true,
      });
    }
    if (pathname === '/api/regenerate-photo') {
      return ok({
        imageUrl: '/img/characters/idea.webp',
      });
    }
    if (pathname === '/api/music' && method === 'POST') {
      return ok({
        cardId: 'card-created-v3',
        title: '내일을 여는 나의 진로송',
        lyrics: {
          verse1: '교실 창밖으로 펼쳐진 내일\n하나씩 적어 가는 나의 꿈',
          verse2: '새로운 도전에 두근거리는 마음\n실수해도 다시 일어나 걸어 가',
          verse3: '스스로 만든 길 위에서\n당당히 빛나는 나의 이름',
          hook: '리듬을 타고 달려가\n나의 미래가 지금 시작돼',
          genre: { id: 'band-pop-rock', label: '밴드·팝록' },
        },
        audioUrl: SILENT_AUDIO_DATA_URL,
        source: 'lyria3-vocal',
      });
    }
    if (pathname === '/api/music' && method === 'GET') {
      const id = url.searchParams.get('id');
      if (id === 'card-legacy-nogenre') {
        return ok({
          cardId: id,
          title: '종이 위의 이야기',
          lyrics: MOCK_GALLERY_CARDS[1].lyrics,
          audioUrl: SILENT_AUDIO_DATA_URL,
          dreamJob: '웹툰작가',
          nickname: '하늘스케치',
          mbtiCode: 'CIHFSK',
          typeName: '감각적인 비주얼 크리에이터',
          roadmap: null,
          roadmapPdfUrl: null,
          roadmapPdfAt: null,
        });
      }
      return ok({
        cardId: id || 'card-created-v3',
        title:
          id === 'card-created-v3'
            ? '내일을 여는 나의 진로송'
            : '밤하늘 아래 나의 꿈',
        lyrics: {
          verse1: '조용한 밤 책상 위 불빛\n하나씩 그려 보는 나의 내일',
          verse2: '천천히 내 속도로 걸어가도\n분명히 도착할 나만의 무대',
          verse3: '오늘의 작은 기록들이 모여\n단단한 내일의 힘이 돼',
          hook: '부드러운 멜로디 속에\n피어나는 나의 진로 이야기',
          genre: { id: 'rnb-lofi', label: 'R&B·로파이' },
        },
        audioUrl: SILENT_AUDIO_DATA_URL,
        dreamJob: '소프트웨어개발자',
        nickname: '별빛코딩',
        mbtiCode: 'ZDLOWR',
        typeName: '스마트한 디지털 설계자',
        roadmap: {
          summary: '단계별로 실력을 키우는 진로 로드맵',
          recommendedMajors: [],
          highSchoolRoadmap: [
            { stage: '중3', activities: ['관심 분야 책 2권 읽기'] },
          ],
          certifications: [],
          encouragement: '화이팅!',
        },
        roadmapPdfUrl: null,
        roadmapPdfAt: null,
      });
    }
    if (pathname === '/api/gallery' && method === 'GET') {
      return ok({
        className: '우리 반 진로 탐색실',
        limit: 60,
        retentionDays: 7,
        cards: MOCK_GALLERY_CARDS,
      });
    }
    if (pathname === '/api/gallery' && method === 'POST') {
      const body = req.postDataJSON?.() || {};
      if (body.cardId === 'card-created-v3') {
        return ok({
          className: '우리 반 진로 탐색실',
          card: {
            ...MOCK_GALLERY_CARDS[0],
            id: 'card-created-v3',
            dreamJob: '소프트웨어개발자',
            imageUrl: '/img/characters/tech.webp',
            qrImageUrl: '/img/characters/tech.webp',
            songTitle: '내일을 여는 나의 진로송',
          },
        });
      }
      const found =
        MOCK_GALLERY_CARDS.find((c) => c.id === body.cardId) ||
        MOCK_GALLERY_CARDS[0];
      return ok({ className: '우리 반 진로 탐색실', card: found });
    }
    if (pathname === '/api/deploy-qr') {
      return ok({
        cardId: 'card-created-v3',
        qrImageUrl: '/img/characters/tech.webp',
        musicLink: `${BASE_URL}/m.html?id=card-created-v3`,
      });
    }
    return ok({});
  });

  if (options.mockOpeningMedia) {
    await page.route('**/img/landing-boy.mp4', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'video/mp4',
        body: VIDEO_FALLBACK_BYTES,
      }),
    );
    await page.route('**/img/landing-boy-poster.jpg', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'image/jpeg',
        body: POSTER_FALLBACK_BYTES,
      }),
    );
  }

  return {
    getMoodboardCalls: () => moodboardCalls,
  };
}

async function auditScreenMetrics(
  page,
  label,
  viewportWidth,
  { isFlowScreen = true } = {},
) {
  const data = await page.evaluate(({ expectFlow }) => {
    const scrollWidth = document.documentElement.scrollWidth;
    const innerWidth = window.innerWidth;
    const overflowPx = Math.max(0, scrollWidth - innerWidth);

    const frame =
      document.querySelector('.step-frame') ||
      document.querySelector('.standalone-main');
    const frameRect = frame ? frame.getBoundingClientRect() : null;

    const legacyBottomNav = document.querySelector('#root > div > footer nav');
    const hasLegacyBottomNav = Boolean(legacyBottomNav);

    const stepFoot = document.querySelector('.step-frame__foot');
    const stepFootRect = stepFoot ? stepFoot.getBoundingClientRect() : null;
    const flowShell = document.querySelector('.flow-shell');
    const flowFitsViewport = expectFlow
      ? Boolean(
          flowShell &&
            Math.round(flowShell.getBoundingClientRect().height) <=
              window.innerHeight + 1 &&
            (!stepFootRect || stepFootRect.bottom <= window.innerHeight + 1),
        )
      : true;

    // Check footer buttons: no clipped text & transition duration <= 150ms
    const clippedFootButtons = [];
    const slowFootTransitions = [];
    for (const btn of document.querySelectorAll('.step-frame__foot button')) {
      const span = btn.querySelector('span');
      const target = span || btn;
      if (target.scrollWidth > target.clientWidth + 2) {
        clippedFootButtons.push((btn.innerText || '').trim());
      }
      const durStr = window.getComputedStyle(btn).transitionDuration || '0s';
      for (const part of durStr.split(',')) {
        const trimmed = part.trim();
        const ms = trimmed.endsWith('ms')
          ? parseFloat(trimmed)
          : parseFloat(trimmed) * 1000;
        if (Number.isFinite(ms) && ms > 150.5) {
          slowFootTransitions.push({
            text: (btn.innerText || '').trim(),
            ms,
          });
        }
      }
    }

    // Check top 6-step bar: font-size >= 13px and zero clipping at 360px+
    const stepperIssues = [];
    if (expectFlow) {
      for (const el of document.querySelectorAll(
        '.flow-stepper__num, .flow-stepper__text',
      )) {
        const style = window.getComputedStyle(el);
        if (style.display === 'none') continue;
        const fs = parseFloat(style.fontSize);
        if (fs < 12.9) {
          stepperIssues.push({
            kind: 'fontSize',
            text: (el.textContent || '').trim(),
            fontSize: fs,
          });
        }
        if (el.scrollWidth > el.clientWidth + 1) {
          stepperIssues.push({
            kind: 'clipped',
            text: (el.textContent || '').trim(),
            scrollWidth: el.scrollWidth,
            clientWidth: el.clientWidth,
          });
        }
      }
    }

    const bodyText = document.body.innerText || '';
    const forbiddenHits = [
      '공식 누리집',
      '시티팝',
      'STEP 1',
      'STEP 2',
      'STEP 3',
    ].filter((kw) => bodyText.includes(kw));

    const englishLeakRe =
      /\b(Required|Optional|Choose file|Choose files|Close|Clear|Loading|Progress)\b/;
    const englishLeaks = [];
    if (englishLeakRe.test(bodyText)) {
      englishLeaks.push(`text:${bodyText.match(englishLeakRe)?.[0]}`);
    }
    for (const el of document.querySelectorAll('[aria-label]')) {
      const al = el.getAttribute('aria-label') || '';
      if (englishLeakRe.test(al)) {
        englishLeaks.push(`aria-label:${al}`);
      }
    }

    const smallButtons = [];
    for (const btn of document.querySelectorAll(
      'button, .flow-topbar a, .standalone-topbar a',
    )) {
      const style = window.getComputedStyle(btn);
      if (
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        style.opacity === '0'
      ) {
        continue;
      }
      const isSrProxy =
        style.clip === 'rect(0px, 0px, 0px, 0px)' &&
        Boolean(btn.closest('.astryx-clickable-card'));
      const target = isSrProxy ? btn.closest('.astryx-clickable-card') : btn;
      if (!target) continue;
      const rect = target.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (
        btn.classList.contains('astryx-avatar') ||
        btn.closest('.astryx-token')
      ) {
        continue;
      }
      if (rect.height < 43.5) {
        smallButtons.push({
          text: (btn.innerText || btn.getAttribute('aria-label') || '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 36),
          height: Math.round(rect.height * 10) / 10,
        });
      }
    }

    function parseRgba(str) {
      const m = String(str || '').match(
        /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/,
      );
      if (!m) return null;
      return {
        r: Number(m[1]),
        g: Number(m[2]),
        b: Number(m[3]),
        a: m[4] === undefined ? 1 : Number(m[4]),
      };
    }

    function blend(fg, bg) {
      const a = fg.a;
      return {
        r: fg.r * a + bg.r * (1 - a),
        g: fg.g * a + bg.g * (1 - a),
        b: fg.b * a + bg.b * (1 - a),
        a: 1,
      };
    }

    function effectiveBg(el) {
      const stack = [];
      let cur = el;
      while (cur && cur.nodeType === 1) {
        const bg = parseRgba(window.getComputedStyle(cur).backgroundColor);
        if (bg && bg.a > 0) stack.push(bg);
        cur = cur.parentElement;
      }
      let color = { r: 248, g: 250, b: 252, a: 1 };
      for (let i = stack.length - 1; i >= 0; i -= 1) {
        color = blend(stack[i], color);
      }
      return color;
    }

    function relLum(c) {
      const chan = [c.r, c.g, c.b].map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * chan[0] + 0.7152 * chan[1] + 0.0722 * chan[2];
    }

    function contrastRatio(c1, c2) {
      const l1 = relLum(c1);
      const l2 = relLum(c2);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    }

    let minContrast = 21;
    let worstContrastSample = null;
    const textEls = document.querySelectorAll(
      'header button, header a, main h1, main h2, main h3, main p, main button',
    );
    for (const el of textEls) {
      const style = window.getComputedStyle(el);
      if (
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        style.opacity === '0' ||
        el.getAttribute('aria-disabled') === 'true' ||
        el.hasAttribute('disabled')
      ) {
        continue;
      }
      const text = (el.innerText || '').trim();
      if (!text) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const fg = parseRgba(style.color);
      if (!fg) continue;
      const bg = effectiveBg(el);
      const ratio = contrastRatio(blend(fg, bg), bg);
      if (ratio < minContrast) {
        minContrast = ratio;
        worstContrastSample = {
          tag: el.tagName.toLowerCase(),
          text: text.slice(0, 28),
          ratio: Number(ratio.toFixed(2)),
        };
      }
    }

    let glassCount = 0;
    for (const el of document.querySelectorAll('main *, header *')) {
      const bf = window.getComputedStyle(el).backdropFilter;
      if (bf && bf !== 'none') glassCount += 1;
    }

    return {
      scrollWidth,
      innerWidth,
      overflowPx,
      frameWidth: frameRect ? Math.round(frameRect.width) : null,
      hasLegacyBottomNav,
      flowFitsViewport,
      clippedFootButtons,
      slowFootTransitions,
      stepperIssues,
      forbiddenHits,
      englishLeaks,
      smallButtons,
      minContrast: Number(minContrast.toFixed(2)),
      worstContrastSample,
      glassCount,
    };
  }, { expectFlow: isFlowScreen });

  assert.equal(
    data.overflowPx,
    0,
    `Horizontal overflow on ${label} (${viewportWidth}px): scrollWidth=${data.scrollWidth} > innerWidth=${data.innerWidth}`,
  );
  assert.equal(
    data.hasLegacyBottomNav,
    false,
    `Legacy bottom tab nav must not exist on ${label}`,
  );
  assert.equal(
    data.flowFitsViewport,
    true,
    `Flow screen and footer must fit inside viewport on ${label} (${viewportWidth}px)`,
  );
  assert.deepEqual(
    data.clippedFootButtons,
    [],
    `Footer button label clipped on ${label} (${viewportWidth}px): ${data.clippedFootButtons.join(', ')}`,
  );
  assert.deepEqual(
    data.slowFootTransitions,
    [],
    `Footer button transition > 150ms on ${label}: ${JSON.stringify(data.slowFootTransitions)}`,
  );
  assert.deepEqual(
    data.stepperIssues,
    [],
    `Top 6-step bar issues on ${label} (${viewportWidth}px): ${JSON.stringify(data.stepperIssues)}`,
  );
  assert.deepEqual(
    data.forbiddenHits,
    [],
    `Forbidden copy found on ${label}: ${data.forbiddenHits.join(', ')}`,
  );
  assert.deepEqual(
    data.englishLeaks,
    [],
    `Stray English UI text/aria-label found on ${label}: ${data.englishLeaks.join(', ')}`,
  );
  assert.equal(
    data.smallButtons.length,
    0,
    `Buttons under 44px on ${label} (${viewportWidth}px): ${JSON.stringify(data.smallButtons)}`,
  );
  assert.ok(
    data.minContrast >= 4.5,
    `Text contrast < 4.5 on ${label} (${viewportWidth}px): ${JSON.stringify(data.worstContrastSample)}`,
  );
  assert.equal(
    data.glassCount,
    0,
    `Glassmorphism backdrop-filter found on ${label}`,
  );
  if (viewportWidth >= 768 && data.frameWidth !== null) {
    assert.ok(
      data.frameWidth <= 560,
      `Expected centered single column <= 560px on ${viewportWidth}px for ${label}, got ${data.frameWidth}px`,
    );
  }

  return { screen: label, viewportWidth, ...data };
}

async function clickCardByLabel(page, labelPattern) {
  const card = page
    .locator('.astryx-clickable-card', {
      has: page.getByRole('button', { name: labelPattern }),
    })
    .first();
  await card.waitFor({ state: 'visible' });
  await card.click();
}

async function assertStepHeadingFocused(page, stepLabel) {
  const focused = await page.evaluate(() => {
    const active = document.activeElement;
    return Boolean(
      active &&
        (active.getAttribute('data-step-heading') === 'true' ||
          active.tagName === 'H1'),
    );
  });
  assert.equal(
    focused,
    true,
    `Focus must move to step heading on ${stepLabel}`,
  );
}

async function runViewportJourney(browser, vp) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
  });
  const page = await context.newPage();
  await installApiMocks(page, { mockOpeningMedia: true });

  const consoleErrors = [];
  const pageErrors = [];
  const audits = [];
  const screenshots = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => {
    pageErrors.push(String(err));
  });

  const snap = async (screenName) => {
    await page.waitForTimeout(160);
    const filePath = join(SCREENSHOT_DIR, `${vp.name}-${screenName}.png`);
    await page.screenshot({ path: filePath, fullPage: false });
    screenshots.push(filePath);
  };

  try {
    // 0. LANDING (Boy video first screen)
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    const landing = page.locator('.landing-intro');
    await landing.waitFor({ state: 'visible' });

    const videoBox = await landing.locator('video').first().boundingBox();
    assert.ok(
      videoBox && videoBox.height > videoBox.width * 1.4,
      'Opening video must be vertical',
    );
    const isInitiallyMuted = await landing
      .locator('video')
      .first()
      .evaluate((el) => el.muted);
    assert.equal(isInitiallyMuted, true, 'Opening video must start muted');

    const startBtnBox = await landing
      .getByRole('button', { name: '검사 시작하기' })
      .boundingBox();
    assert.ok(
      startBtnBox && startBtnBox.y + startBtnBox.height <= vp.height + 1,
      `Landing start button must sit in view on ${vp.width}x${vp.height}`,
    );

    await landing.getByRole('button', { name: '소리 켜기' }).click();
    await landing.getByRole('button', { name: '소리 끄기' }).waitFor();
    await snap('00-landing');

    await landing.getByRole('button', { name: '검사 시작하기' }).click();
    await landing.waitFor({ state: 'detached' });

    // 1. STEP 1: QUIZ (large >=112px character in colored hero, no prev/next footer, Q1 tip only)
    await page.getByText('1 / 10', { exact: true }).waitFor();
    await assertStepHeadingFocused(page, `${vp.name}:quiz-q1`);
    await page.getByText('보기를 누르면 바로 넘어가요.').waitFor();
    assert.equal(
      await page.locator('.step-frame__foot').count(),
      0,
      'Quiz question must not render prev/next footer bar',
    );
    const heroAvatarBox = await page.locator('main img').first().boundingBox();
    assert.ok(
      heroAvatarBox && heroAvatarBox.width >= 112 && heroAvatarBox.height >= 112,
      `Quiz hero character must be >= 112px, got ${JSON.stringify(heroAvatarBox)}`,
    );

    audits.push(await auditScreenMetrics(page, 'step1-quiz', vp.width));
    await snap('01-quiz');

    if (vp.width === 390) {
      const fitsWithoutScroll = await page.evaluate(() => {
        const body = document.querySelector('.step-frame__body');
        return Boolean(body && body.scrollHeight <= body.clientHeight + 2);
      });
      assert.equal(
        fitsWithoutScroll,
        true,
        'Quiz question should fit 390x740 without body scroll',
      );
    }

    const q1AvatarSrc = await page.locator('main img').first().getAttribute('src');
    await clickCardByLabel(page, /^1번 선택:/);
    await page.getByText('2 / 10', { exact: true }).waitFor();
    assert.equal(
      await page.getByText('보기를 누르면 바로 넘어가요.').count(),
      0,
      'Q1 tip must not repeat on Q2+',
    );
    const q2AvatarSrc = await page.locator('main img').first().getAttribute('src');
    assert.notEqual(q1AvatarSrc, q2AvatarSrc, 'Quiz character should vary per question');

    // Phone back on Q2 must go to Q1 first and keep chosen answer marked; clicking it advances again
    await page.goBack();
    await page.getByText('1 / 10', { exact: true }).waitFor();
    assert.equal(
      await page.locator('.landing-intro').count(),
      0,
      'goBack on Q2 must go to Q1, not Landing',
    );
    await clickCardByLabel(page, /^1번 선택:.*\(선택됨\)/);
    await page.getByText('2 / 10', { exact: true }).waitFor();

    // Top bar "이전" button also goes back to Q1 first
    await page.locator('.flow-topbar__back').click();
    await page.getByText('1 / 10', { exact: true }).waitFor();

    // Complete Q1..Q10
    await clickCardByLabel(page, /^2번 선택:/);
    for (let q = 2; q <= 9; q += 1) {
      await page.getByText(`${q} / 10`, { exact: true }).waitFor();
      if (q === 6) {
        await page.getByText('절반 왔어요!').waitFor();
      }
      const pick = (q % 3) + 1;
      await clickCardByLabel(page, new RegExp(`^${pick}번 선택:`));
    }
    await page.getByText('10 / 10', { exact: true }).waitFor();
    await clickCardByLabel(page, /^1번 선택:/);

    // Result shown INSIDE Step 1
    await page
      .getByRole('heading', { level: 1, name: /^[ZCB][DIE][LHT][OFM][WSA][RKP]$/ })
      .waitFor();
    await page.getByText('나의 강점 3가지').waitFor();
    await page.getByRole('button', { name: '어울리는 직업 보기' }).waitFor();
    audits.push(await auditScreenMetrics(page, 'step1-result', vp.width));
    await snap('01b-result');

    if (vp.width === 390) {
      await page.getByText('자세한 결과 펼쳐 보기').click();
      await page.getByRole('heading', { name: '6자리 코드 풀이' }).waitFor();
      audits.push(await auditScreenMetrics(page, 'step1-result-expanded', vp.width));
    }

    // 2. STEP 2: CAREER SELECTION (recommended list on top, whole-card select, search below)
    await page.getByRole('button', { name: '어울리는 직업 보기' }).click();
    await page.getByRole('heading', { level: 1, name: '어떤 직업을 알아볼까요?' }).waitFor();
    await assertStepHeadingFocused(page, `${vp.name}:career`);
    await page.locator('.career-card__select', { hasText: '소프트웨어개발자' }).first().waitFor();

    // Verify recommended jobs sit ABOVE "다른 직업 찾기"
    const recCardBox = await page.locator('.career-card').first().boundingBox();
    const searchHeadingBox = await page
      .getByRole('heading', { level: 2, name: '다른 직업 찾기' })
      .boundingBox();
    assert.ok(
      recCardBox && searchHeadingBox && recCardBox.y < searchHeadingBox.y,
      'Recommended jobs must appear above "다른 직업 찾기"',
    );

    const foot = page.locator('.step-frame__foot');
    const coachBtn = foot.getByRole('button', { name: 'AI 코치에게 묻기' });
    const directBoardBtn = foot.getByRole('button', { name: '꿈보드 만들기' });

    assert.equal(await coachBtn.isDisabled(), true, 'AI 코치에게 묻기 must be disabled before pick');
    assert.equal(await directBoardBtn.isDisabled(), true, '꿈보드 만들기 must be disabled before pick');
    await foot.getByText('직업을 하나 고르면 넘어갈 수 있어요.').waitFor();
    audits.push(await auditScreenMetrics(page, 'step2-career-empty', vp.width));

    // Job detail dialog scrolling check at 360x420
    if (vp.width === 360) {
      await page.getByRole('button', { name: '소프트웨어개발자 상세 보기' }).click();
      const dialog = page.locator('dialog[open]');
      await dialog.getByRole('button', { name: '이 직업 고르기' }).waitFor();
      await page.setViewportSize({ width: 360, height: 420 });
      const box = await dialog.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.wheel(0, 5000);
      await page.waitForTimeout(350);
      const reach = await dialog.evaluate((el) => {
        const scroller = [...el.querySelectorAll('*')].find(
          (n) =>
            n.scrollHeight > n.clientHeight + 2 &&
            /auto|scroll/.test(getComputedStyle(n).overflowY),
        );
        const button = [...el.querySelectorAll('button')].pop().getBoundingClientRect();
        const frame = el.getBoundingClientRect();
        return {
          atEnd: Boolean(
            scroller &&
              scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2,
          ),
          buttonVisible: button.bottom <= frame.bottom + 1,
        };
      });
      assert.deepEqual(
        reach,
        { atEnd: true, buttonVisible: true },
        'Job detail dialog must scroll to the end with footer button visible',
      );
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.keyboard.press('Escape');
    }

    // Search check on 390
    if (vp.width === 390) {
      await page.getByPlaceholder(/직업 검색/).fill('소프트웨어');
      await page.getByRole('button', { name: '검색', exact: true }).click();
      await page.getByText(/검색 결과/).waitFor();
      await page.getByRole('button', { name: '닫기', exact: true }).click();
    }

    // Click whole card -> single "선택됨" mark, footer shows "고른 직업: 소프트웨어개발자", BOTH buttons ON
    const firstCard = page.locator('.career-card').first();
    await firstCard.locator('.career-card__select').click();
    assert.equal(
      await firstCard.getByText('선택됨').count(),
      1,
      '"선택됨" must appear exactly once per selected card',
    );
    await foot.getByText('고른 직업: 소프트웨어개발자').waitFor();
    assert.equal(await coachBtn.isDisabled(), false, 'AI 코치에게 묻기 must turn on after pick');
    assert.equal(await directBoardBtn.isDisabled(), false, '꿈보드 만들기 must turn on after pick');
    await snap('02-career');

    // Direct jump to Board -> phone goBack returns to Career with selection preserved
    await directBoardBtn.click();
    await page.getByRole('heading', { level: 1, name: '내 꿈보드 만들기' }).waitFor();
    assert.equal(
      await foot.getByRole('button', { name: '꿈보드 만들기' }).isDisabled(),
      true,
      '꿈보드 만들기 must stay off until a photo is taken',
    );
    assert.equal(
      await foot.getByRole('button', { name: '다시 만들기' }).count(),
      0,
      '다시 만들기 appears only after a poster exists',
    );
    await foot.getByText('사진을 한 장 이상 찍으면 만들 수 있어요.').waitFor();

    await page.goBack();
    await page.getByRole('heading', { level: 1, name: '어떤 직업을 알아볼까요?' }).waitFor();
    await foot.getByText('고른 직업: 소프트웨어개발자').waitFor();
    assert.equal(await coachBtn.isDisabled(), false, 'Selection must persist after goBack from Board');

    // Follow 4-step sequence: Career -> Coach -> Roadmap -> Board -> Song
    await coachBtn.click();

    // 3. STEP 3: AI COACH (both footer buttons ALWAYS enabled)
    await page.getByRole('heading', { level: 1, name: 'AI에게 묻기' }).waitFor();
    await assertStepHeadingFocused(page, `${vp.name}:coach`);
    assert.equal(
      await foot.getByRole('button', { name: '로드맵 만들기' }).isDisabled(),
      false,
      'Coach primary 로드맵 만들기 must always be enabled',
    );
    assert.equal(
      await foot.getByRole('button', { name: '꿈보드 만들기' }).isDisabled(),
      false,
      'Coach secondary 꿈보드 만들기 must always be enabled',
    );
    audits.push(await auditScreenMetrics(page, 'step3-coach', vp.width));

    await page.getByRole('button', { name: /하루에 어떤 일을/ }).click();
    await page.getByText(/작은 프로젝트를 만들어 보며/).waitFor();
    await snap('03-coach');
    await foot.getByRole('button', { name: '로드맵 만들기' }).click();

    // 4. STEP 4: ROADMAP (single title, no 6-letter code badge)
    await page
      .getByRole('heading', { level: 1, name: '소프트웨어개발자 진로 로드맵' })
      .waitFor();
    await assertStepHeadingFocused(page, `${vp.name}:roadmap`);
    assert.equal(
      await foot.getByRole('button', { name: '꿈보드 만들기' }).isDisabled(),
      false,
      'Roadmap primary 꿈보드 만들기 must always be enabled',
    );
    assert.equal(
      await foot.getByRole('button', { name: '로드맵 다시 만들기' }).isDisabled(),
      true,
      '로드맵 다시 만들기 must be disabled before roadmap exists',
    );
    await foot.getByText('먼저 위에서 로드맵을 만들면 다시 만들 수 있어요.').waitFor();
    audits.push(await auditScreenMetrics(page, 'step4-roadmap-empty', vp.width));

    await page
      .locator('.step-frame__body')
      .getByRole('button', { name: '로드맵 만들기' })
      .click();
    await page.getByText('진로 기초 탐색 · 고교 선택 준비').waitFor();
    await page.getByText('컴퓨터공학과').waitFor();
    assert.equal(
      await page.getByText('중3~고3 준비 순서').count(),
      0,
      'Duplicate roadmap heading must not exist',
    );
    assert.equal(
      await foot.getByRole('button', { name: '로드맵 다시 만들기' }).isDisabled(),
      false,
      '로드맵 다시 만들기 must turn on after roadmap created',
    );
    audits.push(await auditScreenMetrics(page, 'step4-roadmap-ready', vp.width));
    await snap('04-roadmap');
    await foot.getByRole('button', { name: '꿈보드 만들기' }).click();

    // 5. STEP 5: DREAM BOARD
    await page.getByRole('heading', { level: 1, name: '내 꿈보드 만들기' }).waitFor();
    await assertStepHeadingFocused(page, `${vp.name}:board`);
    audits.push(await auditScreenMetrics(page, 'step5-board-setup', vp.width));

    await page.getByRole('button', { name: '카메라로 바로 찍기' }).click();
    for (let shot = 1; shot <= 3; shot += 1) {
      await page.locator('.camera-capture__shutter:not(:disabled)').click();
      await page.getByText(`${shot} / 4장`).first().waitFor();
    }
    await page.getByRole('button', { name: '찍은 사진 3 지우기' }).click();
    await page.getByRole('button', { name: '이 사진 2장으로 할래요' }).click();
    await page.getByAltText('선택한 사진 2').waitFor();
    await page.getByText('2 / 4장').waitFor();

    await page.getByPlaceholder('예: 우주탐험가').fill('별빛코딩');
    await foot.getByRole('button', { name: '꿈보드 만들기' }).click();
    await page.getByRole('heading', { level: 1, name: '완성된 꿈보드 포스터' }).waitFor();

    assert.equal(
      await foot.getByRole('button', { name: '진로송 만들기' }).isDisabled(),
      false,
      '진로송 만들기 must turn on after poster completes',
    );
    assert.equal(
      await foot.getByRole('button', { name: '다시 만들기' }).isDisabled(),
      false,
      '다시 만들기 must turn on after poster completes',
    );

    audits.push(await auditScreenMetrics(page, 'step5-board-done', vp.width));
    await snap('05-board');
    await foot.getByRole('button', { name: '진로송 만들기' }).click();

    // 6. STEP 6: CAREER SONG (adaptive primary button + QR poster above collapsed lyrics)
    await page.getByRole('heading', { level: 1, name: '나만의 진로송 만들기' }).waitFor();
    await assertStepHeadingFocused(page, `${vp.name}:song`);
    audits.push(await auditScreenMetrics(page, 'step6-song-setup', vp.width));

    await foot.getByRole('button', { name: '진로송 만들기' }).click();
    await page.getByRole('heading', { level: 1, name: '내일을 여는 나의 진로송' }).waitFor();
    await page.getByText('밴드·팝록').waitFor();

    // Lyrics must be collapsed initially behind "가사 보기"
    assert.equal(
      await page.getByText('1절', { exact: true }).isVisible(),
      false,
      'Lyrics should start collapsed behind "가사 보기"',
    );

    await foot.getByRole('button', { name: '포스터에 QR 넣기' }).click();
    await page.getByText('포스터에 노래 QR을 넣었어요!').waitFor();
    await foot.getByRole('button', { name: '완성 포스터 저장' }).waitFor();

    // QR poster must appear ABOVE "가사 보기"
    const qrImgBox = await page.locator('.krds-poster-img').first().boundingBox();
    const lyricsTriggerBox = await page.getByText('가사 보기').boundingBox();
    assert.ok(
      qrImgBox && lyricsTriggerBox && qrImgBox.y < lyricsTriggerBox.y,
      'QR poster must appear above collapsed lyrics trigger',
    );

    // End-of-body actions present
    await page.locator('.step-frame__body').getByRole('button', { name: '처음부터 다시' }).waitFor();
    await page.locator('.step-frame__body').getByRole('button', { name: '우리 반 갤러리' }).waitFor();

    audits.push(await auditScreenMetrics(page, 'step6-song-done', vp.width));
    await snap('06-song');

    // Expand lyrics on 390 to confirm lyrics toggle works
    if (vp.width === 390) {
      await page.getByText('가사 보기').click();
      await page.getByText('1절', { exact: true }).waitFor();
    }

    // STEP-BY-STEP PHONE BACK (page.goBack) & RELOAD RESTORATION on 390px
    if (vp.width === 390) {
      await page.reload({ waitUntil: 'networkidle' });
      await page.getByRole('heading', { level: 1, name: '내일을 여는 나의 진로송' }).waitFor();
      assert.equal(await page.locator('.landing-intro').count(), 0, 'Reload on step must skip Landing');

      await page.goBack();
      await page.getByRole('heading', { level: 1, name: '완성된 꿈보드 포스터' }).waitFor();
      await assertStepHeadingFocused(page, 'goBack:board');

      await page.goBack();
      await page
        .getByRole('heading', { level: 1, name: '소프트웨어개발자 진로 로드맵' })
        .waitFor();
      await assertStepHeadingFocused(page, 'goBack:roadmap');

      await page.goBack();
      await page.getByRole('heading', { level: 1, name: 'AI에게 묻기' }).waitFor();
      await assertStepHeadingFocused(page, 'goBack:coach');

      await page.goBack();
      await page.getByRole('heading', { level: 1, name: '어떤 직업을 알아볼까요?' }).waitFor();
      await assertStepHeadingFocused(page, 'goBack:career');

      await page.goBack();
      await page
        .getByRole('heading', { level: 1, name: /^[ZCB][DIE][LHT][OFM][WSA][RKP]$/ })
        .waitFor();
      await assertStepHeadingFocused(page, 'goBack:quiz-result');

      await page.getByRole('button', { name: /5단계 꿈보드/ }).click();
      await page.getByRole('heading', { level: 1, name: '완성된 꿈보드 포스터' }).waitFor();

      await page.reload({ waitUntil: 'networkidle' });
      await page.getByRole('heading', { level: 1, name: '완성된 꿈보드 포스터' }).waitFor();

      // Top bar gallery link opens gallery (single title, single 돌아가기)
      await page.locator('.flow-topbar__gallery').click();
      await page.getByRole('heading', { level: 1, name: '우리 반 꿈 갤러리' }).waitFor();
      await page.getByText('별빛코딩 · ZDLOWR').waitFor();
      assert.equal(
        await page.getByText('우리 반 꿈 갤러리', { exact: true }).count(),
        1,
        'Gallery title must appear only once',
      );
      assert.equal(
        await page.getByRole('button', { name: '돌아가기' }).count(),
        1,
        'Gallery "돌아가기" button must appear only once',
      );
      audits.push(
        await auditScreenMetrics(page, 'gallery', vp.width, {
          isFlowScreen: false,
        }),
      );
      await snap('07-gallery');

      await clickCardByLabel(page, /별빛코딩 - AI 개발자/);
      await page.getByText('K-pop 댄스·신스팝').waitFor();
      await page.getByRole('button', { name: '닫기' }).last().click();

      await clickCardByLabel(page, /하늘스케치 - 웹툰작가/);
      await page.getByText('종이 위의 이야기').waitFor();
      await page.getByRole('button', { name: '닫기' }).last().click();

      await page.goBack();
      await page.getByRole('heading', { level: 1, name: '완성된 꿈보드 포스터' }).waitFor();
    }

    assert.deepEqual(
      consoleErrors,
      [],
      `Console errors on ${vp.name}: ${consoleErrors.join(' | ')}`,
    );
    assert.deepEqual(
      pageErrors,
      [],
      `Page errors on ${vp.name}: ${pageErrors.join(' | ')}`,
    );

    return {
      viewport: vp,
      consoleErrorCount: consoleErrors.length,
      pageErrorCount: pageErrors.length,
      audits,
      screenshots,
    };
  } finally {
    await context.close();
  }
}

async function runSpecialFeatureTests(browser) {
  const results = {};

  // A. Direct board jump, background job persistence, returning to roadmap keeps board,
  //    AND career-change / quiz-retake confirmation dialog.
  {
    const context = await browser.newContext({ viewport: { width: 390, height: 740 } });
    const page = await context.newPage();
    const errors = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(String(e)));

    const mocks = await installApiMocks(page, {
      mockOpeningMedia: true,
      moodboardDelayMs: 900,
    });

    await page.goto(`${BASE_URL}/?step=quiz`, { waitUntil: 'networkidle' });
    for (let q = 1; q <= 10; q += 1) {
      await page.getByText(`${q} / 10`, { exact: true }).waitFor();
      await clickCardByLabel(page, /^1번 선택:/);
    }
    await page.getByRole('button', { name: '어울리는 직업 보기' }).click();
    await page.locator('.career-card__select').first().click();

    const foot = page.locator('.step-frame__foot');
    await foot.getByRole('button', { name: '꿈보드 만들기' }).click();
    await page.getByRole('heading', { level: 1, name: '내 꿈보드 만들기' }).waitFor();

    await page.getByRole('button', { name: '카메라로 바로 찍기' }).click();
    await page.locator('.camera-capture__shutter:not(:disabled)').click();
    await page.getByRole('button', { name: '이 사진 1장으로 할래요' }).click();
    await foot.getByRole('button', { name: '꿈보드 만들기' }).click();

    await page.getByText(/기다리는 동안/).waitFor();
    await page.getByRole('button', { name: /2단계 진로 선택/ }).click();
    await page.getByRole('heading', { level: 1, name: '어떤 직업을 알아볼까요?' }).waitFor();
    await page.getByText('꿈보드 포스터를 만드는 중이에요').waitFor();
    await page.locator('.flow-bg-bar__btn').click();
    await page.getByRole('heading', { level: 1, name: '완성된 꿈보드 포스터' }).waitFor();

    assert.equal(
      mocks.getMoodboardCalls(),
      1,
      'Returning to generating step must not trigger duplicate generation',
    );

    // Go back to Step 4 (Roadmap) and generate -> board must stay intact
    await page.getByRole('button', { name: /4단계 로드맵/ }).click();
    await page
      .getByRole('heading', { level: 1, name: '소프트웨어개발자 진로 로드맵' })
      .waitFor();
    await page
      .locator('.step-frame__body')
      .getByRole('button', { name: '로드맵 만들기' })
      .click();
    await page.getByText('진로 기초 탐색 · 고교 선택 준비').waitFor();

    await page.getByRole('button', { name: /5단계 꿈보드/ }).click();
    await page.getByRole('heading', { level: 1, name: '완성된 꿈보드 포스터' }).waitFor();

    // Career change confirmation dialog: ONLY roadmap & board exist
    await page.getByRole('button', { name: /2단계 진로 선택/ }).click();
    await page.getByRole('heading', { level: 1, name: '어떤 직업을 알아볼까요?' }).waitFor();
    await page.locator('.career-card__select').nth(1).click();
    await foot.getByText('고른 직업: 인공지능엔지니어').waitFor();
    await foot.getByRole('button', { name: 'AI 코치에게 묻기' }).click();

    const confirmDialog = page.locator('dialog[open]');
    await confirmDialog
      .getByText(
        "직업을 바꾸면 '소프트웨어개발자'로 만든 로드맵과 꿈보드가 이 화면에서 사라져요.",
      )
      .waitFor();

    await confirmDialog.getByRole('button', { name: '그대로 두기' }).click();
    await confirmDialog.waitFor({ state: 'hidden' });
    await foot.getByText('고른 직업: 소프트웨어개발자').waitFor();
    await page.getByRole('button', { name: /5단계 꿈보드/ }).click();
    await page.getByRole('heading', { level: 1, name: '완성된 꿈보드 포스터' }).waitFor();

    // Quiz retake confirmation dialog -> "그대로 두기" keeps existing work
    await page.getByRole('button', { name: /1단계 검사/ }).click();
    await foot.getByRole('button', { name: '다시 검사' }).click();
    await confirmDialog
      .getByText(
        "검사를 다시 하면 '소프트웨어개발자'로 만든 로드맵과 꿈보드가 이 화면에서 사라져요.",
      )
      .waitFor();
    await confirmDialog.getByRole('button', { name: '그대로 두기' }).click();
    await confirmDialog.waitFor({ state: 'hidden' });

    // Confirm career change with "바꾸기" -> clears board & moves to coach
    await page.getByRole('button', { name: /2단계 진로 선택/ }).click();
    await page.locator('.career-card__select').nth(1).click();
    await foot.getByRole('button', { name: 'AI 코치에게 묻기' }).click();
    await confirmDialog.getByRole('button', { name: '바꾸기' }).click();
    await page.getByRole('heading', { level: 1, name: 'AI에게 묻기' }).waitFor();
    await page.getByText(/인공지능엔지니어/).first().waitFor();
    assert.equal(
      await page.getByRole('button', { name: /6단계 진로송/ }).isDisabled(),
      true,
      'Changing career must clear board and lock step 6',
    );

    assert.deepEqual(errors, [], `Special flow errors: ${errors.join(' | ')}`);
    results.skipBackgroundAndConfirm = 'passed';
    await context.close();
  }

  // B. Missing opening video & poster fallback test
  {
    const context = await browser.newContext({ viewport: { width: 390, height: 740 } });
    const page = await context.newPage();
    await installApiMocks(page, { mockOpeningMedia: false });
    await page.route('**/img/landing-boy.mp4', (route) => route.abort('failed'));
    await page.route('**/img/landing-boy-poster.jpg', (route) => route.abort('failed'));

    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
    await page.locator('.landing-intro').getByRole('button', { name: '검사 시작하기' }).click();
    await page.getByText('1 / 10', { exact: true }).waitFor();
    results.missingVideoFallback = 'passed';
    await context.close();
  }

  // C. QR Song Player route (/m.html?id=...) with genre & legacy without genre
  {
    const context = await browser.newContext({ viewport: { width: 390, height: 740 } });
    const page = await context.newPage();
    const errors = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(String(e)));
    await installApiMocks(page, { mockOpeningMedia: true });

    await page.goto(`${BASE_URL}/m.html?id=card-new-genre`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { level: 1, name: '밤하늘 아래 나의 꿈' }).waitFor();
    await page.getByText('R&B·로파이').waitFor();
    await page.getByText('ZDLOWR').waitFor();
    await auditScreenMetrics(page, 'song-player-genre', 390, { isFlowScreen: false });
    await page.screenshot({
      path: join(SCREENSHOT_DIR, 'w390-08-song-player.png'),
      fullPage: true,
    });

    await page.goto(`${BASE_URL}/m.html?id=card-legacy-nogenre`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { level: 1, name: '종이 위의 이야기' }).waitFor();
    await page.getByText('CIHFSK').waitFor();
    await auditScreenMetrics(page, 'song-player-legacy', 390, { isFlowScreen: false });

    assert.deepEqual(errors, [], `Song player errors: ${errors.join(' | ')}`);
    results.songPlayerRoute = 'passed';
    await context.close();
  }

  // D. Edit-key hash (#k=), deep links (#gallery, ?tab=), skip-link Tab focus, prefers-reduced-motion
  {
    const context = await browser.newContext({
      viewport: { width: 390, height: 740 },
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    await installApiMocks(page, { mockOpeningMedia: true });

    await page.goto(`${BASE_URL}/#k=card-edit-77.tok-secret-88`, { waitUntil: 'networkidle' });
    const storedToken = await page.evaluate(() => {
      const raw = window.localStorage.getItem('careerMbti.editTokens');
      return raw ? JSON.parse(raw)['card-edit-77'] : null;
    });
    assert.equal(storedToken, 'tok-secret-88', 'Edit key hash must be captured into localStorage');
    assert.equal(await page.evaluate(() => window.location.hash), '', 'Edit key hash must be cleared');
    assert.equal(await page.locator('.landing-intro').count(), 0, 'Edit-key links must skip landing');

    await page.keyboard.press('Tab');
    const skipLinkFocused = await page.evaluate(() => {
      return document.activeElement?.getAttribute('href') === '#main-content';
    });
    assert.equal(skipLinkFocused, true, 'First Tab stop must be skip-to-content link');

    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
    await page.locator('.landing-intro video').first().waitFor();
    const autoplayAttr = await page.locator('.landing-intro video').first().getAttribute('autoplay');
    assert.equal(autoplayAttr, null, 'Video must not autoplay when prefers-reduced-motion: reduce');

    await page.goto(`${BASE_URL}/#gallery`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { level: 1, name: '우리 반 꿈 갤러리' }).waitFor();

    await page.goto(`${BASE_URL}/?tab=gallery`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { level: 1, name: '우리 반 꿈 갤러리' }).waitFor();

    await page.goto(`${BASE_URL}/?tab=quiz`, { waitUntil: 'networkidle' });
    await page.getByText('1 / 10', { exact: true }).waitFor();

    results.accessibilityAndCompat = 'passed';
    await context.close();
  }

  return results;
}

async function main() {
  mkdirSync(SCREENSHOT_DIR, { recursive: true });
  const server = startPreviewServer();
  let browser;
  try {
    await waitForServer(BASE_URL);
    browser = await chromium.launch({
      headless: true,
      args: [
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
      ],
    });

    const viewportReports = [];
    for (const vp of VIEWPORTS) {
      viewportReports.push(await runViewportJourney(browser, vp));
    }
    const specialTests = await runSpecialFeatureTests(browser);

    const summary = {
      port: PORT,
      viewportsChecked: VIEWPORTS.map((v) => `${v.width}x${v.height}`),
      totalConsoleErrors: viewportReports.reduce((acc, r) => acc + r.consoleErrorCount, 0),
      totalPageErrors: viewportReports.reduce((acc, r) => acc + r.pageErrorCount, 0),
      maxOverflowPx: Math.max(
        0,
        ...viewportReports.flatMap((r) => r.audits.map((a) => a.overflowPx)),
      ),
      minContrastRatio: Math.min(
        ...viewportReports.flatMap((r) => r.audits.map((a) => a.minContrast)),
      ),
      specialTests,
      screenshotCount:
        viewportReports.reduce((acc, r) => acc + r.screenshots.length, 0) + 1,
      screenshotDir: SCREENSHOT_DIR,
    };

    writeFileSync(
      join(OUT_DIR, 'report.json'),
      JSON.stringify({ summary, viewportReports }, null, 2),
      'utf8',
    );
    console.log(JSON.stringify(summary, null, 2));
    console.log('UI_V3_VERIFIED');
  } finally {
    if (browser) await browser.close();
    await stopPreviewServer(server.child);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
