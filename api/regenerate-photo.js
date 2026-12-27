import { sendOk, sendError } from "./_lib/http.js";
import {
  CODE_MESSAGES,
  sendFailure,
  guardMethodAndOrigin,
  guardRateLimit,
  guardAiSetup,
  guardSharedQuota,
  SHARED_BURST_CAPS,
  readGuardedBody,
} from "./_lib/handler.js";
import { guardPhotos } from "./_lib/photos.js";
import { generateJson, generateImage } from "./_lib/gemini.js";
import { guardCardEdit } from "./_lib/card-auth.js";
import {
  SCENEBRIEF_GEN_OPTIONS,
  sceneBriefSchema,
  buildSceneBriefPrompt,
  buildMoodboardPrompt,
  sanitizeName,
  sanitizeJob,
} from "./_lib/prompts.js";
import {
  getCardById,
  uploadMoodboard,
  updateCardImage,
  ensureOpenClass,
  signUrl,
} from "./_lib/supabase.js";

const MESSAGES = {
  AI_UNAVAILABLE: "사진을 다시 만들지 못했어요. 잠시 후 다시 시도해 주세요.",
  RATE_LIMITED: CODE_MESSAGES.RATE_LIMITED,
};

export default async function handler(req, res) {
  if (!guardMethodAndOrigin(req, res)) return;

  // Supabase 미설정이면 카드/스토리지가 없어 사진 교체가 불가능하다 → 503.
  if (!guardAiSetup(res, { storage: true })) return;

  if (
    !guardRateLimit(req, res, {
      keyPrefix: "regen",
      limit: 30,
      message: "잠깐만요! 사진 수정은 조금 천천히 해 주세요. 잠시 후 다시 시도해 주세요.",
    })
  ) {
    return;
  }

  const body = await readGuardedBody(req, res, 3 * 1024 * 1024, "사진 용량이 너무 커요. 다시 촬영해 주세요.");
  if (body === undefined) return;

  const { cardId, photos, editToken } = body || {};

  if (typeof cardId !== "string" || !cardId) {
    return sendError(res, 400, "BAD_REQUEST", "카드 정보가 필요해요.");
  }
  if (!(await guardPhotos(res, photos))) return;

  try {
    // (0) 대상 카드 조회 — dream_job/mbti_code/class_id 확보.
    const card = await getCardById(cardId);
    if (!card) {
      return sendError(res, 404, "CARD_NOT_FOUND", "카드를 찾을 수 없어요.");
    }

    if (!(await guardCardEdit(req, res, cardId, editToken))) return;

    if (
      !(await guardSharedQuota(req, res, {
        keyPrefix: "regen",
        limit: SHARED_BURST_CAPS.regen,
        windowMs: 60_000,
        dailyBucket: "image",
        message: "잠깐만요! 사진 수정은 조금 천천히 해 주세요. 잠시 후 다시 시도해 주세요.",
      }))
    ) {
      return;
    }

    const cleanNickname = sanitizeName(card.nickname) || "나의 꿈";
    const cleanDreamJob = sanitizeJob(card.dream_job);
    const mbtiCode = card.mbti_code;

    // (A) scene brief (텍스트 모델 JSON)
    const brief = await generateJson(
      buildSceneBriefPrompt(cleanDreamJob),
      sceneBriefSchema,
      SCENEBRIEF_GEN_OPTIONS
    );

    // (B) 이미지 프롬프트 조립 — 원본 사진은 메모리 parts로만 전달(저장하지 않음)
    const parts = [
      ...photos.map((p) => ({ inlineData: { mimeType: p.mimeType, data: p.base64 } })),
      { text: buildMoodboardPrompt(brief, cleanNickname, mbtiCode, photos.length, cleanDreamJob) },
    ];

    // (C) 이미지 생성(2K, env로 조정 가능)
    const imageSize = process.env.GEMINI_IMAGE_SIZE || "2K";
    const generated = await generateImage(parts, { aspectRatio: "3:4", imageSize });

    const { flattenPlaceholderCard } = await import("./_lib/qr.js");
    const { buffer } = await flattenPlaceholderCard(generated.buffer);

    // (D) 업로드 → 카드 이미지 갱신(QR 리셋) → signed URL
    const classId = card.class_id || (await ensureOpenClass()).id;
    const { path } = await uploadMoodboard(classId, buffer);
    // 옛 포스터와 (무효화되는) 옛 QR 포스터는 갱신 성공 뒤 어떤 행도 참조하지 않는다 → 정리(best-effort).
    await updateCardImage(cardId, path, [card.image_path, card.qr_image_path]);
    const imageUrl = await signUrl(path);

    return sendOk(res, { imageUrl });
  } catch (e) {
    return sendFailure(res, e, MESSAGES, "regenerate-photo");
  }
}
