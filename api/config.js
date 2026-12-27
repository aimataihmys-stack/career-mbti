import { requireMethod, checkOrigin, sendOk } from './_lib/http.js';
import { hasSupabase, hasAiCredentials, galleryFeatureEnabled, vocalSongConfigured, galleryRetentionDays } from './_lib/handler.js';
import { editEnforcementOn } from './_lib/card-auth.js';
import { effectiveModels, RELEASE } from './_lib/model-policy.js';

export default async function handler(req, res) {
  if (!requireMethod(req, res, 'GET')) return;
  if (!checkOrigin(req, res)) return;

  const ai = hasAiCredentials();
  const storage = hasSupabase();
  return sendOk(res, {
    release: RELEASE,
    models: effectiveModels(),
    imageEnabled: ai,
    galleryEnabled: galleryFeatureEnabled(),
    musicEnabled: ai && storage,
    vocalSongEnabled: storage && vocalSongConfigured(),
    cardEditEnforced: editEnforcementOn(),
    galleryRetentionDays: galleryRetentionDays(),
  });
}
