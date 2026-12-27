import { sendOk, sendError, getQuery, requireMethod, checkOrigin } from "./_lib/http.js";
import { checkRateLimit, clientIp } from "./_lib/ratelimit.js";
import {
  CODE_MESSAGES,
  sendFailure,
  guardRateLimit,
  guardAiSetup,
  guardSharedQuota,
  SHARED_BURST_CAPS,
  readGuardedBody,
  vocalSongConfigured,
} from "./_lib/handler.js";
import { generateJson } from "./_lib/gemini.js";
import {
  generateSafeSongLyrics,
  normalizeLyriaScale,
} from "./_lib/prompts.js";
import { pickSongGenre, toSongGenreMeta } from "./_lib/song-genres.js";
import {
  generateVocalSong,
  generateCityPopWav,
  isRetryableVocalError,
  LYRIA3_ATTEMPT_TIMEOUT_MS,
} from "./_lib/lyria.js";
import { synthCityPopWav } from "./_lib/synthfallback.js";
import {
  getCardById,
  uploadSong,
  updateCardSong,
  removeSong,
  signSongUrl,
  signRoadmapPdfUrl,
  ensureOpenClass,
} from "./_lib/supabase.js";
import { guardCardEdit } from "./_lib/card-auth.js";

const MESSAGES = {
  AI_UNAVAILABLE: "진로송을 만들지 못했어요. 잠시 후 다시 시도해 주세요.",
  // 가사가 거절된 경우 — 다시 눌러도 같은 결과라 '재시도'가 아니라 '가사 다시 만들기'로 안내한다.
  SONG_BLOCKED: "가사에 노래로 만들기 어려운 표현이 있어요. 가사를 다시 만들어 볼까요?",
  MUSIC_DISABLED: "진로송 기능은 준비 중이에요.",
  // 생성 도중 카드 행이 사라진 경우(claim 실패 + 저장본 없음) — 위 404 분기와 같은 문구를 쓴다.
  CARD_NOT_FOUND: "카드를 찾을 수 없어요.",
  RATE_LIMITED: CODE_MESSAGES.RATE_LIMITED,
};

function instrumentalFallbackAllowed() {
  return String(process.env.MUSIC_ALLOW_INSTRUMENTAL_FALLBACK || "").trim().toLowerCase() === "true";
}

export const VOCAL_TOTAL_BUDGET_MS = 250000;
export const VOCAL_UPLOAD_RESERVE_MS = 15000;
const MIN_VOCAL_SECS = 120;

// 같은 인스턴스에서 진행 중인 생성 요청: cardId → Promise(응답 payload).
// 서버리스 인스턴스 로컬이라 완전한 잠금이 아니다(정확성 보장은 updateCardSong의 원자적 claim).
const inFlightSongs = new Map();

/** 남은 예산으로 100초짜리 시도를 한 번 더 감당할 수 있는가. */
export function canRetryVocal(elapsedMs) {
  return elapsedMs + LYRIA3_ATTEMPT_TIMEOUT_MS + VOCAL_UPLOAD_RESERVE_MS <= VOCAL_TOTAL_BUDGET_MS;
}

function vocalFailureToResponse(err) {
  const code = (err && err.code) || "VOCAL_TRANSIENT";
  if (code === "VOCAL_BLOCKED") {
    return { status: 502, code: "SONG_BLOCKED", message: MESSAGES.SONG_BLOCKED };
  }
  if (code === "VOCAL_UNCONFIGURED" || code === "VOCAL_UNSUPPORTED" || code === "VOCAL_FORBIDDEN") {
    return { status: 503, code: "MUSIC_DISABLED", message: MESSAGES.MUSIC_DISABLED };
  }
  return {
    status: 502,
    code: "AI_UNAVAILABLE",
    message: MESSAGES.AI_UNAVAILABLE,
    ...(err && err.retryAfter ? { retryAfter: err.retryAfter } : {}),
  };
}

export default async function handler(req, res) {
  if (!checkOrigin(req, res)) return;

  const method = String(req.method || "").toUpperCase();
  if (method === "GET") return handleGet(req, res);
  if (method === "POST") return handlePost(req, res);

  // 그 외 메서드는 405.
  return requireMethod(req, res, "POST");
}

