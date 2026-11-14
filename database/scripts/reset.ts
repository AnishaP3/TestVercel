import { assertNotProduction, createPool, requireDatabaseUrl } from "./lib";

/**
 * Drops and recreates the public schema (plus Supabase roles' grants). Local development only.
 * Requires `--yes` and refuses hosted databases unless ALLOW_DESTRUCTIVE_DB=yes.
 */
async function main(): Promise<void> {
  if (!process.argv.includes("--yes")) {
    console.error("[reset] This drops every table in the public schema. Re-run with --yes to confirm.");
    process.exit(2);
  }
  const url = requireDatabaseUrl();
  assertNotProduction(url);
  const pool = createPool(url);
  try {
    await pool.query("drop schema if exists public cascade");
    await pool.query("create schema public");
    await pool.query("grant all on schema public to public");
    console.log("[reset] public schema recreated. Run `pnpm db:migrate` next.");
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(`[reset] ${(err as Error).message}`);
  process.exit(1);
});
