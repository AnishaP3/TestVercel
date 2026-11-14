import { applySqlSeeds, createPool, loadRootEnv, requireDatabaseUrl } from "./lib";
import { seedDemo } from "../seeds/demo";

/**
 * Loads DEMONSTRATION data: SQL seeds (users, teams, venue, tournament, marketplace profiles) followed by
 * engine-generated matches, fixtures and standings. When Supabase service credentials are configured the
 * demo accounts are also created in Supabase Auth so they can sign in (password: DemoPass123!).
 */
const DEMO_PASSWORD = "DemoPass123!";

async function createSupabaseAuthUsers(log: (m: string) => void, demoUsers: { id: string; email: string; full_name: string }[]): Promise<void> {
  loadRootEnv();
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    log("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set — demo accounts exist in the database but cannot sign in until Supabase Auth is configured.");
    return;
  }
  let created = 0;
  for (const u of demoUsers) {
    const res = await fetch(`${url.replace(/\/$/, "")}/auth/v1/admin/users`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ id: u.id, email: u.email, password: DEMO_PASSWORD, email_confirm: true, user_metadata: { fullName: u.full_name, demo: true } }),
    });
    if (res.ok) created += 1;
    else if (res.status !== 422) log(`auth user ${u.email}: HTTP ${res.status} ${await res.text()}`);
  }
  log(`Supabase Auth: ${created} demo accounts created (existing ones skipped). Password for all demo accounts: ${DEMO_PASSWORD}`);
}

async function main(): Promise<void> {
  const url = requireDatabaseUrl();
  const pool = createPool(url);
  const client = await pool.connect();
  const log = (m: string) => console.log(`[seed] ${m}`);
  try {
    const { rows } = await client.query<{ count: string }>("select count(*)::text as count from public.schema_migrations");
    if (Number(rows[0]?.count ?? 0) === 0) throw new Error("No migrations applied. Run `pnpm db:migrate` first.");
    await applySqlSeeds(client, log);
    await client.query("begin");
    try {
      await seedDemo(client, log);
      await client.query("commit");
    } catch (err) {
      await client.query("rollback");
      throw err;
    }
    const demoUsers = await client.query<{ id: string; email: string; full_name: string }>("select id, email, full_name from public.users where is_demo order by email");
    // Local development provider (AUTH_PROVIDER=local): give every demo account the demo password so the
    // product can be explored offline. Hashing happens inside PostgreSQL (pgcrypto bcrypt).
    await client.query(
      `insert into public.local_auth_credentials (user_id, email, password_hash)
         select id, email, public.local_auth_hash_password($1) from public.users where is_demo
       on conflict (user_id) do update set password_hash = excluded.password_hash, email = excluded.email`,
      [DEMO_PASSWORD],
    );
    log(`local auth provider: ${demoUsers.rowCount} demo accounts can sign in with password ${DEMO_PASSWORD} when AUTH_PROVIDER=local`);
    await createSupabaseAuthUsers(log, demoUsers.rows);
    log("done — all seeded records are flagged is_demo and shown with a 'Demonstration data' badge.");
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error(`[seed] ${(err as Error).message}`);
  process.exit(1);
});
