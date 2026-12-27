import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type JSX,
} from 'react';
import { FlowShell } from './components/shell/FlowShell';
import { StandaloneShell } from './components/shell/StandaloneShell';
import { BoardStepView } from './features/board/BoardStepView';
import { CareerStepView } from './features/career/CareerStepView';
import { CoachStepView } from './features/coach/CoachStepView';
import { ExploreGalleryView } from './features/gallery/ExploreGalleryView';
import { LandingView } from './features/home/LandingView';
import { QuizStepView } from './features/quiz/QuizStepView';
import { RoadmapStepView } from './features/roadmap/RoadmapStepView';
import { SongPlayerView } from './features/song/SongPlayerView';
import { SongStepView } from './features/song/SongStepView';
import { FlowProvider, useFlow } from './flow/FlowContext';
import { JobsProvider } from './flow/jobs';
import { STEP_IDS, type StepId } from './flow/steps';
import {
  DEFAULT_APP_CONFIG,
  editTokenStore,
  fetchConfig,
  parseEditKey,
} from './lib/api';
import type { AppConfig } from './types/career';

function isStepId(value: string | null): value is StepId {
  return value !== null && (STEP_IDS as readonly string[]).includes(value);
}

function readSongCardIdFromLocation(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const pathname = window.location.pathname.toLowerCase();
    const params = new URLSearchParams(window.location.search);
    if (pathname === '/m.html' || pathname === '/m') {
      const id = params.get('id')?.trim() ?? '';
      return id || null;
    }
    const songParam = params.get('song')?.trim() ?? '';
    if (songParam) return songParam;
  } catch {
    // Ignore malformed query strings.
  }
  return null;
}

