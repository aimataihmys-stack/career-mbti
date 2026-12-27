import type { ApiEnvelope } from '../types/career';

export const API_TIMEOUTS = {
  config: 8_000,
  careers: 20_000,
  jobDetail: 25_000,
  jobSearch: 20_000,
  suggest: 25_000,
  coach: 70_000,
  explore: 130_000,
  photocard: 55_000,
  moodboard: 220_000,
  regeneratePhoto: 220_000,
  songPrompt: 65_000,
  musicGenerate: 260_000,
  musicFetch: 20_000,
  deployQr: 60_000,
  deployRoadmap: 60_000,
  gallery: 20_000,
} as const;

export class ApiClientError extends Error {
  readonly code: string;
  readonly status?: number;
  readonly retryAfter?: number;

  constructor(message: string, code: string, status?: number, retryAfter?: number) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

interface ApiRequestOptions {
  method?: 'GET' | 'POST';
  body?: unknown;
  timeoutMs?: number;
  signal?: AbortSignal;
}

function parseRetryAfter(res: Response): number | undefined {
  const raw = res.headers.get('Retry-After');
  if (!raw) return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : undefined;
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const { method = 'GET', body, timeoutMs, signal: externalSignal } = options;
  const controller = timeoutMs || externalSignal ? new AbortController() : null;
  let timedOut = false;

  const onExternalAbort = () => {
    controller?.abort();
  };

  if (externalSignal && controller) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer =
    controller && timeoutMs && timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : null;

  const toFetchError = (err: unknown, fallbackMessage: string, status?: number): ApiClientError => {
    if (err instanceof ApiClientError) return err;
    if (controller?.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
      if (timedOut) {
        return new ApiClientError('시간이 조금 오래 걸렸어요. 다시 시도해 볼까요?', 'TIMEOUT', 408);
      }
      return new ApiClientError('요청이 취소되었어요.', 'ABORTED', 499);
    }
    return new ApiClientError(fallbackMessage, 'NETWORK', status);
  };

  try {
    if (externalSignal?.aborted) throw toFetchError(externalSignal.reason, '');
    let res: Response;
    try {
      res = await fetch(path, {
        method,
        headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller ? controller.signal : undefined,
      });
    } catch (err) {
      throw toFetchError(err, '인터넷 연결이 불안정해요. 잠시 후 다시 시도해 주세요.');
    }

    const retryAfter = parseRetryAfter(res);

    let json: ApiEnvelope<T> | null = null;
    try {
      json = (await res.json()) as ApiEnvelope<T>;
    } catch (err) {
      if (res.status === 413) {
        throw new ApiClientError(
          '요청 용량이 너무 커요. 사진 크기를 줄여서 다시 시도해 주세요.',
          'PAYLOAD_TOO_LARGE',
          413,
        );
      }
      throw toFetchError(err, '서버 응답을 읽지 못했어요. 잠시 후 다시 시도해 주세요.', res.status);
    }

    // 취소가 응답 본문을 읽는 도중에 들어왔을 때에도 결과를 반영하지 않는다.
    if (controller?.signal.aborted) throw toFetchError(controller.signal.reason, '');
    if (!json || !json.ok || !res.ok || json.data === undefined) {
      const info = (json && json.error) || {};
      throw new ApiClientError(
        info.message || '알 수 없는 오류가 발생했어요.',
        info.code || 'INTERNAL',
        res.status,
        retryAfter,
      );
    }

    return json.data as T;
  } finally {
    if (timer !== null) clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}
