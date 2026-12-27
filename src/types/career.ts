export type AppTab = 'home' | 'quiz' | 'result' | 'explore' | 'dream' | 'gallery';

export type TraitKey =
  | 'Z' | 'C' | 'B'
  | 'D' | 'I' | 'E'
  | 'L' | 'H' | 'T'
  | 'O' | 'F' | 'M'
  | 'W' | 'S' | 'A'
  | 'R' | 'K' | 'P';

export type FieldKey =
  | 'tech'
  | 'art'
  | 'idea'
  | 'nature'
  | 'heart'
  | 'explore'
  | 'action'
  | 'media';

export type ScoreKey = TraitKey | FieldKey;

export interface QuizOption {
  text: string;
  highlight?: string;
  type: ScoreKey;
  emoji: string;
}

export interface QuizQuestion {
  id: number;
  kind: 'trait' | 'field';
  categoryLabel: string;
  qEmoji: string;
  text: string;
  options: [QuizOption, QuizOption, QuizOption];
}

export interface TraitInfo {
  title: string;
  desc: string;
  tip: string;
}

export interface FieldInfo {
  emoji: string;
  title: string;
  desc: string;
  clubs: readonly string[];
  keywords: readonly string[];
  imageUrl: string;
}

export interface AlphabetMeaning {
  name: string;
  full: string;
  tip: string;
}

export interface HobbyInfo {
  hobby: string;
  item: string;
}

export interface CharacterFieldMeta {
  field: FieldKey;
  src: string;
  emoji: string;
  label: string;
  alt: string;
}

export interface ChipAlias {
  name: string;
  search: string;
  field: FieldKey;
}

export interface MbtiResult {
  finalCode: string;
  primaryField: FieldKey;
  secondaryField: FieldKey;
  primaryTrait: TraitKey;
  secondaryTrait: TraitKey;
  tertiaryTrait: TraitKey;
  fieldTitle1: string;
  fieldTitle2: string;
  fieldEmoji1: string;
  fieldDesc1: string;
  letters: [TraitKey, TraitKey, TraitKey, TraitKey, TraitKey, TraitKey];
  matchTraits: [TraitKey, TraitKey];
  scores: Record<ScoreKey, number>;
}

export interface ApiEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: {
    code?: string;
    message?: string;
  };
}

export interface AppConfig {
  release?: string;
  models?: Record<string, string>;
  imageEnabled: boolean;
  galleryEnabled: boolean;
  musicEnabled: boolean;
  vocalSongEnabled: boolean;
  cardEditEnforced: boolean;
  galleryRetentionDays: number;
}

export interface CareerJob {
  seq: string | number | null;
  name: string;
  summary: string;
  wage: string;
  satisfaction: string;
  field: FieldKey | string;
  source: 'careernet' | 'snapshot' | string;
}

export interface CareersResponse {
  jobs: CareerJob[];
}

export interface JobDetail {
  seq: string | number | null;
  name: string;
  summary: string;
  works: string[];
  majors: string[];
  certs: string[];
  readySteps: string[];
  forecast: string;
  wage: string;
  satisfaction: string;
}

export interface JobDetailResponse {
  job: JobDetail;
}

export interface JobSearchItem {
  seq: string | number | null;
  name: string;
}

export interface JobSuggestion {
  seq: string | number | null;
  name: string;
  reason: string;
}

export interface JobSearchResponse {
  jobs: JobSearchItem[];
  matched?: boolean;
  suggestions?: JobSuggestion[];
}

export interface SuggestJobsResponse {
  suggestions: JobSuggestion[];
}

export interface RoadmapMajor {
  majorName: string;
  isFromCareerNet: boolean;
  whyFit: string;
  mainSubjects: string[];
  relatedJobs: string[];
}

export interface RoadmapStage {
  stage: '중3' | '고1' | '고2' | '고3' | string;
  activities: string[];
}

export interface ExploreRoadmap {
  summary: string;
  recommendedMajors: RoadmapMajor[];
  highSchoolRoadmap: RoadmapStage[];
  certifications: string[];
  encouragement: string;
  remainingToday?: number;
  typeName?: string;
  focusJob?: string;
  v?: number;
}

