// api/_lib/synthfallback.js — 절차적 시티팝 WAV 폴백 (BE-song 소유)
// Lyria RealTime 캡처가 불가한 키/환경에서도 "들리는 음악"을 보장하는 순수 합성기.
// 외부 의존 0. 16-bit PCM stereo 48000Hz WAV를 직접(RIFF/WAVE) 생성한다.
// 순수 함수(부작용/네트워크/파일 없음) — 호출부가 로그에 path=fallback 남길 수 있게.

const SAMPLE_RATE = 48000;
const CHANNELS = 2;
const BIT_DEPTH = 16;

/** MIDI 노트 → 주파수(Hz). */
function midiToFreq(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}

/** 결정적 PRNG(mulberry32). seed로 재현 가능한 변형/노이즈 생성. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 등출력(equal-power) 팬. p:-1(좌)..1(우) → {l,r}. */
function pan(p) {
  const angle = ((p + 1) * Math.PI) / 4;
  return { l: Math.cos(angle), r: Math.sin(angle) };
}

// 시티팝 코드 진행: Fmaj7 → Em7 → Am7 → Gm7 (한 마디에 한 코드, 반복).
// pad = 코드 보이싱(MIDI), bass = 베이스 루트(MIDI).
const PROGRESSION = [
  { pad: [65, 69, 72, 76], bass: 41 }, // Fmaj7 (F A C E) / F2
  { pad: [64, 67, 71, 74], bass: 40 }, // Em7   (E G B D) / E2
  { pad: [57, 60, 64, 67], bass: 45 }, // Am7   (A C E G) / A2
  { pad: [55, 58, 62, 65], bass: 43 }, // Gm7   (G Bb D F) / G2
];

/**
 * 절차적 시티팝 WAV 생성(폴백 전용).
 * 메이저7 패드 + 신스 베이스 + 킥/하이햇을 sine/triangle + 소프트 엔벨로프로 합성.
 * seed로 디튠·밝기·햇 밀도·베이스 옥타브를 결정적으로 약간 변형.
 * @param {{bpm?:number, seconds?:number, seed?:number}} opts
 * @returns {{buffer: Buffer, mimeType: 'audio/wav'}}
 */
