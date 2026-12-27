import type { MbtiResult } from '../types/career';
import { FIELD_KEYS, TRAIT_AXES, TRAIT_KEYS } from '../data/mbti-data.ts';

function getBrowserSessionStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage ?? null;
  } catch {
    return null;
  }
}

const SESSION_RESULT_KEY = 'careerMbti.v2.result';
const SESSION_INTEREST_JOBS_KEY = 'careerMbti.v2.interestJobs';

const VALID_FIELD_KEYS = new Set<string>(FIELD_KEYS);
const VALID_TRAIT_KEYS = new Set<string>(TRAIT_KEYS);

export function isValidStoredResult(value: unknown): value is MbtiResult {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const r = value as Partial<MbtiResult>;
  return (
    typeof r.finalCode === 'string' &&
    r.finalCode.length === 6 &&
    typeof r.primaryField === 'string' &&
    VALID_FIELD_KEYS.has(r.primaryField) &&
    typeof r.secondaryField === 'string' &&
    VALID_FIELD_KEYS.has(r.secondaryField) &&
    typeof r.primaryTrait === 'string' &&
    VALID_TRAIT_KEYS.has(r.primaryTrait) &&
    typeof r.secondaryTrait === 'string' &&
    VALID_TRAIT_KEYS.has(r.secondaryTrait) &&
    typeof r.tertiaryTrait === 'string' &&
    VALID_TRAIT_KEYS.has(r.tertiaryTrait) &&
    typeof r.fieldTitle1 === 'string' &&
    typeof r.fieldTitle2 === 'string' &&
    typeof r.fieldEmoji1 === 'string' &&
    typeof r.fieldDesc1 === 'string' &&
    Array.isArray(r.letters) &&
    r.letters.length === 6 &&
    r.letters.every((letter, i) => TRAIT_AXES[i].includes(letter)) &&
    r.letters.join('') === r.finalCode &&
    Array.isArray(r.matchTraits) &&
    r.matchTraits.length === 2 &&
    r.matchTraits.every((trait) => typeof trait === 'string' && VALID_TRAIT_KEYS.has(trait)) &&
    !!r.scores && typeof r.scores === 'object' && !Array.isArray(r.scores) &&
    [...FIELD_KEYS, ...TRAIT_KEYS].every((key) => Number.isFinite(r.scores?.[key]))
  );
}

export const sessionStore = {
  saveResult(result: MbtiResult): void {
    try {
      getBrowserSessionStorage()?.setItem(SESSION_RESULT_KEY, JSON.stringify(result));
    } catch {
      // Ignore storage restriction errors.
    }
  },

  loadResult(): MbtiResult | null {
    try {
      const storage = getBrowserSessionStorage();
      if (!storage) return null;
      const raw = storage.getItem(SESSION_RESULT_KEY);
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      return isValidStoredResult(parsed) ? parsed : null;
    } catch {
      return null;
    }
  },

  clearResult(): void {
    try {
      getBrowserSessionStorage()?.removeItem(SESSION_RESULT_KEY);
    } catch {
      // Ignore storage restriction errors.
    }
  },

  saveInterestJobs(jobs: readonly string[]): void {
    try {
      const storage = getBrowserSessionStorage();
      if (!storage) return;
      const unique = Array.from(
        new Set(
          jobs
            .map((j) => String(j || '').trim())
            .filter(Boolean),
        ),
      ).slice(0, 16);
      storage.setItem(SESSION_INTEREST_JOBS_KEY, JSON.stringify(unique));
    } catch {
      // Ignore storage restriction errors.
    }
  },

  loadInterestJobs(): string[] {
    try {
      const storage = getBrowserSessionStorage();
      if (!storage) return [];
      const raw = storage.getItem(SESSION_INTEREST_JOBS_KEY);
      if (!raw) return [];
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return Array.from(
        new Set(
          parsed
            .filter((item): item is string => typeof item === 'string')
            .map((item) => item.trim())
            .filter(Boolean),
        ),
      ).slice(0, 16);
    } catch {
      return [];
    }
  },
};
