import type { ApiErrorBody, PaginationMeta } from "@smart-cricket/types";
import { API_URL, toQuery } from "./utils";

export interface ApiResult<T> {
  data: T;
  meta?: { pagination?: PaginationMeta; [key: string]: unknown };
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }

  /** Field-level messages from a Zod validation failure, keyed by field path. */
  fieldErrors(): Record<string, string> {
    const d = this.details as { fieldErrors?: Record<string, string[]> } | undefined;
    const out: Record<string, string> = {};
    if (d?.fieldErrors) for (const [k, v] of Object.entries(d.fieldErrors)) if (v?.[0]) out[k] = v[0];
    return out;
  }
}

export interface RequestOptions {
  query?: Record<string, unknown>;
  body?: unknown;
  token?: string | null;
  signal?: AbortSignal;
  cache?: RequestCache;
  next?: { revalidate?: number; tags?: string[] };
}

/** Token resolver installed by the auth layer (browser only). */
let tokenResolver: () => Promise<string | null> = async () => null;
export function setTokenResolver(fn: () => Promise<string | null>) {
  tokenResolver = fn;
}

export async function request<T>(method: string, path: string, opts: RequestOptions = {}): Promise<ApiResult<T>> {
  const token = opts.token === undefined ? await tokenResolver() : opts.token;
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_URL}${path}${toQuery(opts.query)}`, {
    method,
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    signal: opts.signal,
    cache: opts.cache ?? "no-store",
    next: opts.next,
  });
  if (res.status === 204) return { data: null as T };
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    throw new ApiError(res.status, "BAD_RESPONSE", `Unexpected response from the API (${res.status})`);
  }
  if (!res.ok) {
    const err = (json as ApiErrorBody | null)?.error;
    throw new ApiError(res.status, err?.code ?? "HTTP_ERROR", err?.message ?? `Request failed (${res.status})`, err?.details);
  }
  return json as ApiResult<T>;
}

export const api = {
  get: <T>(path: string, opts?: RequestOptions) => request<T>("GET", path, opts),
  post: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>("POST", path, { ...opts, body }),
  put: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>("PUT", path, { ...opts, body }),
  patch: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>("PATCH", path, { ...opts, body }),
  delete: <T>(path: string, opts?: RequestOptions) => request<T>("DELETE", path, opts),
};

/** Fetch for server components: anonymous, never throws — returns null when the API is unreachable. */
export async function publicFetch<T>(path: string, query?: Record<string, unknown>): Promise<T | null> {
  try {
    const res = await request<T>("GET", path, { query, token: null });
    return res.data;
  } catch {
    return null;
  }
}

export function errorMessage(err: unknown, fallback = "Something went wrong"): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message || fallback;
  return fallback;
}
