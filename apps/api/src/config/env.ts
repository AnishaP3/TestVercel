import path from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import { z } from "zod";

// Load the repository root .env in development (production platforms inject real environment variables).
const here = path.dirname(fileURLToPath(import.meta.url));
loadEnv({ path: path.resolve(here, "../../../../.env") });
loadEnv();

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  API_HOST: z.string().default("0.0.0.0"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  CORS_ORIGINS: z.string().default("http://localhost:3000"),
  WEB_BASE_URL: z.string().url().default("http://localhost:3000"),

  /**
   * "supabase" — Supabase Auth issues sessions; the API verifies its tokens (production).
   * "local"    — DEVELOPMENT ONLY: the API stores bcrypt credentials (migration 0010) and mints HS256 tokens so the
   *              whole product can run offline. Refused when NODE_ENV=production.
   * Defaults to "supabase" when Supabase settings are present, otherwise "local" outside production.
   */
  AUTH_PROVIDER: z.enum(["supabase", "local"]).optional(),
  LOCAL_AUTH_JWT_SECRET: z.string().min(16).optional(),
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  SUPABASE_JWT_SECRET: z.string().optional(),
  /** Comma-separated emails granted the administrator role when they sign in. */
  ADMIN_EMAILS: z.string().default(""),

  OPENAI_API_KEY: z.string().optional(),
  OPENAI_MODEL: z.string().default("gpt-4o-mini"),

  /** Path to an authorized DLS resource table JSON (see docs/API_DOCUMENTATION.md § DLS). */
  DLS_RESOURCE_TABLE_PATH: z.string().optional(),

  PAYMENTS_PROVIDER: z.enum(["test", "stripe"]).default("test"),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
});

export type Env = z.infer<typeof EnvSchema>;

let cached: Env | null = null;

export function getEnv(overrides: Partial<Record<keyof Env, string | undefined>> = {}): Env {
  if (cached && Object.keys(overrides).length === 0) return cached;
  const parsed = EnvSchema.safeParse({ ...process.env, ...overrides });
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment configuration — ${issues}`);
  }
  const env = parsed.data;
  if (!env.AUTH_PROVIDER) env.AUTH_PROVIDER = env.SUPABASE_JWT_SECRET || env.SUPABASE_URL ? "supabase" : env.NODE_ENV === "production" ? "supabase" : "local";
  if (env.NODE_ENV === "production") {
    if (env.AUTH_PROVIDER === "local") throw new Error("AUTH_PROVIDER=local is a development-only provider and cannot be used in production. Configure Supabase Auth.");
    if (!env.SUPABASE_JWT_SECRET && !env.SUPABASE_URL) throw new Error("In production either SUPABASE_JWT_SECRET or SUPABASE_URL (for JWKS) must be configured for token verification.");
  }
  if (env.AUTH_PROVIDER === "local" && !env.LOCAL_AUTH_JWT_SECRET) {
    // Development convenience only; production never reaches this branch.
    env.LOCAL_AUTH_JWT_SECRET = "smart-cricket-local-development-secret-change-me";
  }
  if (Object.keys(overrides).length === 0) cached = env;
  return env;
}

export function authProvider(env: Env): "supabase" | "local" {
  return env.AUTH_PROVIDER ?? "supabase";
}

export function resetEnvCache(): void {
  cached = null;
}

export function corsOrigins(env: Env): string[] {
  console.log("env.cors_origin:", env.CORS_ORIGINS);
  return env.CORS_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean);
}

export function adminEmails(env: Env): Set<string> {
  return new Set(env.ADMIN_EMAILS.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean));
}
