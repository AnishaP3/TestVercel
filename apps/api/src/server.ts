import { readFile } from "node:fs/promises";
import type { Server } from "node:http";
import { providerFromJson, type ResourceTableProvider } from "@smart-cricket/cricket-engine";
import { createApp } from "./app";
import { warmCareerStatsCache } from "./modules/statistics/service";
import { getEnv, type Env } from "./config/env";
import type { AppContext } from "./context";
import { createPool } from "./db/pool";
import { logger } from "./lib/logger";
import { createAiClient } from "./services/ai";
import { createRealtimeHub } from "./services/realtime";
import { createStorageClient } from "./services/storage";

/** Load the DLS resource table if an authorized one is configured. Never bundles or invents a table. */
export async function loadDlsProvider(env: Env): Promise<ResourceTableProvider | null> {
  if (!env.DLS_RESOURCE_TABLE_PATH) return null;
  try {
    const raw = JSON.parse(await readFile(env.DLS_RESOURCE_TABLE_PATH, "utf8")) as unknown;
    const provider = providerFromJson(raw);
    logger.info({ name: provider.name, edition: provider.edition, validated: provider.validated }, "DLS resource table loaded");
    if (!provider.validated) logger.warn("DLS resource table is not marked validated — all DLS figures will be labelled PROVISIONAL");
    return provider;
  } catch (err) {
    logger.error({ err, path: env.DLS_RESOURCE_TABLE_PATH }, "DLS resource table could not be loaded; DLS computations are unavailable (manual official target entry remains available)");
    return null;
  }
}

export async function buildContext(env: Env = getEnv()): Promise<AppContext> {
  const pool = createPool(env.DATABASE_URL);
  return {
    env,
    pool,
    dls: await loadDlsProvider(env),
    ai: createAiClient(env),
    storage: createStorageClient(env),
    realtime: createRealtimeHub(pool),
  };
}

export async function start(): Promise<{ server: Server; ctx: AppContext; stop: () => Promise<void> }> {
  const env = getEnv();
  const ctx = await buildContext(env);
  await ctx.pool.query("select 1");
  await ctx.realtime.start();
  const warmed = await warmCareerStatsCache(ctx.pool).catch((err: unknown) => {
    logger.warn({ err }, "career-stat cache warm-up failed");
    return 0;
  });
  if (warmed > 0) logger.info({ players: warmed }, "career-stat cache rebuilt for players without cached rows");
  const app = createApp(ctx);
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(env.API_PORT, env.API_HOST, () => resolve(s));
  });
  logger.info(
    {
      port: env.API_PORT,
      docs: `http://localhost:${env.API_PORT}/api/v1/docs`,
      authProvider: env.AUTH_PROVIDER,
      realtimeListen: ctx.realtime.listening,
      storage: ctx.storage.enabled ? "supabase" : "disabled",
      ai: ctx.ai.enabled ? ctx.ai.model : "disabled (deterministic fallbacks)",
      dls: ctx.dls ? `${ctx.dls.name} (${ctx.dls.validated ? "validated" : "PROVISIONAL"})` : "no resource table (manual official target entry)",
      payments: `${env.PAYMENTS_PROVIDER} / test mode`,
    },
    "SMART CRICKET API listening",
  );
  if (env.AUTH_PROVIDER === "local") logger.warn("AUTH_PROVIDER=local — development-only authentication is active. Configure Supabase Auth for any shared or production deployment.");

  const stop = async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await ctx.realtime.stop();
    await ctx.pool.end();
  };
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => {
      logger.info({ signal }, "shutting down");
      stop().finally(() => process.exit(0));
    });
  }
  return { server, ctx, stop };
}

const isMain = process.argv[1]?.endsWith("server.ts") || process.argv[1]?.endsWith("server.mjs") || process.argv[1]?.endsWith("server.js");
if (isMain) {
  start().catch((err) => {
    logger.fatal({ err }, "API failed to start");
    process.exit(1);
  });
}
