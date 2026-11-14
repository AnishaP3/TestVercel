import pg from "pg";
import { logger } from "../lib/logger";

export type Db = pg.Pool | pg.PoolClient;
export type Tx = pg.PoolClient;

// Return numerics/bigints as numbers where safe (counts, sums). int8 counts are used only for small totals.
pg.types.setTypeParser(20, (v) => Number(v));
pg.types.setTypeParser(1700, (v) => Number(v));
// Calendar dates (DATE columns: fixtures, blackouts, birth dates) stay "YYYY-MM-DD" strings instead of being
// shifted to local midnight — otherwise clients east of UTC would receive the previous day.
pg.types.setTypeParser(1082, (v) => v);

export function createPool(connectionString: string): pg.Pool {
  const needsSsl = /supabase\.(co|com)|sslmode=require/.test(connectionString) && !/sslmode=disable/.test(connectionString);
  const pool = new pg.Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
  });
  pool.on("error", (err) => logger.error({ err }, "idle postgres client error"));
  return pool;
}

/** Run `fn` inside a transaction; retries once on serialization failures (event sequence races). */
export async function withTransaction<T>(pool: pg.Pool, fn: (tx: Tx) => Promise<T>, options: { retries?: number } = {}): Promise<T> {
  const retries = options.retries ?? 1;
  let attempt = 0;
  for (;;) {
    const client = await pool.connect();
    try {
      await client.query("begin");
      const result = await fn(client);
      await client.query("commit");
      return result;
    } catch (err) {
      await client.query("rollback").catch(() => {});
      const code = (err as { code?: string }).code;
      if ((code === "40001" || code === "40P01") && attempt < retries) {
        attempt += 1;
        continue;
      }
      throw err;
    } finally {
      client.release();
    }
  }
}
