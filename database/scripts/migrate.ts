import { applyMigrations, createPool, requireDatabaseUrl } from "./lib";

async function main(): Promise<void> {
  const url = requireDatabaseUrl();
  const pool = createPool(url);
  const client = await pool.connect();
  try {
    const result = await applyMigrations(client, (m) => console.log(`[migrate] ${m}`));
    console.log(`[migrate] applied ${result.applied.length}, already up to date ${result.skipped.length}`);
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error(`[migrate] ${(err as Error).message}`);
  process.exit(1);
});
