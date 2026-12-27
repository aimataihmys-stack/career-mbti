import { sendOk, sendError, getQuery } from "./_lib/http.js";
import {
  MBTI_CODE_RE,
  CODE_MESSAGES,
  sendFailure,
  hasSupabase,
  guardMethodAndOrigin,
  guardRateLimit,
  guardAiSetup,
  guardSharedQuota,
  SHARED_BURST_CAPS,
  readGuardedBody,
  photocardEnabled,
} from "./_lib/handler.js";
import { guardPhotos } from "./_lib/photos.js";
import { generateJson, generateImage, resolveCardImageDeadlineMs } from "./_lib/gemini.js";
import { imageModelFor } from "./_lib/model-policy.js";
import { mintEditToken, hashEditToken } from "./_lib/card-auth.js";
import {
  SCENEBRIEF_GEN_OPTIONS,
  sceneBriefSchema,
  buildSceneBriefPrompt,
  buildMoodboardPrompt,
  buildPhotocardPrompt,
  sanitizePhotocardInput,
  sanitizeName,
  sanitizeJob,
} from "./_lib/prompts.js";
const MAX_INLINE_B64_LEN = Math.floor(3.8 * 1024 * 1024);

const MESSAGES = {
  AI_UNAVAILABLE: "무드보드를 만들지 못했어요. 잠시 후 다시 시도해 주세요.",
  RATE_LIMITED: CODE_MESSAGES.RATE_LIMITED,
};

const PHOTOCARD_KIND = "photocard";
const MAX_PHOTOCARD_BODY = 16 * 1024;
const PHOTOCARD_MESSAGES = {
  AI_UNAVAILABLE: "카드 그림을 그리지 못했어요. 잠시 후 다시 시도해 주세요.",
  RATE_LIMITED: CODE_MESSAGES.RATE_LIMITED,
};
const PHOTOCARD_RATE_MESSAGE = "잠깐만요! 카드는 조금 천천히 그려 주세요. 잠시 후 다시 시도해 주세요.";
const PHOTOCARD_HOURLY_LIMIT = 150;

/**
 * 포토카드 아트워크 생성. 사진 업로드 없음 / Supabase 저장 없음 / 항상 인라인 dataUrl 반환.
 * @param {object} preread 이미 읽은 바디(바디 기반 분기 경로). 없으면 여기서 읽는다.
 */
async function handlePhotocard(req, res, preread) {
  if (!photocardEnabled()) {
    return sendError(
      res,
      503,
      "PHOTOCARD_DISABLED",
      "카드 그리기는 잠시 쉬는 중이에요. 기본 카드로 즐겨 주세요!"
    );
  }

  if (!guardRateLimit(req, res, { keyPrefix: PHOTOCARD_KIND, limit: 30, message: PHOTOCARD_RATE_MESSAGE })) {
    return;
  }
  if (
    !guardRateLimit(req, res, {
      keyPrefix: `${PHOTOCARD_KIND}:hour`,
      limit: PHOTOCARD_HOURLY_LIMIT,
      windowMs: 3_600_000,
      message: PHOTOCARD_RATE_MESSAGE,
    })
  ) {
    return;
  }

  let body = preread;
  if (body === undefined) {
    body = await readGuardedBody(req, res, MAX_PHOTOCARD_BODY, "카드 요청이 너무 커요. 다시 시도해 주세요.");
    if (body === undefined) return;
  }

  if (preread !== undefined && Buffer.byteLength(JSON.stringify(body)) > MAX_PHOTOCARD_BODY) {
    return sendError(res, 413, "PAYLOAD_TOO_LARGE", "카드 요청이 너무 커요. 다시 시도해 주세요.");
  }
  const input = sanitizePhotocardInput(body);
  if (!input.field || !input.trait) {
    return sendError(res, 400, "BAD_REQUEST", "카드 정보를 읽지 못했어요. 결과를 다시 확인해 주세요.");
  }

  if (
    !(await guardSharedQuota(req, res, {
      keyPrefix: `${PHOTOCARD_KIND}:hour`,
      limit: SHARED_BURST_CAPS.photocard,
      windowMs: 3_600_000,
      dailyBucket: "image",
      message: PHOTOCARD_RATE_MESSAGE,
    }))
  ) {
    return;
  }

  try {
    const model = imageModelFor('GEMINI_CARD_IMAGE_MODEL');
    // 1K keeps inline payload and waiting time bounded. The wrapper excludes
    // thought images and returns only the final generated image.
    const { buffer, mimeType } = await generateImage([{ text: buildPhotocardPrompt(input) }], {
      aspectRatio: "3:4",
      imageSize: "1K",
      model,
      deadlineMs: resolveCardImageDeadlineMs(),
    });
    const b64 = buffer.toString("base64");
    if (b64.length > MAX_INLINE_B64_LEN) {
      console.error(`[photocard] inline image too large b64len=${b64.length}`);
      return sendError(res, 502, "AI_UNAVAILABLE", "카드 그림이 너무 커요. 다시 시도해 주세요.");
    }
    return sendOk(res, { imageDataUrl: `data:${mimeType || "image/png"};base64,${b64}` });
  } catch (e) {
    return sendFailure(res, e, PHOTOCARD_MESSAGES, "photocard");
  }
}

