import { readdir, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import pg from "pg";

const here = path.dirname(fileURLToPath(import.meta.url));
export const DATABASE_DIR = path.resolve(here, "..");
export const MIGRATIONS_DIR = path.join(DATABASE_DIR, "migrations");
export const SEEDS_DIR = path.join(DATABASE_DIR, "seeds");

/** Load the repository root .env (never committed) so scripts work from any cwd. */
export function loadRootEnv(): void {
  loadEnv({ path: path.resolve(DATABASE_DIR, "..", ".env") });
}

export function requireDatabaseUrl(): string {
  loadRootEnv();
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set. Copy .env.example to .env and fill in your PostgreSQL/Supabase connection string (see docs/DATABASE_SCHEMA.md).",
    );
  }
  return url;
}

export function createPool(connectionString: string): pg.Pool {
  const needsSsl = /supabase\.(co|com)|sslmode=require/.test(connectionString) && !/sslmode=disable/.test(connectionString);
  return new pg.Pool({ connectionString, max: 4, ssl: needsSsl ? { rejectUnauthorized: false } : undefined });
}

export interface MigrationFile {
  name: string;
  path: string;
  sql: string;
  checksum: string;
}

export async function listSqlFiles(dir: string): Promise<MigrationFile[]> {
  const entries = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
  return Promise.all(
    entries.map(async (name) => {
      const full = path.join(dir, name);
      const sql = await readFile(full, "utf8");
      return { name, path: full, sql, checksum: createHash("sha256").update(sql).digest("hex") };
    }),
  );
}

export interface ApplyResult {
  applied: string[];
  skipped: string[];
}

/**
 * Apply all pending migrations in order. Each file runs in its own transaction and is recorded in
 * public.schema_migrations with a checksum; a changed checksum for an already-applied file is an error
 * (migrations are append-only — add a new file instead of editing an old one).
 */
export async function applyMigrations(client: pg.PoolClient | pg.Client, log: (msg: string) => void = () => {}): Promise<ApplyResult> {
  await client.query(`
    create table if not exists public.schema_migrations (
      name text primary key,
      checksum text not null,
      applied_at timestamptz not null default now()
    )`);
  // Serialise concurrent migrators (e.g. two deploy jobs).
  await client.query("select pg_advisory_lock(727_001)");
  const result: ApplyResult = { applied: [], skipped: [] };
  try {
    const files = await listSqlFiles(MIGRATIONS_DIR);
    const { rows } = await client.query<{ name: string; checksum: string }>("select name, checksum from public.schema_migrations");
    const done = new Map(rows.map((r) => [r.name, r.checksum]));
    for (const file of files) {
      const existing = done.get(file.name);
      if (existing) {
        if (existing !== file.checksum) {
          throw new Error(`Migration ${file.name} was modified after being applied (checksum mismatch). Migrations are append-only; create a new migration instead.`);
        }
        result.skipped.push(file.name);
        continue;
      }
      log(`applying ${file.name}`);
      await client.query("begin");
      try {
        await client.query(file.sql);
        await client.query("insert into public.schema_migrations (name, checksum) values ($1, $2)", [file.name, file.checksum]);
        await client.query("commit");
      } catch (err) {
        await client.query("rollback");
        throw new Error(`Migration ${file.name} failed: ${(err as Error).message}`);
      }
      result.applied.push(file.name);
    }
  } finally {
    await client.query("select pg_advisory_unlock(727_001)");
  }
  return result;
}

export async function applySqlSeeds(client: pg.PoolClient | pg.Client, log: (msg: string) => void = () => {}): Promise<string[]> {
  const files = await listSqlFiles(SEEDS_DIR);
  const applied: string[] = [];
  for (const file of files) {
    log(`seeding ${file.name}`);
    await client.query("begin");
    try {
      await client.query(file.sql);
      await client.query("commit");
    } catch (err) {
      await client.query("rollback");
      throw new Error(`Seed ${file.name} failed: ${(err as Error).message}`);
    }
    applied.push(file.name);
  }
  return applied;
}

/** Refuse destructive operations against anything that looks like a hosted/production database. */
export function assertNotProduction(connectionString: string): void {
  if (process.env.ALLOW_DESTRUCTIVE_DB === "yes") return;
  if (/supabase\.(co|com)|railway|render\.com|amazonaws|neon\.tech/i.test(connectionString)) {
    throw new Error("Refusing to run a destructive operation against a hosted database. Set ALLOW_DESTRUCTIVE_DB=yes to override deliberately.");
  }
}
