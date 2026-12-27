import { useRef, useState, type JSX } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { Grid } from '@astryxdesign/core/Grid';
import { HStack } from '@astryxdesign/core/HStack';
import { Heading } from '@astryxdesign/core/Heading';
import { Icon } from '@astryxdesign/core/Icon';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Text } from '@astryxdesign/core/Text';
import { Token } from '@astryxdesign/core/Token';
import { VStack } from '@astryxdesign/core/VStack';
import {
  ArrowPathIcon,
  MusicalNoteIcon,
  PrinterIcon,
  QrCodeIcon,
  Squares2X2Icon,
} from '@heroicons/react/24/outline';
import { getSongGenreLabel } from '../../data/mbti-data';
import { useFlow } from '../../flow/FlowContext';
import { StepFrame } from '../../flow/StepFrame';
import { useBoard, useSong } from '../../flow/jobs';
import { editTokenStore } from '../../lib/editTokens';
import type { AppConfig, SongLyrics } from '../../types/career';

export interface SongStepViewProps {
  config: AppConfig;
  onOpenGallery: () => void;
  onRestartFlow: () => void;
}

function getLyricsSections(
  lyrics: SongLyrics | null,
): Array<{ label: string; text: string }> {
  if (!lyrics) return [];
  return [
    { label: '1절', text: lyrics.verse1 },
    { label: '2절', text: lyrics.verse2 },
    { label: '3절', text: lyrics.verse3 },
    { label: '후렴', text: lyrics.hook },
  ].filter((part) => Boolean(part.text && part.text.trim()));
}