async function handleGet(req, res) {
  if (checkRateLimit(`music-get:${clientIp(req)}`, { limit: 120, windowMs: 60_000 }) === false) {
    return sendError(res, 429, "QUOTA_EXCEEDED", "요청이 너무 많아요. 잠시 후 다시 시도해 주세요.");
  }

  const { id } = getQuery(req);
  if (!id) {
    return sendError(res, 400, "BAD_REQUEST", "카드 정보가 필요해요.");
  }

  try {
    const card = await getCardById(id);
    if (!card || !card.audio_path) {
      return sendError(res, 404, "SONG_NOT_FOUND", "아직 만들어진 진로송이 없어요.");
    }

    if (!card.qr_deployed && !card.share_to_gallery && !card.music_link) {
      return sendError(res, 404, "SONG_NOT_FOUND", "아직 만들어진 진로송이 없어요.");
    }

    const audioUrl = await signSongUrl(card.audio_path);
    const roadmap = card.roadmap && typeof card.roadmap === "object" ? card.roadmap : null;
    let roadmapPdfUrl = null;
    if (card.roadmap_pdf_path) {
      try {
        roadmapPdfUrl = await signRoadmapPdfUrl(card.roadmap_pdf_path);
      } catch {
        console.warn("[music:get] roadmap pdf sign failed");
      }
    }
    return sendOk(res, {
      title: card.song_title,
      lyrics: card.lyrics,
      audioUrl,
      dreamJob: card.dream_job,
      nickname: card.nickname,
      mbtiCode: card.mbti_code,
      // 유형명(예 '스마트한 디지털 설계자')은 DB에 없고 로드맵 봉투에만 있다 — 평탄화해 헤더 표시용으로 준다.
      typeName: (roadmap && typeof roadmap.typeName === "string" && roadmap.typeName) || null,
      roadmap,
      roadmapPdfUrl,
      roadmapPdfAt: card.roadmap_pdf_at || null,
    });
  } catch (e) {
    return sendFailure(res, e, MESSAGES, "music:get");
  }
}

async function handlePost(req, res) {
  if (
    !guardRateLimit(req, res, {
      keyPrefix: "music",
      limit: 30,
      message: "잠깐만요! 진로송은 조금 천천히 만들어 주세요. 잠시 후 다시 시도해 주세요.",
    })
  ) {
    return;
  }

  if (!guardAiSetup(res, { storage: true })) return;

  const body = await readGuardedBody(req, res, 1 * 1024 * 1024);
  if (body === undefined) return;

  const { cardId, dreamJob, mbtiCode, nickname, editToken } = body || {};
  if (typeof cardId !== "string" || !cardId) {
    return sendError(res, 400, "BAD_REQUEST", "카드 정보가 필요해요.");
  }

  try {
    // 카드 조회 — 존재하지 않는 cardId면 곡을 만들어도 어느 카드에도 연결되지 않아
    // 고아 업로드 + 멱등성 손실(반복 생성으로 쿼터 소모)이 되므로 먼저 막는다.
    const card = await getCardById(cardId);
    if (!card) {
      return sendError(res, 404, "CARD_NOT_FOUND", "카드를 찾을 수 없어요.");
    }

    if (!(await guardCardEdit(req, res, cardId, editToken))) return;

    // 멱등: 이미 audio_path가 있으면 재생성 없이 기존 곡을 그대로 반환.
    if (card.audio_path) {
      const audioUrl = await signSongUrl(card.audio_path);
      return sendOk(res, {
        cardId,
        title: card.song_title,
        lyrics: card.lyrics,
        audioUrl,
        source: "stored", // 이미 저장된 곡(생성 경로는 최초 생성 시점의 것)
      });
    }

    if (!vocalSongConfigured() && !instrumentalFallbackAllowed()) {
      console.warn("[music] vocal path not configured (GOOGLE_VERTEX_PROJECT/SA_KEY) — refusing before paid lyrics");
      return sendError(res, 503, "MUSIC_DISABLED", "가창에는 서버의 GOOGLE_VERTEX_PROJECT와 GOOGLE_VERTEX_SA_KEY 설정이 필요해요.");
    }

    // 생성 재료: 카드 값 우선, 없으면 body 값 사용(카드가 없거나 필드가 비었을 때).
    const jobForSong = (card && card.dream_job) || dreamJob;
    const nickForSong = (card && card.nickname) || nickname;
    const codeForSong = (card && card.mbti_code) || mbtiCode;
    if (!jobForSong) {
      return sendError(res, 400, "BAD_REQUEST", "꿈꾸는 직업을 알 수 없어요.");
    }

    if (!inFlightSongs.has(cardId)) {
      if (
        !(await guardSharedQuota(req, res, {
          keyPrefix: "music",
          limit: SHARED_BURST_CAPS.music,
          windowMs: 60_000,
          dailyBucket: "music",
          message: "잠깐만요! 진로송은 조금 천천히 만들어 주세요. 잠시 후 다시 시도해 주세요.",
        }))
      ) {
        return;
      }
    }

    let job = inFlightSongs.get(cardId);
    if (!job) {
      job = createSong({ cardId, card, jobForSong, nickForSong, codeForSong });
      inFlightSongs.set(cardId, job);
      // 성공/실패 어느 쪽이든 해제. `.then(noop, noop)`으로 거부를 먼저 흡수해
      // unhandledRejection을 만들지 않는다(실패는 아래 await가 다시 받는다).
      job.then(
        () => {},
        () => {},
      ).then(() => {
        if (inFlightSongs.get(cardId) === job) inFlightSongs.delete(cardId);
      });
    }
    return sendOk(res, await job);
  } catch (e) {
    return sendFailure(res, e, MESSAGES, "music");
  }
}