export default async function handler(req, res) {
  if (!guardMethodAndOrigin(req, res) || !guardAiSetup(res)) return;

  if (getQuery(req).kind === PHOTOCARD_KIND) return handlePhotocard(req, res);

  if (
    !guardRateLimit(req, res, {
      keyPrefix: "moodboard",
      limit: 30,
      message: "잠깐만요! 무드보드는 조금 천천히 만들어 주세요. 잠시 후 다시 시도해 주세요.",
    })
  ) {
    return;
  }
  const body = await readGuardedBody(req, res, 3 * 1024 * 1024, "사진 용량이 너무 커요. 다시 촬영해 주세요.");
  if (body === undefined) return;

  // 호환 경로: 쿼리 없이 바디 kind로만 포토카드를 요청한 경우도 흡수한다.
  // (이 경로는 위 무드보드 버킷 토큰을 1개 쓰지만, 정상 프런트는 항상 쿼리를 함께 보낸다.)
  if (body && body.kind === PHOTOCARD_KIND) return handlePhotocard(req, res, body);

  const { nickname, mbtiCode, dreamJob, shareToGallery, photos } = body || {};

  if (typeof mbtiCode !== "string" || !MBTI_CODE_RE.test(mbtiCode)) {
    return sendError(res, 400, "BAD_REQUEST", "진로 성향 코드가 올바르지 않아요.");
  }
  const cleanNickname = sanitizeName(nickname) || "나의 꿈"; // 빈값이면 기본 닉네임
  const cleanDreamJob = sanitizeJob(dreamJob);
  if (!cleanDreamJob) return sendError(res, 400, "BAD_REQUEST", "꿈꾸는 직업을 입력해 주세요.");

  if (!(await guardPhotos(res, photos))) return;

  if (
    !(await guardSharedQuota(req, res, {
      keyPrefix: "moodboard",
      limit: SHARED_BURST_CAPS.moodboard,
      windowMs: 60_000,
      dailyBucket: "image",
      message: "잠깐만요! 무드보드는 조금 천천히 만들어 주세요. 잠시 후 다시 시도해 주세요.",
    }))
  ) {
    return;
  }

  try {
    // (A) scene brief (텍스트 모델 JSON)
    const brief = await generateJson(
      buildSceneBriefPrompt(cleanDreamJob),
      sceneBriefSchema,
      SCENEBRIEF_GEN_OPTIONS
    );

    // (B) 이미지 프롬프트 조립 — 원본 사진은 메모리 parts로만 전달
    const parts = [
      ...photos.map((p) => ({ inlineData: { mimeType: p.mimeType, data: p.base64 } })),
      { text: buildMoodboardPrompt(brief, cleanNickname, mbtiCode, photos.length, cleanDreamJob) },
    ];

    let storage = null;
    if (hasSupabase()) {
      try {
        storage = await import("./_lib/supabase.js");
        await storage.probeStorageLive();
        await storage.ensureOpenClass(); // 콜드 인스턴스에서 학급 행까지 미리 확정(따뜻하면 비용 0)
      } catch {
        console.error("[moodboard] storage preflight failed — falling back to inline");
        storage = null;
      }
    }

    if (storage) {
      const imageSize = process.env.GEMINI_IMAGE_SIZE || "2K";
      const generated = await generateImage(parts, { aspectRatio: "3:4", imageSize });

      const { flattenPlaceholderCard } = await import("./_lib/qr.js");
      const { buffer } = await flattenPlaceholderCard(generated.buffer);

      const { ensureOpenClass, uploadMoodboard, insertDreamCard, signUrl } = storage;
      const { id: classId } = await ensureOpenClass();

      // 생성된 무드보드만 저장 (원본 사진은 저장하지 않음)
      const { path } = await uploadMoodboard(classId, buffer);
      // 서명을 insert보다 먼저 — 서명 실패 시 카드가 (opt-in이면 공개 상태로) 먼저 커밋된 채
      // 학생에게는 에러가 보이는 반쪽 상태를 만들지 않는다.
      const imageUrl = await signUrl(path); // 생성자 링크: 기본 7일 서명

      // 편집 토큰: 이 카드를 만든 사람만 나중에 QR 배포·사진 수정을 할 수 있게 하는 열쇠.
      //   평문은 응답으로 **한 번만** 나가고(클라이언트 localStorage 보관), DB에는 해시만 남는다.
      //   응답 바디를 console.log 하지 말 것(토큰이 로그로 샌다).
      const editToken = mintEditToken();
      const { id: cardId, editTokenStored } = await insertDreamCard({
        classId,
        nickname: cleanNickname,
        mbtiCode,
        dreamJob: cleanDreamJob,
        imagePath: path,
        shareToGallery: shareToGallery === true, // 학생 opt-in — 미체크(false/누락)면 비공개 저장
        editTokenHash: hashEditToken(editToken),
      });

      const payload = { imageUrl, cardId, remainingToday: 9999 };
      if (editTokenStored) payload.editToken = editToken;
      return sendOk(res, payload);
    }

    const inlineGenerated = await generateImage(parts, { aspectRatio: "3:4", imageSize: "1K" });
    // 저장 모드와 같은 평탄화(위 주석 참조) — 인라인 포스터에도 흰 사각형이 남으면 안 된다.
    const { flattenPlaceholderCard: flattenInline } = await import("./_lib/qr.js");
    const flatInline = await flattenInline(inlineGenerated.buffer);
    const buffer = flatInline.buffer;
    // 평탄화는 항상 PNG로 재인코딩한다 — 그 경우 모델이 준 mimeType 대신 image/png가 맞다.
    const mimeType = flatInline.flattened ? "image/png" : inlineGenerated.mimeType;
    const b64 = buffer.toString("base64");
    if (b64.length > MAX_INLINE_B64_LEN) {
      console.error(`[moodboard] inline image too large b64len=${b64.length}`);
      return sendError(res, 502, "AI_UNAVAILABLE", "이미지가 너무 커요. 다시 시도해 주세요.");
    }
    return sendOk(res, {
      imageDataUrl: `data:${mimeType || "image/png"};base64,${b64}`,
      remainingToday: 9999,
      stored: false,
    });
  } catch (e) {
    return sendFailure(res, e, MESSAGES, "moodboard");
  }
}
