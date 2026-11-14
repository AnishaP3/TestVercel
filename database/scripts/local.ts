import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import { DATABASE_DIR, applyMigrations, applySqlSeeds, loadRootEnv } from "./lib";
import { seedDemo } from "../seeds/demo";

/**
 * `pnpm db:local` — a zero-install local PostgreSQL for development.
 *
 * Starts an embedded PostgreSQL 17 (official binaries downloaded by the embedded-postgres package) with
 * persistent data under database/.local (git-ignored), applies migrations, loads the demonstration seed on
 * first start, writes the connection string to the root .env (if missing) and keeps running until Ctrl-C.
 *
 * This replaces nothing in production — Supabase/PostgreSQL connection strings in DATABASE_URL take precedence.
 */
const PORT = Number(process.env.LOCAL_PG_PORT ?? 54329);
const DATA_DIR = path.join(DATABASE_DIR, ".local", "pgdata");
const ROOT_ENV = path.resolve(DATABASE_DIR, "..", ".env");
const CONNECTION = `postgresql://postgres:postgres@127.0.0.1:${PORT}/postgres`;
const DEMO_PASSWORD = "DemoPass123!";

const log = (m: string) => console.log(`[db:local] ${m}`);

async function ensureRootEnv(): Promise<void> {
  loadRootEnv();
  let current = "";
  if (existsSync(ROOT_ENV)) current = await readFile(ROOT_ENV, "utf8");
  const lines: string[] = [];
  const has = (key: string) => new RegExp(`^${key}=`, "m").test(current);
  if (!has("DATABASE_URL")) lines.push(`DATABASE_URL=${CONNECTION}`);
  if (!has("AUTH_PROVIDER")) lines.push("AUTH_PROVIDER=local");
  if (!has("LOCAL_AUTH_JWT_SECRET")) lines.push(`LOCAL_AUTH_JWT_SECRET=local-dev-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`);
  if (!has("NEXT_PUBLIC_API_URL")) lines.push("NEXT_PUBLIC_API_URL=http://localhost:4000/api/v1");
  if (!has("NEXT_PUBLIC_SITE_URL")) lines.push("NEXT_PUBLIC_SITE_URL=http://localhost:3000");
  if (!has("NEXT_PUBLIC_AUTH_PROVIDER")) lines.push("NEXT_PUBLIC_AUTH_PROVIDER=local");
  if (lines.length) {
    const header = current ? "\n# --- added by `pnpm db:local` (local development defaults) ---\n" : "# Local development settings written by `pnpm db:local`. Never commit this file.\n";
    await writeFile(ROOT_ENV, `${current}${header}${lines.join("\n")}\n`);
    log(`wrote ${lines.length} local development setting(s) to .env`);
  }
}

/** True when a PostgreSQL that accepts our credentials is already listening on the port (e.g. a previous `pnpm db:local`). */
async function alreadyRunning(): Promise<boolean> {
  const probe = new pg.Client({ connectionString: CONNECTION, connectionTimeoutMillis: 1500 });
  try {
    await probe.connect();
    await probe.query("select 1");
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => {});
  }
}

async function main(): Promise<void> {
  const { default: EmbeddedPostgres } = await import("embedded-postgres");
  await mkdir(DATA_DIR, { recursive: true });
  const fresh = !existsSync(path.join(DATA_DIR, "PG_VERSION"));
  const server = new EmbeddedPostgres({ databaseDir: DATA_DIR, user: "postgres", password: "postgres", port: PORT, persistent: true, onLog: () => {}, onError: (m) => console.error(String(m)) });
  const reused = !fresh && (await alreadyRunning());
  if (reused) {
    log(`reusing the PostgreSQL already listening on 127.0.0.1:${PORT}`);
  } else {
    if (fresh) {
      log("initialising a new PostgreSQL data directory (first run)…");
      await server.initialise();
    }
    try {
      await server.start();
    } catch (err) {
      throw new Error(`PostgreSQL could not start on port ${PORT}${err instanceof Error ? `: ${err.message}` : ""}. If another server owns the port, set LOCAL_PG_PORT.`);
    }
    log(`PostgreSQL 17 listening on 127.0.0.1:${PORT}`);
  }

  const client = new pg.Client({ connectionString: CONNECTION });
  await client.connect();
  try {
    const result = await applyMigrations(client, log);
    log(`migrations: ${result.applied.length} applied, ${result.skipped.length} already present`);
    const { rows } = await client.query<{ n: number }>("select count(*)::int as n from public.users where is_demo");
    if ((rows[0]?.n ?? 0) === 0 || process.env.RESEED === "yes") {
      await applySqlSeeds(client, log);
      await client.query("begin");
      try {
        await seedDemo(client, log);
        await client.query("commit");
      } catch (err) {
        await client.query("rollback");
        throw err;
      }
      await client.query(
        `insert into public.local_auth_credentials (user_id, email, password_hash)
           select id, email, public.local_auth_hash_password($1) from public.users where is_demo
         on conflict (user_id) do update set password_hash = excluded.password_hash`,
        [DEMO_PASSWORD],
      );
      log("demonstration data loaded (every row flagged is_demo)");
    } else {
      log("demonstration data already present (set RESEED=yes to reload)");
    }
  } finally {
    await client.end();
  }
  await ensureRootEnv();

  log("");
  log(`DATABASE_URL=${CONNECTION}`);
  log(`Demo sign-in (AUTH_PROVIDER=local): demo.arjun@smartcricket.demo / ${DEMO_PASSWORD}  (admin: demo.admin@smartcricket.demo)`);
  log("Press Ctrl-C to stop. Data persists in database/.local/pgdata.");

  if (reused) {
    log("The existing server keeps running; nothing to stop here.");
    return;
  }
  const stop = async () => {
    log("stopping…");
    await server.stop().catch(() => {});
    process.exit(0);
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  // Keep the process alive.
  setInterval(() => {}, 1 << 30);
}

main().catch((err: unknown) => {
  console.error(`[db:local] ${err instanceof Error ? err.message : String(err ?? "unknown error")}`);
  process.exit(1);
});
