import sharp from "sharp";

// 분석 해상도: 폭 ~400px이면 1536px 포스터 기준 1분석픽셀 ≈ 3.8원본픽셀.
// 상자 폭이 최소 15%(≈58분석픽셀)이므로 충분한 해상도이고, flood fill 비용은
// 400×533 ≈ 21만 픽셀로 서버리스에서 무시할 수준.
export const ANALYSIS_WIDTH = 400;

export const WHITE_MIN_CHANNEL = 235;
export const WHITE_MAX_SPREAD = 10;

const SEARCH_MIN_X_RATIO = 0.45;
const SEARCH_MIN_Y_RATIO = 0.45;

const MIN_BOX_WIDTH_RATIO = 0.15;
const MAX_BOX_WIDTH_RATIO = 0.45;
// 폴라로이드 상자는 정사각 근처 — 종횡비(w/h) 0.75~1.33 허용(±33%).
const MIN_ASPECT = 0.75;
const MAX_ASPECT = 1.33;
// 충전율(성분 픽셀 수 / 바운딩박스 면적) ≥ 0.85: 속이 꽉 찬 사각형만 "solid"
// 후보로 통과. 노이즈 낀 사진 패널·글자 위 하이라이트처럼 구멍 뚫린 성분을
// 배제한다. (이 게이트에서 탈락한 성분은 아래 프레임 링 규칙으로 한 번 더 검사.)
const MIN_FILL_RATIO = 0.85;
const MIN_CENTER_RATIO = 0.55;

const RING_EDGE_BAND_RATIO = 0.18; // 가장자리 밴드 두께 = bbox 짧은 변의 18%
const MIN_RING_EDGE_RATIO = 0.8; // 성분 픽셀의 ≥80%가 가장자리 밴드에 집중해야 링
const MAX_RING_CENTER_FILL = 0.15; // bbox 중앙 50% 영역의 성분 픽셀 밀도 ≤ 0.15(내부 공백)
// 4변 각각에 대해, 해당 변 밴드에서 성분 픽셀이 변 길이의 ≥70%를 덮어야 한다.
// (스펙 (b)·(c)만으로는 ㄱ자·ㄷ자 장식(가장자리 집중·중앙 공백 모두 충족)이
// 통과할 수 있어, "닫힌 프레임"임을 강제하는 조건을 추가한 것.)
const MIN_RING_SIDE_COVERAGE = 0.7;

const TRIM_MIN_EDGE_DENSITY = 0.6;

export const ADAPTIVE_TARGET_RATIO = 0.22;
// 임계값 상한. 252를 넘기면 JPEG 재인코딩 노이즈가 낀 순백 카드마저 깎여 나간다.
export const ADAPTIVE_MAX_WHITE = 252;
const ADAPTIVE_MIN_MEAN = 240;
const ADAPTIVE_MAX_SD = 4.0;

const SPEC_CENTER_X_RATIO = 0.84;
const SPEC_CENTER_BOTTOM_RATIO = 0.16; // 하단에서 위로, **폭** 기준
const MAX_SPEC_CENTER_ERROR_RATIO = 0.15;

const RING_BAND = 5; // 링 두께(분석픽셀, 4~6 권장 범위의 중앙) ≈ 원본 19px
const PAPER_MIN_CHANNEL = 200; // 종이 톤: 충분히 밝고
const PAPER_MAX_SPREAD = 30; //            저채도(크림·아이보리 포함, 사진 중간톤 배제)
const MIN_PAPER_RING_RATIO = 0.5; // 링 표본 중 종이 톤 비율이 이 미만이면 기각

/** 픽셀 p(=바이트 오프셋)의 min/max 채널. grayscale(1채널)이면 R=G=B로 간주. */
function channelMinMax(data, p, channels) {
  const r = data[p];
  const g = channels >= 3 ? data[p + 1] : r;
  const b = channels >= 3 ? data[p + 2] : r;
  const min = r < g ? (r < b ? r : b) : g < b ? g : b;
  const max = r > g ? (r > b ? r : b) : g > b ? g : b;
  return { min, max };
}

