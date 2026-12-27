import { useCallback, useEffect, useMemo, useRef, useState, type JSX } from 'react';
import { AspectRatio } from '@astryxdesign/core/AspectRatio';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Center } from '@astryxdesign/core/Center';
import { ClickableCard } from '@astryxdesign/core/ClickableCard';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Grid } from '@astryxdesign/core/Grid';
import { HStack } from '@astryxdesign/core/HStack';
import { Heading } from '@astryxdesign/core/Heading';
import { Icon } from '@astryxdesign/core/Icon';
import { Layout, LayoutContent, LayoutFooter } from '@astryxdesign/core/Layout';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Token } from '@astryxdesign/core/Token';
import { VStack } from '@astryxdesign/core/VStack';
import { getSongGenreLabel } from '../../data/mbti-data';
import { ApiClientError, fetchGallery, fetchGalleryCard } from '../../lib/api';
import type { AppConfig, GalleryCard, SongLyrics } from '../../types/career';

export interface ExploreGalleryViewProps {
  config: AppConfig;
  onBackHome: () => void;
  onStartDream: () => void;
}

function formatKoreanDate(isoDate: string): string {
  if (!isoDate) return '';
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString('ko-KR', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function sanitizeFileSegment(value: string, fallback: string): string {
  const cleaned = value
    .trim()
    .replace(/[^\p{L}\p{N}_-]+/gu, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

function getLyricsLines(lyrics?: SongLyrics): Array<{ label: string; text: string }> {
  if (!lyrics) return [];
  return [
    { label: '1절', text: lyrics.verse1 },
    { label: '2절', text: lyrics.verse2 },
    { label: '3절', text: lyrics.verse3 },
    { label: '후렴', text: lyrics.hook },
  ].filter((part) => Boolean(part.text && part.text.trim()));
}

async function downloadCardImage(card: GalleryCard): Promise<void> {
  const url = card.qrImageUrl || card.imageUrl;
  if (!url) return;
  const nickPart = sanitizeFileSegment(card.nickname, 'dream');
  const jobPart = sanitizeFileSegment(card.dreamJob, 'poster');
  const filename = `dreamboard_${nickPart}_${jobPart}.png`;

  const triggerAnchor = (href: string) => {
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.download = filename;
    anchor.rel = 'noopener noreferrer';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  };

  if (url.startsWith('data:') || url.startsWith('blob:')) {
    triggerAnchor(url);
    return;
  }

  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error('download failed');
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    triggerAnchor(objectUrl);
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  } catch {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

export function ExploreGalleryView({
  config,
  onStartDream,
}: ExploreGalleryViewProps): JSX.Element {
  const [cards, setCards] = useState<GalleryCard[]>([]);
  const [className, setClassName] = useState('');
  const [retentionDays, setRetentionDays] = useState(config.galleryRetentionDays);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedCard, setSelectedCard] = useState<GalleryCard | null>(null);

  const loadAbortRef = useRef<AbortController | null>(null);
  const detailAbortRef = useRef<AbortController | null>(null);

  const loadGallery = useCallback(async () => {
    if (!config.galleryEnabled) return;
    loadAbortRef.current?.abort();
    const controller = new AbortController();
    loadAbortRef.current = controller;

    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchGallery(controller.signal);
      if (controller.signal.aborted) return;
      setCards(Array.isArray(data.cards) ? data.cards : []);
      setClassName(data.className || '');
      if (typeof data.retentionDays === 'number' && Number.isFinite(data.retentionDays)) {
        setRetentionDays(data.retentionDays);
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      const msg =
        err instanceof ApiClientError
          ? err.message
          : '갤러리를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.';
      setErrorMsg(msg);
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [config.galleryEnabled]);

  useEffect(() => {
    setRetentionDays(config.galleryRetentionDays);
  }, [config.galleryRetentionDays]);

  useEffect(() => {
    if (!config.galleryEnabled) return;
    void loadGallery();
    return () => {
      loadAbortRef.current?.abort();
      detailAbortRef.current?.abort();
    };
  }, [config.galleryEnabled, loadGallery]);

  const filteredCards = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return cards;
    return cards.filter((card) => {
      const target = `${card.dreamJob} ${card.nickname} ${card.mbtiCode}`.toLowerCase();
      return target.includes(q);
    });
  }, [cards, query]);

  const handleOpenCard = (card: GalleryCard) => {
    setSelectedCard(card);
    detailAbortRef.current?.abort();
    const controller = new AbortController();
    detailAbortRef.current = controller;

    void fetchGalleryCard(card.id, undefined, controller.signal)
      .then((res) => {
        if (controller.signal.aborted || !res.card) return;
        setSelectedCard((current) =>
          current && current.id === res.card.id ? { ...current, ...res.card } : current,
        );
      })
      .catch(() => {
        // Keep the list-level card details already displayed.
      });
  };

  const handleCloseDetail = (isOpen: boolean) => {
    if (!isOpen) {
      detailAbortRef.current?.abort();
      setSelectedCard(null);
    }
  };

  const selectedGenreLabel = getSongGenreLabel(selectedCard?.lyrics);
  const selectedLyricsLines = getLyricsLines(selectedCard?.lyrics);

  return (
    <VStack width="100%" gap={4}>
      {/* Page Header */}
      <VStack gap={2} width="100%">
        <VStack gap={0.5}>
          <Heading level={1}>우리 반 꿈 갤러리</Heading>
          {className ? (
            <Text type="supporting" color="secondary">
              {className}
            </Text>
          ) : null}
        </VStack>

        <HStack gap={2} wrap="wrap">
          <Button
            variant="primary"
            size="sm"
            label="내 꿈보드 만들기"
            onClick={onStartDream}
          />
          <Button
            variant="secondary"
            size="sm"
            label="새로고침"
            isLoading={loading}
            isDisabled={!config.galleryEnabled}
            onClick={() => void loadGallery()}
          />
        </HStack>
      </VStack>

      {!config.galleryEnabled ? (
        <Card width="100%" padding={5}>
          <EmptyState
            title="우리 반 꿈 갤러리가 현재 닫혀 있어요"
            description="갤러리가 열리면 친구들과 꿈보드를 함께 감상할 수 있어요. 먼저 내 꿈보드를 만들어 볼까요?"
            actions={
              <Button
                variant="primary"
                label="내 꿈보드 만들기"
                onClick={onStartDream}
              />
            }
          />
        </Card>
      ) : (
        <VStack gap={4} width="100%">
          {/* Search & Retention Bar */}
          <VStack gap={2} width="100%">
            <TextInput
              label="직업·별명·코드 검색"
              isLabelHidden
              type="search"
              enterKeyHint="search"
              startIcon="search"
              placeholder="직업 · 별명 · 6자리 코드 검색"
              value={query}
              onChange={setQuery}
              hasClear
              width="100%"
            />
            <HStack justify="between" align="center" wrap="wrap" gap={2}>
              <Text type="supporting" color="secondary">
                {retentionDays > 0
                  ? `최근 ${retentionDays}일간 공개된 꿈보드`
                  : '공개된 꿈보드'}
              </Text>
              <Text type="supporting" color="secondary" hasTabularNumbers>
                총 {filteredCards.length}개
              </Text>
            </HStack>
          </VStack>

          {errorMsg ? (
            <Banner
              status="error"
              title="갤러리를 불러오지 못했어요"
              description={errorMsg}
              endContent={
                <Button
                  variant="secondary"
                  size="sm"
                  label="다시 시도"
                  onClick={() => void loadGallery()}
                />
              }
            />
          ) : null}

          {loading && cards.length === 0 ? (
            <Center width="100%" paddingBlock={8}>
              <Spinner size="lg" label="우리 반 꿈보드를 불러오고 있어요..." />
            </Center>
          ) : null}

          {!loading && !errorMsg && cards.length === 0 ? (
            <Card width="100%" padding={5}>
              <EmptyState
                title="아직 공개된 꿈보드가 없어요"
                description="첫 번째로 나만의 AI 꿈보드를 만들어 우리 반 갤러리에 공유해 보세요."
                actions={
                  <Button
                    variant="primary"
                    label="내 꿈보드 만들기"
                    onClick={onStartDream}
                  />
                }
              />
            </Card>
          ) : null}

          {!loading && cards.length > 0 && filteredCards.length === 0 ? (
            <Card width="100%" padding={5}>
              <EmptyState
                title="검색과 일치하는 꿈보드가 없어요"
                description={`'${query.trim()}'에 맞는 직업, 별명 또는 코드를 찾지 못했어요.`}
                actions={
                  <Button
                    variant="secondary"
                    label="검색어 지우기"
                    onClick={() => setQuery('')}
                  />
                }
              />
            </Card>
          ) : null}

          {/* Clean 2-Column Poster Grid inside centered column */}
          {filteredCards.length > 0 ? (
            <Grid columns={2} gap={3} width="100%">
              {filteredCards.map((card) => (
                <ClickableCard
                  key={card.id}
                  padding={2}
                  label={`${card.nickname} - ${card.dreamJob} 꿈보드 자세히 보기`}
                  onClick={() => handleOpenCard(card)}
                >
                  <VStack gap={2}>
                    <AspectRatio ratio={3 / 4} fit="cover">
                      <img
                        src={card.thumbUrl || card.imageUrl}
                        alt={`${card.nickname} - ${card.dreamJob}`}
                        loading="lazy"
                      />
                    </AspectRatio>
                    <VStack gap={0.5}>
                      <HStack justify="between" align="center" gap={1}>
                        <Text type="label" weight="bold" maxLines={1}>
                          {card.dreamJob}
                        </Text>
                        {card.hasSong || card.qrDeployed ? (
                          <Badge
                            variant="info"
                            label={card.qrDeployed ? 'QR' : '노래'}
                          />
                        ) : null}
                      </HStack>
                      <Text
                        type="supporting"
                        size="xsm"
                        color="secondary"
                        maxLines={1}
                      >
                        {card.nickname} · {card.mbtiCode}
                      </Text>
                    </VStack>
                  </VStack>
                </ClickableCard>
              ))}
            </Grid>
          ) : null}
        </VStack>
      )}

      {/* Card Detail Dialog (supports both new genre-tagged songs and legacy songs) */}
      <Dialog
        isOpen={Boolean(selectedCard)}
        onOpenChange={handleCloseDetail}
        purpose="info"
        width={520}
        maxHeight="88dvh"
      >
        {selectedCard ? (
          <Layout
            header={
            <DialogHeader
              title={selectedCard.dreamJob}
              subtitle={`${selectedCard.nickname} · ${formatKoreanDate(selectedCard.createdAt)}`}
              endContent={
                <Token label={selectedCard.mbtiCode} color="blue" size="sm" />
              }
              onOpenChange={handleCloseDetail}
            />
            }
            content={
            <LayoutContent>
            <VStack gap={4}>
              <VStack width="100%" gap={0}>
                <img
                  className="krds-poster-img"
                  src={selectedCard.qrImageUrl || selectedCard.imageUrl}
                  alt={`${selectedCard.nickname} - ${selectedCard.dreamJob}`}
                />
              </VStack>

              {selectedCard.audioUrl ? (
                <Card variant="blue" padding={4}>
                  <VStack gap={3}>
                    <HStack justify="between" align="center" wrap="wrap" gap={2}>
                      <Text type="label" weight="bold" maxLines={1}>
                        {selectedCard.songTitle || `${selectedCard.dreamJob} 진로송`}
                      </Text>
                      <HStack align="center" gap={1.5} wrap="wrap">
                        {selectedGenreLabel ? (
                          <Token color="teal" size="sm" label={selectedGenreLabel} />
                        ) : null}
                        <Badge variant="info" label="진로송" />
                      </HStack>
                    </HStack>

                    <VStack width="100%">
                      <audio controls src={selectedCard.audioUrl} />
                    </VStack>

                    {selectedLyricsLines.length > 0 ? (
                      <VStack gap={1.5} paddingBlockStart={1}>
                        {selectedLyricsLines.map((part) => (
                          <VStack key={part.label} gap={0.5}>
                            <Text type="label" size="xsm" weight="bold" color="accent">
                              {part.label}
                            </Text>
                            {part.text.split(/\n+/).map((line, lineIdx) => (
                              <Text
                                key={`${part.label}-${lineIdx}`}
                                type="supporting"
                                textWrap="pretty"
                              >
                                {line}
                              </Text>
                            ))}
                          </VStack>
                        ))}
                      </VStack>
                    ) : null}
                  </VStack>
                </Card>
              ) : selectedCard.musicLink ? (
                <Button
                  variant="secondary"
                  width="100%"
                  icon={<Icon icon="externalLink" size="sm" />}
                  href={selectedCard.musicLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  label="연결된 진로송 링크 열기"
                />
              ) : null}

              {selectedCard.roadmapPdfUrl ? (
                <Button
                  variant="secondary"
                  width="100%"
                  icon={<Icon icon="externalLink" size="sm" />}
                  href={selectedCard.roadmapPdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  label="진로 로드맵 PDF 열기"
                />
              ) : null}

            </VStack>
            </LayoutContent>
            }
            footer={
            <LayoutFooter hasDivider>
              <HStack justify="end" align="center" wrap="wrap" gap={2}>
                <Button
                  variant="primary"
                  label="이미지 저장"
                  onClick={() => void downloadCardImage(selectedCard)}
                />
                <Button
                  variant="secondary"
                  label="인쇄"
                  onClick={() => window.print()}
                />
                <Button
                  variant="ghost"
                  label="닫기"
                  onClick={() => handleCloseDetail(false)}
                />
              </HStack>
            </LayoutFooter>
            }
          />
        ) : null}
      </Dialog>
    </VStack>
  );
}

export default ExploreGalleryView;
