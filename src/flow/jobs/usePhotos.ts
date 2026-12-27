import { useLayoutEffect, useRef, useState } from 'react';
import { compressImageToPayload, releasePhotoPayloads } from '../../lib/photos';
import type { PhotoPayload } from '../../types/career';
import type { BoardJob } from './useBoard';

const MAX_PHOTOS = 4;

export function usePhotos(career: AbortSignal) {
  const [photos, setPhotos] = useState<PhotoPayload[]>([]);
  const [isCompressing, setCompressing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selected = useRef<PhotoPayload[]>([]);
  const batch = useRef<AbortController | null>(null);

  useLayoutEffect(() => {
    setPhotos([]);
    setCompressing(false);
    setError(null);
    return () => {
      batch.current?.abort();
      batch.current = null;
      releasePhotoPayloads(selected.current);
      selected.current = [];
    };
  }, [career]);

  function clearPhotos() {
    releasePhotoPayloads(selected.current);
    selected.current = [];
    setPhotos([]);
    setError(null);
  }

  function removePhoto(index: number) {
    const photo = selected.current[index];
    if (!photo) return;
    releasePhotoPayloads([photo]);
    selected.current = selected.current.filter((_, i) => i !== index);
    setPhotos(selected.current);
    setError(null);
  }

  const addPhotos: BoardJob['addPhotos'] = async (files) => {
    if (!files || batch.current || career.aborted) return;
    const input = files instanceof File ? [files] : Array.from(files);
    const remaining = MAX_PHOTOS - selected.current.length;
    if (!input.length || !remaining) return;
    const valid = input.filter((file) => ['image/jpeg', 'image/png'].includes(file.type));
    if (!valid.length) {
      setError('JPEG 또는 PNG 사진 파일만 올릴 수 있어요.');
      return;
    }

    const controller = new AbortController();
    batch.current = controller;
    setCompressing(true);
    setError(null);
    const added: PhotoPayload[] = [];
    try {
      for (const file of valid.slice(0, remaining)) {
        added.push(await compressImageToPayload(file));
        if (controller.signal.aborted || career.aborted) return;
      }
      selected.current = [...selected.current, ...added];
      setPhotos(selected.current);
      added.length = 0;
    } catch (err) {
      if (!controller.signal.aborted && !career.aborted) {
        setError(err instanceof Error ? err.message : '사진을 준비하지 못했어요.');
      }
    } finally {
      // 중간 파일이 손상됐거나 압축 중 직업을 바꾼 경우에도 앞서 만든 주소를 해제한다.
      releasePhotoPayloads(added);
      if (batch.current === controller) {
        batch.current = null;
        setCompressing(false);
      }
    }
  };

  return { photos, addPhotos, removePhoto, clearPhotos, isCompressing, error, setError };
}
