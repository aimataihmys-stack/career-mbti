import { createHash } from "node:crypto";

export const SONG_GENRES = Object.freeze([
  Object.freeze({
    id: "city-pop",
    label: "시티팝",
    genreTag: "Korean City Pop",
    arrangementHint:
      "1980s-inspired warm analog synths, groovy electric bass, bright electric piano, crisp vintage drums, and clean funk guitar accents",
    vocalHint: "clear, breezy, melodic vocals in Korean",
    moodBase: "hopeful, bright, nostalgic",
    bpmRange: Object.freeze([95, 118]),
    brightnessRange: Object.freeze([0.6, 0.8]),
    densityRange: Object.freeze([0.5, 0.7]),
    lyricHint:
      "Warm, shimmering storytelling with hopeful twilight-to-sunrise imagery.",
  }),
  Object.freeze({
    id: "singing-hiphop",
    label: "싱잉 힙합",
    genreTag: "Korean Melodic Singing Hip-Hop",
    arrangementHint:
      "warm melodic hip-hop beat, bouncy clean 808 bass, jazzy electric piano chords, crisp snare groove, and airy synth plucks",
    vocalHint: "melodic singing-rap and rhythmic sing-along vocals in Korean, clear and friendly",
    moodBase: "confident, uplifting, rhythmic, warm",
    bpmRange: Object.freeze([86, 104]),
    brightnessRange: Object.freeze([0.5, 0.75]),
    densityRange: Object.freeze([0.5, 0.7]),
    lyricHint:
      "Write melodic rap (멜로디 있는 싱잉 랩) with natural rhythm, soft internal rhymes, and a singable chorus. STRICT CLEAN LYRICS RULE: absolutely NO profanity or swear words (욕설 금지), NO slurs or putting anyone down (비하 금지), NO violence (폭력 금지), NO alcohol (술 금지), NO drugs or smoking (약물 금지), and NO flexing or boasting about money/fame (과시 금지). Keep every single line wholesome, encouraging, and suitable for Korean middle-school students.",
  }),
  Object.freeze({
    id: "kpop-synthpop",
    label: "K-pop 댄스·신스팝",
    genreTag: "Korean K-Pop Dance Synth-Pop",
    arrangementHint:
      "sparkling synth arpeggios, punchy four-on-the-floor dance kick, glossy synth bass, crisp handclaps, and an uplifting chorus drop",
    vocalHint: "bright, energetic, polished K-pop lead vocals with light harmonies in Korean",
    moodBase: "energetic, sparkling, joyful, empowering",
    bpmRange: Object.freeze([114, 130]),
    brightnessRange: Object.freeze([0.7, 0.9]),
    densityRange: Object.freeze([0.65, 0.85]),
    lyricHint:
      "Catchy, upbeat K-pop phrasing with sparkling rhythm and an unforgettable sing-along hook.",
  }),
  Object.freeze({
    id: "band-poprock",
    label: "밴드·팝록",
    genreTag: "Korean Youth Band Pop-Rock",
    arrangementHint:
      "driving electric guitars, live acoustic drums, energetic melodic bassline, bright piano chords, and an anthemic youth-band chorus",
    vocalHint: "passionate, clear youth-band lead vocals in Korean",
    moodBase: "anthemic, energetic, brave, hopeful",
    bpmRange: Object.freeze([118, 138]),
    brightnessRange: Object.freeze([0.65, 0.85]),
    densityRange: Object.freeze([0.65, 0.85]),
    lyricHint:
      "Anthemic coming-of-age youth band lyrics full of courage, momentum, and cheering energy.",
  }),
  Object.freeze({
    id: "acoustic-indie",
    label: "어쿠스틱·인디 포크",
    genreTag: "Korean Acoustic Indie Folk",
    arrangementHint:
      "fingerpicked and strummed acoustic guitar, soft brush drums or cajon, warm upright bass, and gentle glockenspiel or melodica accents",
    vocalHint: "warm, intimate, clear acoustic indie vocals in Korean",
    moodBase: "warm, cozy, sincere, gentle, hopeful",
    bpmRange: Object.freeze([82, 102]),
    brightnessRange: Object.freeze([0.5, 0.7]),
    densityRange: Object.freeze([0.35, 0.55]),
    lyricHint:
      "Sincere, diary-like acoustic storytelling filled with warm everyday details and quiet encouragement.",
  }),
  Object.freeze({
    id: "rnb-lofi",
    label: "R&B·로파이",
    genreTag: "Korean Chill R&B Lo-Fi Pop",
    arrangementHint:
      "lush Rhodes electric piano, smooth R&B chords, laid-back lo-fi drums, subtle warm vinyl texture, mellow sub bass, and delicate guitar licks",
    vocalHint: "smooth, soulful, sweet Korean R&B vocals",
    moodBase: "chill, dreamy, comforting, soulful, hopeful",
    bpmRange: Object.freeze([76, 94]),
    brightnessRange: Object.freeze([0.45, 0.65]),
    densityRange: Object.freeze([0.4, 0.6]),
    lyricHint:
      "Smooth, comforting late-afternoon R&B phrasing with a gentle groove and reassuring warmth.",
  }),
]);

