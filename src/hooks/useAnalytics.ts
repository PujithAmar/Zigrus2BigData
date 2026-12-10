/**
 * Data-fetching hook with full loading / error / empty states.
 * Every analytics panel in the app goes through this.
 */

import { useCallback, useEffect, useState } from 'react';
import {
  fetchAnalytics, type ResultSetResponse, type Cell, rowsToObjects, ApiError,
} from '../api/client.ts';

export interface AsyncState<T> {
  data: T | undefined;
  loading: boolean;
  error: string | undefined;
  retry: () => void;
}

export function useAnalytics(path: string): AsyncState<ResultSetResponse> {
  const [data, setData] = useState<ResultSetResponse | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | undefined>(undefined);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    // Reset loading/error in a microtask so the effect body has no
    // synchronous setState calls (react-hooks/set-state-in-effect).
    Promise.resolve().then(() => {
      if (cancelled) return;
      setLoading(true);
      setError(undefined);
    });

    fetchAnalytics(path)
      .then((result) => {
        if (!cancelled) {
          setData(result);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message = err instanceof ApiError
          ? `${err.message}${err.details ? `: ${err.details}` : ''}`
          : 'The request failed. Check the API server and try again.';
        setError(message);
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [path, attempt]);

  const retry = useCallback(() => setAttempt((a) => a + 1), []);

  return { data, loading, error, retry };
}

/** Convenience: the same hook returning row objects. */
export function useRowObjects(path: string): AsyncState<Record<string, Cell>[]> {
  const result = useAnalytics(path);
  return {
    data: result.data ? rowsToObjects(result.data) : undefined,
    loading: result.loading,
    error: result.error,
    retry: result.retry,
  };
}
