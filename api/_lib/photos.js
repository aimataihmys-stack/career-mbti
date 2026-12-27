import sharp from 'sharp';
import { sendError } from './http.js';

const MAX_B64_LEN = Math.ceil(700 * 1024 * 1.37);
const FORMATS = new Map([
  ['image/jpeg', { name: 'jpeg', header: Buffer.from('ffd8ff', 'hex') }],
  ['image/png', { name: 'png', header: Buffer.from('89504e470d0a1a0a', 'hex') }],
]);

// 브라우저가 보낸 사진만 검사한다. 서버가 만든 대형 포스터에는 이 제한을 적용하지 않는다.
async function validPhoto({ mimeType, base64 }) {
  const format = FORMATS.get(mimeType);
  if (!format || !base64 || base64.length % 4 !== 0) return false;
  const bytes = Buffer.from(base64, 'base64');
  if (!bytes.subarray(0, format.header.length).equals(format.header) || bytes.toString('base64') !== base64) {
    return false;
  }
  try {
    const image = sharp(bytes, { limitInputPixels: 16_000_000, failOn: 'warning' });
    const meta = await image.metadata();
    if (meta.format !== format.name || (meta.pages ?? 1) !== 1) return false;
    // 손상된 본문은 헤더만 읽어서 구분할 수 없다.
    await image.resize(1, 1).raw().toBuffer();
    return true;
  } catch {
    return false;
  }
}

export async function guardPhotos(res, photos) {
  if (!Array.isArray(photos) || photos.length < 1 || photos.length > 4) {
    sendError(res, 400, 'BAD_REQUEST', '사진은 1~4장 올려 주세요.');
    return false;
  }
  for (const photo of photos) {
    if (typeof photo?.base64 !== 'string' || typeof photo.mimeType !== 'string') {
      sendError(res, 400, 'BAD_REQUEST', '사진 형식이 올바르지 않아요.');
      return false;
    }
    if (photo.base64.length > MAX_B64_LEN) {
      sendError(res, 413, 'PAYLOAD_TOO_LARGE', '사진 한 장의 용량이 너무 커요. 다시 촬영해 주세요.');
      return false;
    }
    if (!(await validPhoto(photo))) {
      sendError(res, 400, 'BAD_REQUEST', 'JPEG 또는 PNG 사진만 올릴 수 있어요.');
      return false;
    }
  }
  return true;
}
