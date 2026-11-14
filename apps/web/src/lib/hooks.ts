"use client";

import * as React from "react";
import { api, ApiError, errorMessage, type ApiResult, type RequestOptions } from "./api";
import { useAuthUserId } from "./auth/context";

export interface QueryState<T> {
  data: T | null;
  meta: ApiResult<T>["meta"] | undefined;
  error: string | null;
  status: number | null;
  loading: boolean;
  refetch: () => Promise<void>;
  setData: React.Dispatch<React.SetStateAction<T | null>>;
}

/**
 * Minimal data hook for client components: fetches once per (path, query) and exposes refetch.
 * `enabled: false` defers fetching (e.g. until the session is known).
 */
export function useApi<T>(path: string | null, options: RequestOptions & { enabled?: boolean; deps?: unknown[] } = {}): QueryState<T> {
  const { enabled = true, deps = [], ...reqOpts } = options;
  // Re-run once the signed-in user is known so viewer-specific fields (permissions, memberships) are populated
  // even when the first request raced the session bootstrap.
  const signedInUserId = useAuthUserId();
  const authUserId = reqOpts.token === null ? "" : signedInUserId;
  const [data, setData] = React.useState<T | null>(null);
  const [meta, setMeta] = React.useState<ApiResult<T>["meta"]>(undefined);
  const [error, setError] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<number | null>(null);
  const [loading, setLoading] = React.useState<boolean>(Boolean(path && enabled));
  const queryKey = JSON.stringify(reqOpts.query ?? {});
  const seq = React.useRef(0);

  const run = React.useCallback(async () => {
    if (!path || !enabled) {
      setLoading(false);
      return;
    }
    const mine = ++seq.current;
    setLoading(true);
    try {
      const res = await api.get<T>(path, reqOpts);
      if (mine !== seq.current) return;
      setData(res.data);
      setMeta(res.meta);
      setError(null);
      setStatus(200);
    } catch (err) {
      if (mine !== seq.current) return;
      setError(errorMessage(err));
      setStatus(err instanceof ApiError ? err.status : 0);
    } finally {
      if (mine === seq.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, enabled, queryKey, authUserId, ...deps]);

  React.useEffect(() => {
    void run();
  }, [run]);

  return { data, meta, error, status, loading, refetch: run, setData };
}

/** Wraps a mutation with pending/error state and toast-friendly error messages. */
export function useMutation<TArgs extends unknown[], TResult>(fn: (...args: TArgs) => Promise<TResult>) {
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const mutate = React.useCallback(
    async (...args: TArgs): Promise<TResult | undefined> => {
      setPending(true);
      setError(null);
      try {
        return await fn(...args);
      } catch (err) {
        setError(errorMessage(err));
        throw err;
      } finally {
        setPending(false);
      }
    },
    [fn],
  );
  return { mutate, pending, error, reset: () => setError(null) };
}

/** Debounce a changing value (search inputs). */
export function useDebounced<T>(value: T, delay = 300): T {
  const [v, setV] = React.useState(value);
  React.useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}

/**
 * Server-Sent Events subscription to an API stream. Reconnects with backoff; the caller decides what to do
 * with each event (typically refetch — an SSE message is a hint, never proof the database changed).
 */
export function useEventStream(path: string | null, onEvent: (type: string, data: unknown) => void, token?: string | null) {
  const handler = React.useRef(onEvent);
  handler.current = onEvent;
  const [connected, setConnected] = React.useState(false);
  React.useEffect(() => {
    if (!path) return;
    let stopped = false;
    let attempt = 0;
    let es: EventSource | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const base = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1").replace(/\/$/, "");
    const connect = () => {
      if (stopped) return;
      const url = new URL(`${base}${path}`);
      if (token) url.searchParams.set("access_token", token);
      es = new EventSource(url.toString());
      const forward = (type: string) => (e: MessageEvent) => {
        try {
          handler.current(type, JSON.parse(e.data));
        } catch {
          handler.current(type, e.data);
        }
      };
      for (const t of ["snapshot", "event", "status", "notification", "match", "message"]) es.addEventListener(t, forward(t) as EventListener);
      es.onopen = () => {
        attempt = 0;
        setConnected(true);
      };
      es.onerror = () => {
        setConnected(false);
        es?.close();
        attempt += 1;
        timer = setTimeout(connect, Math.min(30_000, 1000 * 2 ** attempt));
      };
    };
    connect();
    return () => {
      stopped = true;
      es?.close();
      if (timer) clearTimeout(timer);
    };
  }, [path, token]);
  return connected;
}