export async function createSong(
  { cardId, card, jobForSong, nickForSong, codeForSong },
  deps = {}
) {
  const {
    generateJson: generateJsonFn = generateJson,
    generateVocalSong: generateVocalSongFn = generateVocalSong,
    generateCityPopWav: generateCityPopWavFn = generateCityPopWav,
    synthCityPopWav: synthCityPopWavFn = synthCityPopWav,
    uploadSong: uploadSongFn = uploadSong,
    updateCardSong: updateCardSongFn = updateCardSong,
    removeSong: removeSongFn = removeSong,
    signSongUrl: signSongUrlFn = signSongUrl,
    getCardById: getCardByIdFn = getCardById,
    ensureOpenClass: ensureOpenClassFn = ensureOpenClass,
    now = Date.now,
    onWarn = console.warn,
  } = deps;

  // 벽시계 기준점 — (B)의 재시도 게이트가 이 값으로 남은 예산을 잰다.
  const t0 = now();

  // cardId 해시로 장르 6종 중 1종 결정 (같은 카드 재시도·song-prompt와 동일 장르 보장).
  const genre = pickSongGenre(cardId);
  const genreMeta = toSongGenreMeta(genre);

  // (A) 가사 + 곡설계 JSON + 개행 정규화 + 성향코드 제거 + 전 장르 금칙어 검사(1회 재시도).
  //     금칙어가 2회 연속 걸리면 SONG_BLOCKED throw → Lyria 호출 전에 차단된다.
  const { song } = await generateSafeSongLyrics({
    dreamJob: jobForSong,
    nickname: nickForSong,
    mbtiCode: codeForSong,
    genre,
    generate: generateJsonFn,
    logTag: "music",
    onWarn,
  });
  song.scale = normalizeLyriaScale(song.scale, { onWarn });

  let wav;
  let source;
  let vocalFailure = null;
  let vocalAttempts = 0;
  const attemptVocal = async () => {
    vocalAttempts += 1;
    return generateVocalSongFn({
      lyrics: song.lyrics,
      stylePrompt: song.stylePrompt,
      bpm: song.bpm,
      genre,
      dreamJob: jobForSong,
      nickname: nickForSong,
      mbtiCode: codeForSong,
    });
  };
  try {
    wav = await attemptVocal();
    source = "lyria3-vocal";
  } catch (firstErr) {
    const elapsed = now() - t0;
    // 재시도는 '재시도할 가치가 있는 실패'(쿼터·타임아웃·5xx·네트워크)이면서 남은 예산이
    // 한 번 더를 감당할 때만. 가사 문제(BLOCKED)·설정 문제는 다시 눌러도 같은 결과다.
    const retryable = isRetryableVocalError(firstErr) && canRetryVocal(elapsed);
    onWarn(
      `[music] lyria3 vocal failed class=${firstErr && firstErr.code} elapsed=${elapsed}ms retry=${retryable}`
    );
    if (retryable) {
      try {
        wav = await attemptVocal();
        source = "lyria3-vocal";
      } catch (secondErr) {
        vocalFailure = secondErr;
      }
    } else {
      vocalFailure = firstErr;
    }
  }

  if (vocalFailure) {
    if (instrumentalFallbackAllowed()) {
      // 롤백 경로에서만: 반주(lyria-002) → 절차적 합성. source가 정직하게 달라진다.
      try {
        wav = await generateCityPopWavFn({
          stylePrompt: song.stylePrompt,
          moodPrompts: song.moodPrompts,
          bpm: song.bpm,
          scale: song.scale,
          brightness: song.brightness,
          density: song.density,
        });
        source = "lyria002";
      } catch {
        onWarn(`[music] lyria002 unavailable, fallback`);
        wav = synthCityPopWavFn({ bpm: song.bpm });
        source = "fallback";
      }
    } else {
      // 조용한 강등 대신 정직한 실패. detail은 서버 로그에만 남는다.
      const mapped = vocalFailureToResponse(vocalFailure);
      console.error(`[music] vocal gave up class=${vocalFailure.code} -> ${mapped.status} ${mapped.code}`);
      throw {
        status: mapped.status,
        code: mapped.code,
        message: mapped.message,
        ...(mapped.retryAfter ? { retryAfter: mapped.retryAfter } : {}),
      };
    }
  }

  if (source === "lyria3-vocal" && (Number(wav.durationSecs) || 0) < MIN_VOCAL_SECS) {
    const short = Number(wav.durationSecs) || 0;
    const elapsed = now() - t0;
    const canRegen = vocalAttempts < 2 && canRetryVocal(elapsed);
    onWarn(`[music] short vocal ${short}s (<${MIN_VOCAL_SECS}s) elapsed=${elapsed}ms regen=${canRegen}`);
    if (canRegen) {
      try {
        const again = await attemptVocal();
        if ((Number(again.durationSecs) || 0) > short) wav = again;
      } catch (regenErr) {
        onWarn(`[music] short-vocal regen failed class=${regenErr && regenErr.code} — keeping ${short}s take`);
      }
    }
    if ((Number(wav.durationSecs) || 0) < MIN_VOCAL_SECS) {
      onWarn(`[music] short vocal ${Number(wav.durationSecs) || 0}s (<${MIN_VOCAL_SECS}s) — adopted with warning`);
    }
  }
  const durationSecs = Number(wav.durationSecs) || 0;
  console.log(
    `[music] path=${source} genre=${genreMeta.id} bytes=${wav?.buffer?.length ?? 0} mime=${wav?.mimeType || "audio/wav"} duration=${durationSecs}s`
  );

  const lyricsForCard = {
    ...song.lyrics,
    genre: genreMeta,
    ...(wav.timedLyrics ? { timed: wav.timedLyrics } : {}),
    ...(durationSecs ? { durationSecs } : {}),
  };

  // (C) classId는 카드에서 얻거나 공개 학급을 보장. Storage 업로드 → 카드 갱신.
  // mimeType을 그대로 넘긴다 — 가창 산출물은 audio/mpeg(MP3)라 uploadSong이 .mp3로 저장한다.
  const classId = (card && card.class_id) || (await ensureOpenClassFn()).id;
  const { path } = await uploadSongFn(classId, wav.buffer, wav.mimeType || "audio/wav");

  const { claimed } = await updateCardSongFn(cardId, {
    audioPath: path,
    songTitle: song.title,
    lyrics: lyricsForCard,
  });

  if (!claimed) {
    const fresh = await getCardByIdFn(cardId);
    if (fresh && fresh.audio_path) {
      // 저장본이 내 업로드와 다를 때만 지운다(같으면 그게 커밋된 곡이다).
      if (fresh.audio_path !== path) await removeSongFn(path);
      const storedUrl = await signSongUrlFn(fresh.audio_path);
      onWarn(`[music] concurrent song claim lost — returning stored take`);
      return {
        cardId,
        title: fresh.song_title || song.title,
        lyrics: fresh.lyrics || lyricsForCard,
        audioUrl: storedUrl,
        source: "stored",
      };
    }
    // 행이 없거나 audio_path가 비었다 → 돌려줄 저장본이 없다. 업로드는 남겨 두고(지운 키를
    // 서명하는 것보다 고아 1건이 낫다) 계약 객체를 throw — 공통 catch가 404를 만든다.
    console.error(
      `[music] claim lost but no stored take row=${fresh ? "present" : "missing"}`
    );
    throw { status: 404, code: "CARD_NOT_FOUND", message: "카드를 찾을 수 없어요." };
  }

  const audioUrl = await signSongUrlFn(path);
  return {
    cardId,
    title: song.title,
    lyrics: lyricsForCard,
    audioUrl,
    // 'lyria3-vocal'(가창 Lyria 3 Pro) | 'stored'(이미 저장된 곡).
    // 'lyria002'(반주)·'fallback'(절차적 합성)은 MUSIC_ALLOW_INSTRUMENTAL_FALLBACK='true'
    // 배포에서만 등장한다(기본 off).
    source,
  };
}
