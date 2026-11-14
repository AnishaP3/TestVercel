import type { Env } from "../config/env";
import { serviceUnavailable } from "../lib/errors";

/**
 * Supabase Storage via its REST API (service role, server-side only — never shipped to the browser).
 * Buckets: avatars, team-logos, venue-photos, analysis-videos, analysis-reports, verification-docs, media.
 */
export const BUCKETS = ["avatars", "team-logos", "venue-photos", "analysis-videos", "analysis-reports", "verification-docs", "media"] as const;
export type Bucket = (typeof BUCKETS)[number];

export const BUCKET_LIMITS: Record<Bucket, { maxBytes: number; contentTypes: RegExp; public: boolean }> = {
  avatars: { maxBytes: 5 * 1024 * 1024, contentTypes: /^image\/(png|jpeg|webp)$/, public: true },
  "team-logos": { maxBytes: 5 * 1024 * 1024, contentTypes: /^image\/(png|jpeg|webp|svg\+xml)$/, public: true },
  "venue-photos": { maxBytes: 10 * 1024 * 1024, contentTypes: /^image\/(png|jpeg|webp)$/, public: true },
  "analysis-videos": { maxBytes: 2 * 1024 * 1024 * 1024, contentTypes: /^video\/(mp4|quicktime|webm)$/, public: false },
  "analysis-reports": { maxBytes: 50 * 1024 * 1024, contentTypes: /^(application\/pdf|image\/(png|jpeg))$/, public: false },
  "verification-docs": { maxBytes: 20 * 1024 * 1024, contentTypes: /^(application\/pdf|image\/(png|jpeg))$/, public: false },
  media: { maxBytes: 100 * 1024 * 1024, contentTypes: /^(image|video)\//, public: true },
};

export interface StorageClient {
  readonly enabled: boolean;
  createSignedUploadUrl(bucket: Bucket, path: string): Promise<{ signedUrl: string; token: string; path: string }>;
  createSignedDownloadUrl(bucket: Bucket, path: string, expiresInSeconds?: number): Promise<string>;
  publicUrl(bucket: Bucket, path: string): string | null;
}

export function createStorageClient(env: Env): StorageClient {
  const base = env.SUPABASE_URL?.replace(/\/$/, "");
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) {
    const unavailable = () => {
      throw serviceUnavailable("File uploads are unavailable until Supabase Storage is configured (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY).");
    };
    return { enabled: false, createSignedUploadUrl: async () => unavailable(), createSignedDownloadUrl: async () => unavailable(), publicUrl: () => null };
  }
  const headers = { Authorization: `Bearer ${key}`, apikey: key, "Content-Type": "application/json" };
  return {
    enabled: true,
    async createSignedUploadUrl(bucket, path) {
      const res = await fetch(`${base}/storage/v1/object/upload/sign/${bucket}/${encodeURI(path)}`, { method: "POST", headers, body: "{}" });
      if (!res.ok) throw serviceUnavailable(`Storage signing failed (${res.status})`);
      const json = (await res.json()) as { url: string; token: string };
      return { signedUrl: `${base}/storage/v1${json.url}`, token: json.token, path };
    },
    async createSignedDownloadUrl(bucket, path, expiresIn = 3600) {
      const res = await fetch(`${base}/storage/v1/object/sign/${bucket}/${encodeURI(path)}`, { method: "POST", headers, body: JSON.stringify({ expiresIn }) });
      if (!res.ok) throw serviceUnavailable(`Storage signing failed (${res.status})`);
      const json = (await res.json()) as { signedURL: string };
      return `${base}/storage/v1${json.signedURL}`;
    },
    publicUrl(bucket, path) {
      return BUCKET_LIMITS[bucket].public ? `${base}/storage/v1/object/public/${bucket}/${path}` : null;
    },
  };
}