export interface ExploreRoadmapRequest {
  code: string;
  fields: string[];
  jobName?: string;
  question?: string;
  qa?: Array<{ q: string; a: string }>;
}

export interface CoachMessage {
  id?: string;
  role: 'user' | 'coach';
  text: string;
  followups?: string[];
  createdAt?: number;
}

export interface CoachRequest {
  code: string;
  fields?: string[];
  jobName?: string;
  interestedJobs?: string[];
  question: string;
  history?: Array<{ q: string; a: string }>;
}

export interface CoachResponse {
  answer: string;
  followups: string[];
}

export interface PhotoPayload {
  mimeType: 'image/jpeg' | 'image/png';
  base64: string;
  previewUrl?: string;
}

export interface MoodboardRequest {
  nickname: string;
  mbtiCode: string;
  dreamJob: string;
  shareToGallery?: boolean;
  photos: Array<Pick<PhotoPayload, 'mimeType' | 'base64'>>;
}

export interface MoodboardResponse {
  imageUrl?: string;
  imageDataUrl?: string;
  cardId?: string;
  editToken?: string;
  remainingToday: number;
  stored?: boolean;
}

export interface PhotocardRequest {
  field: FieldKey;
  trait: TraitKey;
  title?: string;
  emoji?: string;
  keywords?: string[];
}

export interface PhotocardResponse {
  imageDataUrl: string;
}

export interface RegeneratePhotoRequest {
  cardId: string;
  photos: Array<Pick<PhotoPayload, 'mimeType' | 'base64'>>;
  editToken?: string;
}

export interface RegeneratePhotoResponse {
  imageUrl: string;
}

export interface SongGenre {
  id: string;
  label: string;
}

export interface SongLyrics {
  verse1: string;
  verse2: string;
  verse3: string;
  hook: string;
  timed?: string;
  durationSecs?: number;
  genre?: SongGenre;
}

export interface SongPromptRequest {
  cardId: string;
  editToken?: string;
}

export interface SongPromptResponse {
  title: string;
  lyrics: SongLyrics;
  prompt: string;
  geminiUrl: string;
}

export interface MusicGenerateRequest {
  cardId: string;
  dreamJob?: string;
  mbtiCode?: string;
  nickname?: string;
  editToken?: string;
}

export interface MusicResponse {
  cardId?: string;
  title: string;
  lyrics: SongLyrics | null;
  audioUrl: string;
  source?: 'lyria3-vocal' | 'stored' | 'lyria002' | 'fallback' | string;
  dreamJob?: string;
  nickname?: string;
  mbtiCode?: string;
  typeName?: string | null;
  roadmap?: ExploreRoadmap | null;
  roadmapPdfUrl?: string | null;
  roadmapPdfAt?: string | null;
}

export interface DeployQrRequest {
  cardId: string;
  musicLink?: string;
  editToken?: string;
}

export interface DeployQrResponse {
  cardId: string;
  qrImageUrl: string;
  musicLink: string;
}

export interface DeployRoadmapRequest {
  cardId: string;
  editToken?: string;
  roadmap: ExploreRoadmap;
  roadmapPdf?: string;
}

export interface DeployRoadmapResponse {
  cardId: string;
  hasRoadmap: boolean;
  roadmapPdfUrl: string | null;
  roadmapPdfAt: string | null;
}

export interface GalleryCard {
  id: string;
  nickname: string;
  dreamJob: string;
  mbtiCode: string;
  imageUrl: string;
  thumbUrl: string | null;
  createdAt: string;
  songTitle: string | null;
  hasSong: boolean;
  audioUrl: string | null;
  qrDeployed: boolean;
  qrImageUrl: string | null;
  musicLink: string | null;
  shareToGallery?: boolean;
  lyrics?: SongLyrics;
  hasRoadmap: boolean;
  hasRoadmapPdf: boolean;
  roadmapPdfUrl: string | null;
  roadmapPdfAt: string | null;
  roadmap?: ExploreRoadmap;
}

export interface GalleryListResponse {
  className: string;
  limit: number;
  retentionDays: number;
  cards: GalleryCard[];
}

export interface GalleryCardResponse {
  className: string;
  card: GalleryCard;
}
