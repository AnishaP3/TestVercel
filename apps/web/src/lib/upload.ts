import { api } from "./api";

export type UploadBucket = "analysis-videos" | "analysis-reports" | "avatars" | "team-logos" | "venue-photos" | "match-media";

export interface MediaConfig {
  enabled: boolean;
  buckets: Record<string, { maxBytes: number; public: boolean; contentTypes: string }>;
}

let cached: Promise<MediaConfig> | null = null;
/** Whether Supabase Storage is configured on the API (uploads are impossible without it). */
export function getMediaConfig(): Promise<MediaConfig> {
  cached ??= api.get<MediaConfig>("/media/config", { token: null }).then((r) => r.data);
  return cached;
}

/**
 * Upload a file through a signed URL issued by the API. Resolves with the storage path
 * (and the public URL when the bucket is public). Throws when storage is not configured.
 */
export async function uploadFile(bucket: UploadBucket, file: File, onProgress?: (pct: number) => void): Promise<{ path: string; publicUrl: string | null; assetId: string }> {
  const signed = await api.post<{ signedUrl: string; token: string; path: string; assetId: string; publicUrl: string | null }>("/media/signed-upload", { bucket, fileName: file.name, contentType: file.type, sizeBytes: file.size });
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", signed.data.signedUrl);
    xhr.setRequestHeader("Content-Type", file.type);
    xhr.setRequestHeader("x-upsert", "true");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status})`)));
    xhr.onerror = () => reject(new Error("Upload failed (network)"));
    xhr.send(file);
  });
  return { path: signed.data.path, publicUrl: signed.data.publicUrl, assetId: signed.data.assetId };
}
