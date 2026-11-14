import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { SignedUploadInput } from "@smart-cricket/types";
import type { AppContext } from "../../context";
import { insert, many, one } from "../../db/sql";
import { badRequest, forbidden, notFound } from "../../lib/errors";
import { route } from "../../lib/route";
import { BUCKET_LIMITS, type Bucket } from "../../services/storage";

/** Media uploads go directly from the browser to Supabase Storage using short-lived signed URLs issued here. */
export function mediaRouter(ctx: AppContext): Router {
  const r = Router();

  route(r, ctx, {
    method: "get",
    path: "/media/config",
    summary: "Upload capability and per-bucket limits",
    tags: ["Media"],
    auth: "none",
    handler: async () => ({ enabled: ctx.storage.enabled, buckets: Object.fromEntries(Object.entries(BUCKET_LIMITS).map(([k, v]) => [k, { maxBytes: v.maxBytes, public: v.public, contentTypes: v.contentTypes.source }])) }),
  });

  route(r, ctx, {
    method: "post",
    path: "/media/signed-upload",
    summary: "Create a signed upload URL (validates bucket, content type and size)",
    tags: ["Media"],
    body: SignedUploadInput,
    handler: async ({ user, body }) => {
      const bucket = (body.bucket === "match-media" ? "media" : body.bucket) as Bucket;
      const limits = BUCKET_LIMITS[bucket];
      if (!limits) throw badRequest("Unknown bucket");
      if (!limits.contentTypes.test(body.contentType)) throw badRequest(`Content type ${body.contentType} is not allowed in ${bucket}`);
      if (body.sizeBytes > limits.maxBytes) throw badRequest(`File exceeds the ${Math.round(limits.maxBytes / 1024 / 1024)} MB limit for ${bucket}`);
      const safeName = body.fileName.replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 120);
      const path = `${user!.id}/${randomUUID()}-${safeName}`;
      const signed = await ctx.storage.createSignedUploadUrl(bucket, path);
      const asset = await insert(ctx.pool, "public.media_assets", { ownerId: user!.id, bucket, path, contentType: body.contentType, sizeBytes: body.sizeBytes, purpose: body.bucket });
      return { ...signed, assetId: asset.id, publicUrl: ctx.storage.publicUrl(bucket, path) };
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/media/download-url",
    summary: "Signed download URL for a private object you may access",
    tags: ["Media"],
    query: z.object({ bucket: z.string(), path: z.string().min(1) }),
    handler: async ({ user, query }) => {
      const bucket = query.bucket as Bucket;
      if (!BUCKET_LIMITS[bucket]) throw badRequest("Unknown bucket");
      const asset = await one<{ ownerId: string }>(ctx.pool, "select owner_id from public.media_assets where bucket = $1 and path = $2", [bucket, query.path]);
      if (!asset) throw notFound("Asset");
      const allowed =
        asset.ownerId === user!.id ||
        user!.roles.includes("administrator") ||
        Boolean(await one(ctx.pool, "select 1 from public.analysis_requests where (analyst_user_id = $1 or requester_id = $1) and ($2 = any(video_paths) or exists (select 1 from public.analysis_reports rep where rep.request_id = analysis_requests.id and rep.report_file_path = $2))", [user!.id, query.path]));
      if (!allowed) throw forbidden();
      return { url: await ctx.storage.createSignedDownloadUrl(bucket, query.path) };
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/media/mine",
    summary: "Assets I uploaded",
    tags: ["Media"],
    handler: async ({ user }) => many(ctx.pool, "select * from public.media_assets where owner_id = $1 order by created_at desc limit 200", [user!.id]),
  });

  return r;
}