/**
 * "종이 흰색" 마스크를 만든다: min(R,G,B) ≥ whiteMin && (max−min) ≤ WHITE_MAX_SPREAD.
 * 탐색 영역(x ≥ x0, y ≥ y0) 안에서만 1이고 그 밖은 항상 0이라 성분이 영역 밖으로 번지지 않는다.
 * (1·3차 패스가 임계값만 바꿔 공유한다 — 로직 중복이 갈라지면 3차만 조용히 달라진다.)
 */
function buildWhiteMask(data, w, h, channels, x0, y0, whiteMin) {
  const mask = new Uint8Array(w * h);
  for (let y = y0; y < h; y++) {
    const rowBase = y * w;
    for (let x = x0; x < w; x++) {
      const { min, max } = channelMinMax(data, (rowBase + x) * channels, channels);
      if (min >= whiteMin && max - min <= WHITE_MAX_SPREAD) mask[rowBase + x] = 1;
    }
  }
  return mask;
}

/**
 * 3차 캐스케이드용 적응 흰색 임계값을 고른다(호출당 1회, 추가 디코드 없음).
 *
 * 탐색 사분면에서 저채도(spread ≤ WHITE_MAX_SPREAD) 픽셀의 min 채널 히스토그램을 만들고,
 * t=255에서 아래로 누적하다 사분면 점유율이 target을 넘는 순간 min(ADAPTIVE_MAX_WHITE, t+1)을
 * 돌려준다 = "가장 밝은 target만큼만 흰색으로 인정" → 배경 종이를 마스크에서 떼어낸다.
 * 끝까지 target을 못 넘으면 WHITE_MIN_CHANNEL을 그대로 돌려준다(= 3차 무의미 → 호출부가 skip).
 *
 * @returns {number} WHITE_MIN_CHANNEL 이상 ADAPTIVE_MAX_WHITE 이하의 임계값.
 */
function pickAdaptiveWhiteMin(data, w, h, channels, x0, y0, target = ADAPTIVE_TARGET_RATIO) {
  const hist = new Int32Array(256);
  let total = 0;
  for (let y = y0; y < h; y++) {
    const rowBase = y * w;
    for (let x = x0; x < w; x++) {
      const { min, max } = channelMinMax(data, (rowBase + x) * channels, channels);
      total++;
      if (max - min <= WHITE_MAX_SPREAD) hist[min]++;
    }
  }
  if (total === 0) return WHITE_MIN_CHANNEL;
  let cum = 0;
  for (let t = 255; t >= WHITE_MIN_CHANNEL; t--) {
    cum += hist[t];
    if (cum / total > target) return Math.min(ADAPTIVE_MAX_WHITE, t + 1);
  }
  return WHITE_MIN_CHANNEL;
}

function looksBlankInside(data, w, h, channels, minX, maxX, minY, maxY) {
  const cbw = maxX - minX + 1;
  const cbh = maxY - minY + 1;
  const ix0 = Math.max(0, Math.round(minX + cbw * 0.1));
  const ix1 = Math.min(w - 1, Math.round(maxX - cbw * 0.1));
  const iy0 = Math.max(0, Math.round(minY + cbh * 0.1));
  const iy1 = Math.min(h - 1, Math.round(maxY - cbh * 0.1));
  let n = 0;
  let s = 0;
  let s2 = 0;
  for (let y = iy0; y <= iy1; y++) {
    const rowBase = y * w;
    for (let x = ix0; x <= ix1; x++) {
      const p = (rowBase + x) * channels;
      const r = data[p];
      const g = channels >= 3 ? data[p + 1] : r;
      const b = channels >= 3 ? data[p + 2] : r;
      const gray = (r * 299 + g * 587 + b * 114) / 1000;
      n++;
      s += gray;
      s2 += gray * gray;
    }
  }
  if (n < 16) return false;
  const mean = s / n;
  const sd = Math.sqrt(Math.max(0, s2 / n - mean * mean));
  return mean >= ADAPTIVE_MIN_MEAN && sd <= ADAPTIVE_MAX_SD;
}