function sanitizeFileSegment(value: string, fallback: string): string {
  const cleaned = value
    .trim()
    .replace(/[^\p{L}\p{N}_-]+/gu, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

async function downloadImageFile(url: string, filename: string): Promise<void> {
  if (!url) return;
  const trigger = (href: string) => {
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.download = filename;
    anchor.rel = 'noopener noreferrer';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  };

  if (url.startsWith('data:') || url.startsWith('blob:')) {
    trigger(url);
    return;
  }

  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error('download failed');
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    trigger(objectUrl);
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  } catch {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

export function SongStepView({
  config,
  onOpenGallery,
  onRestartFlow,
}: SongStepViewProps): JSX.Element {
  const { data } = useFlow();
  const { isPublic, nickname } = useBoard();
  const {
    song,
    isGenerating,
    error,
    generate,
    qrImageUrl,
    musicLink,
    isAttachingQr,
    attachQr,
    isRestoring,
    refresh,
  } = useSong();

  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const retriedAudioRef = useRef(false);

  const career = data.career.trim();
  const board = data.board;
  const displayNickname = nickname.trim() || '나의 꿈';
  const genreLabel = getSongGenreLabel(song?.lyrics);
  const lyricsSections = getLyricsSections(song?.lyrics ?? null);
  const canGenerateSong = Boolean(
    config.musicEnabled && config.vocalSongEnabled && board?.cardId,
  );
  const cardEditToken = board?.cardId
    ? board.editToken || editTokenStore.getEditToken(board.cardId)
    : '';

  const handleDownloadQrPoster = () => {
    const targetUrl =
      qrImageUrl || board?.imageUrl || board?.imageDataUrl || '';
    if (!targetUrl) return;
    const nickPart = sanitizeFileSegment(displayNickname, 'poster');
    const jobPart = sanitizeFileSegment(career, 'dream');
    void downloadImageFile(
      targetUrl,
      `dreamboard_qr_${nickPart}_${jobPart}.png`,
    );
  };

  const handleCopyEditKey = async () => {
    if (!board?.cardId || !cardEditToken) return;
    setCopyError(null);
    const fragment = `#k=${encodeURIComponent(board.cardId)}.${encodeURIComponent(cardEditToken)}`;
    const shareUrl = `${window.location.origin}${window.location.pathname}${fragment}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedKey(true);
      window.setTimeout(() => setCopiedKey(false), 2000);
    } catch {
      setCopyError('편집 열쇠 복사에 실패했어요. 다시 시도해 주세요.');
    }
  };

  const handleAudioError = () => {
    if (retriedAudioRef.current) return;
    retriedAudioRef.current = true;
    void refresh();
  };

  const title = isGenerating
    ? '나만의 진로송을 만들고 있어요'
    : song
      ? song.title || `${career} 진로송`
      : '나만의 진로송 만들기';

  const description = isGenerating
    ? '약 1분 정도 걸려요. 다른 단계를 보고 와도 만들던 노래가 이어집니다.'
    : song && qrImageUrl
      ? '노래 QR이 들어간 꿈보드 포스터가 완성되었어요.'
      : song
        ? '노래를 들어 보고, 꿈보드 포스터에 QR을 넣어 완성해 보세요.'
        : `${career} 꿈을 담은 나만의 진로송을 만들어요.`;

  // Single adaptive big primary action: 진로송 만들기 -> 포스터에 QR 넣기 -> 완성 포스터 저장
  const primaryAction = isGenerating
    ? {
        label: '진로송 만드는 중...',
        isLoading: true,
        isDisabled: true,
        onClick: () => {},
      }
    : !song
      ? {
          label: '진로송 만들기',
          isDisabled: !canGenerateSong,
          onClick: () => {
            retriedAudioRef.current = false;
            void generate();
          },
        }
      : !qrImageUrl
        ? {
            label: isAttachingQr ? 'QR 넣는 중...' : '포스터에 QR 넣기',
            isLoading: isAttachingQr,
            isDisabled: isAttachingQr,
            onClick: () => void attachQr(),
          }
        : {
            label: '완성 포스터 저장',
            onClick: handleDownloadQrPoster,
          };

  const disabledHint =
    !song && !isGenerating && !canGenerateSong
      ? '진로송 기능이 꺼져 있어 노래를 만들 수 없어요.'
      : undefined;

  return (
    <StepFrame
      title={title}
      description={description}
      disabledHint={disabledHint}
      primary={primaryAction}
    >
      {error ? (
        <Banner
          status="error"
          title="진로송 요청을 완료하지 못했어요"
          description={error}
          endContent={
            <Button
              variant="secondary"
              size="sm"
              label="다시 시도"
              onClick={() => {
                if (!song) {
                  retriedAudioRef.current = false;
                  void generate();
                } else if (!qrImageUrl) {
                  void attachQr();
                } else {
                  void refresh();
                }
              }}
            />
          }
        />
      ) : null}

      {copyError ? <Banner status="error" title={copyError} /> : null}

      {isGenerating ? (
        <Card variant="blue" padding={5} width="100%">
          <VStack align="center" gap={3} width="100%">
            <Spinner size="lg" aria-label="AI 가창 진로송 생성 중" />
            <Heading level={2} justify="center" textWrap="balance">
              {career} 진로송을 작곡하고 있어요
            </Heading>
            <VStack width="100%" maxWidth="18rem">
              <ProgressBar
                label="진로송 생성 진행 중 (약 1분)"
                isIndeterminate
                variant="accent"
                isLabelHidden
              />
            </VStack>
            <Text type="supporting" color="primary" justify="center">
              약 1분 정도 걸려요.
            </Text>
            <Text
              type="supporting"
              color="secondary"
              justify="center"
              textWrap="pretty"
            >
              기다리는 동안 위 단계 표시에서 다른 단계를 보고 와도 괜찮아요.
              돌아오면 만들던 노래가 그대로 이어집니다.
            </Text>
          </VStack>
        </Card>
      ) : isRestoring && !song ? (
        <Card padding={5} width="100%">
          <VStack align="center" gap={3}>
            <Spinner size="md" label="저장된 진로송을 불러오고 있어요..." />
          </VStack>
        </Card>
      ) : !song ? (
        /* Before Song Generated */
        <VStack gap={3} width="100%">
          {!config.musicEnabled || !config.vocalSongEnabled ? (
            <Banner
              status="info"
              title="진로송 생성이 현재 꺼져 있어요"
              description="완성된 꿈보드 포스터는 꿈보드 단계에서 저장하거나 인쇄할 수 있어요."
            />
          ) : null}

          <Card padding={4} width="100%">
            <VStack gap={3} width="100%">
              <HStack align="center" gap={2}>
                <Icon icon={MusicalNoteIcon} size="md" color="accent" />
                <Heading level={2}>{career} 진로송</Heading>
              </HStack>

              <Text type="body" color="secondary" textWrap="pretty">
                6가지 장르 중 내 성향과 직업에 어울리는 분위기로 노래와 가사를
                만들어요. 완성되면 포스터에 노래 QR도 바로 넣을 수 있어요.
              </Text>
            </VStack>
          </Card>

          <Card variant="muted" padding={4} width="100%">
            <Grid columns={{ minWidth: 130, max: 2 }} gap={2} width="100%">
              {config.galleryEnabled ? (
                <Button
                  variant="secondary"
                  size="md"
                  width="100%"
                  icon={<Icon icon={Squares2X2Icon} size="sm" />}
                  label="우리 반 갤러리"
                  onClick={onOpenGallery}
                />
              ) : null}
              <Button
                variant="secondary"
                size="md"
                width="100%"
                icon={<Icon icon={ArrowPathIcon} size="sm" />}
                label="처음부터 다시"
                onClick={onRestartFlow}
              />
            </Grid>
          </Card>
        </VStack>
      ) : (
        /* Song Ready: Audio + Genre -> QR Poster ABOVE Lyrics -> Collapsed Lyrics -> End actions */
        <VStack gap={3} width="100%">
          {/* 1. Player & Genre */}
          <Card variant="blue" padding={4} width="100%">
            <VStack gap={3} width="100%">
              <HStack justify="between" align="center" wrap="wrap" gap={2}>
                <HStack align="center" gap={1.5} wrap="wrap">
                  <Icon icon={MusicalNoteIcon} size="sm" color="accent" />
                  {genreLabel ? (
                    <Token color="teal" size="sm" label={genreLabel} />
                  ) : null}
                </HStack>
                <Badge variant="info" label="진로송" />
              </HStack>

              {song.audioUrl ? (
                <VStack width="100%">
                  <audio
                    controls
                    src={song.audioUrl}
                    onError={handleAudioError}
                  />
                </VStack>
              ) : null}
            </VStack>
          </Card>

          {/* 2. QR Poster ABOVE Lyrics */}
          {isAttachingQr ? (
            <Card padding={4} width="100%">
              <VStack gap={2} width="100%">
                <HStack align="center" gap={2}>
                  <Spinner size="sm" aria-label="포스터에 QR 넣는 중" />
                  <Text type="supporting" color="primary" weight="semibold">
                    포스터에 노래 QR을 넣는 중이에요...
                  </Text>
                </HStack>
                <Text type="supporting" color="secondary">
                  다른 단계를 보고 와도 작업이 이어져요.
                </Text>
              </VStack>
            </Card>
          ) : qrImageUrl ? (
            <Card padding={4} width="100%">
              <VStack gap={3} width="100%">
                <Banner
                  status="success"
                  title="포스터에 노래 QR을 넣었어요!"
                  description="스마트폰 카메라로 QR을 비추면 이 진로송이 바로 재생돼요."
                />
                <img
                  className="krds-poster-img"
                  src={qrImageUrl}
                  alt={`${displayNickname}의 노래 QR이 들어간 꿈보드 포스터`}
                />
                <HStack gap={2} wrap="wrap" width="100%">
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<Icon icon={PrinterIcon} size="sm" />}
                    label="인쇄"
                    onClick={() => window.print()}
                  />
                  {musicLink ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={<Icon icon="externalLink" size="sm" />}
                      href={musicLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      label="QR 노래 페이지 열기"
                    />
                  ) : null}
                </HStack>
              </VStack>
            </Card>
          ) : (
            <Card padding={3} width="100%">
              <HStack align="center" gap={2}>
                <Icon icon={QrCodeIcon} size="md" color="accent" />
                <Text type="supporting" color="secondary" textWrap="pretty">
                  아래 버튼으로 포스터에 노래 QR을 넣으면 인쇄한 뒤에도 바로 들을
                  수 있어요.
                </Text>
              </HStack>
            </Card>
          )}

          {/* 3. Collapsed Lyrics ("가사 보기") */}
          {lyricsSections.length > 0 ? (
            <Card padding={3} width="100%">
              <Collapsible
                isOpen={lyricsOpen}
                onOpenChange={setLyricsOpen}
                trigger={
                  <VStack paddingBlock={2} width="100%">
                    <Text type="label" weight="bold" color="primary">
                      가사 보기
                    </Text>
                  </VStack>
                }
              >
                <VStack gap={2} paddingBlockStart={3} width="100%">
                  {lyricsSections.map((part) => (
                    <VStack key={part.label} gap={0.5}>
                      <Text type="label" weight="bold" color="accent">
                        {part.label}
                      </Text>
                      {part.text.split(/\n+/).map((line, lineIdx) => (
                        <Text
                          key={`${part.label}-${lineIdx}`}
                          type="body"
                          textWrap="pretty"
                        >
                          {line}
                        </Text>
                      ))}
                    </VStack>
                  ))}
                </VStack>
              </Collapsible>
            </Card>
          ) : null}

          {/* 4. Wrap-up Actions at the End of Body */}
          <Card variant="muted" padding={4} width="100%">
            <VStack gap={3} width="100%">
              <HStack justify="between" align="center" wrap="wrap" gap={2}>
                <Heading level={2}>끝맺음</Heading>
                <Badge
                  variant={
                    isPublic && config.galleryEnabled ? 'success' : 'neutral'
                  }
                  label={
                    isPublic && config.galleryEnabled
                      ? '우리 반 갤러리 공개'
                      : '나만 보기'
                  }
                />
              </HStack>

              {board?.cardId && cardEditToken ? (
                <Button
                  variant="secondary"
                  size="sm"
                  width="100%"
                  icon={
                    <Icon
                      icon={copiedKey ? 'checkDouble' : 'copy'}
                      size="sm"
                    />
                  }
                  label={
                    copiedKey
                      ? '편집 열쇠 링크가 복사되었어요'
                      : '편집 열쇠 링크 복사'
                  }
                  onClick={() => void handleCopyEditKey()}
                />
              ) : null}

              <Grid columns={{ minWidth: 130, max: 2 }} gap={2} width="100%">
                {config.galleryEnabled ? (
                  <Button
                    variant="secondary"
                    size="md"
                    width="100%"
                    icon={<Icon icon={Squares2X2Icon} size="sm" />}
                    label="우리 반 갤러리"
                    onClick={onOpenGallery}
                  />
                ) : null}
                <Button
                  variant="secondary"
                  size="md"
                  width="100%"
                  icon={<Icon icon={ArrowPathIcon} size="sm" />}
                  label="처음부터 다시"
                  onClick={onRestartFlow}
                />
              </Grid>
            </VStack>
          </Card>
        </VStack>
      )}
    </StepFrame>
  );
}
