import { Router } from "express";
import type { AppContext } from "../../context";
import { route } from "../../lib/route";

export function healthRouter(ctx: AppContext): Router {
  const r = Router();

  route(r, ctx, {
    method: "get",
    path: "/health",
    summary: "Liveness probe",
    tags: ["System"],
    auth: "none",
    handler: async () => ({ status: "ok", service: "smart-cricket-api", time: new Date().toISOString() }),
  });

  route(r, ctx, {
    method: "get",
    path: "/ready",
    summary: "Readiness probe (database connectivity and integration status)",
    tags: ["System"],
    auth: "none",
    handler: async ({ res }) => {
      let database: "ok" | "error" = "ok";
      let schemaVersion: string | null = null;
      try {
        const { rows } = await ctx.pool.query<{ value: string }>("select value from public.schema_metadata where key = 'schema_version'");
        schemaVersion = rows[0]?.value ?? null;
      } catch {
        database = "error";
      }
      if (database === "error") res.status(503);
      return {
        status: database === "ok" ? "ready" : "degraded",
        database,
        schemaVersion,
        integrations: {
          supabaseAuth: Boolean(ctx.env.SUPABASE_JWT_SECRET || ctx.env.SUPABASE_URL),
          supabaseStorage: ctx.storage.enabled,
          realtimeListen: ctx.realtime.listening,
          generativeAi: ctx.ai.enabled,
          dlsResourceTable: ctx.dls ? { name: ctx.dls.name, edition: ctx.dls.edition, validated: ctx.dls.validated } : null,
          payments: { provider: ctx.env.PAYMENTS_PROVIDER, mode: ctx.env.PAYMENTS_PROVIDER === "stripe" && ctx.env.STRIPE_SECRET_KEY ? "configured-test" : "test" },
        },
      };
    },
  });

  return r;
}
