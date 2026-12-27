import { useEffect, useRef, useState } from 'react';
import { editTokenStore } from '../../lib/editTokens';
import { fetchGallery, fetchGalleryCard } from '../../lib/gallery';
import type { GalleryCard } from '../../types/career';
import { useFlow, useJobSignals } from '../FlowContext';
import type { FlowBoard } from '../storage';
import { useRequest } from './useRequest';

type Action = 'restore' | 'board' | 'song' | 'qr';

async function readCard(cardId: string, isPublic: boolean, signal: AbortSignal): Promise<GalleryCard> {
  const card = editTokenStore.hasEditToken(cardId)
    ? (await fetchGalleryCard(cardId, undefined, signal)).card
    : isPublic ? (await fetchGallery(signal)).cards.find((item) => item.id === cardId) : undefined;
  if (card?.id !== cardId || !card.imageUrl) {
    throw new Error('저장한 포스터를 찾지 못했어요. 이 카드의 편집 열쇠를 확인해 주세요.');
  }
  return card;
}

/** 같은 카드의 QR 합성, 사진 교체, 노래 생성 및 주소 갱신이 서로 덮어쓰지 않게 한다. */
export function useCardMedia() {
  const { data, update } = useFlow();
  const board: FlowBoard | null = data.board;
  const { card } = useJobSignals();
  const request = useRequest(card);
  const [action, setAction] = useState<Action | null>(null);

  function run<T>(
    kind: Action,
    work: (signal: AbortSignal) => Promise<T>,
    accept: (value: T) => void,
    fallback: string,
  ) {
    return request.run((signal) => {
      setAction(kind);
      return work(signal);
    }, accept, fallback);
  }

  async function refresh() {
    const cardId = board?.cardId;
    if (!board || !cardId) return;
    await run('restore', (signal) => readCard(cardId, !!board.shareToGallery, signal), (fresh) => {
      const restored: FlowBoard = {
        ...board,
        imageUrl: fresh.imageUrl,
        nickname: fresh.nickname ?? board.nickname,
        shareToGallery: fresh.shareToGallery ?? board.shareToGallery,
        qrImageUrl: fresh.qrImageUrl ?? undefined,
        musicLink: fresh.musicLink ?? (fresh.qrDeployed ? board.musicLink : undefined),
      };
      const song = fresh.audioUrl ? {
        cardId,
        audioUrl: fresh.audioUrl,
        title: fresh.songTitle || data.song?.title || '나의 진로송',
        lyrics: fresh.lyrics ?? data.song?.lyrics ?? null,
        source: 'stored',
      } : data.song;
      update({ board: restored, song });
      if (data.song && !fresh.audioUrl) {
        throw new Error('진로송 주소를 가져오지 못했어요. 다시 불러와 주세요.');
      }
    }, '포스터와 진로송을 불러오지 못했어요. 다시 시도해 주세요.');
  }

  // 새로고침으로 복원된 카드만 조회한다. 생성 요청은 절대 자동으로 반복하지 않는다.
  const initial = useRef({ board, refresh });
  useEffect(() => {
    const { board: saved, refresh: restore } = initial.current;
    if (!saved?.cardId || (!saved.shareToGallery && !editTokenStore.hasEditToken(saved.cardId))) return;
    let cancelled = false;
    queueMicrotask(() => { if (!cancelled) void restore(); });
    return () => { cancelled = true; };
  }, []);

  return {
    board, run, refresh,
    pending: request.isLoading ? action : null,
    error: request.error,
    action,
  };
}

export type CardMedia = ReturnType<typeof useCardMedia>;