function adaptiveEnabled() {
  return !/^(off|none|false|0)$/i.test(String(process.env.QR_LOCATE_ADAPTIVE ?? "").trim());
}

function erodeMask(mask, w, h) {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const rowBase = y * w;
    for (let x = 0; x < w; x++) {
      const i = rowBase + x;
      if (!mask[i]) continue;
      if (
        x > 0 && mask[i - 1] &&
        x < w - 1 && mask[i + 1] &&
        y > 0 && mask[i - w] &&
        y < h - 1 && mask[i + w]
      ) {
        out[i] = 1;
      }
    }
  }
  return out;
}

/**
 * fill 게이트 탈락 성분이 "그려진 프레임 링"인지 판정한다.
 * 전제: 크기·종횡비·중심 게이트는 이미 통과한 성분.
 *
 * @param {Int32Array} pixels - 성분 픽셀 인덱스 목록(앞 count개만 유효).
 * @returns {boolean} (a) 성분 픽셀 ≥80%가 bbox 가장자리 밴드(짧은 변의 18% 두께)에
 *   집중되고, (b) bbox 중앙 50% 영역의 성분 픽셀 밀도가 ≤0.15이며, (c) 4변 모두
 *   변 길이의 ≥70%를 덮으면(닫힌 프레임) true.
 */
function isFrameRing(pixels, count, minX, maxX, minY, maxY, w) {
  const cbw = maxX - minX + 1;
  const cbh = maxY - minY + 1;
  const band = Math.max(1, Math.round(Math.min(cbw, cbh) * RING_EDGE_BAND_RATIO));

  // 중앙 50% 영역(각 축의 가운데 절반).
  const cx0 = minX + Math.floor(cbw * 0.25);
  const cx1 = minX + Math.ceil(cbw * 0.75) - 1;
  const cy0 = minY + Math.floor(cbh * 0.25);
  const cy1 = minY + Math.ceil(cbh * 0.75) - 1;
  const centerArea = Math.max(1, (cx1 - cx0 + 1) * (cy1 - cy0 + 1));

  let edgeCount = 0;
  let centerCount = 0;
  // 변별 커버리지: 상/하 밴드는 열 단위, 좌/우 밴드는 행 단위로 존재 여부 기록.
  const topCols = new Uint8Array(cbw);
  const bottomCols = new Uint8Array(cbw);
  const leftRows = new Uint8Array(cbh);
  const rightRows = new Uint8Array(cbh);

  for (let i = 0; i < count; i++) {
    const idx = pixels[i];
    const py = (idx / w) | 0;
    const px = idx - py * w;
    const nearL = px - minX < band;
    const nearR = maxX - px < band;
    const nearT = py - minY < band;
    const nearB = maxY - py < band;
    if (nearL || nearR || nearT || nearB) edgeCount++;
    if (nearT) topCols[px - minX] = 1;
    if (nearB) bottomCols[px - minX] = 1;
    if (nearL) leftRows[py - minY] = 1;
    if (nearR) rightRows[py - minY] = 1;
    if (px >= cx0 && px <= cx1 && py >= cy0 && py <= cy1) centerCount++;
  }

  if (edgeCount / count < MIN_RING_EDGE_RATIO) return false;
  if (centerCount / centerArea > MAX_RING_CENTER_FILL) return false;

  const coverage = (arr) => {
    let s = 0;
    for (let i = 0; i < arr.length; i++) s += arr[i];
    return s / arr.length;
  };
  if (coverage(topCols) < MIN_RING_SIDE_COVERAGE) return false;
  if (coverage(bottomCols) < MIN_RING_SIDE_COVERAGE) return false;
  if (coverage(leftRows) < MIN_RING_SIDE_COVERAGE) return false;
  if (coverage(rightRows) < MIN_RING_SIDE_COVERAGE) return false;
  return true;
}

