import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { ApiClientError } from '../../lib/http';

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiClientError && error.retryAfter) {
    return `${error.message} (${error.retryAfter}초 후 다시 시도해 주세요.)`;
  }
  return error instanceof Error && error.message ? error.message : fallback;
}

/** 한 작업의 요청은 하나씩만 허용한다. 단계 이동과 무관하게 입력이 바뀌면 취소한다. */
export function useRequest(scope: AbortSignal) {
  const active = useRef<AbortController | null>(null);
  const [isLoading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cancel = useCallback(() => {
    active.current?.abort();
    active.current = null;
    setLoading(false);
    setError(null);
  }, []);

  useLayoutEffect(() => {
    setLoading(false);
    setError(null);
    const abort = () => {
      active.current?.abort();
      active.current = null;
    };
    scope.addEventListener('abort', abort);
    return () => {
      scope.removeEventListener('abort', abort);
      abort();
    };
  }, [scope]);

  const run = useCallback(async <T>(
    request: (signal: AbortSignal) => Promise<T>,
    accept: (result: T) => void,
    fallback: string,
  ): Promise<void> => {
    // React가 다음 화면을 그리기 전에 두 번 눌러도 요청을 한 번만 보낸다.
    if (active.current || scope.aborted) return;
    const controller = new AbortController();
    active.current = controller;
    setLoading(true);
    setError(null);
    try {
      const result = await request(controller.signal);
      if (!controller.signal.aborted && !scope.aborted) accept(result);
    } catch (err) {
      if (!controller.signal.aborted && !scope.aborted) setError(errorMessage(err, fallback));
    } finally {
      if (active.current === controller) {
        active.current = null;
        setLoading(false);
      }
    }
  }, [scope]);

  return { isLoading, error, setError, cancel, run };
}
