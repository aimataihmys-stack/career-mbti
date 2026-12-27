import { useCallback, useEffect, useRef, useState, type JSX } from 'react';
import { Icon } from '@astryxdesign/core/Icon';
import { SpeakerWaveIcon, SpeakerXMarkIcon } from '@heroicons/react/24/outline';

export const LANDING_VIDEO_SRC = '/img/landing-boy.mp4';
export const LANDING_POSTER_SRC = '/img/landing-boy-poster.jpg';
const LEAVE_MS = 450;

/** 문구는 영상에 굽지 않고 여기서 띄운다. start는 장면이 바뀌는 시각(초). */
const SCENES = [
  { start: 0, lines: ['질문 10개에', '답하면'], tone: 'light' },
  { start: 3.9, lines: ['나에게 맞는', '직업이 보여요'], tone: 'light' },
  { start: 7.65, lines: ['꿈 포스터와', '내 노래'], tone: 'dark' },
  { start: 11.4, lines: ['자, 이제', '내 차례예요'], tone: 'light' },
] as const;

export interface LandingViewProps {
  onStartQuiz: () => void;
  onEnterHome: () => void;
}

/** 앱을 처음 열 때 보이는 전체 화면 영상. 끝나면 홈으로, 시작 버튼은 바로 검사로 넘어간다. */
export function LandingView({ onStartQuiz, onEnterHome }: LandingViewProps): JSX.Element {
  const [prefersReducedMotion] = useState(
    () =>
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches),
  );
  const [isMuted, setIsMuted] = useState(true);
  const [hasFailed, setHasFailed] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [sceneIndex, setSceneIndex] = useState(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const leavingRef = useRef(false);
  const timerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
      window.clearTimeout(timerRef.current);
    };
  }, []);

  const leave = useCallback(
    (next: () => void) => {
      if (leavingRef.current) return;
      leavingRef.current = true;
      setIsLeaving(true);
      timerRef.current = window.setTimeout(next, prefersReducedMotion ? 0 : LEAVE_MS);
    },
    [prefersReducedMotion],
  );

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    const video = videoRef.current;
    if (!video) return;
    video.muted = nextMuted;
    if (video.paused) void video.play().catch(() => undefined);
  };

  const handleTimeUpdate = () => {
    const time = videoRef.current?.currentTime ?? 0;
    let next = 0;
    SCENES.forEach((scene, index) => {
      if (time >= scene.start) next = index;
    });
    setSceneIndex(next);
  };

  const scene = SCENES[sceneIndex];

  return (
    <section
      className={isLeaving ? 'landing-intro landing-intro--leaving' : 'landing-intro'}
      aria-label="직업 MBTI 소개"
    >
      <div className="landing-intro__frame">
        <div className="landing-intro__stage" data-tone={scene.tone}>
          {hasFailed ? (
            <img className="landing-intro__media" src={LANDING_POSTER_SRC} alt="" />
          ) : (
            <video
              ref={videoRef}
              className="landing-intro__media"
              autoPlay={!prefersReducedMotion}
              muted={isMuted}
              playsInline
              preload="auto"
              poster={LANDING_POSTER_SRC}
              aria-label="10개 질문, 직업 탐색, 꿈 포스터와 노래를 소개하는 영상"
              onTimeUpdate={handleTimeUpdate}
              onEnded={() => leave(onEnterHome)}
              onError={() => setHasFailed(true)}
            >
              <source src={LANDING_VIDEO_SRC} type="video/mp4" onError={() => setHasFailed(true)} />
            </video>
          )}

          <div className="landing-intro__top">
            <h1 className="landing-intro__brand">나만의 직업 MBTI</h1>
            {hasFailed ? null : (
              <button
                type="button"
                className="landing-intro__quiet"
                aria-label={isMuted ? '소리 켜기' : '소리 끄기'}
                onClick={handleToggleMute}
              >
                <Icon icon={isMuted ? SpeakerXMarkIcon : SpeakerWaveIcon} size="md" color="inherit" />
              </button>
            )}
            <button
              type="button"
              className="landing-intro__quiet"
              onClick={() => leave(onEnterHome)}
            >
              건너뛰기
            </button>
          </div>

          <p key={sceneIndex} className="landing-intro__caption">
            {scene.lines[0]}
            <br />
            {scene.lines[1]}
          </p>
        </div>

        <div className="landing-intro__bottom">
          <button type="button" className="landing-intro__start" onClick={() => leave(onStartQuiz)}>
            검사 시작하기
          </button>
        </div>
      </div>
    </section>
  );
}
