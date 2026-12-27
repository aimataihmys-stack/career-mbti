export const MAX_MUSIC_LINK_LENGTH = 2048;

const WEB_PROTOCOLS = new Set(['http:', 'https:']);

export function normalizeMusicLink(value) {
  if (typeof value !== 'string') return null;

  const candidate = value.trim();
  if (!candidate || candidate.length > MAX_MUSIC_LINK_LENGTH) return null;

  try {
    const url = new URL(candidate);
    if (!WEB_PROTOCOLS.has(url.protocol)) return null;
    if (!url.hostname || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}