export const DEFAULT_SONG_GENRE = SONG_GENRES[0];

const GENRE_BY_ID = new Map(SONG_GENRES.map((g) => [g.id, g]));

/** 장르 ID로 장르 정의 조회. 없으면 null. */
export function getSongGenreById(id) {
  if (typeof id !== "string") return null;
  return GENRE_BY_ID.get(id.trim()) || null;
}

/**
 * cardId 해시로 장르 6종 중 하나를 결정적으로 고른다.
 * - 카드마다 균등 분산(SHA-256 상위 32비트 % 6, 편향 < 10^-9).
 * - 같은 카드의 재시도·api/song-prompt.js·api/music.js가 항상 같은 장르를 받는다.
 */
export function pickSongGenre(cardId) {
  const key = String(cardId ?? "").trim();
  if (!key) return DEFAULT_SONG_GENRE;
  const digest = createHash("sha256").update(key).digest();
  const idx = digest.readUInt32BE(0) % SONG_GENRES.length;
  return SONG_GENRES[idx];
}

/** genre 객체 또는 id 문자열을 정규 장르 객체로 해석. 미지정/미일치 시 기본 장르. */
export function resolveSongGenre(genre) {
  if (genre && typeof genre === "object" && typeof genre.id === "string") {
    return GENRE_BY_ID.get(genre.id) || DEFAULT_SONG_GENRE;
  }
  if (typeof genre === "string") {
    return getSongGenreById(genre) || DEFAULT_SONG_GENRE;
  }
  return DEFAULT_SONG_GENRE;
}

/** 카드 dream_cards.lyrics jsonb의 추가 키 `genre`에 저장할 최소 메타({id, label}). */
export function toSongGenreMeta(genre) {
  const g = resolveSongGenre(genre);
  return { id: g.id, label: g.label };
}

// 검사 전 마스킹하는 정상 합성어·비유 표현(금칙어 뿌리와 철자가 겹치는 안전한 표현).
const SAFE_COMPOUND_RES = [
  /시발(?:점|역|지|차|항|선|되|하)/g,
  /새끼(?:손가락|발가락|줄|꼬|고양이|강아지|곰|새|양|돼지|호랑이|사자|오리|여우|토끼|사슴|동물|거북|물고기|송아지|망아지|병아리)/g,
  /새끼\s+(?:고양이|강아지|곰|새|양|돼지|호랑이|사자|오리|여우|토끼|사슴|동물|거북|물고기|송아지|망아지|병아리)/g,
  /(?:전|감)염병/g,
  /졸라(?:매|메)/g,
  /소주제/g,
  /등신대/g,
  /한남(?:동|대교|대로|로|역|대|산|구|시|군|정)/g,
  /양주\s*(?:시|역|목장|들판|고을|별산대|군|동|읍|면)/g,
  /잘\s*살해\s*주/g,
  /꺼져버려(?:도|면|서)/g,
  /(?:어둠|어두움|불안|걱정|두려움|슬픔|고민|아픔|그림자|먹구름|구름|미세먼지|불빛|불꽃|불씨|촛불|등불|조명|화면|알람)(?:아|야|이|가|은|는|도)?\s*꺼져(?:라|버려)/g,
];

