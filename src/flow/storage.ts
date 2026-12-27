import { isValidStoredResult } from '../lib/session.ts';
import type {
  CoachMessage, ExploreRoadmap, MoodboardResponse, MusicResponse, SongLyrics,
} from '../types/career';
import { EMPTY_FLOW, type FlowData } from './steps.ts';

const STORAGE_KEY = 'careerMbti.flow.v1';

/** 서버 응답과 별도로, 생성 당시의 입력과 QR 상태만 같은 카드에 묶는다. */
export interface FlowBoard extends MoodboardResponse {
  nickname?: string;
  shareToGallery?: boolean;
  qrImageUrl?: string;
  musicLink?: string;
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function strings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function validMessage(value: unknown): value is CoachMessage {
  return record(value) && (value.role === 'coach' || value.role === 'user') &&
    typeof value.text === 'string' && !!value.text.trim() &&
    (value.id === undefined || typeof value.id === 'string') &&
    (value.followups === undefined || strings(value.followups));
}

export function validRoadmap(value: unknown): value is ExploreRoadmap {
  return record(value) && typeof value.summary === 'string' &&
    typeof value.encouragement === 'string' && strings(value.certifications) &&
    (value.focusJob === undefined || typeof value.focusJob === 'string') &&
    (value.typeName === undefined || typeof value.typeName === 'string') &&
    Array.isArray(value.highSchoolRoadmap) && value.highSchoolRoadmap.every((item) =>
      record(item) && typeof item.stage === 'string' && strings(item.activities)) &&
    Array.isArray(value.recommendedMajors) && value.recommendedMajors.every((item) =>
      record(item) && typeof item.majorName === 'string' && typeof item.whyFit === 'string' &&
      strings(item.mainSubjects) && strings(item.relatedJobs));
}

function validLyrics(value: unknown): value is SongLyrics {
  return record(value) && typeof value.verse1 === 'string' && typeof value.verse2 === 'string' &&
    typeof value.verse3 === 'string' && typeof value.hook === 'string' &&
    (value.genre === undefined || (record(value.genre) &&
      typeof value.genre.id === 'string' && typeof value.genre.label === 'string'));
}

function webUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || !/^(https?:\/\/|\/(?!\/))/i.test(value)) return;
  return value;
}

function image(value: unknown): string | undefined {
  if (typeof value === 'string' && /^data:image\/(png|jpeg|webp);base64,.+/i.test(value)) return value;
  return webUrl(value);
}

function readBoard(value: unknown): FlowBoard | null {
  if (!record(value)) return null;
  const cardId = typeof value.cardId === 'string' && value.cardId.trim() || undefined;
  const imageUrl = image(value.imageUrl);
  const imageDataUrl = image(value.imageDataUrl);
  if (!imageUrl && !imageDataUrl) return null;
  return {
    cardId, imageUrl, imageDataUrl,
    remainingToday: typeof value.remainingToday === 'number' ? value.remainingToday : 0,
    stored: typeof value.stored === 'boolean' ? value.stored : undefined,
    nickname: typeof value.nickname === 'string' ? value.nickname.slice(0, 12) : undefined,
    shareToGallery: value.shareToGallery === true,
    qrImageUrl: image(value.qrImageUrl),
    musicLink: webUrl(value.musicLink),
  };
}

function readSong(value: unknown, cardId?: string): MusicResponse | null {
  if (!cardId || !record(value) || (value.cardId != null && value.cardId !== cardId)) return null;
  const audioUrl = typeof value.audioUrl === 'string' &&
    /^data:audio\/[\w.+-]+;base64,.+/i.test(value.audioUrl) ? value.audioUrl : webUrl(value.audioUrl);
  if (typeof value.title !== 'string' || !audioUrl) return null;
  return {
    cardId, title: value.title, audioUrl,
    lyrics: validLyrics(value.lyrics) ? value.lyrics : null,
    source: typeof value.source === 'string' ? value.source : undefined,
  };
}

export function loadFlow(): FlowData {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    const value: unknown = raw && JSON.parse(raw);
    if (!record(value) || !isValidStoredResult(value.result)) return EMPTY_FLOW;
    const result = value.result;
    const career = typeof value.career === 'string' ? value.career.trim() : '';
    if (!career) return { ...EMPTY_FLOW, result };
    const board = readBoard(value.board);
    return {
      result, career, board,
      messages: Array.isArray(value.messages) ? value.messages.filter(validMessage) : [],
      roadmap: validRoadmap(value.roadmap) ? value.roadmap : null,
      song: readSong(value.song, board?.cardId),
    };
  } catch {
    return EMPTY_FLOW;
  }
}

export function saveFlow({ result, career, messages, roadmap, board, song }: FlowData): void {
  // 입력 사진, 미리보기와 편집 열쇠는 저장 대상에 포함하지 않는다.
  const savedBoard = readBoard(board);
  const snapshot = {
    result, career, messages, roadmap, board: savedBoard, song: readSong(song, savedBoard?.cardId),
  };
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // 큰 인라인 포스터나 긴 대화 때문에 실패해도 이전 직업의 결과를 남기지 않는다.
    try {
      const compact = {
        result, career, board: savedBoard?.cardId ? savedBoard : null, song: snapshot.song,
      };
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
    } catch {
      try {
        window.sessionStorage.removeItem(STORAGE_KEY);
      } catch {
        // 저장소 접근 자체가 차단된 경우에는 현재 메모리에서만 진행한다.
      }
    }
  }
}
