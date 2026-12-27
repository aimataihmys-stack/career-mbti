const EDIT_TOKENS_KEY = 'careerMbti.editTokens';
const ADMIN_TOKEN_KEY = 'careerMbti.adminToken';
const MAX_EDIT_TOKENS = 50;
const ADMIN_TTL_MS = 2 * 60 * 60 * 1000;

let sessionTokenFallback: Record<string, string> | null = null;

function getBrowserLocalStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

function readTokenMap(): Record<string, string> {
  const map: Record<string, string> = Object.create(null);
  if (sessionTokenFallback) return Object.assign(map, sessionTokenFallback);
  try {
    const raw = getBrowserLocalStorage()?.getItem(EDIT_TOKENS_KEY);
    if (!raw) return map;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return map;
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v.trim()) {
        map[k] = v.trim();
      }
    }
  } catch {
    // 다음 저장에서 손상된 항목을 교체한다.
  }
  return map;
}

function writeTokenMap(map: Record<string, string>): void {
  try {
    const storage = getBrowserLocalStorage();
    if (!storage) {
      sessionTokenFallback = { ...map };
      return;
    }
    storage.setItem(EDIT_TOKENS_KEY, JSON.stringify(map));
    sessionTokenFallback = null;
  } catch {
    sessionTokenFallback = { ...map };
  }
}

function safeDecode(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

function clearAdminToken(): void {
  try {
    getBrowserLocalStorage()?.removeItem(ADMIN_TOKEN_KEY);
  } catch {
    // Ignore storage restriction errors in private browsing mode.
  }
}

function getAdminToken(): string {
  let raw: string | null = null;
  try {
    const storage = getBrowserLocalStorage();
    if (!storage) return '';
    raw = storage.getItem(ADMIN_TOKEN_KEY);
  } catch {
    return '';
  }
  if (!raw) return '';
  try {
    const entry = JSON.parse(raw) as { token?: unknown; expiresAt?: unknown } | null;
    const valid =
      entry !== null &&
      typeof entry === 'object' &&
      typeof entry.token === 'string' &&
      entry.token.length > 0 &&
      typeof entry.expiresAt === 'number' &&
      Number.isFinite(entry.expiresAt);
    if (!valid || Date.now() > (entry.expiresAt as number)) {
      clearAdminToken();
      return '';
    }
    return entry.token as string;
  } catch {
    clearAdminToken();
    return '';
  }
}

export type ParsedEditKey =
  | { kind: 'card'; cardId: string; token: string }
  | { kind: 'admin'; token: string };

export function parseEditKey(fragment: string): ParsedEditKey | null {
  const raw = String(fragment || '').replace(/^#/, '');
  if (!raw) return null;
  const adminMatch = /^admin=(.+)$/.exec(raw);
  if (adminMatch) {
    const token = safeDecode(adminMatch[1]);
    return token?.trim() ? { kind: 'admin', token } : null;
  }
  const cardMatch = /^k=([^.]+)\.(.+)$/.exec(raw);
  if (!cardMatch) return null;
  const cardId = safeDecode(cardMatch[1]);
  const token = safeDecode(cardMatch[2]);
  if (!cardId?.trim() || !token?.trim()) return null;
  return { kind: 'card', cardId, token };
}

export const editTokenStore = {
  saveEditToken(cardId: string, token: string): void {
    if (!cardId || typeof token !== 'string' || !token.trim()) return;
    const map = readTokenMap();
    delete map[cardId];
    map[cardId] = token.trim();
    const keys = Object.keys(map);
    if (keys.length > MAX_EDIT_TOKENS) {
      for (const oldKey of keys.slice(0, keys.length - MAX_EDIT_TOKENS)) {
        delete map[oldKey];
      }
    }
    writeTokenMap(map);
  },

  getEditToken(cardId: string): string {
    if (!cardId) return '';
    return getAdminToken() || readTokenMap()[cardId] || '';
  },

  hasEditToken(cardId: string): boolean {
    return Boolean(this.getEditToken(cardId));
  },

  forgetEditToken(cardId: string): void {
    if (!cardId) return;
    const map = readTokenMap();
    if (!(cardId in map)) return;
    delete map[cardId];
    writeTokenMap(map);
  },

  clearAdminToken,

  importEditKey(fragment: string): 'card' | 'admin' | null {
    const parsed = parseEditKey(fragment);
    if (!parsed) return null;
    if (parsed.kind === 'admin') {
      try {
        getBrowserLocalStorage()?.setItem(
          ADMIN_TOKEN_KEY,
          JSON.stringify({ token: parsed.token, expiresAt: Date.now() + ADMIN_TTL_MS }),
        );
      } catch {
        // Ignore storage restriction errors.
      }
      return 'admin';
    }
    this.saveEditToken(parsed.cardId, parsed.token);
    return 'card';
  },

  canEditCard(cardId: string, cardEditEnforced = true): boolean {
    if (cardEditEnforced === false) return true;
    return this.hasEditToken(cardId);
  },
};
