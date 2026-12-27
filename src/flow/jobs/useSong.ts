import { deployQr, generateMusic } from '../../lib/songs';
import type { FlowBoard } from '../storage';
import { useJobs } from './context';
import type { CardMedia } from './useCardMedia';
import type { MusicResponse } from '../../types/career';
import { useFlow } from '../FlowContext';

export interface SongJob {
  song: MusicResponse | null;
  isGenerating: boolean;
  error: string | null;
  generate: () => Promise<void>;
  qrImageUrl: string | null;
  musicLink: string | null;
  isAttachingQr: boolean;
  attachQr: (musicLink?: string) => Promise<void>;
  isRestoring: boolean;
  refresh: () => Promise<void>;
}

export function useSong(): SongJob {
  return useJobs().song;
}

export function useSongJob(media: CardMedia): SongJob {
  const { data: { song, career, result }, update } = useFlow();
  const { board } = media;
  const cardId = board?.cardId;

  async function generate() {
    if (!cardId || !result || song) return;
    await media.run('song', (signal) => generateMusic({
      cardId, dreamJob: career, nickname: board.nickname, mbtiCode: result.finalCode,
    }, signal), (response) => {
      if (!response.audioUrl || (response.cardId && response.cardId !== cardId)) {
        throw new Error('이 포스터의 진로송을 찾지 못했어요. 다시 시도해 주세요.');
      }
      update({ song: { ...response, cardId } });
    }, '진로송을 만들지 못했어요. 다시 시도해 주세요.');
  }

  async function attachQr(link?: string) {
    const musicLink = link?.trim();
    if (!cardId || (!song && !musicLink)) return;
    await media.run('qr', (signal) => deployQr({ cardId, musicLink }, signal), (response) => {
      if (response.cardId !== cardId || !response.qrImageUrl) {
        throw new Error('이 포스터의 QR을 찾지 못했어요. 다시 시도해 주세요.');
      }
      const next: FlowBoard = {
        ...board, qrImageUrl: response.qrImageUrl, musicLink: response.musicLink,
      };
      update({ board: next });
    }, '포스터에 QR을 넣지 못했어요. 다시 시도해 주세요.');
  }

  return {
    song, isGenerating: media.pending === 'song', generate,
    error: board && !cardId ? '저장소에 연결되지 않아 이 포스터로 진로송을 만들 수 없어요.'
      : media.action === 'board' ? null : media.error,
    qrImageUrl: board?.qrImageUrl ?? null, musicLink: board?.musicLink ?? null,
    isAttachingQr: media.pending === 'qr', attachQr,
    isRestoring: media.pending === 'restore', refresh: media.refresh,
  };
}
