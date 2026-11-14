import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import pg from "pg";

/**
 * Provides a throwaway PostgreSQL for integration tests:
 *   1. TEST_DATABASE_URL if set — must point at an EMPTY, disposable database: the tests apply the migrations to
 *      `public` and seed it, so running them against a populated (e.g. dev) database fails and pollutes it; else
 *   2. an embedded PostgreSQL server (embedded-postgres downloads official binaries on install).
 * If neither is available the caller must SKIP with a clear reason — never fake results.
 */
export interface TestDatabase {
  connectionString: string;
  pool: pg.Pool;
  source: "TEST_DATABASE_URL" | "embedded-postgres";
  stop(): Promise<void>;
}

export async function startTestDatabase(): Promise<TestDatabase | { unavailable: string }> {
  const external = process.env.TEST_DATABASE_URL;
  if (external) {
    const pool = new pg.Pool({ connectionString: external, max: 4 });
    try {
      await pool.query("select 1");
    } catch (err) {
      await pool.end();
      return { unavailable: `TEST_DATABASE_URL is set but unreachable: ${(err as Error).message}` };
    }
    return { connectionString: external, pool, source: "TEST_DATABASE_URL", stop: () => pool.end() };
  }

  let EmbeddedPostgres: typeof import("embedded-postgres").default;
  try {
    EmbeddedPostgres = (await import("embedded-postgres")).default;
  } catch (err) {
    return { unavailable: `embedded-postgres is not installed (${(err as Error).message}) and TEST_DATABASE_URL is not set` };
  }

  const dir = await mkdtemp(path.join(os.tmpdir(), "smart-cricket-pg-"));
  const port = 54_000 + Math.floor(Math.random() * 1000);
  const server = new EmbeddedPostgres({
    databaseDir: dir,
    user: "postgres",
    password: "postgres",
    port,
    persistent: false,
    onLog: () => {},
    onError: () => {},
  });
  try {
    await server.initialise();
    await server.start();
  } catch (err) {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
    return { unavailable: `embedded PostgreSQL could not start: ${(err as Error).message}` };
  }
  const connectionString = `postgresql://postgres:postgres@127.0.0.1:${port}/postgres`;
  const pool = new pg.Pool({ connectionString, max: 4 });
  return {
    connectionString,
    pool,
    source: "embedded-postgres",
    async stop() {
      await pool.end();
      await server.stop().catch(() => {});
      await rm(dir, { recursive: true, force: true }).catch(() => {});
    },
  };
}
