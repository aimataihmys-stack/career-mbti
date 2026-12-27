import { useRef, useState, type JSX } from 'react';
import { AspectRatio } from '@astryxdesign/core/AspectRatio';
import { Avatar } from '@astryxdesign/core/Avatar';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { Divider } from '@astryxdesign/core/Divider';
import { Grid } from '@astryxdesign/core/Grid';
import { HStack } from '@astryxdesign/core/HStack';
import { Heading } from '@astryxdesign/core/Heading';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Layout, LayoutContent, LayoutFooter } from '@astryxdesign/core/Layout';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { Spinner } from '@astryxdesign/core/Spinner';
import { StackItem } from '@astryxdesign/core/Stack';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Token } from '@astryxdesign/core/Token';
import { VStack } from '@astryxdesign/core/VStack';
import {
  ArrowDownTrayIcon,
  CameraIcon,
  PhotoIcon,
  PrinterIcon,
} from '@heroicons/react/24/outline';
import { FIELD_DATA, resolveResultCharacter } from '../../data/mbti-data';
import { useFlow } from '../../flow/FlowContext';
import { StepFrame } from '../../flow/StepFrame';
import { useBoard } from '../../flow/jobs';
import { FIELD_COLOR_VARIANT } from '../../theme/krdsStudentTheme';
import type { AppConfig } from '../../types/career';
import { CameraCapture } from '../dream/CameraCapture';

const MAX_PHOTOS = 4;
const MAX_NICKNAME_LEN = 12;

