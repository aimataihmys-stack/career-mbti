import type { PhotoPayload } from '../types/career';

const TARGET_PHOTO_BYTES = 500 * 1024;
const MAX_PHOTO_BASE64_LEN = 980_000; // Strictly under server MAX_B64_LEN (~982,016)

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
  });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('이미지를 읽지 못했어요.'));
    reader.readAsDataURL(blob);
  });
}

function loadImageElement(file: File): Promise<{ img: HTMLImageElement; objectUrl: string }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => resolve({ img, objectUrl });
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('이미지를 불러오지 못했어요.'));
    };
    img.src = objectUrl;
  });
}

function drawScaledCanvas(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  maxDimension: number,
): HTMLCanvasElement {
  const longest = Math.max(sourceWidth, sourceHeight) || maxDimension;
  const scale = Math.min(1, maxDimension / longest);
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('이미지 캔버스를 초기화하지 못했어요.');
  }
  ctx.drawImage(source, 0, 0, width, height);
  return canvas;
}

export async function compressImageToPayload(
  file: File,
  maxDim = 1024,
): Promise<{ mimeType: 'image/jpeg'; base64: string; previewUrl: string }> {
  if (typeof document === 'undefined') {
    throw new Error('브라우저 환경에서만 이미지를 압축할 수 있어요.');
  }

  let bitmap: ImageBitmap | null = null;
  let loadedImg: { img: HTMLImageElement; objectUrl: string } | null = null;

  try {
    if (typeof createImageBitmap === 'function') {
      try {
        bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      } catch {
        bitmap = null;
      }
    }

    let source: CanvasImageSource;
    let sw: number;
    let sh: number;
    if (bitmap) {
      source = bitmap;
      sw = bitmap.width;
      sh = bitmap.height;
    } else {
      loadedImg = await loadImageElement(file);
      source = loadedImg.img;
      sw = loadedImg.img.naturalWidth || loadedImg.img.width;
      sh = loadedImg.img.naturalHeight || loadedImg.img.height;
    }

    const effectiveMaxDim = Math.max(256, Math.floor(maxDim));
    let canvas = drawScaledCanvas(source, sw, sh, effectiveMaxDim);

    let blob = await canvasToJpegBlob(canvas, 0.82);
    if (blob && blob.size > TARGET_PHOTO_BYTES) {
      blob = await canvasToJpegBlob(canvas, 0.7);
    }
    if (blob && blob.size > TARGET_PHOTO_BYTES) {
      canvas = drawScaledCanvas(canvas, canvas.width, canvas.height, Math.min(effectiveMaxDim, 768));
      blob = await canvasToJpegBlob(canvas, 0.7);
    }
    if (!blob) {
      throw new Error('이미지 인코딩에 실패했어요.');
    }

    let base64 = await blobToBase64(blob);
    if (base64.length > MAX_PHOTO_BASE64_LEN) {
      canvas = drawScaledCanvas(canvas, canvas.width, canvas.height, Math.min(effectiveMaxDim, 640));
      const smallerBlob = await canvasToJpegBlob(canvas, 0.6);
      if (smallerBlob) {
        blob = smallerBlob;
        base64 = await blobToBase64(blob);
      }
    }

    if (base64.length > MAX_PHOTO_BASE64_LEN) {
      throw new Error('사진 용량이 너무 커요. 다른 사진을 선택해 주세요.');
    }

    const previewUrl = URL.createObjectURL(blob);
    return { mimeType: 'image/jpeg', base64, previewUrl };
  } finally {
    if (bitmap && typeof bitmap.close === 'function') {
      bitmap.close();
    }
    if (loadedImg) {
      URL.revokeObjectURL(loadedImg.objectUrl);
    }
  }
}

export function releasePhotoPayloads(photos: readonly PhotoPayload[]): void {
  for (const photo of photos) {
    if (photo?.previewUrl) {
      try {
        URL.revokeObjectURL(photo.previewUrl);
      } catch {
        // Ignore revoke errors.
      }
    }
  }
}
