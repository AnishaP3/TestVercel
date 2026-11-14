import pg from "pg";
import { createApp } from "../app";
import { getEnv } from "../config/env";
import { buildOpenApiDocument } from "../lib/openapi";
import { createAiClient } from "../services/ai";
import { createStorageClient } from "../services/storage";

/** Prints the OpenAPI document without connecting to a database (routes register at app construction). */
const env = getEnv({ DATABASE_URL: process.env.DATABASE_URL ?? "postgresql://unused" });
createApp({
  env,
  pool: new pg.Pool({ connectionString: env.DATABASE_URL }),
  dls: null,
  ai: createAiClient(env),
  storage: createStorageClient(env),
  realtime: { publish() {}, subscribe: () => () => {}, start: async () => {}, stop: async () => {}, listening: false },
});
process.stdout.write(`${JSON.stringify(buildOpenApiDocument("/api/v1"), null, 2)}\n`);
process.exit(0);