/**
 * fill 게이트 탈락 성분에서 저밀도 가장자리 행/열을 깎아 "밀도 코어" bbox를
 * 구한다(침식 패스 전용 — 상수 주석 참조). 깎을 것이 없거나 전부 깎이면 null.
 *
 * 밀도 분모는 원 bbox 크기로 고정한다: 행을 깎으면 열 밀도 분모가 줄어드는
 * 상호 의존을 피하고, 항상 "덜 깎는" 보수적 방향이 되게 하기 위함(덜 깎인
 * 결과는 어차피 뒤의 fill 재검사에서 걸러진다).
 *
 * @returns {{count:number,minX:number,maxX:number,minY:number,maxY:number}|null}
 *   count는 트림된 bbox 안에 남은 성분 픽셀 수.
 */
function trimToDenseCore(pixels, count, minX, maxX, minY, maxY, w) {
  const cbw = maxX - minX + 1;
  const cbh = maxY - minY + 1;
  const rowCounts = new Int32Array(cbh);
  const colCounts = new Int32Array(cbw);
  for (let i = 0; i < count; i++) {
    const idx = pixels[i];
    const py = (idx / w) | 0;
    const px = idx - py * w;
    rowCounts[py - minY]++;
    colCounts[px - minX]++;
  }
  let t = 0;
  let b = cbh - 1;
  let l = 0;
  let r = cbw - 1;
  while (t <= b && rowCounts[t] / cbw < TRIM_MIN_EDGE_DENSITY) t++;
  while (b >= t && rowCounts[b] / cbw < TRIM_MIN_EDGE_DENSITY) b--;
  while (l <= r && colCounts[l] / cbh < TRIM_MIN_EDGE_DENSITY) l++;
  while (r >= l && colCounts[r] / cbh < TRIM_MIN_EDGE_DENSITY) r--;
  if (t > b || l > r) return null; // 전부 깎임 — 밀도 코어 없음(성긴 그레인)
  if (t === 0 && b === cbh - 1 && l === 0 && r === cbw - 1) return null; // 깎인 줄 없음 — 재검사 무의미
  const nMinX = minX + l;
  const nMaxX = minX + r;
  const nMinY = minY + t;
  const nMaxY = minY + b;
  let inCount = 0;
  for (let i = 0; i < count; i++) {
    const idx = pixels[i];
    const py = (idx / w) | 0;
    const px = idx - py * w;
    if (px >= nMinX && px <= nMaxX && py >= nMinY && py <= nMaxY) inCount++;
  }
  return { count: inCount, minX: nMinX, maxX: nMaxX, minY: nMinY, maxY: nMaxY };
}