export interface BoardStepViewProps {
  config: AppConfig;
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

export function BoardStepView({ config }: BoardStepViewProps): JSX.Element {
  const { data, go } = useFlow();
  const {
    photos,
    addPhotos,
    removePhoto,
    isCompressing,
    nickname,
    setNickname,
    isPublic,
    setPublic,
    isGenerating,
    error,
    generate,
    regenerate,
    board,
    isRestoring,
    refresh,
  } = useBoard();

  const [cameraOpen, setCameraOpen] = useState(false);
  const [regenOpen, setRegenOpen] = useState(false);
  const albumInputRef = useRef<HTMLInputElement | null>(null);
  const retriedImgRef = useRef(false);

  const result = data.result;
  const career = data.career.trim();
  const fieldColor = result ? FIELD_COLOR_VARIANT[result.primaryField] : 'blue';
  const fieldInfo = result ? FIELD_DATA[result.primaryField] : null;
  const characterMeta = result
    ? resolveResultCharacter(result.primaryField)
    : null;
  const posterUrl = board?.imageUrl || board?.imageDataUrl || '';
  const displayNickname = nickname.trim() || '나의 꿈';

  const galleryHelperText =
    config.galleryRetentionDays > 0
      ? `공개하면 우리 반 갤러리에 최근 ${config.galleryRetentionDays}일간 보여요`
      : '공개하면 우리 반 갤러리에서 함께 볼 수 있어요';

  const handleDownloadPoster = () => {
    if (!posterUrl) return;
    const nickPart = sanitizeFileSegment(displayNickname, 'poster');
    const jobPart = sanitizeFileSegment(career, 'dream');
    void downloadImageFile(posterUrl, `dreamboard_${nickPart}_${jobPart}.png`);
  };

  const handlePosterImgError = () => {
    if (retriedImgRef.current) return;
    retriedImgRef.current = true;
    void refresh();
  };

  const handleRegenerateSubmit = async () => {
    if (photos.length === 0 || isGenerating) return;
    setRegenOpen(false);
    retriedImgRef.current = false;
    await regenerate();
  };

  const handleGenerate = () => {
    retriedImgRef.current = false;
    void generate();
  };

  const handleAlbumChange = (files: FileList | null) => {
    if (files && files.length > 0) {
      void addPhotos(files);
    }
    if (albumInputRef.current) {
      albumInputRef.current.value = '';
    }
  };

  const isPosterReady = Boolean(board) && !isGenerating;
  const canRegenerate = Boolean(
    isPosterReady && board?.cardId && config.imageEnabled,
  );
  const canCreatePoster = Boolean(
    config.imageEnabled && photos.length > 0 && !isCompressing && career,
  );

  const title = isPosterReady
    ? '완성된 꿈보드 포스터'
    : isGenerating
      ? '꿈보드 포스터를 만들고 있어요'
      : '내 꿈보드 만들기';
  const description = isPosterReady
    ? `${displayNickname} · ${career} 포스터가 완성되었어요. 저장하거나 인쇄한 뒤 진로송을 만들어 보세요.`
    : isGenerating
      ? '약 1분 정도 걸려요. 다른 단계를 보고 와도 만들던 포스터가 이어집니다.'
      : `사진 1~4장을 찍어 ${career} 꿈보드 포스터를 만들어요.`;

  const disabledHint = isGenerating
    ? '포스터를 만들고 있어요. 완성되면 진로송으로 넘어갈 수 있어요.'
    : !board && config.imageEnabled && !canCreatePoster
      ? '사진을 한 장 이상 찍으면 만들 수 있어요.'
      : undefined;

  return (
    <StepFrame
      title={title}
      description={description}
      disabledHint={disabledHint}
      secondary={
        isPosterReady
          ? {
              label: '다시 만들기',
              isDisabled: !canRegenerate,
              onClick: () => setRegenOpen(true),
            }
          : undefined
      }
      primary={
        isPosterReady
          ? { label: '진로송 만들기', onClick: () => go('song') }
          : {
              label: '꿈보드 만들기',
              isDisabled: isGenerating || !canCreatePoster,
              onClick: handleGenerate,
            }
      }
    >
      {error ? (
        <Banner
          status="error"
          title="꿈보드 요청을 완료하지 못했어요"
          description={error}
          endContent={
            <Button
              variant="secondary"
              size="sm"
              label="다시 시도"
              onClick={() => {
                if (board && photos.length > 0) {
                  void regenerate();
                } else if (board) {
                  void refresh();
                } else {
                  handleGenerate();
                }
              }}
            />
          }
        />
      ) : null}

      {isGenerating ? (
        <Card variant="blue" padding={5} width="100%">
          <VStack align="center" gap={3} width="100%">
            <Spinner size="lg" aria-label="AI 꿈보드 포스터 생성 중" />
            <Heading level={2} justify="center" textWrap="balance">
              {career} 포스터를 그리고 있어요
            </Heading>
            <VStack width="100%" maxWidth="18rem">
              <ProgressBar
                label="꿈보드 포스터 생성 진행 중 (약 1분)"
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
              돌아오면 만들던 포스터가 그대로 이어집니다.
            </Text>
          </VStack>
        </Card>
      ) : isRestoring && !board ? (
        <Card padding={5} width="100%">
          <VStack align="center" gap={3}>
            <Spinner size="md" label="저장된 꿈보드 포스터를 불러오고 있어요..." />
          </VStack>
        </Card>
      ) : board ? (
        /* Completed Poster */
        <Card width="100%" padding={0}>
          <VStack gap={0} width="100%">
            <HStack
              justify="between"
              align="center"
              wrap="wrap"
              gap={2}
              paddingInline={4}
              paddingBlock={3}
              width="100%"
            >
              <HStack align="center" gap={2}>
                {characterMeta ? (
                  <Avatar
                    src={characterMeta.src}
                    name={displayNickname}
                    alt={characterMeta.alt}
                    size={32}
                    tooltip={false}
                  />
                ) : null}
                <VStack gap={0}>
                  <Text type="label" weight="bold">
                    {displayNickname} · {career}
                  </Text>
                  {fieldInfo ? (
                    <Text type="supporting" size="xsm" color="secondary">
                      {fieldInfo.title}
                    </Text>
                  ) : null}
                </VStack>
              </HStack>
            </HStack>

            <Divider />

            {posterUrl ? (
              <img
                className="krds-poster-img"
                src={posterUrl}
                alt={`${displayNickname}의 ${career} 꿈보드 포스터`}
                onError={handlePosterImgError}
              />
            ) : (
              <VStack align="center" gap={2} padding={5}>
                <Text type="supporting" color="secondary">
                  포스터 이미지를 다시 불러오고 있어요.
                </Text>
                <Button
                  variant="secondary"
                  size="sm"
                  label="이미지 다시 불러오기"
                  onClick={() => void refresh()}
                />
              </VStack>
            )}

            <Divider />

            <VStack gap={2} padding={4} width="100%">
              <Grid columns={{ minWidth: 130, max: 2 }} gap={2} width="100%">
                <Button
                  variant="primary"
                  size="md"
                  width="100%"
                  icon={<Icon icon={ArrowDownTrayIcon} size="sm" />}
                  label="저장"
                  isDisabled={!posterUrl}
                  onClick={handleDownloadPoster}
                />
                <Button
                  variant="secondary"
                  size="md"
                  width="100%"
                  icon={<Icon icon={PrinterIcon} size="sm" />}
                  label="인쇄"
                  onClick={() => window.print()}
                />
              </Grid>
            </VStack>
          </VStack>
        </Card>
      ) : (
        /* Photo Capture & Setup */
        <VStack gap={3} width="100%">
          {!config.imageEnabled ? (
            <Banner
              status="warning"
              title="이미지 생성 기능이 꺼져 있어요"
              description="설정에서 이미지 생성을 켜면 꿈보드 포스터를 만들 수 있어요."
            />
          ) : null}

          <Card padding={4} width="100%">
            <VStack gap={3} width="100%">
              <HStack justify="between" align="center" gap={2}>
                <Heading level={2}>1. 사진 찍기</Heading>
                <Text type="supporting" color="secondary" hasTabularNumbers>
                  {photos.length} / {MAX_PHOTOS}장
                </Text>
              </HStack>

              <VStack gap={2} width="100%">
                <Button
                  variant="primary"
                  size="lg"
                  width="100%"
                  label={
                    photos.length > 0 ? '사진 더 찍기' : '카메라로 바로 찍기'
                  }
                  icon={<Icon icon={CameraIcon} size="md" />}
                  isLoading={isCompressing}
                  isDisabled={photos.length >= MAX_PHOTOS}
                  onClick={() => setCameraOpen(true)}
                />
                <Button
                  variant="secondary"
                  size="md"
                  width="100%"
                  label="앨범에서 고르기"
                  icon={<Icon icon={PhotoIcon} size="sm" />}
                  isDisabled={photos.length >= MAX_PHOTOS || isCompressing}
                  onClick={() => albumInputRef.current?.click()}
                />
              </VStack>

              <Text type="supporting" color="secondary" textWrap="pretty">
                정면, 왼쪽, 오른쪽에서 3~4장 찍으면 얼굴이 더 정확해져요. 찍은
                사진은 저장하지 않고 만든 뒤 바로 버려요.
              </Text>

              {photos.length > 0 ? (
                <Grid columns={{ minWidth: 112, max: 2 }} gap={3} width="100%">
                  {photos.map((photo, idx) => (
                    <VStack
                      key={photo.previewUrl || idx}
                      gap={1}
                      width="100%"
                    >
                      <AspectRatio ratio={1} fit="cover">
                        <img
                          src={photo.previewUrl}
                          alt={`선택한 사진 ${idx + 1}`}
                        />
                      </AspectRatio>
                      <HStack justify="between" align="center" gap={1}>
                        <Text type="supporting" size="xsm" color="secondary">
                          사진 {idx + 1}
                        </Text>
                        <IconButton
                          variant="ghost"
                          size="sm"
                          label={`사진 ${idx + 1} 삭제`}
                          icon={<Icon icon="close" size="sm" />}
                          onClick={() => removePhoto(idx)}
                        />
                      </HStack>
                    </VStack>
                  ))}
                </Grid>
              ) : null}
            </VStack>
          </Card>

          <Card padding={4} width="100%">
            <VStack gap={3} width="100%">
              <HStack justify="between" align="center" gap={2} wrap="wrap">
                <Heading level={2}>2. 별명과 공개 설정</Heading>
                <Token size="sm" color={fieldColor} label={career} />
              </HStack>

              <TextInput
                label="별명 (선택 · 최대 12자)"
                width="100%"
                value={nickname}
                onChange={(val) => setNickname(val.slice(0, MAX_NICKNAME_LEN))}
                placeholder="예: 우주탐험가"
                description={`비워 두면 '나의 꿈'으로 표시돼요 (${nickname.length}/${MAX_NICKNAME_LEN})`}
                hasClear
              />

              <CheckboxInput
                label="우리 반 꿈 갤러리에 공개하기"
                value={isPublic}
                onChange={setPublic}
                isDisabled={!config.galleryEnabled}
                disabledMessage={
                  !config.galleryEnabled
                    ? '현재 갤러리 공개 기능이 꺼져 있어요.'
                    : undefined
                }
                description={galleryHelperText}
                width="100%"
              />
            </VStack>
          </Card>
        </VStack>
      )}

      {/* Hidden album file picker */}
      <input
        ref={albumInputRef}
        type="file"
        accept="image/jpeg,image/png"
        multiple
        hidden
        onChange={(event) => handleAlbumChange(event.currentTarget.files)}
      />

      {/* Regenerate Photo Modal */}
      <Dialog
        isOpen={regenOpen}
        onOpenChange={(open) => {
          if (!open && !isGenerating) setRegenOpen(false);
        }}
        purpose="form"
        width={480}
      >
        <Layout
          header={
            <DialogHeader
              title="사진 다시 만들기"
              subtitle="새 사진 1~4장을 찍어 같은 카드의 포스터를 다시 만들어요."
              onOpenChange={(open) => {
                if (!open && !isGenerating) setRegenOpen(false);
              }}
            />
          }
          content={
            <LayoutContent>
              <VStack gap={3} width="100%">
                <Button
                  variant="primary"
                  size="lg"
                  width="100%"
                  label={
                    photos.length > 0 ? '사진 더 찍기' : '카메라로 바로 찍기'
                  }
                  icon={<Icon icon={CameraIcon} size="md" />}
                  isLoading={isCompressing}
                  isDisabled={photos.length >= MAX_PHOTOS}
                  onClick={() => setCameraOpen(true)}
                />
                <Button
                  variant="secondary"
                  size="md"
                  width="100%"
                  label="앨범에서 고르기"
                  icon={<Icon icon={PhotoIcon} size="sm" />}
                  isDisabled={photos.length >= MAX_PHOTOS || isCompressing}
                  onClick={() => albumInputRef.current?.click()}
                />
                {photos.length > 0 ? (
                  <Grid columns={{ minWidth: 100, max: 2 }} gap={2} width="100%">
                    {photos.map((photo, idx) => (
                      <VStack
                        key={photo.previewUrl || idx}
                        gap={1}
                        width="100%"
                      >
                        <AspectRatio ratio={1} fit="cover">
                          <img
                            src={photo.previewUrl}
                            alt={`재생성용 사진 ${idx + 1}`}
                          />
                        </AspectRatio>
                        <HStack justify="between" align="center" gap={1}>
                          <StackItem size="fill">
                            <Text type="supporting" size="xsm" color="secondary">
                              사진 {idx + 1}
                            </Text>
                          </StackItem>
                          <IconButton
                            variant="ghost"
                            size="sm"
                            label={`재생성용 사진 ${idx + 1} 삭제`}
                            icon={<Icon icon="close" size="sm" />}
                            onClick={() => removePhoto(idx)}
                          />
                        </HStack>
                      </VStack>
                    ))}
                  </Grid>
                ) : null}
              </VStack>
            </LayoutContent>
          }
          footer={
            <LayoutFooter hasDivider>
              <HStack justify="end" gap={2}>
                <Button
                  variant="ghost"
                  label="취소"
                  onClick={() => setRegenOpen(false)}
                />
                <Button
                  variant="primary"
                  label="포스터 다시 만들기"
                  isDisabled={photos.length === 0 || isCompressing}
                  onClick={() => void handleRegenerateSubmit()}
                />
              </HStack>
            </LayoutFooter>
          }
        />
      </Dialog>

      {cameraOpen ? (
        <CameraCapture
          maxShots={MAX_PHOTOS - photos.length}
          startIndex={photos.length}
          onClose={() => setCameraOpen(false)}
          onDone={(files) => {
            setCameraOpen(false);
            void addPhotos(files);
          }}
        />
      ) : null}
    </StepFrame>
  );
}
