import type { AppConfig } from '../types/career';
import { API_TIMEOUTS, apiRequest } from './http.ts';

export const DEFAULT_APP_CONFIG: AppConfig = {
  imageEnabled: true,
  galleryEnabled: false,
  musicEnabled: false,
  vocalSongEnabled: false,
  cardEditEnforced: true,
  galleryRetentionDays: 7,
};

export async function fetchConfig(signal?: AbortSignal): Promise<AppConfig> {
  try {
    const data = await apiRequest<Partial<AppConfig>>('/api/config', {
      method: 'GET',
      timeoutMs: API_TIMEOUTS.config,
      signal,
    });
    const retentionRaw = Number(data?.galleryRetentionDays);
    const galleryRetentionDays =
      data?.galleryRetentionDays != null && Number.isFinite(retentionRaw)
        ? Math.max(0, Math.floor(retentionRaw))
        : DEFAULT_APP_CONFIG.galleryRetentionDays;

    return {
      release: data?.release,
      models: data?.models,
      imageEnabled: data?.imageEnabled !== undefined ? Boolean(data.imageEnabled) : DEFAULT_APP_CONFIG.imageEnabled,
      galleryEnabled: data?.galleryEnabled !== undefined ? Boolean(data.galleryEnabled) : DEFAULT_APP_CONFIG.galleryEnabled,
      musicEnabled: data?.musicEnabled !== undefined ? Boolean(data.musicEnabled) : DEFAULT_APP_CONFIG.musicEnabled,
      vocalSongEnabled:
        data?.vocalSongEnabled !== undefined ? Boolean(data.vocalSongEnabled) : DEFAULT_APP_CONFIG.vocalSongEnabled,
      cardEditEnforced:
        data?.cardEditEnforced !== undefined ? Boolean(data.cardEditEnforced) : DEFAULT_APP_CONFIG.cardEditEnforced,
      galleryRetentionDays,
    };
  } catch {
    return { ...DEFAULT_APP_CONFIG };
  }
}