function isGalleryLocation(): boolean {
  if (typeof window === 'undefined') return false;
  const hash = window.location.hash.replace(/^#/, '').trim().toLowerCase();
  if (hash === 'gallery') return true;
  try {
    const tab = new URLSearchParams(window.location.search)
      .get('tab')
      ?.trim()
      .toLowerCase();
    return tab === 'gallery';
  } catch {
    return false;
  }
}

function mapLegacyTabToStep(tab: string | null): StepId | null {
  switch (tab?.trim().toLowerCase()) {
    case 'home':
    case 'quiz':
    case 'result':
      return 'quiz';
    case 'explore':
      return 'career';
    case 'dream':
      return 'board';
    default:
      return null;
  }
}

function captureEditKeyFromHash(): boolean {
  if (typeof window === 'undefined') return false;
  const hash = window.location.hash;
  if (!hash) return false;
  const parsed = parseEditKey(hash);
  if (!parsed) return false;

  editTokenStore.importEditKey(hash);
  try {
    const cleanUrl = `${window.location.pathname}${window.location.search}`;
    window.history.replaceState(null, '', cleanUrl);
  } catch {
    // Ignore history API restrictions.
  }
  return true;
}

function prepareInitialEntry(): {
  songCardId: string | null;
  isGalleryOpen: boolean;
  isLandingOpen: boolean;
} {
  if (typeof window === 'undefined') {
    return { songCardId: null, isGalleryOpen: false, isLandingOpen: true };
  }

  const capturedKey = captureEditKeyFromHash();
  const songCardId = readSongCardIdFromLocation();
  if (songCardId) {
    return { songCardId, isGalleryOpen: false, isLandingOpen: false };
  }

  if (isGalleryLocation()) {
    return { songCardId: null, isGalleryOpen: true, isLandingOpen: false };
  }

  const params = new URLSearchParams(window.location.search);
  const explicitStep = params.get('step');
  if (isStepId(explicitStep)) {
    return { songCardId: null, isGalleryOpen: false, isLandingOpen: false };
  }

  const legacyStep = mapLegacyTabToStep(params.get('tab'));
  if (legacyStep) {
    try {
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}?step=${legacyStep}`,
      );
    } catch {
      // Ignore history API restrictions.
    }
    return { songCardId: null, isGalleryOpen: false, isLandingOpen: false };
  }

  if (capturedKey) {
    try {
      window.history.replaceState(null, '', `${window.location.pathname}?step=quiz`);
    } catch {
      // Ignore history API restrictions.
    }
    return { songCardId: null, isGalleryOpen: false, isLandingOpen: false };
  }

  return { songCardId: null, isGalleryOpen: false, isLandingOpen: true };
}

interface ActiveFlowContentProps {
  config: AppConfig;
  isGalleryOpen: boolean;
  focusOnMount: boolean;
  onOpenGallery: () => void;
  onCloseGallery: () => void;
}

function ActiveFlowContent({
  config,
  isGalleryOpen,
  focusOnMount,
  onOpenGallery,
  onCloseGallery,
}: ActiveFlowContentProps): JSX.Element {
  const { step, back, go, restart } = useFlow();
  const localBackRef = useRef<(() => boolean) | null>(null);

  const registerLocalBack = useCallback((handler: (() => boolean) | null) => {
    localBackRef.current = handler;
  }, []);

  const handleBack = useCallback(() => {
    if (localBackRef.current?.()) {
      return;
    }
    back();
  }, [back]);

  const handleRestartFlow = useCallback(() => {
    restart();
  }, [restart]);

  if (isGalleryOpen) {
    return (
      <StandaloneShell
        title=""
        backLabel="돌아가기"
        onBack={onCloseGallery}
        actionLabel="검사하기"
        onAction={() => {
          onCloseGallery();
          go('quiz');
        }}
      >
        <ExploreGalleryView
          config={config}
          onBackHome={onCloseGallery}
          onStartDream={() => {
            onCloseGallery();
            go('board');
          }}
        />
      </StandaloneShell>
    );
  }

  return (
    <FlowShell
      galleryEnabled={config.galleryEnabled}
      onBack={handleBack}
      onOpenGallery={onOpenGallery}
      focusOnMount={focusOnMount}
    >
      {step === 'quiz' ? (
        <QuizStepView onRegisterBack={registerLocalBack} />
      ) : step === 'career' ? (
        <CareerStepView />
      ) : step === 'coach' ? (
        <CoachStepView />
      ) : step === 'roadmap' ? (
        <RoadmapStepView />
      ) : step === 'board' ? (
        <BoardStepView config={config} />
      ) : (
        <SongStepView
          config={config}
          onOpenGallery={onOpenGallery}
          onRestartFlow={handleRestartFlow}
        />
      )}
    </FlowShell>
  );
}

export function App(): JSX.Element {
  const [initial] = useState(prepareInitialEntry);
  const [config, setConfig] = useState<AppConfig>(DEFAULT_APP_CONFIG);
  const [songCardId, setSongCardId] = useState<string | null>(initial.songCardId);
  const [isGalleryOpen, setIsGalleryOpen] = useState<boolean>(
    initial.isGalleryOpen,
  );
  const [isLandingOpen, setIsLandingOpen] = useState<boolean>(
    initial.isLandingOpen,
  );
  const [enteredFromLanding, setEnteredFromLanding] = useState<boolean>(false);
  const openedGalleryFromFlowRef = useRef<boolean>(false);

  useEffect(() => {
    const controller = new AbortController();
    void fetchConfig(controller.signal).then((nextConfig) => {
      if (!controller.signal.aborted) {
        setConfig(nextConfig);
      }
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const handleHashOrPop = () => {
      if (captureEditKeyFromHash()) {
        setIsLandingOpen(false);
        return;
      }

      const nextSongId = readSongCardIdFromLocation();
      if (nextSongId) {
        setSongCardId(nextSongId);
        setIsGalleryOpen(false);
        setIsLandingOpen(false);
        return;
      }

      if (isGalleryLocation()) {
        setSongCardId(null);
        setIsGalleryOpen(true);
        setIsLandingOpen(false);
        return;
      }

      setIsGalleryOpen(false);
    };

    window.addEventListener('hashchange', handleHashOrPop);
    window.addEventListener('popstate', handleHashOrPop);
    return () => {
      window.removeEventListener('hashchange', handleHashOrPop);
      window.removeEventListener('popstate', handleHashOrPop);
    };
  }, []);

  const enterFlowFromLanding = useCallback(() => {
    setEnteredFromLanding(true);
    setSongCardId(null);
    setIsGalleryOpen(false);
    try {
      const params = new URLSearchParams(window.location.search);
      if (!isStepId(params.get('step'))) {
        window.history.pushState(null, '', `${window.location.pathname}?step=quiz`);
      }
    } catch {
      // Ignore history API restrictions.
    }
    setIsLandingOpen(false);
  }, []);

  const handleExitFlow = useCallback(() => {
    if (isGalleryLocation()) {
      return;
    }
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.has('step')) {
        window.history.replaceState(null, '', window.location.pathname || '/');
      }
    } catch {
      // Ignore history API restrictions.
    }
    setIsGalleryOpen(false);
    setIsLandingOpen(true);
  }, []);

  const handleOpenGallery = useCallback(() => {
    openedGalleryFromFlowRef.current = !isLandingOpen && !songCardId;
    setSongCardId(null);
    setIsLandingOpen(false);
    setIsGalleryOpen(true);
    try {
      const base = `${window.location.pathname}${window.location.search}`;
      window.history.pushState({ view: 'gallery' }, '', `${base}#gallery`);
    } catch {
      // Ignore history API restrictions.
    }
  }, [isLandingOpen, songCardId]);

  const handleCloseGallery = useCallback(() => {
    if (
      openedGalleryFromFlowRef.current &&
      window.location.hash.toLowerCase() === '#gallery'
    ) {
      openedGalleryFromFlowRef.current = false;
      window.history.back();
      return;
    }

    openedGalleryFromFlowRef.current = false;
    setIsGalleryOpen(false);
    try {
      const params = new URLSearchParams(window.location.search);
      const stepParam = isStepId(params.get('step')) ? params.get('step') : 'quiz';
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}?step=${stepParam}`,
      );
    } catch {
      // Ignore history API restrictions.
    }
  }, []);

  const handleLeaveSongPage = useCallback((goToLanding: boolean) => {
    setSongCardId(null);
    setIsGalleryOpen(false);
    try {
      window.history.replaceState(
        null,
        '',
        goToLanding ? '/' : '/?step=quiz',
      );
    } catch {
      // Ignore history API restrictions.
    }
    setIsLandingOpen(goToLanding);
  }, []);

  if (songCardId) {
    return (
      <StandaloneShell
        title="나만의 진로송"
        backLabel="처음으로"
        onBack={() => handleLeaveSongPage(true)}
        actionLabel="검사하기"
        onAction={() => handleLeaveSongPage(false)}
      >
        <SongPlayerView
          cardId={songCardId}
          onStartQuiz={() => handleLeaveSongPage(false)}
          onGoHome={() => handleLeaveSongPage(true)}
        />
      </StandaloneShell>
    );
  }

  if (isLandingOpen) {
    return (
      <LandingView
        onEnterHome={enterFlowFromLanding}
        onStartQuiz={enterFlowFromLanding}
      />
    );
  }

  return (
    <FlowProvider onExit={handleExitFlow}>
      <JobsProvider config={config}>
        <ActiveFlowContent
          config={config}
          isGalleryOpen={isGalleryOpen}
          focusOnMount={enteredFromLanding}
          onOpenGallery={handleOpenGallery}
          onCloseGallery={handleCloseGallery}
        />
      </JobsProvider>
    </FlowProvider>
  );
}

export default App;
