import type { GalleryCardResponse, GalleryListResponse } from '../types/career';
import { API_TIMEOUTS, apiRequest } from './http.ts';
import { editTokenStore } from './editTokens.ts';

export async function fetchGallery(signal?: AbortSignal): Promise<GalleryListResponse> {
  return apiRequest<GalleryListResponse>('/api/gallery', {
    method: 'GET',
    timeoutMs: API_TIMEOUTS.gallery,
    signal,
  });
}

export async function fetchGalleryCard(
  cardId: string,
  editToken?: string,
  signal?: AbortSignal,
): Promise<GalleryCardResponse> {
  const token = editToken ?? editTokenStore.getEditToken(cardId);
  return apiRequest<GalleryCardResponse>('/api/gallery', {
    method: 'POST',
    body: {
      cardId,
      ...(token ? { editToken: token } : {}),
    },
    timeoutMs: API_TIMEOUTS.gallery,
    signal,
  });
}