function findBoxCandidate(mask, w, h, x0, y0, allowTrim = false) {
  // 공통 기하 게이트(크기·종횡비·중심). 트림된 bbox 재검사에서도 재사용.
  const passesGeometry = (minX, maxX, minY, maxY) => {
    const cbw = maxX - minX + 1;
    const cbh = maxY - minY + 1;
    const widthRatio = cbw / w;
    if (widthRatio < MIN_BOX_WIDTH_RATIO || widthRatio > MAX_BOX_WIDTH_RATIO) return false;
    const aspect = cbw / cbh;
    if (aspect < MIN_ASPECT || aspect > MAX_ASPECT) return false;
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    if (centerX < w * MIN_CENTER_RATIO || centerY < h * MIN_CENTER_RATIO) return false;
    return true;
  };

  const visited = new Uint8Array(w * h);
  const stack = new Int32Array(w * h); // 최악(전부 흰색)에도 안전한 고정 크기 스택
  const pixels = new Int32Array(w * h); // 현재 성분의 픽셀 목록(링 판정용)
  let bestSolid = null; // 게이트 통과 solid 후보 중 최대 성분
  let bestRing = null; // 링 규칙 통과 후보 중 최대 성분

  for (let y = y0; y < h; y++) {
    for (let x = x0; x < w; x++) {
      const start = y * w + x;
      if (!mask[start] || visited[start]) continue;

      // 새 성분: flood fill로 픽셀 수·바운딩박스·픽셀 목록 집계.
      let count = 0;
      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let sp = 0;
      stack[sp++] = start;
      visited[start] = 1;
      while (sp > 0) {
        const idx = stack[--sp];
        const cy = (idx / w) | 0;
        const cx = idx - cy * w;
        pixels[count++] = idx;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
        // 4-이웃(상하좌우). 마스크가 탐색 영역 밖에서 항상 0이므로
        // 영역 경계 밖으로 번지지 않는다.
        if (cx > 0 && mask[idx - 1] && !visited[idx - 1]) {
          visited[idx - 1] = 1;
          stack[sp++] = idx - 1;
        }
        if (cx < w - 1 && mask[idx + 1] && !visited[idx + 1]) {
          visited[idx + 1] = 1;
          stack[sp++] = idx + 1;
        }
        if (cy > 0 && mask[idx - w] && !visited[idx - w]) {
          visited[idx - w] = 1;
          stack[sp++] = idx - w;
        }
        if (cy < h - 1 && mask[idx + w] && !visited[idx + w]) {
          visited[idx + w] = 1;
          stack[sp++] = idx + w;
        }
      }

      // (1)~(3) 크기 15%~45% · 종횡비 0.75~1.33 · 중심 각 축 55% 이상.
      if (!passesGeometry(minX, maxX, minY, maxY)) continue;
      const cbw = maxX - minX + 1;
      const cbh = maxY - minY + 1;
      // (4) 충전율: 꽉 찬 사각형이면 solid 후보, 아니면 프레임 링 규칙 →
      //     (침식 패스 한정) 저밀도 가장자리 트림 순으로 재검사.
      const fill = count / (cbw * cbh);
      if (fill >= MIN_FILL_RATIO) {
        if (!bestSolid || count > bestSolid.count) {
          bestSolid = { count, minX, maxX, minY, maxY };
        }
      } else if (isFrameRing(pixels, count, minX, maxX, minY, maxY, w)) {
        if (!bestRing || count > bestRing.count) {
          bestRing = { count, minX, maxX, minY, maxY };
        }
      } else if (allowTrim) {
        // 침식 패스 전용: 성긴 그레인 프린지를 깎은 밀도 코어로 전 게이트 재검사.
        const core = trimToDenseCore(pixels, count, minX, maxX, minY, maxY, w);
        if (
          core &&
          passesGeometry(core.minX, core.maxX, core.minY, core.maxY) &&
          core.count / ((core.maxX - core.minX + 1) * (core.maxY - core.minY + 1)) >= MIN_FILL_RATIO
        ) {
          if (!bestSolid || core.count > bestSolid.count) {
            bestSolid = core;
          }
        }
      }
    }
  }

  return bestSolid || bestRing;
}

