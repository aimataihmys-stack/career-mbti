import type {
  DeployQrRequest,
  DeployQrResponse,
  DeployRoadmapRequest,
  DeployRoadmapResponse,
  MusicGenerateRequest,
  MusicResponse,
  SongPromptRequest,
  SongPromptResponse,
} from '../types/career';
import { API_TIMEOUTS, apiRequest } from './http.ts';
import { editTokenStore } from './editTokens.ts';

export async function createSongPrompt(
  payload: SongPromptRequest,
  signal?: AbortSignal,
): Promise<SongPromptResponse> {
  const editToken = payload.editToken ?? editTokenStore.getEditToken(payload.cardId);
  return apiRequest<SongPromptResponse>('/api/song-prompt', {
    method: 'POST',
    body: {
      cardId: payload.cardId,
      ...(editToken ? { editToken } : {}),
    },
    timeoutMs: API_TIMEOUTS.songPrompt,
    signal,
  });
}

export async function generateMusic(
  payload: MusicGenerateRequest,
  signal?: AbortSignal,
): Promise<MusicResponse> {
  const editToken = payload.editToken ?? editTokenStore.getEditToken(payload.cardId);
  return apiRequest<MusicResponse>('/api/music', {
    method: 'POST',
    body: {
      ...payload,
      ...(editToken ? { editToken } : {}),
    },
    timeoutMs: API_TIMEOUTS.musicGenerate,
    signal,
  });
}

export async function fetchMusic(cardId: string, signal?: AbortSignal): Promise<MusicResponse> {
  return apiRequest<MusicResponse>(`/api/music?id=${encodeURIComponent(cardId)}`, {
    method: 'GET',
    timeoutMs: API_TIMEOUTS.musicFetch,
    signal,
  });
}

export async function deployQr(
  payload: DeployQrRequest,
  signal?: AbortSignal,
): Promise<DeployQrResponse> {
  const editToken = payload.editToken ?? editTokenStore.getEditToken(payload.cardId);
  return apiRequest<DeployQrResponse>('/api/deploy-qr', {
    method: 'POST',
    body: {
      cardId: payload.cardId,
      ...(payload.musicLink ? { musicLink: payload.musicLink } : {}),
      ...(editToken ? { editToken } : {}),
    },
    timeoutMs: API_TIMEOUTS.deployQr,
    signal,
  });
}

export async function deployRoadmap(
  payload: DeployRoadmapRequest,
  signal?: AbortSignal,
): Promise<DeployRoadmapResponse> {
  const editToken = payload.editToken ?? editTokenStore.getEditToken(payload.cardId);
  return apiRequest<DeployRoadmapResponse>('/api/deploy-qr', {
    method: 'POST',
    body: {
      mode: 'roadmap',
      cardId: payload.cardId,
      roadmap: payload.roadmap,
      ...(payload.roadmapPdf ? { roadmapPdf: payload.roadmapPdf } : {}),
      ...(editToken ? { editToken } : {}),
    },
    timeoutMs: API_TIMEOUTS.deployRoadmap,
    signal,
  });
}
