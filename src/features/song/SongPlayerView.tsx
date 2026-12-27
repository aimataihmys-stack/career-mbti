import { useCallback, useEffect, useRef, useState, type JSX } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Divider } from '@astryxdesign/core/Divider';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack } from '@astryxdesign/core/HStack';
import { Icon } from '@astryxdesign/core/Icon';
import { List, ListItem } from '@astryxdesign/core/List';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Text } from '@astryxdesign/core/Text';
import { Token } from '@astryxdesign/core/Token';
import { VStack } from '@astryxdesign/core/VStack';
import {
  ArrowPathIcon,
  ClipboardDocumentCheckIcon,
  MusicalNoteIcon,
} from '@heroicons/react/24/outline';
import { getSongGenreLabel } from '../../data/mbti-data';
import { ApiClientError, fetchMusic } from '../../lib/api';
import type { MusicResponse, SongLyrics } from '../../types/career';

export interface SongPlayerViewProps {
  cardId: string;
  onStartQuiz: () => void;
  onGoHome: () => void;
}

function getLyricsSections(lyrics: SongLyrics | null): Array<{ label: string; text: string }> {
  if (!lyrics) return [];
  return [
    { label: '1절', text: lyrics.verse1 },
    { label: '2절', text: lyrics.verse2 },
    { label: '3절', text: lyrics.verse3 },
    { label: '후렴', text: lyrics.hook },
  ].filter((part) => Boolean(part.text && part.text.trim()));
}

export function SongPlayerView({
  cardId,
  onStartQuiz,
  onGoHome,
}: SongPlayerViewProps): JSX.Element {
  const [song, setSong] = useState<MusicResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const loadSong = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchMusic(cardId, controller.signal);
      if (controller.signal.aborted) return;
      setSong(data);
    } catch (err) {
      if (controller.signal.aborted) return;
      const msg =
        err instanceof ApiClientError
          ? err.message
          : '진로송을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.';
      setErrorMsg(msg);
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [cardId]);

  useEffect(() => {
    void loadSong();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadSong]);

  if (loading) {
    return (
      <Card padding={6} width="100%">
        <VStack align="center" gap={3} paddingBlock={4}>
          <Spinner size="lg" label="나만의 진로송을 불러오고 있어요..." />
        </VStack>
      </Card>
    );
  }

  if (errorMsg || !song) {
    return (
      <Card padding={5} width="100%">
        <VStack gap={4}>
          {errorMsg ? (
            <Banner
              status="error"
              title="진로송을 열 수 없어요"
              description={errorMsg}
            />
          ) : null}
          <EmptyState
            title="진로송 정보를 찾지 못했어요"
            description="아직 공개되지 않았거나 링크가 만료된 카드일 수 있어요."
            actions={
              <HStack gap={2} wrap="wrap">
                <Button
                  variant="secondary"
                  label="다시 불러오기"
                  icon={<Icon icon={ArrowPathIcon} size="sm" />}
                  onClick={() => void loadSong()}
                />
                <Button
                  variant="primary"
                  label="나도 직업 MBTI 검사하기"
                  icon={<Icon icon={ClipboardDocumentCheckIcon} size="sm" />}
                  onClick={onStartQuiz}
                />
              </HStack>
            }
          />
        </VStack>
      </Card>
    );
  }

  const genreLabel = getSongGenreLabel(song.lyrics);
  const lyricsSections = getLyricsSections(song.lyrics);
  const stages = Array.isArray(song.roadmap?.highSchoolRoadmap)
    ? song.roadmap.highSchoolRoadmap
    : [];

  return (
    <VStack gap={4} width="100%">
      {/* Song Header & Player Card */}
      <Card padding={5} elevation="low" width="100%">
        <VStack gap={4} width="100%">
          <VStack gap={1.5} width="100%">
            <HStack align="center" wrap="wrap" gap={2}>
              <Icon icon={MusicalNoteIcon} size="md" color="accent" />
              {song.mbtiCode ? (
                <Token label={song.mbtiCode} color="blue" size="sm" />
              ) : null}
              {genreLabel ? (
                <Token label={genreLabel} color="teal" size="sm" />
              ) : null}
            </HStack>
            <Heading level={1} textWrap="balance">
              {song.title || `${song.dreamJob || '나의 꿈'} 진로송`}
            </Heading>
            <Text color="secondary">
              {[song.nickname, song.dreamJob, song.typeName]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </VStack>

          {song.audioUrl ? (
            <VStack width="100%">
              <audio controls src={song.audioUrl} />
            </VStack>
          ) : null}

          {lyricsSections.length > 0 ? (
            <>
              <Divider variant="subtle" />
              <VStack gap={3} width="100%">
                <Heading level={2}>가사</Heading>
                {lyricsSections.map((part) => (
                  <VStack key={part.label} gap={0.5} width="100%">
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
            </>
          ) : null}
        </VStack>
      </Card>

      {/* Optional Attached Roadmap Summary */}
      {song.roadmap ? (
        <Card padding={4} width="100%">
          <VStack gap={3} width="100%">
            <Heading level={2}>연결된 진로 로드맵</Heading>
            {song.roadmap.summary ? (
              <Text type="body" color="secondary" textWrap="pretty">
                {song.roadmap.summary}
              </Text>
            ) : null}
            {stages.length > 0 ? (
              <List hasDividers density="compact">
                {stages.map((stage) => (
                  <ListItem
                    key={stage.stage}
                    itemKey={stage.stage}
                    startContent={<Token label={stage.stage} size="sm" color="blue" />}
                    label={
                      <Text type="body" textWrap="pretty">
                        {(stage.activities ?? []).join(' · ')}
                      </Text>
                    }
                  />
                ))}
              </List>
            ) : null}
            {song.roadmapPdfUrl ? (
              <Button
                variant="secondary"
                width="100%"
                icon={<Icon icon="externalLink" size="sm" />}
                href={song.roadmapPdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                label="진로 로드맵 PDF 열기"
              />
            ) : null}
          </VStack>
        </Card>
      ) : null}

      <HStack gap={2} wrap="wrap" width="100%">
        <Button
          variant="primary"
          width="100%"
          label="나도 10문항 직업 MBTI 검사하기"
          icon={<Icon icon={ClipboardDocumentCheckIcon} size="sm" />}
          onClick={onStartQuiz}
        />
        <Button
          variant="secondary"
          width="100%"
          label="처음으로 돌아가기"
          onClick={onGoHome}
        />
      </HStack>
    </VStack>
  );
}
