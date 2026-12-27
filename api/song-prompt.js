import { sendOk, sendError } from "./_lib/http.js";
import {
  CODE_MESSAGES,
  sendFailure,
  guardMethodAndOrigin,
  guardRateLimit,
  guardAiSetup,
  readGuardedBody,
} from "./_lib/handler.js";
import { generateJson } from "./_lib/gemini.js";
import {
  buildVocalSongPrompt,
  generateSafeSongLyrics,
  SONG_ATTEMPT_WORST_MS,
} from "./_lib/prompts.js";
import { pickSongGenre, toSongGenreMeta } from "./_lib/song-genres.js";
import { getCardById } from "./_lib/supabase.js";
import { guardCardEdit } from "./_lib/card-auth.js";

// 가사 1회 최악 = 30s(1차) + 25s(low 폴백) = 55s(SONG_ATTEMPT_WORST_MS).
// DB 조회·응답 예비 5s를 뺀 85s를 전체 예산으로 두고, 금칙어 재시도 시점의 남은 시간이
// 55s 미만이면(elapsed > 30s) 재생성하지 않고 즉시 SONG_BLOCKED로 종료해 90s 한도를 넘지 않는다.
export const SONG_PROMPT_TOTAL_BUDGET_MS = 85000;
export { SONG_ATTEMPT_WORST_MS };

/** song-prompt 요청에서 남은 예산으로 가사 재생성 1회를 감당할 수 있는가. */
export function canRetrySongPromptLyrics(elapsedMs) {
  return elapsedMs + SONG_ATTEMPT_WORST_MS <= SONG_PROMPT_TOTAL_BUDGET_MS;
}

const MESSAGES = {
  AI_UNAVAILABLE: "진로송 가사를 만들지 못했어요. 잠시 후 다시 시도해 주세요.",
  SONG_BLOCKED: "가사에 노래로 만들기 어려운 표현이 있어요. 가사를 다시 만들어 볼까요?",
  RATE_LIMITED: CODE_MESSAGES.RATE_LIMITED,
};

/**
 * 카드 정보로 장르 선정(cardId 해시) → 가사 생성(금칙어 검사·예산 내 1회 재시도) →
 * 태그형 음악 프롬프트 조립. 오프라인 테스트에서 generate·now 등을 주입할 수 있다.
 */
export async function buildSongPromptPayload(
  { cardId, dreamJob, nickname, mbtiCode },
  {
    generate = generateJson,
    onWarn = console.warn,
    startedAt,
    now = Date.now,
    totalBudgetMs = SONG_PROMPT_TOTAL_BUDGET_MS,
  } = {}
) {
  const genre = pickSongGenre(cardId);
  const genreMeta = toSongGenreMeta(genre);

  // (A) 가사 + 곡설계 JSON + 개행 정규화 + 성향코드 제거 + 전 장르 금칙어 검사(예산 내 1회 재시도)
  const { song } = await generateSafeSongLyrics({
    dreamJob,
    nickname,
    mbtiCode,
    genre,
    generate,
    logTag: "song-prompt",
    onWarn,
    totalBudgetMs,
    retryWorstMs: SONG_ATTEMPT_WORST_MS,
    startedAt,
    now,
  });

  // (B) Gemini에 붙여넣을 태그형 음악 프롬프트 조립(가사·장르 포함).
  const prompt = buildVocalSongPrompt({
    dreamJob,
    nickname,
    mbtiCode,
    lyrics: song.lyrics,
    stylePrompt: song.stylePrompt,
    bpm: song.bpm,
    genre,
  });

  const geminiUrl = process.env.GEMINI_APP_URL || "https://gemini.google.com/app";

  return {
    title: song.title,
    lyrics: { ...song.lyrics, genre: genreMeta },
    genre: genreMeta,
    prompt,
    geminiUrl,
  };
}

export default async function handler(req, res) {
  const reqStartMs = Date.now();
  if (!guardMethodAndOrigin(req, res)) return;
  if (
    !guardRateLimit(req, res, {
      keyPrefix: "song-prompt",
      limit: 40,
      message: "잠깐만요! 진로송 가사는 조금 천천히 만들어 주세요. 잠시 후 다시 시도해 주세요.",
    })
  ) {
    return;
  }

  if (!guardAiSetup(res, { storage: true })) return;

  const body = await readGuardedBody(req, res, 64 * 1024);
  if (body === undefined) return;

  const { cardId, editToken } = body || {};
  if (typeof cardId !== "string" || !cardId) {
    return sendError(res, 400, "BAD_REQUEST", "카드 정보가 필요해요.");
  }

  try {
    const card = await getCardById(cardId);
    if (!card) {
      return sendError(res, 404, "CARD_NOT_FOUND", "카드를 찾을 수 없어요.");
    }

    if (!(await guardCardEdit(req, res, cardId, editToken))) return;

    const dreamJob = card.dream_job;
    if (!dreamJob) {
      return sendError(res, 400, "BAD_REQUEST", "꿈꾸는 직업을 알 수 없어요.");
    }
    const nickname = card.nickname;
    const mbtiCode = card.mbti_code;

    const payload = await buildSongPromptPayload(
      {
        cardId,
        dreamJob,
        nickname,
        mbtiCode,
      },
      { startedAt: reqStartMs }
    );

    return sendOk(res, payload);
  } catch (e) {
    return sendFailure(res, e, MESSAGES, "song-prompt");
  }
}
