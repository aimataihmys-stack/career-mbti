import { useLayoutEffect, useState } from 'react';
import { createMoodboard, regeneratePhoto } from '../../lib/boards';
import type { FlowBoard } from '../storage';
import { usePhotos } from './usePhotos';
import { useJobs } from './context';
import type { CardMedia } from './useCardMedia';
import type { MoodboardResponse, PhotoPayload } from '../../types/career';
import { useFlow, useJobSignals } from '../FlowContext';

export interface BoardJob {
  photos: PhotoPayload[];
  addPhotos: (files: File | readonly File[] | FileList | null) => Promise<void>;
  removePhoto: (index: number) => void;
  isCompressing: boolean;
  nickname: string;
  setNickname: (name: string) => void;
  /** 공개 여부는 서버에 새 카드를 만들 때만 적용된다. */
  isPublic: boolean;
  setPublic: (value: boolean) => void;
  isGenerating: boolean;
  error: string | null;
  generate: () => Promise<void>;
  /** addPhotos로 새 사진을 넣은 뒤 호출. 같은 카드의 노래는 유지한다. */
  regenerate: () => Promise<void>;
  board: MoodboardResponse | null;
  isRestoring: boolean;
  refresh: () => Promise<void>;
}

export function useBoard(): BoardJob {
  return useJobs().board;
}

export function useBoardJob(media: CardMedia, galleryEnabled: boolean): BoardJob {
  const { data: { result, career }, update } = useFlow();
  const { career: selection } = useJobSignals();
  const input = usePhotos(selection);
  const { board } = media;
  const [nickname, setNickname] = useState(board?.nickname ?? '');
  const [isPublic, setPublic] = useState(board?.shareToGallery ?? false);
  const isGenerating = media.pending === 'board';

  useLayoutEffect(() => {
    setNickname(board?.nickname ?? '');
    setPublic(board?.shareToGallery ?? false);
  }, [selection, board?.nickname, board?.shareToGallery]);

  async function submit(replace: boolean) {
    if (!result || !career.trim() || input.isCompressing || media.pending) return;
    if (!input.photos.length) {
      input.setError('사진을 한 장 이상 넣어 주세요.');
      return;
    }
    input.setError(null);
    const photos = input.photos.map(({ mimeType, base64 }) => ({ mimeType, base64 }));
    const name = nickname.trim().slice(0, 12) || '나의 꿈';
    const shareToGallery = galleryEnabled && isPublic;
    await media.run('board', async (signal): Promise<FlowBoard> => {
      if (replace && board?.cardId) {
        const { imageUrl } = await regeneratePhoto({ cardId: board.cardId, photos }, signal);
        return { ...board, imageUrl, qrImageUrl: undefined, musicLink: undefined };
      }
      const response = await createMoodboard({
        nickname: name, mbtiCode: result.finalCode, dreamJob: career.trim().slice(0, 24),
        shareToGallery, photos,
      }, signal);
      return { ...response, nickname: name, shareToGallery: !!response.cardId && shareToGallery };
    }, (next) => {
      if (!next.imageUrl && !next.imageDataUrl) throw new Error('포스터가 비어 있어요. 다시 시도해 주세요.');
      input.clearPhotos();
      update({ board: next });
    }, '꿈보드 포스터를 만들지 못했어요. 다시 시도해 주세요.');
  }

  return {
    photos: input.photos,
    addPhotos: (files) => isGenerating ? Promise.resolve() : input.addPhotos(files),
    removePhoto: (index) => { if (!isGenerating) input.removePhoto(index); },
    isCompressing: input.isCompressing,
    nickname, setNickname: (value) => setNickname(value.slice(0, 12)),
    isPublic, setPublic, isGenerating,
    error: input.error ?? (media.action === 'board' || media.action === 'restore' ? media.error : null),
    generate: () => submit(false), regenerate: () => submit(true), board,
    isRestoring: media.pending === 'restore', refresh: media.refresh,
  };
}