// 무조건 차단하는 금칙어 규칙(욕설·비하·난독화·폭력/약물 조장) — 각 규칙은 { label, re }.
// label은 로그/진단용 카테고리이며 학생 응답에는 노출하지 않는다.
const BLOCKED_LYRIC_RULES = Object.freeze([
  // 1) 한국어 욕설 (직접)
  { label: "ko-profanity", re: /씨발|씨팔|씨빨|씨ㅂ/ },
  { label: "ko-profanity", re: /(?<![가-힣])씨바(?:ㄹ|야|놈|년)?(?![가-힣])/ },
  { label: "ko-profanity", re: /(?:^|[^가-힣]|개|아|와|우)시발(?!(?:점|역|지|차|항|선|되|하))/ },
  { label: "ko-profanity", re: /시빨|시팔|썅(?:년|놈|새끼|것|할)?|쌍년|쌍놈|쌍새끼/ },
  { label: "ko-profanity", re: /(?<![곱되잘])씹(?:새|할|년|놈|창|탱|팔|발|색|썌|질)/ },
  { label: "ko-profanity", re: /좆|졷|존나/ },
  { label: "ko-profanity", re: /(?<![가-힣])졸라(?!(?:매|메))/ },
  { label: "ko-profanity", re: /(?<![가-힣])(?:개|씹)?(?:병신|빙신|등신(?!대))/ },
  { label: "ko-profanity", re: /지랄|(?<![전감])염병/ },
  { label: "ko-profanity", re: /(?:개|씹|미친|이|저|그|병신|죽일|쓰레기|썅|쌍|나쁜|못된|호로)\s*새끼/ },
  { label: "ko-profanity", re: /(?<![가-힣])개새(?:야|들|들아|놈|년|가|는|를)?(?![가-힣])/ },
  { label: "ko-profanity", re: /(?<![가-힣])새끼(?:야|들아|놈|년)(?![가-힣])/ },
  { label: "ko-profanity", re: /개소리|개지랄|개자식|개년|개놈|개같은|개같다|개빡치|개쓰레기/ },
  { label: "ko-profanity", re: /미친놈|미친년|미친개|호로(?:자식|새끼|놈|년)/ },
  { label: "ko-profanity", re: /느금마|니애미|네애미|애미없|애비없|애미뒤|애비뒤/ },
  { label: "ko-profanity", re: /걸레년|창녀|닥쳐|꺼져라|꺼져버려|뒤져라|디져라|뒈져|뒈지/ },
  // 2) 한국어 초성 욕설
  { label: "ko-jamo-profanity", re: /(?<![ㄱ-ㅎㅏ-ㅣ가-힣])(?:ㅅㅂ|ㅆㅂ|ㅂㅅ|ㅈㄹ|ㄲㅈ|ㅈㄴ|ㅅㄲ|ㄱㅅㄲ|ㅁㅊ|ㄷㅊ)(?![ㄱ-ㅎㅏ-ㅣ가-힣])/ },
  // 3) 한국어 숫자·구분자 난독화 욕설 ("시1발", "시.발", "병1신" 등; 단어 경계 제한으로 "다시 발견" 오탐 방지)
  { label: "ko-obfuscated", re: /(?<![가-힣])[시씨][\s0-9._\-*·~!?@#$%^&+|/]+[발빨팔](?![가-힣])/ },
  { label: "ko-obfuscated", re: /(?<![가-힣])병[\s0-9._\-*·~!?@#$%^&+|/]+신(?![가-힣])/ },
  { label: "ko-obfuscated", re: /(?<![가-힣])지[\s0-9._\-*·~!?@#$%^&+|/]+랄(?![가-힣])/ },
  { label: "ko-obfuscated", re: /(?<![가-힣])존[\s0-9._\-*·~!?@#$%^&+|/]+나(?![가-힣])/ },
  { label: "ko-obfuscated", re: /(?<![가-힣])개[\s0-9._\-*·~!?@#$%^&+|/]+새(?:[\s0-9._\-*·~!?@#$%^&+|/]*끼)?(?![가-힣])/ },
  // 4) 비하·혐오 (한남동/한남대교 등 지명은 SAFE_COMPOUND_RES로 마스킹)
  { label: "ko-slur", re: /장애인\s*(?:같|새끼|놈|년)|장애아|정신병자|머저리|찐따|찌질이|(?<![가-힣])한남(?!(?:동|대교|대로|로|역|대|산|구|시|군|정))|한녀|김치녀|된장녀|틀딱|급식충|맘충|양아치|꼴통/ },
  // 5) 폭력·자해 조장 (예방·수사 맥락과 무관하게 항상 금지)
  { label: "ko-violence", re: /강간|성폭행|성추행|패버려|죽여버려|죽여줄게|죽어라|칼빵|총살|자살(?:해|하자|하고\s*싶|할래)|살인(?:하자|마처럼|을\s*저질)|살해(?:할게|하자|해\s*버려)/ },
  // 6) 음주·약물 남용 (예술·기술·미술·수술·술술·소주제·양주시/목장 오탐 회피)
  { label: "ko-substance", re: /필로폰|코카인|헤로인|환각제|마리화나|아편|엑스터시|히로뽕|본드흡입/ },
  { label: "ko-substance", re: /(?<![가-힣])(?:소주|맥주|보드카|위스키|막걸리|폭탄주|술집|술병|술잔|술판|술취|음주|만취|전자담배|연초)(?![제])/ },
  { label: "ko-substance", re: /(?<![가-힣])양주\s*(?:한\s*잔|두\s*잔|잔|병|마시|마셔|마셨|먹|취|술|따라|파티|바)/ },
  { label: "ko-substance", re: /(?<![가-힣])술(?:을|도|만)?\s*(?:한\s*잔|한\s*병|마시|마셔|마신|퍼\s*마|에\s*취)/ },
  // 7) 영어 욕설·약물·술 (영문 경계 강제: bass/class/passion/skills/hello 오탐 차단)
  {
    label: "en-profanity",
    re: /(?<![A-Za-z])(?:f+u+c+k+(?:ing|ed|er|ers|s)?|motherfuck(?:er|ers|ing)?|s+h+i+t+(?:ty|ting|s)?|bullshit|bitch(?:es|ing|y)?|asshole(?:s)?|bastard(?:s)?|dick(?:head|s)?|pussy|cunt(?:s)?|slut(?:s)?|whore(?:s)?|nigg(?:er|ers|a|as)|faggot(?:s)?|retard(?:ed|s)?)(?![A-Za-z])/i,
  },
  {
    label: "en-obfuscated",
    re: /(?<![A-Za-z])(?:f[\s._\-*·~]*[u*@][\s._\-*·~]*c[\s._\-*·~]*k|s[\s._\-*·~]*[h*][\s._\-*·~]*[i1!*][\s._\-*·~]*t)(?![A-Za-z])/i,
  },
  {
    label: "en-substance",
    re: /(?<![A-Za-z])(?:cocaine|heroin|marijuana|methamphetamine|weed|vodka|whiskey|tequila|booze|drunk|suicide)(?![A-Za-z])/i,
  },
]);

// 직업·공익 맥락(예방·수사·치료·환경정화)에서는 허용하고, 조장·일반 남용 맥락에서는 차단하는 민감 주제 규칙.
// 예: 마약수사관·마약 탐지견·범죄수사관·프로파일러·자살예방상담사·담배꽁초를 줍는 환경 활동.
const CONTEXTUAL_BLOCKED_RULES = Object.freeze([
  {
    label: "ko-substance",
    re: /마약|대마초/,
    allowContextRe:
      /탐지견|탐지|수사|단속|예방|퇴치|근절|치료|재활|상담|방지|감식|분석|검사|적발|막아|막는|지키|지켜|없는\s*세상|범죄|경찰|형사|세관/,
  },
  {
    label: "ko-substance",
    re: /담배|흡연/,
    allowContextRe:
      /꽁초|줍|주워|치우|치워|수거|청소|환경|금연|예방|치료|상담|방지|퇴치|근절|해로운|멀리|끊|피우지\s*마|없는\s*거리/,
  },
  {
    label: "ko-violence",
    re: /자살|자해/,
    allowContextRe:
      /예방|상담|치료|치유|방지|지키|지켜|막아|막는|구하|구해|돕|도와|생명|마음|극복|회복|위기|보호|센터|전화|응원/,
  },
  {
    label: "ko-violence",
    re: /살인|살해|폭행/,
    allowContextRe:
      /수사|사건|밝히|밝혀|해결|추적|분석|프로파일|범인|증거|진실|예방|방지|막아|막는|단속|검거|재판|법의학|감식|과학수사|경찰|형사|검사|탐정|정의|피해자|구하|구해|범죄/,
  },
]);

function maskSafeCompounds(text) {
  let out = String(text == null ? "" : text);
  for (const re of SAFE_COMPOUND_RES) {
    out = out.replace(re, " ");
  }
  return out;
}

/**
 * 단일 문자열에서 금칙어 위반을 검사한다.
 * @param {unknown} text
 * @param {{contextText?:string}} [opts] 같은 곡의 전체 가사/제목 맥락(예방·수사·치료 직업 맥락 판정용)
 * @returns {{ok:boolean, categories:string[]}}
 */
export function checkTextProfanity(text, { contextText } = {}) {
  const raw = String(text == null ? "" : text);
  if (!raw.trim()) return { ok: true, categories: [] };
  const masked = maskSafeCompounds(raw);
  const categories = [];
  for (const rule of BLOCKED_LYRIC_RULES) {
    if (rule.re.test(masked)) {
      if (!categories.includes(rule.label)) categories.push(rule.label);
    }
  }
  const ctx = `${masked}\n${String(contextText || "")}`;
  for (const rule of CONTEXTUAL_BLOCKED_RULES) {
    if (rule.re.test(masked) && !rule.allowContextRe.test(ctx)) {
      if (!categories.includes(rule.label)) categories.push(rule.label);
    }
  }
  return { ok: categories.length === 0, categories };
}

const LYRIC_CHECK_FIELDS = ["verse1", "verse2", "verse3", "hook"];

/**
 * 생성된 진로송 가사(4블록 + 선택 title) 전체에 금칙어 검사를 수행한다.
 * @param {unknown} lyrics
 * @param {{title?:string}} [opts]
 * @returns {{ok:boolean, fields:string[], categories:string[]}}
 */
export function checkLyricsProfanity(lyrics, { title } = {}) {
  const src = lyrics && typeof lyrics === "object" ? lyrics : {};
  const fields = [];
  const categories = [];

  // 곡 전체(제목 + 4블록)를 맥락으로 공유해 마약수사관·자살예방상담사·프로파일러 등
  // 예방·수사·치료 직업 노래에서 다른 절에 걸친 정상 맥락을 오탐하지 않도록 한다.
  const songContext = [
    typeof title === "string" ? title : "",
    ...LYRIC_CHECK_FIELDS.map((f) => (typeof src[f] === "string" ? src[f] : "")),
  ]
    .filter(Boolean)
    .join("\n");

  if (typeof title === "string" && title.trim()) {
    const res = checkTextProfanity(title, { contextText: songContext });
    if (!res.ok) {
      fields.push("title");
      for (const c of res.categories) if (!categories.includes(c)) categories.push(c);
    }
  }

  for (const field of LYRIC_CHECK_FIELDS) {
    const val = src[field];
    if (typeof val !== "string" || !val.trim()) continue;
    const res = checkTextProfanity(val, { contextText: songContext });
    if (!res.ok) {
      fields.push(field);
      for (const c of res.categories) if (!categories.includes(c)) categories.push(c);
    }
  }

  return { ok: fields.length === 0, fields, categories };
}
