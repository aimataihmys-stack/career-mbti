export const TEXT_MODEL = 'gemini-3.8-flash';
export const IMAGE_MODEL = 'gemini-nano-banana-3';
export const VOCAL_MODEL = 'lyria-3-pro-preview';
export const RELEASE = '20261227-v3-media-v1';

// Preserve explicit operator overrides, but never silently fall back to a legacy model.
export const textModelFor = (key) => String(process.env[key] || '').trim() || TEXT_MODEL;
export const imageModelFor = (key) => String(process.env[key] || '').trim() || IMAGE_MODEL;
export function effectiveModels() {
  return {
    coach: textModelFor('GEMINI_COACH_MODEL'),
    explore: textModelFor('GEMINI_EXPLORE_MODEL'),
    suggest: textModelFor('GEMINI_SUGGEST_MODEL'),
    sceneBrief: textModelFor('GEMINI_SCENEBRIEF_MODEL'),
    songLyrics: textModelFor('GEMINI_SONG_MODEL'),
    moodboardImage: imageModelFor('GEMINI_IMAGE_MODEL'),
    photocardImage: imageModelFor('GEMINI_CARD_IMAGE_MODEL'),
    vocal: String(process.env.GEMINI_VOCAL_MODEL || '').trim() || VOCAL_MODEL,
  };
}