export function synthCityPopWav({ bpm = 96, seconds = 20, seed = 0 } = {}) {
  // 입력 정규화(NaN/과대 버퍼 방지).
  bpm = clamp(Number(bpm) || 96, 40, 200);
  seconds = clamp(Number(seconds) || 20, 1, 60);
  seed = (Number(seed) || 0) >>> 0;

  const rng = mulberry32(seed || 1); // 구조 변형용
  const noise = mulberry32((seed ^ 0x9e3779b9) >>> 0); // 하이햇 노이즈용(별도 스트림)

  // seed 기반 변형 파라미터.
  const detuneCents = (rng() - 0.5) * 10; // ±5 cent 패드 디튠
  const detune = Math.pow(2, detuneCents / 1200);
  const brightness = 0.15 + rng() * 0.35; // 2배음 섞임(밝기)
  const ghostHats = rng() > 0.5; // 16분 고스트 햇 추가 여부
  const bassOctShift = rng() > 0.6 ? -12 : 0; // 가끔 한 옥타브 낮은 베이스

  const beatDur = 60 / bpm; // 1박 길이(초)
  const barDur = beatDur * 4; // 4/4 한 마디
  const eighthDur = beatDur / 2;

  const totalSamples = Math.floor(seconds * SAMPLE_RATE);
  const left = new Float64Array(totalSamples);
  const right = new Float64Array(totalSamples);

  // 패드 4보이스의 스테레오 팬(넓게 펼침).
  const padPans = [pan(-0.6), pan(-0.2), pan(0.2), pan(0.6)];

  // 믹스 게인(최종엔 정규화하지만 밸런스 유지).
  const PAD_MIX = 0.33;
  const BASS_MIX = 0.5;
  const KICK_MIX = 0.9;
  const HAT_MIX = 0.12;

  // 킥 위상 누적(주파수 스윕이라 t*f 직접계산 대신 위상 적산).
  let kickPhase = 0;
  let lastKickBeat = -1;

  for (let i = 0; i < totalSamples; i++) {
    const t = i / SAMPLE_RATE;

    const barIndex = Math.floor(t / barDur);
    const chord = PROGRESSION[barIndex % PROGRESSION.length];
    const posInBar = t - barIndex * barDur;
    const barFrac = posInBar / barDur; // 0..1

    let sL = 0;
    let sR = 0;

    // --- 패드(메이저7/마이너7): 마디마다 부드럽게 부풀었다 사라지는 스웰 엔벨로프 ---
    const padEnv = Math.pow(Math.sin(Math.PI * barFrac), 0.6); // 마디 경계=0 → 클릭 없음
    if (padEnv > 0.0001) {
      const voices = chord.pad;
      for (let v = 0; v < voices.length; v++) {
        const f = midiToFreq(voices[v]) * (v % 2 === 0 ? 1 : detune); // 살짝 디튠
        const ph = 2 * Math.PI * f * t;
        // 기본 sine + 밝기용 2배음(약하게) → 신스풍.
        const sample = Math.sin(ph) + brightness * Math.sin(2 * ph);
        const a = (sample / (1 + brightness)) * padEnv * PAD_MIX * (1 / voices.length);
        const pp = padPans[v % padPans.length];
        sL += a * pp.l;
        sR += a * pp.r;
      }
    }

    // --- 베이스(triangle, 박마다 어택): 루트/5도 번갈아 ---
    const beatIndexGlobal = Math.floor(t / beatDur);
    const beatInBar = beatIndexGlobal % 4;
    const posInBeat = t - beatIndexGlobal * beatDur;
    const beatFrac = posInBeat / beatDur;
    {
      const useFifth = beatInBar === 1 || beatInBar === 3;
      const bassMidi = chord.bass + bassOctShift + (useFifth ? 7 : 0);
      const bf = midiToFreq(bassMidi);
      const tri = triangle(bf * posInBeat); // 박 시작 기준 위상(연속성 무관, 엔벨로프가 감춤)
      const attack = Math.min(posInBeat / 0.006, 1); // 6ms 어택 램프(클릭 방지)
      const decay = Math.exp(-3.2 * beatFrac);
      const bassAmp = tri * attack * decay * BASS_MIX;
      sL += bassAmp;
      sR += bassAmp;
    }

    // --- 킥(1·3박): 저역 스윕 sine ---
    const isKickBeat = beatInBar === 0 || beatInBar === 2;
    if (isKickBeat) {
      if (beatIndexGlobal !== lastKickBeat) {
        kickPhase = 0; // 새 킥 트리거 → 위상 리셋(깨끗한 어택)
        lastKickBeat = beatIndexGlobal;
      }
      const kf = 45 + 90 * Math.exp(-35 * posInBeat); // 120Hz→45Hz 스윕
      kickPhase += (2 * Math.PI * kf) / SAMPLE_RATE;
      const kEnv = Math.exp(-24 * posInBeat);
      const kick = Math.sin(kickPhase) * kEnv * KICK_MIX;
      sL += kick;
      sR += kick;
    }

    // --- 하이햇(오프비트 8분, 옵션 16분 고스트): 짧은 노이즈 틱 ---
    const eighthIndex = Math.floor(t / eighthDur);
    const posInEighth = t - eighthIndex * eighthDur;
    const offbeat = eighthIndex % 2 === 1;
    if (offbeat || ghostHats) {
      const n = noise() * 2 - 1;
      const gain = offbeat ? 1 : 0.4; // 고스트는 작게
      const hEnv = Math.exp(-70 * posInEighth);
      const hat = n * hEnv * HAT_MIX * gain;
      // 8분마다 좌우 살짝 번갈아 → 폭감.
      const hp = pan(eighthIndex % 2 === 0 ? -0.25 : 0.25);
      sL += hat * hp.l;
      sR += hat * hp.r;
    }

    left[i] = sL;
    right[i] = sR;
  }

  // 피크 정규화(-1..1, 헤드룸 0.95). NaN/무음 방어.
  let peak = 0;
  for (let i = 0; i < totalSamples; i++) {
    const al = Math.abs(left[i]);
    const ar = Math.abs(right[i]);
    if (Number.isFinite(al) && al > peak) peak = al;
    if (Number.isFinite(ar) && ar > peak) peak = ar;
  }
  const scale = peak > 0 ? 0.95 / peak : 1;

  // 인터리브 16-bit PCM(LE)로 변환.
  const dataSize = totalSamples * CHANNELS * (BIT_DEPTH / 8);
  const buffer = Buffer.alloc(44 + dataSize);
  writeWavHeader(buffer, dataSize);

  let offset = 44;
  for (let i = 0; i < totalSamples; i++) {
    buffer.writeInt16LE(floatToInt16(left[i] * scale), offset);
    buffer.writeInt16LE(floatToInt16(right[i] * scale), offset + 2);
    offset += 4;
  }

  return { buffer, mimeType: "audio/wav" };
}

/** RIFF/WAVE 헤더(44바이트)를 buffer 앞에 직접 기록. */
function writeWavHeader(buffer, dataSize) {
  const byteRate = SAMPLE_RATE * CHANNELS * (BIT_DEPTH / 8);
  const blockAlign = CHANNELS * (BIT_DEPTH / 8);
  buffer.write("RIFF", 0, "ascii");
  buffer.writeUInt32LE(36 + dataSize, 4); // ChunkSize
  buffer.write("WAVE", 8, "ascii");
  buffer.write("fmt ", 12, "ascii");
  buffer.writeUInt32LE(16, 16); // Subchunk1Size(PCM)
  buffer.writeUInt16LE(1, 20); // AudioFormat = PCM
  buffer.writeUInt16LE(CHANNELS, 22);
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(byteRate, 28);
  buffer.writeUInt16LE(blockAlign, 32);
  buffer.writeUInt16LE(BIT_DEPTH, 34);
  buffer.write("data", 36, "ascii");
  buffer.writeUInt32LE(dataSize, 40); // Subchunk2Size
}

/** 삼각파(phase 단위=cycle). 위상 정수화 없이 -1..1 반환. */
function triangle(cycles) {
  const p = cycles - Math.floor(cycles); // 0..1
  return 4 * Math.abs(p - 0.5) - 1;
}

/** -1..1 float → clamp 후 16-bit 정수. NaN은 0으로. */
function floatToInt16(x) {
  if (!Number.isFinite(x)) return 0;
  const c = x < -1 ? -1 : x > 1 ? 1 : x;
  return Math.max(-32768, Math.min(32767, Math.round(c * 32767)));
}

function clamp(x, lo, hi) {
  return x < lo ? lo : x > hi ? hi : x;
}
