import type {
  MoodboardRequest,
  MoodboardResponse,
  PhotocardRequest,
  PhotocardResponse,
  RegeneratePhotoRequest,
  RegeneratePhotoResponse,
} from '../types/career';
import { API_TIMEOUTS, apiRequest } from './http.ts';
import { editTokenStore } from './editTokens.ts';

export async function createMoodboard(
  payload: MoodboardRequest,
  signal?: AbortSignal,
): Promise<MoodboardResponse> {
  const data = await apiRequest<MoodboardResponse>('/api/moodboard', {
    method: 'POST',
    body: payload,
    timeoutMs: API_TIMEOUTS.moodboard,
    signal,
  });
  if (data.cardId && data.editToken) {
    editTokenStore.saveEditToken(data.cardId, data.editToken);
  }
  return data;
}

export async function createPhotocard(
  payload: PhotocardRequest,
  signal?: AbortSignal,
): Promise<PhotocardResponse> {
  return apiRequest<PhotocardResponse>('/api/moodboard?kind=photocard', {
    method: 'POST',
    body: { kind: 'photocard', ...payload },
    timeoutMs: API_TIMEOUTS.photocard,
    signal,
  });
}

export async function regeneratePhoto(
  payload: RegeneratePhotoRequest,
  signal?: AbortSignal,
): Promise<RegeneratePhotoResponse> {
  const editToken = payload.editToken ?? editTokenStore.getEditToken(payload.cardId);
  return apiRequest<RegeneratePhotoResponse>('/api/regenerate-photo', {
    method: 'POST',
    body: {
      cardId: payload.cardId,
      photos: payload.photos,
      ...(editToken ? { editToken } : {}),
    },
    timeoutMs: API_TIMEOUTS.regeneratePhoto,
    signal,
  });
}
