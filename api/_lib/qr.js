import QRCode from "qrcode";
import sharp from "sharp";
import { locateEmptyBox, WHITE_MIN_CHANNEL, WHITE_MAX_SPREAD } from "./qr-locate.js";

/** 방어적 입력 검증용 공통 에러. */
function badInput(message) {
  return { status: 500, code: "INTERNAL", message };
}

export async function makeQrBuffer(text, { size = 320, margin = 1, light = "#FFFFFF" } = {}) {
  if (typeof text !== "string" || text.length === 0) {
    throw badInput("QR로 만들 링크가 올바르지 않아요.");
  }
  // 크기/여백을 안전 범위로 보정(음수·비정상 입력 방어).
  const width = Math.max(64, Math.min(2048, Math.round(Number(size) || 320)));
  const qrMargin = Math.max(0, Math.min(16, Math.round(Number(margin) || 0)));
  const lightColor =
    typeof light === "string" && /^#[0-9a-fA-F]{6}$/.test(light) ? light : "#FFFFFF";

  return QRCode.toBuffer(text, {
    type: "png",
    width,
    margin: qrMargin,
    color: { dark: "#0F172A", light: lightColor },
  });
}

export async function bakeQrIntoPoster(
  posterPngBuffer,
  qrPngBuffer,
  { marginRatio = 0.04, cardRatio = 0.24 } = {}
) {
  if (!Buffer.isBuffer(posterPngBuffer) || posterPngBuffer.length === 0) {
    throw badInput("포스터 이미지를 불러오지 못했어요.");
  }
  if (!Buffer.isBuffer(qrPngBuffer) || qrPngBuffer.length === 0) {
    throw badInput("QR 이미지를 만들지 못했어요.");
  }

  // 비율 방어(안전 범위로 클램프).
  const cardR = Math.max(0.1, Math.min(0.5, Number(cardRatio) || 0.24));
  const marginR = Math.max(0, Math.min(0.2, Number(marginRatio) || 0.04));

  const poster = sharp(posterPngBuffer);
  const meta = await poster.metadata();
  const pw = meta.width;
  const ph = meta.height;
  if (!pw || !ph) {
    throw badInput("포스터 이미지 크기를 읽지 못했어요.");
  }

  // 카드가 기준 프리미티브: 정사각 = 포스터 폭의 cardR.
  let margin = Math.round(pw * marginR);
  let cardSize = Math.round(pw * cardR);
  // 안전 보정: 카드+여백이 포스터를 벗어나지 않도록 상한.
  const maxCard = Math.min(pw, ph) - margin * 2;
  if (cardSize > maxCard) {
    // 클램프 발동 = 포스터가 극단적 비율(예: 아주 납작한 가로형) — 좌표 전제가 흔들리는 신호.
    console.warn(`[qr] card size ${cardSize} clamped to ${Math.max(64, maxCard)} (poster ${pw}x${ph})`);
    cardSize = Math.max(64, maxCard);
  }

  // 카드 안쪽 균등 흰 여백(quiet-zone) → QR은 정중앙 정사각.
  const pad = Math.max(4, Math.round(cardSize * 0.08));
  const qrSize = Math.max(16, cardSize - pad * 2);
  // 폴라로이드 톤: 살짝 둥근 모서리 + 은은한 드롭섀도.
  const radius = Math.max(4, Math.round(cardSize * 0.06));
  const blur = Math.max(2, Math.round(cardSize * 0.06));
  const offset = Math.max(1, Math.round(cardSize * 0.025));
  // 그림자 번짐 여유 — bleed ≈ 0.145·cardSize ≈ 0.035·W < 4% 여백이라 마진을 넘지 않음.
  const bleed = blur * 2 + offset;
  const sprite = cardSize + bleed * 2;

  // QR을 카드 안쪽 크기로 리사이즈(정사각).
  const resizedQr = await sharp(qrPngBuffer)
    .resize(qrSize, qrSize, { fit: "fill" })
    .png()
    .toBuffer();

  // 드롭섀도: 어두운 라운드 사각을 블러 처리해 우하향 오프셋.
  const shadowSvg = Buffer.from(
    `<svg width="${sprite}" height="${sprite}" xmlns="http://www.w3.org/2000/svg">` +
      `<rect x="${bleed + offset}" y="${bleed + offset}" width="${cardSize}" height="${cardSize}" ` +
      `rx="${radius}" ry="${radius}" fill="#0F172A" fill-opacity="0.18"/>` +
      `</svg>`
  );
  const shadow = await sharp(shadowSvg).blur(blur).png().toBuffer();

  // 흰 폴라로이드 카드(패널과 동일한 톤의 가는 헤어라인 테두리).
  const cardSvg = Buffer.from(
    `<svg width="${cardSize}" height="${cardSize}" xmlns="http://www.w3.org/2000/svg">` +
      `<rect x="1" y="1" width="${cardSize - 2}" height="${cardSize - 2}" ` +
      `rx="${radius}" ry="${radius}" fill="#FFFFFF" ` +
      `stroke="#0F172A" stroke-opacity="0.10" stroke-width="2"/>` +
      `</svg>`
  );

  // 그림자 + 카드 + 정중앙 QR을 하나의 스프라이트로 선합성(카드 좌상단 = (bleed, bleed)).
  const composed = await sharp({
    create: {
      width: sprite,
      height: sprite,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([
      { input: shadow, top: 0, left: 0 },
      { input: cardSvg, top: bleed, left: bleed },
      { input: resizedQr, top: bleed + pad, left: bleed + pad },
    ])
    .png()
    .toBuffer();

  // 카드(스프라이트가 아니라) 기준 좌표: 카드 좌상단 = (pw-cardSize-margin, ph-cardSize-margin).
  // 그림자 bleed가 카드 바깥으로 나가도록 -bleed 만큼 당긴 뒤 음수 방지 클램프.
  const cardLeft = pw - cardSize - margin;
  const cardTop = ph - cardSize - margin;
  const left = Math.max(0, cardLeft - bleed);
  const top = Math.max(0, cardTop - bleed);

  return sharp(posterPngBuffer)
    .composite([{ input: composed, top, left }])
    .png()
    .toBuffer();
}

// bakeQrIntoBox의 상자 안쪽 균등 여백 비율(상자 한 변의 10%).
// 모델이 그린 상자에는 이미 자체 테두리·질감이 있으므로 QR quiet-zone을
// 넉넉히 확보한다. deploy-qr가 makeQrBuffer size 산정에 같은 값을 쓴다.
export const BOX_PAD_RATIO = 0.1;

export async function sampleBoxTone(posterPngBuffer, box) {
  try {
    if (!Buffer.isBuffer(posterPngBuffer) || posterPngBuffer.length === 0) return "#FFFFFF";
    const left = Math.round(Number(box && box.left));
    const top = Math.round(Number(box && box.top));
    const size = Math.round(Number(box && box.size));
    if (!Number.isFinite(left) || !Number.isFinite(top) || !Number.isFinite(size) || size < 32) {
      return "#FFFFFF";
    }
    const pad = Math.max(4, Math.round(size * BOX_PAD_RATIO));
    const inner = Math.max(16, size - pad * 2);
    // 주의: sharp의 .stats()는 파이프라인 연산(extract 등)을 무시하고 원본 전체를
    // 계산하므로 쓸 수 없다 — 영역을 raw로 뽑아 직접 평균 낸다.
    const { data, info } = await sharp(posterPngBuffer)
      .extract({ left: left + pad, top: top + pad, width: inner, height: inner })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const ch = info.channels;
    const n = info.width * info.height;
    if (!ch || !n || data.length < n * ch) return "#FFFFFF";
    let sr = 0;
    let sg = 0;
    let sb = 0;
    for (let i = 0; i < n; i++) {
      const p = i * ch;
      const r = data[p];
      sr += r;
      // grayscale(1채널) 원본이면 R=G=B로 간주.
      sg += ch >= 3 ? data[p + 1] : r;
      sb += ch >= 3 ? data[p + 2] : r;
    }
    const hex = (v) =>
      Math.max(0, Math.min(255, Math.round(v / n)))
        .toString(16)
        .padStart(2, "0");
    return `#${hex(sr)}${hex(sg)}${hex(sb)}`;
  } catch {
    return "#FFFFFF";
  }
}

const RESERVED_HALO_RATIO = 0.3; // 카드 한 변 대비 위/왼쪽 확장 비율

/**
 * 포스터 하단 바깥 여백(가장 아래 1.5% 행)의 **채널별 중앙값** 색을 샘플링한다.
 * 평균이 아니라 중앙값을 쓰는 이유: 여백에 서명·그림자 같은 어두운 픽셀이 섞여도 흔들리지 않는다.
 * 어떤 이유로든 실패하면 null(호출부가 덮어쓰기를 건너뛴다).
 * @param {Buffer} posterPngBuffer
 * @returns {Promise<{r:number,g:number,b:number}|null>}
 */
export async function samplePaperTone(posterPngBuffer) {
  try {
    const meta = await sharp(posterPngBuffer).metadata();
    const pw = meta.width;
    const ph = meta.height;
    if (!pw || !ph) return null;
    const bandH = Math.max(4, Math.round(ph * 0.015));
    const top = ph - bandH;
    if (top < 0) return null;
    const { data, info } = await sharp(posterPngBuffer)
      .extract({ left: 0, top, width: pw, height: bandH })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const ch = info.channels;
    const n = info.width * info.height;
    if (!ch || !n || data.length < n * ch) return null;

    const hist = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
    for (let i = 0; i < n; i++) {
      const p = i * ch;
      const r = data[p];
      hist[0][r] += 1;
      hist[1][ch >= 3 ? data[p + 1] : r] += 1;
      hist[2][ch >= 3 ? data[p + 2] : r] += 1;
    }
    const median = (h) => {
      const half = n / 2;
      let acc = 0;
      for (let v = 0; v < 256; v++) {
        acc += h[v];
        if (acc >= half) return v;
      }
      return 255;
    };
    return { r: median(hist[0]), g: median(hist[1]), b: median(hist[2]) };
  } catch {
    return null;
  }
}

export async function paintReservedArea(
  posterPngBuffer,
  { marginRatio = 0.04, cardRatio = 0.24, haloRatio = RESERVED_HALO_RATIO } = {}
) {
  if (!Buffer.isBuffer(posterPngBuffer) || posterPngBuffer.length === 0) {
    return { buffer: posterPngBuffer, painted: false };
  }
  try {
    const meta = await sharp(posterPngBuffer).metadata();
    const pw = meta.width;
    const ph = meta.height;
    if (!pw || !ph) return { buffer: posterPngBuffer, painted: false };

    const cardR = Math.max(0.1, Math.min(0.5, Number(cardRatio) || 0.24));
    const marginR = Math.max(0, Math.min(0.2, Number(marginRatio) || 0.04));
    const haloR = Math.max(0, Math.min(1, Number(haloRatio) || 0));

    const cardSize = Math.round(pw * cardR);
    const margin = Math.round(pw * marginR);
    const halo = Math.round(cardSize * haloR);
    const feather = Math.max(2, Math.round(cardSize * 0.12));
    const left = Math.max(0, pw - cardSize - margin - halo - feather);
    const top = Math.max(0, ph - cardSize - margin - halo - feather);
    const width = pw - left;
    const height = ph - top;
    if (width < 16 || height < 16) return { buffer: posterPngBuffer, painted: false };

    const tone = await samplePaperTone(posterPngBuffer);
    if (!tone) return { buffer: posterPngBuffer, painted: false };

    // 가장자리 페더링: 위/왼쪽 경계에서 알파를 0 → 255로 서서히 올린다.
    // 샘플한 종이 톤은 포스터 하단 여백 기준이라 국소 조명(비네팅)과 미세하게 어긋나는데,
    // 딱딱한 경계로 칠하면 그 차이가 직사각형 자국으로 보인다. 오른쪽·아래는 포스터
    // 가장자리에 붙어 있어 페더가 필요 없다.
    const rgba = Buffer.alloc(width * height * 4);
    for (let y = 0; y < height; y++) {
      const ay = Math.min(1, y / feather);
      for (let x = 0; x < width; x++) {
        const a = Math.min(ay, Math.min(1, x / feather));
        const p = (y * width + x) * 4;
        rgba[p] = tone.r;
        rgba[p + 1] = tone.g;
        rgba[p + 2] = tone.b;
        rgba[p + 3] = Math.round(a * 255);
      }
    }
    const patch = await sharp(rgba, { raw: { width, height, channels: 4 } })
      .png()
      .toBuffer();

    const buffer = await sharp(posterPngBuffer)
      .composite([{ input: patch, top, left }])
      .png()
      .toBuffer();
    return { buffer, painted: true, rect: { left, top, width, height } };
  } catch {
    return { buffer: posterPngBuffer, painted: false };
  }
}

/**
 * 포스터에 "이미 그려져 있는 흰 빈 상자"(qr-locate.js locateEmptyBox 결과)
 * 안쪽에 QR만 정중앙 합성한다.
 *
 * bakeQrIntoPoster와 달리 흰 카드·그림자를 추가로 그리지 않는다 — 모델이
 * 그린 상자 자체가 카드 역할(테두리·그림자 포함)을 이미 하고 있기 때문.
 * 여기에 카드를 또 얹으면 이중 윤곽·이중 그림자가 생긴다.
 *
 * @param {Buffer} posterPngBuffer - 원본 포스터 PNG.
 * @param {Buffer} qrPngBuffer - makeQrBuffer 결과 등 QR PNG.
 * @param {{ left: number, top: number, size: number }} box - 탐지된 상자(풀해상도 픽셀 좌표, 정사각).
 * @returns {Promise<Buffer>} QR이 구워진 PNG 버퍼.
 */
export async function bakeQrIntoBox(posterPngBuffer, qrPngBuffer, box) {
  if (!Buffer.isBuffer(posterPngBuffer) || posterPngBuffer.length === 0) {
    throw badInput("포스터 이미지를 불러오지 못했어요.");
  }
  if (!Buffer.isBuffer(qrPngBuffer) || qrPngBuffer.length === 0) {
    throw badInput("QR 이미지를 만들지 못했어요.");
  }
  const left = Math.round(Number(box && box.left));
  const top = Math.round(Number(box && box.top));
  const size = Math.round(Number(box && box.size));
  if (!Number.isFinite(left) || !Number.isFinite(top) || !Number.isFinite(size) || size < 32) {
    throw badInput("QR을 배치할 상자 좌표가 올바르지 않아요.");
  }

  const meta = await sharp(posterPngBuffer).metadata();
  const pw = meta.width;
  const ph = meta.height;
  if (!pw || !ph) {
    throw badInput("포스터 이미지 크기를 읽지 못했어요.");
  }
  // 상자가 포스터 안에 완전히 들어와야 한다(탐지기가 보장하지만 방어).
  if (left < 0 || top < 0 || left + size > pw || top + size > ph) {
    throw badInput("QR을 배치할 상자 좌표가 올바르지 않아요.");
  }

  // 상자 안쪽 균등 여백(quiet-zone) → QR은 정중앙 정사각.
  const pad = Math.max(4, Math.round(size * BOX_PAD_RATIO));
  const qrSize = Math.max(16, size - pad * 2);
  const resizedQr = await sharp(qrPngBuffer)
    .resize(qrSize, qrSize, { fit: "fill" })
    .png()
    .toBuffer();

  // 정중앙 배치(홀수 픽셀 잔차까지 균등 분배).
  const qrLeft = left + Math.round((size - qrSize) / 2);
  const qrTop = top + Math.round((size - qrSize) / 2);

  return sharp(posterPngBuffer)
    .composite([{ input: resizedQr, top: qrTop, left: qrLeft }])
    .png()
    .toBuffer();
}

const FLATTEN_RING_RATIO = 0.08; // 평탄화 사각형 바깥 링 두께(국소 종이 톤 샘플링)
const FLATTEN_PAD_RATIO = 0.1;
const FLATTEN_FEATHER_RATIO = 0.06; // 확장 사각형 한 변 대비 페더 폭

/**
 * 색을 qr-locate 흰색 게이트 안쪽(여유 포함)으로 끌어올린다.
 * 게이트: min(R,G,B) ≥ WHITE_MIN_CHANNEL(235) && max−min ≤ WHITE_MAX_SPREAD(10).
 * JPEG 재인코딩 노이즈를 감안해 각각 +3 / −3의 여유를 둔다.
 * @param {{r:number,g:number,b:number}} tone
 * @returns {{r:number,g:number,b:number}}
 */
export function detectorSafeTone({ r, g, b }) {
  const floor = Math.min(255, WHITE_MIN_CHANNEL + 3);
  let c = [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(Number(v) || 0))));
  c = c.map((v) => Math.max(v, floor));
  const mx = Math.max(...c);
  const mn = Math.min(...c);
  const allow = Math.max(0, WHITE_MAX_SPREAD - 3);
  if (mx - mn > allow) {
    c = c.map((v) => Math.round(mx - ((mx - v) * allow) / (mx - mn)));
  }
  return { r: c[0], g: c[1], b: c[2] };
}

/**
 * 상자 바깥 링(상자를 둘러싼 띠)의 채널별 중앙값 색을 샘플링한다.
 * 전역 하단 여백(samplePaperTone)보다 국소 비네팅을 잘 따라간다.
 * 실패하면 null.
 */
async function sampleRingTone(posterPngBuffer, rect) {
  try {
    const meta = await sharp(posterPngBuffer).metadata();
    const pw = meta.width;
    const ph = meta.height;
    if (!pw || !ph) return null;
    const band = Math.max(4, Math.round(Math.max(rect.width, rect.height) * FLATTEN_RING_RATIO));
    const left = Math.max(0, rect.left - band);
    const top = Math.max(0, rect.top - band);
    const right = Math.min(pw, rect.left + rect.width + band);
    const bottom = Math.min(ph, rect.top + rect.height + band);
    const width = right - left;
    const height = bottom - top;
    if (width < 8 || height < 8) return null;

    const { data, info } = await sharp(posterPngBuffer)
      .extract({ left, top, width, height })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const ch = info.channels;
    if (!ch) return null;

    // 링(= 추출 영역 − 평탄화 사각형)만 히스토그램에 넣는다.
    const bx0 = rect.left - left;
    const by0 = rect.top - top;
    const bx1 = bx0 + rect.width;
    const by1 = by0 + rect.height;
    const hist = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
    let n = 0;
    for (let y = 0; y < info.height; y++) {
      const inRowBox = y >= by0 && y < by1;
      for (let x = 0; x < info.width; x++) {
        if (inRowBox && x >= bx0 && x < bx1) continue;
        const p = (y * info.width + x) * ch;
        const r = data[p];
        hist[0][r] += 1;
        hist[1][ch >= 3 ? data[p + 1] : r] += 1;
        hist[2][ch >= 3 ? data[p + 2] : r] += 1;
        n += 1;
      }
    }
    if (n < 64) return null;
    const median = (h) => {
      const half = n / 2;
      let acc = 0;
      for (let v = 0; v < 256; v++) {
        acc += h[v];
        if (acc >= half) return v;
      }
      return 255;
    };
    return { r: median(hist[0]), g: median(hist[1]), b: median(hist[2]) };
  } catch {
    return null;
  }
}

/**
 * 포스터 우하단의 순백 플레이스홀더 카드를 주변 종이 톤으로 평탄화한다.
 * 탐지·샘플링·합성 중 무엇이든 실패하면 **원본 버퍼를 그대로** 돌려준다
 * (이 정리 작업이 포스터 생성 자체를 막으면 안 된다).
 *
 * @param {Buffer} posterPngBuffer 모델이 만든 포스터 버퍼.
 * @returns {Promise<{buffer: Buffer, flattened: boolean, box?: {left:number,top:number,size:number}, tone?: {r:number,g:number,b:number}}>}
 */
export async function flattenPlaceholderCard(posterPngBuffer) {
  if (!Buffer.isBuffer(posterPngBuffer) || posterPngBuffer.length === 0) {
    return { buffer: posterPngBuffer, flattened: false };
  }
  try {
    const located = await locateEmptyBox(posterPngBuffer);
    if (!located.found) {
      console.log("[poster] placeholder card not detected — poster kept as-is");
      return { buffer: posterPngBuffer, flattened: false };
    }
    const box = located.box;

    const meta = await sharp(posterPngBuffer).metadata();
    const pw = meta.width;
    const ph = meta.height;
    if (!pw || !ph) return { buffer: posterPngBuffer, flattened: false };

    const padCap = Math.floor((pw * 0.44 - box.size) / 2);
    const cap = padCap >= 2 ? padCap : Infinity;
    const pad = Math.max(2, Math.min(Math.round(box.size * FLATTEN_PAD_RATIO), cap));
    const left = Math.max(0, box.left - pad);
    const top = Math.max(0, box.top - pad);
    const right = Math.min(pw, box.left + box.size + pad);
    const bottom = Math.min(ph, box.top + box.size + pad);
    const width = right - left;
    const height = bottom - top;
    if (width < 16 || height < 16) return { buffer: posterPngBuffer, flattened: false };
    const rect = { left, top, width, height };

    const local = (await sampleRingTone(posterPngBuffer, rect)) || (await samplePaperTone(posterPngBuffer));
    if (!local) return { buffer: posterPngBuffer, flattened: false };
    const tone = detectorSafeTone(local);

    // 페더는 확장 띠(pad) 안쪽에서만 일어나게 한다 — 탐지 상자 본체는 항상 완전 불투명이라
    // 순백 픽셀이 반투명으로 비쳐 남지 않는다.
    const feather = Math.max(2, Math.min(Math.round(pad * 0.6), Math.round(Math.min(width, height) * FLATTEN_FEATHER_RATIO)));
    const rgba = Buffer.alloc(width * height * 4);
    for (let y = 0; y < height; y++) {
      const ay = Math.min(1, Math.min(y, height - 1 - y) / feather);
      for (let x = 0; x < width; x++) {
        const a = Math.min(ay, Math.min(1, Math.min(x, width - 1 - x) / feather));
        const p = (y * width + x) * 4;
        rgba[p] = tone.r;
        rgba[p + 1] = tone.g;
        rgba[p + 2] = tone.b;
        rgba[p + 3] = Math.round(a * 255);
      }
    }
    const patch = await sharp(rgba, { raw: { width, height, channels: 4 } })
      .png()
      .toBuffer();
    const buffer = await sharp(posterPngBuffer)
      .composite([{ input: patch, left, top }])
      .png()
      .toBuffer();
    // 관측성: 이 단계가 조용히 꺼지면(=탐지 0%) 다시 흰 사각형이 학생에게 나간다.
    console.log(
      `[poster] placeholder card flattened box=${box.left},${box.top},${box.size} rect=${width}x${height}`
    );
    return { buffer, flattened: true, box, rect, tone };
  } catch {
    return { buffer: posterPngBuffer, flattened: false };
  }
}
