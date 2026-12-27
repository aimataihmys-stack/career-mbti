import { useCallback, useEffect, useRef, useState, type JSX } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { ArrowPathIcon, XMarkIcon } from '@heroicons/react/24/outline';

const ANGLE_GUIDES = [
  '정면을 보고 활짝 웃어요',
  '고개를 왼쪽으로 살짝 돌려요',
  '고개를 오른쪽으로 살짝 돌려요',
  '마음에 드는 표정으로 한 장 더!',
] as const;

type CameraState = 'starting' | 'ready' | 'unavailable';
interface Shot {
  file: File;
  url: string;
}

export interface CameraCaptureProps {
  /** 이번에 더 찍을 수 있는 장수 */
  maxShots: number;
  /** 이미 고른 장수. 각도 안내를 이어서 보여 주는 데 쓴다. */
  startIndex?: number;
  onDone: (files: File[]) => void;
  onClose: () => void;
}

/** 꿈보드용 연속 촬영 화면. 카메라를 쓸 수 없으면 기기 기본 카메라나 앨범으로 대신한다. */
export function CameraCapture({
  maxShots,
  startIndex = 0,
  onDone,
  onClose,
}: CameraCaptureProps): JSX.Element {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const deviceCameraRef = useRef<HTMLInputElement | null>(null);
  const albumRef = useRef<HTMLInputElement | null>(null);
  const shotsRef = useRef<Shot[]>([]);
  const [shots, setShots] = useState<Shot[]>([]);
  const [facing, setFacing] = useState<'user' | 'environment'>('user');
  const [camera, setCamera] = useState<CameraState>('starting');
  const [isShooting, setIsShooting] = useState(false);
  shotsRef.current = shots;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      shotsRef.current.forEach((shot) => URL.revokeObjectURL(shot.url));
      dialog?.close();
    };
  }, []);

  useEffect(() => {
    let isCancelled = false;
    let stream: MediaStream | null = null;
    setCamera('starting');

    const start = async () => {
      try {
        const opened = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 960 } },
        });
        if (isCancelled) {
          opened.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = opened;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = opened;
        await video.play();
        if (!isCancelled) setCamera('ready');
      } catch {
        if (!isCancelled) setCamera('unavailable');
      }
    };
    void start();

    return () => {
      isCancelled = true;
      stream?.getTracks().forEach((track) => track.stop());
      if (videoRef.current) videoRef.current.srcObject = null;
    };
  }, [facing]);

  const addFiles = useCallback(
    (files: File[]) => {
      setShots((prev) => {
        const room = Math.max(0, maxShots - prev.length);
        return [
          ...prev,
          ...files.slice(0, room).map((file) => ({ file, url: URL.createObjectURL(file) })),
        ];
      });
    },
    [maxShots],
  );

  const handleShoot = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || isShooting || shots.length >= maxShots) return;
    setIsShooting(true);
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d')?.drawImage(video, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.9),
    );
    if (blob) addFiles([new File([blob], `shot-${Date.now()}.jpg`, { type: 'image/jpeg' })]);
    window.setTimeout(() => setIsShooting(false), 180);
  };

  const handleRemove = (index: number) => {
    const target = shots[index];
    if (target) URL.revokeObjectURL(target.url);
    setShots((prev) => prev.filter((_, i) => i !== index));
  };

  const handleInput = (input: HTMLInputElement) => {
    addFiles(Array.from(input.files ?? []));
    input.value = '';
  };

  const isFull = shots.length >= maxShots;
  const guide = isFull
    ? '다 찍었어요! 아래 버튼을 눌러 주세요'
    : ANGLE_GUIDES[Math.min(startIndex + shots.length, ANGLE_GUIDES.length - 1)];

  return (
    <dialog
      ref={dialogRef}
      className="camera-capture"
      aria-label="꿈보드 사진 찍기"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="camera-capture__body">
        <div className="camera-capture__bar">
          <IconButton
            variant="secondary"
            size="lg"
            label="촬영 닫기"
            icon={<Icon icon={XMarkIcon} size="md" />}
            onClick={onClose}
          />
          <p className="camera-capture__count" aria-live="polite">
            {shots.length} / {maxShots}장
          </p>
          <IconButton
            variant="secondary"
            size="lg"
            label="앞뒤 카메라 바꾸기"
            icon={<Icon icon={ArrowPathIcon} size="md" />}
            isDisabled={camera !== 'ready'}
            onClick={() => setFacing((prev) => (prev === 'user' ? 'environment' : 'user'))}
          />
        </div>

        <div className="camera-capture__view">
          <video
            ref={videoRef}
            className={facing === 'user' ? 'camera-capture__video is-mirrored' : 'camera-capture__video'}
            playsInline
            muted
            autoPlay
            aria-label="카메라 미리보기"
          />
          {isShooting ? <div className="camera-capture__flash" aria-hidden="true" /> : null}
          {camera === 'unavailable' ? (
            <div className="camera-capture__fallback">
              <p>
                이 화면에서 카메라를 열 수 없어요.
                <br />
                브라우저의 카메라 권한을 허용하거나 아래 버튼을 써 주세요.
              </p>
              <Button
                variant="primary"
                size="lg"
                label="기기 카메라로 찍기"
                isDisabled={isFull}
                onClick={() => deviceCameraRef.current?.click()}
              />
              <Button
                variant="secondary"
                size="lg"
                label="앨범에서 고르기"
                isDisabled={isFull}
                onClick={() => albumRef.current?.click()}
              />
            </div>
          ) : (
            <p className="camera-capture__guide" aria-live="polite">
              {camera === 'starting' ? '카메라를 여는 중이에요' : guide}
            </p>
          )}
        </div>

        <ul className="camera-capture__shots">
          {shots.map((shot, index) => (
            <li key={shot.url}>
              <img src={shot.url} alt={`찍은 사진 ${index + 1}`} />
              <button
                type="button"
                aria-label={`찍은 사진 ${index + 1} 지우기`}
                onClick={() => handleRemove(index)}
              >
                <span aria-hidden="true">×</span>
              </button>
            </li>
          ))}
        </ul>

        <div className="camera-capture__actions">
          {camera !== 'unavailable' ? (
            <button
              type="button"
              className="camera-capture__shutter"
              aria-label="사진 찍기"
              disabled={camera !== 'ready' || isShooting || isFull}
              onClick={() => void handleShoot()}
            />
          ) : null}
          <Button
            variant="primary"
            size="lg"
            width="100%"
            label={shots.length > 0 ? `이 사진 ${shots.length}장으로 할래요` : '사진을 찍어 주세요'}
            isDisabled={shots.length === 0}
            onClick={() => onDone(shots.map((shot) => shot.file))}
          />
        </div>

        <input
          ref={deviceCameraRef}
          type="file"
          accept="image/*"
          capture="user"
          hidden
          onChange={(event) => handleInput(event.currentTarget)}
        />
        <input
          ref={albumRef}
          type="file"
          accept="image/jpeg,image/png"
          multiple
          hidden
          onChange={(event) => handleInput(event.currentTarget)}
        />
      </div>
    </dialog>
  );
}
