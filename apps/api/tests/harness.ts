import { applyMigrations } from "@smart-cricket/database/scripts/lib";
import { startTestDatabase, type TestDatabase } from "@smart-cricket/database/tests/testdb";
import pg from "pg";
import request from "supertest";
import { createApp } from "../src/app";
import type { AppContext } from "../src/context";
import { getEnv, resetEnvCache } from "../src/config/env";
import { createRealtimeHub } from "../src/services/realtime";

/**
 * Integration-test harness: a real PostgreSQL (embedded or TEST_DATABASE_URL) with the migrations applied,
 * the Express app built against it, and the development-only local auth provider so users can be created
 * and signed in without Supabase. When no database is available, `unavailable` explains why and the suite
 * must skip — it never fakes results.
 */
export interface Harness {
  db: TestDatabase;
  ctx: AppContext;
  api: ReturnType<typeof request>;
  stop(): Promise<void>;
}

export const TEST_PASSWORD = "Testing123!";

export async function startHarness(): Promise<Harness | { unavailable: string }> {
  const started = await startTestDatabase();
  if ("unavailable" in started) return started;
  const client = await started.pool.connect();
  try {
    await applyMigrations(client);
  } finally {
    client.release();
  }
  resetEnvCache();
  const env = getEnv({
    NODE_ENV: "test",
    DATABASE_URL: started.connectionString,
    AUTH_PROVIDER: "local",
    LOCAL_AUTH_JWT_SECRET: "integration-test-secret-0123456789",
    ADMIN_EMAILS: "admin@test.local",
    LOG_LEVEL: "silent",
    CORS_ORIGINS: "*",
    SUPABASE_URL: undefined,
    SUPABASE_SERVICE_ROLE_KEY: undefined,
    SUPABASE_JWT_SECRET: undefined,
    OPENAI_API_KEY: undefined,
    DLS_RESOURCE_TABLE_PATH: undefined,
  });
  const pool = new pg.Pool({ connectionString: started.connectionString, max: 6 });
  const ctx: AppContext = {
    env,
    pool,
    dls: null,
    ai: { enabled: false, model: null, complete: async () => null },
    storage: {
      enabled: false,
      createSignedUploadUrl: async () => {
        throw new Error("storage disabled in tests");
      },
      createSignedDownloadUrl: async () => {
        throw new Error("storage disabled in tests");
      },
      publicUrl: () => null,
    },
    realtime: createRealtimeHub(pool),
  };
  const app = createApp(ctx);
  return {
    db: started,
    ctx,
    api: request(app),
    async stop() {
      await pool.end();
      await started.stop();
    },
  };
}

export interface TestUser {
  id: string;
  email: string;
  token: string;
  fullName: string;
}

/** Register (local provider), verify the e-mail and return a bearer token. */
export async function registerUser(h: Harness, input: { email: string; fullName: string; roles: string[]; city?: string }): Promise<TestUser> {
  const res = await h.api.post("/api/v1/auth/local/register").send({
    email: input.email,
    password: TEST_PASSWORD,
    acceptTerms: true,
    fullName: input.fullName,
    phone: "+14155550100",
    country: "United States",
    countryCode: "US",
    state: "California",
    stateCode: "CA",
    city: input.city ?? "San Francisco",
    language: "en",
    roles: input.roles,
  });
  if (res.status !== 201) throw new Error(`register failed (${res.status}): ${JSON.stringify(res.body)}`);
  const verifyUrl = new URL(res.body.data.emailVerification.devVerificationUrl as string);
  const verify = await h.api.post("/api/v1/auth/local/verify-email").send({ token: verifyUrl.searchParams.get("token") });
  if (verify.status !== 200) throw new Error(`verify failed (${verify.status}): ${JSON.stringify(verify.body)}`);
  return { id: verify.body.data.user.id as string, email: input.email, token: verify.body.data.session.token as string, fullName: input.fullName };
}

export const auth = (u: TestUser) => ({ Authorization: `Bearer ${u.token}` });
