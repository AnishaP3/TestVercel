import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyMigrations, applySqlSeeds, listSqlFiles, MIGRATIONS_DIR } from "../scripts/lib";
import { seedDemo } from "../seeds/demo";
import { startTestDatabase, type TestDatabase } from "./testdb";

/**
 * Real-PostgreSQL verification of the migrations and seeds.
 * When no database can be provided, the suite is SKIPPED with the reason printed — it never pretends to pass.
 */
let db: TestDatabase | null = null;
let unavailable: string | null = null;

beforeAll(async () => {
  const started = await startTestDatabase();
  if ("unavailable" in started) unavailable = started.unavailable;
  else db = started;
}, 180_000);

afterAll(async () => {
  await db?.stop();
});

function requireDb(): TestDatabase {
  if (!db) throw new Error(unavailable ?? "no database");
  return db;
}

describe("database migrations", () => {
  it("has sequential, uniquely numbered migration files", async () => {
    const files = await listSqlFiles(MIGRATIONS_DIR);
    const numbers = files.map((f) => Number(f.name.slice(0, 4)));
    expect(numbers).toEqual(numbers.map((_, i) => i + 1));
  });

  it("apply cleanly to a fresh PostgreSQL and are idempotent on re-run", async (ctx) => {
    if (!db) return ctx.skip(`SKIPPED — ${unavailable}`);
    const client = await requireDb().pool.connect();
    try {
      const first = await applyMigrations(client);
      expect(first.applied.length).toBeGreaterThanOrEqual(8);
      const second = await applyMigrations(client);
      expect(second.applied).toEqual([]);
      expect(second.skipped.length).toBe(first.applied.length);
    } finally {
      client.release();
    }
  }, 120_000);

  it("creates the core entities with RLS enabled everywhere", async (ctx) => {
    if (!db) return ctx.skip(`SKIPPED — ${unavailable}`);
    const { rows } = await requireDb().pool.query<{ tablename: string; rowsecurity: boolean }>("select tablename, rowsecurity from pg_tables where schemaname = 'public'");
    const names = rows.map((r) => r.tablename);
    for (const required of [
      "users", "user_roles", "player_profiles", "player_career_stats", "teams", "team_members", "team_invitations", "team_join_requests", "team_announcements",
      "matches", "match_players", "match_officials", "match_invitations", "match_events", "player_match_performances", "match_summaries",
      "tournaments", "tournament_teams", "tournament_fixtures", "tournament_standings", "tournament_awards",
      "venues", "venue_availability", "venue_bookings", "venue_reviews", "custom_formats", "format_ratings", "performance_rule_sets",
      "discovery_posts", "challenges", "analyst_profiles", "analysis_requests", "analysis_reports", "sponsor_profiles", "sponsorship_opportunities", "sponsorship_proposals",
      "follows", "posts", "notifications", "marketplace_listings", "clubs", "academies", "official_profiles", "payments", "audit_logs", "verification_requests", "reports",
    ]) {
      expect(names, `missing table ${required}`).toContain(required);
    }
    const withoutRls = rows.filter((r) => !r.rowsecurity && r.tablename !== "schema_migrations").map((r) => r.tablename);
    expect(withoutRls).toEqual([]);
  });

  it("match_events is append-only and sequence-checked", async (ctx) => {
    if (!db) return ctx.skip(`SKIPPED — ${unavailable}`);
    const pool = requireDb().pool;
    const u = await pool.query<{ id: string }>("insert into public.users (email, full_name) values ('scorer@test.local', 'Scorer') returning id");
    const uid = u.rows[0]!.id;
    const t1 = await pool.query<{ id: string }>("insert into public.teams (name, slug, country, owner_id) values ('T1', 't1', 'Canada', $1) returning id", [uid]);
    const t2 = await pool.query<{ id: string }>("insert into public.teams (name, slug, country, owner_id) values ('T2', 't2', 'Canada', $1) returning id", [uid]);
    const m = await pool.query<{ id: string }>("insert into public.matches (created_by, team_a_id, team_b_id, scheduled_at, overs_per_innings) values ($1, $2, $3, now(), 20) returning id", [uid, t1.rows[0]!.id, t2.rows[0]!.id]);
    const mid = m.rows[0]!.id;
    const payload = JSON.stringify({ type: "toss", wonByTeamId: t1.rows[0]!.id, decision: "bat" });

    await pool.query("insert into public.match_events (match_id, sequence, event_type, payload) values ($1, 1, 'toss', $2)", [mid, payload]);
    await expect(pool.query("insert into public.match_events (match_id, sequence, event_type, payload) values ($1, 3, 'toss', $2)", [mid, payload])).rejects.toThrow(/does not follow last sequence/);
    await expect(pool.query("update public.match_events set payload = '{}' where match_id = $1", [mid])).rejects.toThrow(/append-only/);
    await expect(pool.query("delete from public.match_events where match_id = $1", [mid])).rejects.toThrow(/append-only/);
    const last = await pool.query<{ last_sequence: number }>("select last_sequence from public.matches where id = $1", [mid]);
    expect(last.rows[0]!.last_sequence).toBe(1);
  });

  it("enforces team identity and approved-booking overlap constraints", async (ctx) => {
    if (!db) return ctx.skip(`SKIPPED — ${unavailable}`);
    const pool = requireDb().pool;
    const u = await pool.query<{ id: string }>("insert into public.users (email, full_name) values ('venue@test.local', 'Provider') returning id");
    const uid = u.rows[0]!.id;
    await expect(pool.query("insert into public.matches (created_by, team_a_id, team_b_id, scheduled_at) select $1, id, id, now() from public.teams limit 1", [uid])).rejects.toThrow();
    const v = await pool.query<{ id: string }>("insert into public.venues (provider_id, name, slug, country, city) values ($1, 'V', 'v', 'Canada', 'Edmonton') returning id", [uid]);
    const vid = v.rows[0]!.id;
    await pool.query("insert into public.venue_bookings (venue_id, requester_id, starts_at, ends_at, status) values ($1, $2, '2026-07-01 10:00+00', '2026-07-01 13:00+00', 'approved')", [vid, uid]);
    await expect(pool.query("insert into public.venue_bookings (venue_id, requester_id, starts_at, ends_at, status) values ($1, $2, '2026-07-01 12:00+00', '2026-07-01 14:00+00', 'approved')", [vid, uid])).rejects.toThrow(/venue_bookings_no_overlap/);
    // A merely requested booking may overlap (provider decides)
    await pool.query("insert into public.venue_bookings (venue_id, requester_id, starts_at, ends_at, status) values ($1, $2, '2026-07-01 12:00+00', '2026-07-01 14:00+00', 'requested')", [vid, uid]);
  });

  it("RLS hides private rows from the authenticated role but exposes public data", async (ctx) => {
    if (!db) return ctx.skip(`SKIPPED — ${unavailable}`);
    const pool = requireDb().pool;
    const a = await pool.query<{ id: string }>("insert into public.users (email, full_name) values ('a@test.local', 'A') returning id");
    const b = await pool.query<{ id: string }>("insert into public.users (email, full_name) values ('b@test.local', 'B') returning id");
    await pool.query("insert into public.notifications (user_id, type, title) values ($1, 'system', 'for A'), ($2, 'system', 'for B')", [a.rows[0]!.id, b.rows[0]!.id]);
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query("set local role authenticated");
      await client.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: a.rows[0]!.id, role: "authenticated" })]);
      const mine = await client.query<{ title: string }>("select title from public.notifications");
      expect(mine.rows.map((r) => r.title)).toEqual(["for A"]);
      const me = await client.query<{ email: string }>("select email from public.users");
      expect(me.rows.map((r) => r.email)).toEqual(["a@test.local"]);
      const teams = await client.query("select id from public.teams");
      expect(teams.rows.length).toBeGreaterThan(0);
      await client.query("savepoint forbidden");
      await expect(client.query("insert into public.notifications (user_id, type, title) values ($1, 'system', 'x')", [a.rows[0]!.id])).rejects.toThrow(/permission denied|row-level security/);
      await client.query("rollback to savepoint forbidden");
    } finally {
      await client.query("rollback").catch(() => {});
      client.release();
    }
  });

  it("seeds demonstration data through the engine (event logs, performances, fixtures, standings)", async (ctx) => {
    if (!db) return ctx.skip(`SKIPPED — ${unavailable}`);
    const client = await requireDb().pool.connect();
    try {
      await applySqlSeeds(client);
      await seedDemo(client);
      const teams = await client.query<{ n: string }>("select count(*)::text as n from public.teams where is_demo");
      expect(Number(teams.rows[0]!.n)).toBe(4);
      const members = await client.query<{ n: string }>("select count(*)::text as n from public.team_members tm join public.teams t on t.id = tm.team_id where t.is_demo");
      expect(Number(members.rows[0]!.n)).toBe(44);
      const matches = await client.query<{ status: string; last_sequence: number; scoreboard: { innings: unknown[] } | null }>("select status, last_sequence, scoreboard from public.matches where is_demo order by scheduled_at");
      expect(matches.rows.map((m) => m.status).sort()).toEqual(["completed", "completed", "completed", "live", "scheduled"]);
      const live = matches.rows.find((m) => m.status === "live")!;
      expect(live.last_sequence).toBeGreaterThan(100);
      expect(live.scoreboard?.innings).toHaveLength(2);
      const events = await client.query<{ n: string }>("select count(*)::text as n from public.match_events");
      expect(Number(events.rows[0]!.n)).toBeGreaterThan(400);
      const perfs = await client.query<{ n: string }>("select count(*)::text as n from public.player_match_performances");
      expect(Number(perfs.rows[0]!.n)).toBe(66); // 3 completed matches × 22 players
      const pom = await client.query<{ n: string }>("select count(*)::text as n from public.player_match_performances where is_player_of_the_match");
      expect(Number(pom.rows[0]!.n)).toBe(3);
      const fixtures = await client.query<{ n: string; linked: string }>("select count(*)::text as n, count(match_id)::text as linked from public.tournament_fixtures");
      expect(Number(fixtures.rows[0]!.n)).toBe(6);
      expect(Number(fixtures.rows[0]!.linked)).toBe(4);
      const standings = await client.query<{ team_id: string; played: number; points: string; rank: number }>("select team_id, played, points, rank from public.tournament_standings order by rank");
      expect(standings.rows).toHaveLength(4);
      expect(standings.rows.reduce((s, r) => s + r.played, 0)).toBe(4); // two completed tournament matches
      // Re-running the seed is idempotent
      await applySqlSeeds(client);
      await seedDemo(client);
      const again = await client.query<{ n: string }>("select count(*)::text as n from public.match_events");
      expect(again.rows[0]!.n).toBe(events.rows[0]!.n);
    } finally {
      client.release();
    }
  }, 120_000);
});