export async function locateEmptyBox(posterPngBuffer) {
  if (!Buffer.isBuffer(posterPngBuffer) || posterPngBuffer.length === 0) {
    return { found: false };
  }

  // 원본 크기 확보(역매핑용) — 읽기 실패 시 탐지 포기.
  let fullW;
  let fullH;
  try {
    const meta = await sharp(posterPngBuffer).metadata();
    fullW = meta.width;
    fullH = meta.height;
  } catch {
    return { found: false };
  }
  if (!fullW || !fullH) return { found: false };

  // 다운스케일 + 알파 제거 + raw RGB 추출. 다운스케일 평균화는 상자 경계를
  // 최대 1분석픽셀(≈원본 4px) 침식시킬 뿐이라 좌표 오차에 거의 영향 없다.
  let data;
  let w;
  let h;
  let channels;
  try {
    const out = await sharp(posterPngBuffer)
      .resize({ width: Math.min(ANALYSIS_WIDTH, fullW) })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    data = out.data;
    w = out.info.width;
    h = out.info.height;
    channels = out.info.channels; // removeAlpha 후 3 (grayscale 원본이면 sharp가 3ch로 확장하지 않을 수 있어 아래에서 방어)
  } catch {
    return { found: false };
  }
  if (!w || !h || !channels || data.length < w * h * channels) {
    return { found: false };
  }

  // 탐색 영역 경계(분석 좌표).
  const x0 = Math.floor(w * SEARCH_MIN_X_RATIO);
  const y0 = Math.floor(h * SEARCH_MIN_Y_RATIO);

  const collectBaseline = () => {
    // 흰색 마스크: 탐색 영역 안에서만 계산(영역 밖은 항상 0).
    // 1채널(grayscale) 원본이면 R=G=B로 간주 — spread는 0.
    const mask = buildWhiteMask(data, w, h, channels, x0, y0, WHITE_MIN_CHANNEL);
    const solid = findBoxCandidate(mask, w, h, x0, y0);
    if (solid) return { best: solid, erosionPad: 0, whiteMin: WHITE_MIN_CHANNEL, adaptive: false };
    const eroded = findBoxCandidate(erodeMask(mask, w, h), w, h, x0, y0, /* allowTrim */ true);
    return eroded
      ? { best: eroded, erosionPad: 1, whiteMin: WHITE_MIN_CHANNEL, adaptive: false }
      : null;
  };

  const collectAdaptive = () => {
    if (!adaptiveEnabled()) return null;
    const t = pickAdaptiveWhiteMin(data, w, h, channels, x0, y0);
    if (t <= WHITE_MIN_CHANNEL) return null; // 3차 무의미(임계값이 올라가지 않음)
    const mask2 = buildWhiteMask(data, w, h, channels, x0, y0, t);
    const solid = findBoxCandidate(mask2, w, h, x0, y0);
    if (solid) return { best: solid, erosionPad: 0, whiteMin: t, adaptive: true };
    const eroded = findBoxCandidate(erodeMask(mask2, w, h), w, h, x0, y0, /* allowTrim */ true);
    return eroded ? { best: eroded, erosionPad: 1, whiteMin: t, adaptive: true } : null;
  };

  /** 침식 보정 + 이미지 경계 클램프를 적용한 분석 좌표 bbox. */
  const paddedBox = ({ best, erosionPad }) => ({
    bMinX: Math.max(0, best.minX - erosionPad),
    bMaxX: Math.min(w - 1, best.maxX + erosionPad),
    bMinY: Math.max(0, best.minY - erosionPad),
    bMaxY: Math.min(h - 1, best.maxY + erosionPad),
  });

  /** 후보 중심이 사양 중심(0.84W, H−0.16W)에서 얼마나 떨어졌나 — 폭 기준 비율. */
  const centerErrorOf = (cand) => {
    const { bMinX, bMaxX, bMinY, bMaxY } = paddedBox(cand);
    const cx = ((bMinX + bMaxX + 1) / 2) * (fullW / w);
    const cy = ((bMinY + bMaxY + 1) / 2) * (fullH / h);
    const sx = fullW * SPEC_CENTER_X_RATIO;
    const sy = fullH - fullW * SPEC_CENTER_BOTTOM_RATIO;
    return Math.hypot(cx - sx, cy - sy) / fullW;
  };

  /**
   * 후보를 검증(3차 전용 blank 가드 → 링 종이톤 2차 검증)하고 풀해상도 정사각 상자로 변환한다.
   * 어느 게이트든 실패하면 null → 호출부는 다음 후보로 넘어가거나 {found:false}를 돌려준다.
   */
  const finalize = (cand) => {
    const { bMinX, bMaxX, bMinY, bMaxY } = paddedBox(cand);
    const bw = bMaxX - bMinX + 1;
    const bh = bMaxY - bMinY + 1;

    // 적응 임계값으로만 살아난 후보는 "상자를 아예 안 그린 포스터에서 배경 조각이 잘려 나온 것"
    // 일 수 있다. 내부 80%가 실제로 빈 밝은 면인지 한 번 더 확인한다. 1·2차 결과에는 적용하지
    // 않는다(기존 진양성 좌표 보존이 최우선이고, 그 12건은 이 가드 없이 이미 검증된 결과다).
    if (cand.adaptive && !looksBlankInside(data, w, h, channels, bMinX, bMaxX, bMinY, bMaxY)) {
      return null;
    }

    let sampled = 0;
    let paper = 0;
    const ry0 = Math.max(0, bMinY - RING_BAND);
    const ry1 = Math.min(h - 1, bMaxY + RING_BAND);
    const rx0 = Math.max(0, bMinX - RING_BAND);
    const rx1 = Math.min(w - 1, bMaxX + RING_BAND);
    for (let y = ry0; y <= ry1; y++) {
      const insideY = y >= bMinY && y <= bMaxY;
      for (let x = rx0; x <= rx1; x++) {
        if (insideY && x >= bMinX && x <= bMaxX) continue; // bbox 내부 제외
        const { min, max } = channelMinMax(data, (y * w + x) * channels, channels);
        // 흰색 픽셀은 표본에서 제외(마스크 배열은 탐색 영역 밖에서 항상 0이라
        // 여기서는 픽셀 값으로 직접 판정 — 링이 탐색 영역 위/왼쪽으로 나가도 동작).
        if (min >= cand.whiteMin && max - min <= WHITE_MAX_SPREAD) continue;
        sampled++;
        if (min >= PAPER_MIN_CHANNEL && max - min <= PAPER_MAX_SPREAD) paper++;
      }
    }
    if (sampled === 0 || paper / sampled < MIN_PAPER_RING_RATIO) return null;

    const scaleX = fullW / w;
    const scaleY = fullH / h;
    const fullLeft = bMinX * scaleX;
    const fullTop = bMinY * scaleY;
    const fullBw = bw * scaleX;
    const fullBh = bh * scaleY;

    // 정사각 보정: 짧은 변 기준(min), 중심 유지 — 상자 밖으로 QR이 나가지 않게
    // 항상 "안쪽으로" 줄이는 방향으로 보정한다.
    let size = Math.round(Math.min(fullBw, fullBh));
    size = Math.min(size, fullW, fullH); // 이론상 상한 방어
    let left = Math.round(fullLeft + fullBw / 2 - size / 2);
    let top = Math.round(fullTop + fullBh / 2 - size / 2);
    // 이미지 경계 클램프(반올림 오차 방어).
    left = Math.max(0, Math.min(fullW - size, left));
    top = Math.max(0, Math.min(fullH - size, top));
    return { left, top, size };
  };

  const baseline = collectBaseline();
  if (!baseline) {
    const adaptive = collectAdaptive();
    const box = adaptive ? finalize(adaptive) : null;
    return box ? { found: true, box } : { found: false };
  }

  const baselineErr = centerErrorOf(baseline);
  if (baselineErr > MAX_SPEC_CENTER_ERROR_RATIO) {
    const adaptive = collectAdaptive();
    if (adaptive && centerErrorOf(adaptive) < baselineErr) {
      const box = finalize(adaptive);
      if (box) return { found: true, box };
    }
  }
  const box = finalize(baseline);
  return box ? { found: true, box } : { found: false };
}
