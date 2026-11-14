import { randomUUID } from "node:crypto";
import { simulateMatch } from "@smart-cricket/cricket-engine";
import { MatchConfigSchema } from "@smart-cricket/types";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { auth, registerUser, startHarness, TEST_PASSWORD, type Harness, type TestUser } from "./harness";

/**
 * End-to-end verification of the REST API against a real PostgreSQL.
 * If no database can be provisioned (no embedded binaries and no TEST_DATABASE_URL) the suite SKIPS and says why.
 */
let h: Harness | null = null;
let unavailable: string | null = null;

beforeAll(async () => {
  const started = await startHarness();
  if ("unavailable" in started) unavailable = started.unavailable;
  else h = started;
}, 240_000);

afterAll(async () => {
  await h?.stop();
});

const skipIfNoDb = (ctx: { skip: (note?: string) => void }) => {
  if (!h) ctx.skip(`SKIPPED — ${unavailable}`);
  return h!;
};

describe("platform endpoints", () => {
  it("serves health, readiness and the OpenAPI document", async (ctx) => {
    const H = skipIfNoDb(ctx);
    const health = await H.api.get("/api/v1/health");
    expect(health.status).toBe(200);
    expect(health.body.data.status).toBe("ok");
    const ready = await H.api.get("/api/v1/ready");
    expect(ready.status).toBe(200);
    expect(ready.body.data.database).toBe("ok");
    const openapi = await H.api.get("/api/v1/openapi.json");
    expect(openapi.status).toBe(200);
    expect(openapi.body.openapi).toMatch(/^3\./);
    expect(Object.keys(openapi.body.paths).length).toBeGreaterThan(150);
    expect(openapi.body.paths["/matches/{id}/events"]).toBeDefined();
  });

  it("returns a structured 404 for unknown routes and 401 for protected ones", async (ctx) => {
    const H = skipIfNoDb(ctx);
    const missing = await H.api.get("/api/v1/does-not-exist");
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe("NOT_FOUND");
    const unauth = await H.api.get("/api/v1/auth/me");
    expect(unauth.status).toBe(401);
  });

  it("exposes the countries list from the bundled dataset", async (ctx) => {
    const H = skipIfNoDb(ctx);
    const res = await H.api.get("/api/v1/locations/countries");
    expect(res.status).toBe(200);
    expect(res.body.data.some((c: { code: string }) => c.code === "IN")).toBe(true);
    const states = await H.api.get("/api/v1/locations/countries/IN/states");
    expect(states.status).toBe(200);
    expect(states.body.data.length).toBeGreaterThan(20);
  });
});

describe("local auth provider (development only)", () => {
  it("registers, refuses login before verification policy allows, verifies e-mail, logs in, resets password", async (ctx) => {
    const H = skipIfNoDb(ctx);
    const email = `auth.${randomUUID().slice(0, 8)}@test.local`;
    const register = await H.api.post("/api/v1/auth/local/register").send({
      email,
      password: TEST_PASSWORD,
      acceptTerms: true,
      fullName: "Auth Tester",
      phone: "+14155550123",
      country: "United States",
      countryCode: "US",
      city: "Austin",
      language: "en",
      roles: ["player"],
    });
    expect(register.status).toBe(201);
    expect(register.body.data.emailVerification.delivered).toBe(false);
    expect(register.body.data.user.emailVerified).toBe(false);

    const duplicate = await H.api.post("/api/v1/auth/local/register").send({ email, password: TEST_PASSWORD, acceptTerms: true, fullName: "Dup", phone: "+14155550123", country: "United States", countryCode: "US", language: "en", roles: ["player"] });
    expect(duplicate.status).toBe(409);

    const badLogin = await H.api.post("/api/v1/auth/local/login").send({ email, password: "wrong-password" });
    expect(badLogin.status).toBe(401);

    const token = new URL(register.body.data.emailVerification.devVerificationUrl).searchParams.get("token");
    const verify = await H.api.post("/api/v1/auth/local/verify-email").send({ token });
    expect(verify.status).toBe(200);
    expect(verify.body.data.user.emailVerified).toBe(true);
    const reused = await H.api.post("/api/v1/auth/local/verify-email").send({ token });
    expect(reused.status).toBe(400);

    const login = await H.api.post("/api/v1/auth/local/login").send({ email, password: TEST_PASSWORD });
    expect(login.status).toBe(200);
    const me = await H.api.get("/api/v1/auth/me").set("Authorization", `Bearer ${login.body.data.session.token}`);
    expect(me.status).toBe(200);
    expect(me.body.data.email).toBe(email);
    expect(me.body.data.roles).toContain("player");

    const forgot = await H.api.post("/api/v1/auth/local/forgot-password").send({ email });
    expect(forgot.status).toBe(200);
    const resetToken = new URL(forgot.body.data.devResetUrl).searchParams.get("token");
    const reset = await H.api.post("/api/v1/auth/local/reset-password").send({ token: resetToken, password: "NewPassword456!" });
    expect(reset.status).toBe(200);
    const oldLogin = await H.api.post("/api/v1/auth/local/login").send({ email, password: TEST_PASSWORD });
    expect(oldLogin.status).toBe(401);
    const newLogin = await H.api.post("/api/v1/auth/local/login").send({ email, password: "NewPassword456!" });
    expect(newLogin.status).toBe(200);
  });

  it("rejects forged tokens and grants administrator to ADMIN_EMAILS", async (ctx) => {
    const H = skipIfNoDb(ctx);
    const forged = await H.api.get("/api/v1/auth/me").set("Authorization", "Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.invalid");
    expect(forged.status).toBe(401);
    const admin = await registerUser(H, { email: "admin@test.local", fullName: "Platform Admin", roles: ["player"] });
    const me = await H.api.get("/api/v1/auth/me").set(auth(admin));
    expect(me.body.data.roles).toContain("administrator");
    const overview = await H.api.get("/api/v1/admin/overview").set(auth(admin));
    expect(overview.status).toBe(200);
    expect(overview.body.data.integrations.authProvider).toBe("local");
  });
});

describe("teams, matches, event-sourced scoring and statistics", () => {
  let manager: TestUser;
  let player: TestUser;
  let outsider: TestUser;
  let teamA: string;
  let teamB: string;
  let matchId: string;
  const squadA: string[] = [];
  const squadB: string[] = [];

  beforeAll(async () => {
    if (!h) return;
    manager = await registerUser(h, { email: `manager.${randomUUID().slice(0, 6)}@test.local`, fullName: "Meera Manager", roles: ["player", "team_captain"] });
    player = await registerUser(h, { email: `player.${randomUUID().slice(0, 6)}@test.local`, fullName: "Pat Player", roles: ["player"] });
    outsider = await registerUser(h, { email: `outsider.${randomUUID().slice(0, 6)}@test.local`, fullName: "Olly Outsider", roles: ["sponsor"] });
  }, 120_000);

  it("creates two teams and invites a player who accepts", async (ctx) => {
    const H = skipIfNoDb(ctx);
    const a = await H.api.post("/api/v1/teams").set(auth(manager)).send({ name: "Harbour Hawks", shortName: "HWK", city: "San Francisco", country: "United States", countryCode: "US", skillLevel: "club", preferredFormat: "t20" });
    expect(a.status, JSON.stringify(a.body)).toBe(201);
    teamA = a.body.data.id;
    const b = await H.api.post("/api/v1/teams").set(auth(manager)).send({ name: "Bay Blasters", shortName: "BAY", city: "Oakland", country: "United States", countryCode: "US", skillLevel: "club", preferredFormat: "t20" });
    expect(b.status).toBe(201);
    teamB = b.body.data.id;

    const invite = await H.api.post(`/api/v1/teams/${teamA}/invitations`).set(auth(manager)).send({ userId: player.id, role: "player", playingRole: "batter" });
    expect(invite.status, JSON.stringify(invite.body)).toBe(201);
    const forbidden = await H.api.post(`/api/v1/teams/${teamA}/invitations`).set(auth(outsider)).send({ userId: player.id });
    expect(forbidden.status).toBe(403);
    const respond = await H.api.post(`/api/v1/invitations/${invite.body.data.id}/respond`).set(auth(player)).send({ decision: "accepted" });
    expect(respond.status, JSON.stringify(respond.body)).toBe(200);
    expect(respond.body.data.status).toBe("accepted");

    const detail = await H.api.get(`/api/v1/teams/${teamA}`).set(auth(player));
    expect(detail.status).toBe(200);
    expect(detail.body.data.members.map((m: { userId: string }) => m.userId)).toEqual(expect.arrayContaining([manager.id, player.id]));
  });

  it("fills both squads with registered players", async (ctx) => {
    const H = skipIfNoDb(ctx);
    for (let i = 0; i < 11; i++) {
      for (const [team, squad, tag] of [
        [teamA, squadA, "a"],
        [teamB, squadB, "b"],
      ] as const) {
        if (team === teamA && i === 0) {
          squad.push(manager.id);
          continue;
        }
        if (team === teamA && i === 1) {
          squad.push(player.id);
          continue;
        }
        const u = await registerUser(H, { email: `sq${tag}${i}.${randomUUID().slice(0, 6)}@test.local`, fullName: `Squad ${tag.toUpperCase()} ${i}`, roles: ["player"] });
        const inv = await H.api.post(`/api/v1/teams/${team}/invitations`).set(auth(manager)).send({ userId: u.id, role: "player" });
        expect(inv.status).toBe(201);
        const ok = await H.api.post(`/api/v1/invitations/${inv.body.data.id}/respond`).set(auth(u)).send({ decision: "accepted" });
        expect(ok.status).toBe(200);
        squad.push(u.id);
      }
    }
    expect(squadA).toHaveLength(11);
    expect(squadB).toHaveLength(11);
  }, 240_000);

  it("creates a T20 match with both XIs and the creator as scorer", async (ctx) => {
    const H = skipIfNoDb(ctx);
    const res = await H.api.post("/api/v1/matches").set(auth(manager)).send({
      title: "Hawks v Blasters",
      format: "t20",
      teamAId: teamA,
      teamBId: teamB,
      scheduledAt: new Date(Date.now() + 3_600_000).toISOString(),
      isPublic: true,
      ballType: "leather_white",
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    matchId = res.body.data.id;
    const detail = await H.api.get(`/api/v1/matches/${matchId}`).set(auth(manager));
    expect(detail.status).toBe(200);
    expect(detail.body.data.viewer.canScore).toBe(true);
    expect(detail.body.data.players).toHaveLength(22);
    expect(detail.body.data.players.filter((p: { isPlayingXi: boolean }) => p.isPlayingXi)).toHaveLength(22);
    const asOutsider = await H.api.get(`/api/v1/matches/${matchId}`).set(auth(outsider));
    expect(asOutsider.body.data.viewer.canScore).toBe(false);
  });

  it("rejects scoring from non-scorers and invalid event order", async (ctx) => {
    const H = skipIfNoDb(ctx);
    const denied = await H.api.post(`/api/v1/matches/${matchId}/events`).set(auth(outsider)).send({ event: { type: "toss", wonByTeamId: teamA, decision: "bat" } });
    expect(denied.status).toBe(403);
    const premature = await H.api.post(`/api/v1/matches/${matchId}/events`).set(auth(manager)).send({ event: { type: "delivery", inningsNumber: 1, strikerId: squadA[0], nonStrikerId: squadA[1], bowlerId: squadB[10], batRuns: 1 } });
    expect(premature.status).toBe(422);
    expect(premature.body.error.code).toBe("UNPROCESSABLE");
  });

  it("scores a full simulated T20 through the API with idempotency and concurrency control", async (ctx) => {
    const H = skipIfNoDb(ctx);
    const config = MatchConfigSchema.parse({ matchId, teamAId: teamA, teamBId: teamB, format: "t20", oversPerInnings: 20, ballsPerOver: 6, maxOversPerBowler: 4, playersPerSide: 11 });
    const sim = simulateMatch({ config, teamA: { id: teamA, playerIds: squadA }, teamB: { id: teamB, playerIds: squadB }, seed: 7, tossWonBy: teamA, decision: "bat" });
    expect(sim.state.status).toBe("completed");

    let lastSequence = 0;
    const first = sim.events[0]!;
    const firstKey = `evt-${randomUUID()}`;
    const r1 = await H.api.post(`/api/v1/matches/${matchId}/events`).set(auth(manager)).send({ event: first.payload, expectedSequence: 0, clientEventId: firstKey });
    expect(r1.status, JSON.stringify(r1.body)).toBe(201);
    lastSequence = r1.body.data.lastSequence;
    expect(lastSequence).toBe(1);
    // Retry with the same clientEventId → same event, not duplicated.
    const retry = await H.api.post(`/api/v1/matches/${matchId}/events`).set(auth(manager)).send({ event: first.payload, clientEventId: firstKey });
    expect(retry.status).toBe(200);
    expect(retry.body.data.idempotent).toBe(true);
    expect(retry.body.data.lastSequence).toBe(1);
    // Stale optimistic-concurrency token → 409.
    const stale = await H.api.post(`/api/v1/matches/${matchId}/events`).set(auth(manager)).send({ event: sim.events[1]!.payload, expectedSequence: 0 });
    expect(stale.status).toBe(409);

    for (const ev of sim.events.slice(1)) {
      const res = await H.api.post(`/api/v1/matches/${matchId}/events`).set(auth(manager)).send({ event: ev.payload, expectedSequence: lastSequence });
      expect(res.status, `seq ${ev.sequence} ${ev.payload.type}: ${JSON.stringify(res.body)}`).toBe(201);
      lastSequence = res.body.data.lastSequence;
    }
    expect(lastSequence).toBe(sim.events.length);

    const state = await H.api.get(`/api/v1/matches/${matchId}/state`);
    expect(state.status).toBe(200);
    expect(state.body.data.state.status).toBe("completed");
    expect(state.body.data.lastSequence).toBe(lastSequence);
    const scorecard = await H.api.get(`/api/v1/matches/${matchId}/scorecard`);
    expect(scorecard.status).toBe(200);
    const inn1 = scorecard.body.data.innings[0];
    expect(inn1.runs).toBe(sim.state.innings[0]!.runs);
    expect(inn1.wickets).toBe(sim.state.innings[0]!.wickets);
    expect(scorecard.body.data.innings[1].runs).toBe(sim.state.innings[1]!.runs);
    const events = await H.api.get(`/api/v1/matches/${matchId}/events?after=${lastSequence - 5}`);
    expect(events.body.data).toHaveLength(5);
    const detail = await H.api.get(`/api/v1/matches/${matchId}`);
    expect(detail.body.data.status).toBe("completed");
    expect(detail.body.data.resultSummary).toBeTruthy();
  }, 240_000);

  it("derives player performances that stay self-reported until an authorised official verifies them", async (ctx) => {
    const H = skipIfNoDb(ctx);
    const perf = await H.api.get(`/api/v1/matches/${matchId}/performances`);
    expect(perf.status).toBe(200);
    expect(perf.body.data.length).toBeGreaterThan(0);
    expect(perf.body.data.every((p: { verification: string }) => p.verification === "self_reported")).toBe(true);

    const stats = await H.api.get(`/api/v1/players/${squadA[0]}/stats?format=t20`);
    expect(stats.status).toBe(200);
    expect(stats.body.data.matches).toBeGreaterThanOrEqual(1);

    // Neither an outsider nor the team manager (no umpire_scorer role) may mark statistics as verified.
    const outsiderVerify = await H.api.post(`/api/v1/matches/${matchId}/verify`).set(auth(outsider)).send({ level: "scorer_verified" });
    expect(outsiderVerify.status).toBe(403);
    const managerVerify = await H.api.post(`/api/v1/matches/${matchId}/verify`).set(auth(manager)).send({ level: "scorer_verified" });
    expect(managerVerify.status).toBe(403);

    // An independent scorer assigned to the match and holding the umpire_scorer role may.
    const scorer = await registerUser(H, { email: `scorer.${randomUUID().slice(0, 6)}@test.local`, fullName: "Sam Scorer", roles: ["umpire_scorer"] });
    const assign = await H.api.post(`/api/v1/matches/${matchId}/officials`).set(auth(manager)).send({ userId: scorer.id, role: "scorer" });
    expect(assign.status, JSON.stringify(assign.body)).toBe(201);
    const accept = await H.api.post(`/api/v1/matches/${matchId}/officials/accept`).set(auth(scorer)).send({});
    expect(accept.status, JSON.stringify(accept.body)).toBe(200);
    const verify = await H.api.post(`/api/v1/matches/${matchId}/verify`).set(auth(scorer)).send({ level: "scorer_verified" });
    expect(verify.status, JSON.stringify(verify.body)).toBe(200);
    const tooHigh = await H.api.post(`/api/v1/matches/${matchId}/verify`).set(auth(scorer)).send({ level: "officially_certified" });
    expect(tooHigh.status).toBe(403);
    const after = await H.api.get(`/api/v1/matches/${matchId}/performances`);
    expect(after.body.data.every((p: { verification: string }) => p.verification === "scorer_verified")).toBe(true);
  });

  it("reports DLS as unavailable without a validated resource table and still allows a manual official target", async (ctx) => {
    const H = skipIfNoDb(ctx);
    const dls = await H.api.get(`/api/v1/matches/${matchId}/dls`);
    expect(dls.status).toBe(200);
    expect(dls.body.data.label).toBe("UNAVAILABLE");
    expect(dls.body.data.provider).toBeNull();
    expect(dls.body.data.available).toBe(false);
    const scenario = await H.api.post(`/api/v1/matches/${matchId}/dls/scenario`).set(auth(manager)).send({ revisedOversBalls: 90 });
    expect(scenario.status).toBe(200);
    expect(scenario.body.data.hypothetical).toBe(true);
    expect(scenario.body.data.label).toBe("UNAVAILABLE");
    expect(scenario.body.data.revisedTarget).toBeNull();
  });

  it("lists matches with filters and exposes leaderboards and comparisons", async (ctx) => {
    const H = skipIfNoDb(ctx);
    const list = await H.api.get(`/api/v1/matches?teamId=${teamA}&status=completed`);
    expect(list.status).toBe(200);
    expect(list.body.data.map((m: { id: string }) => m.id)).toContain(matchId);
    const lb = await H.api.get("/api/v1/leaderboards?metric=runs&format=t20");
    expect(lb.status).toBe(200);
    expect(lb.body.data.rows.length).toBeGreaterThan(0);
    expect(lb.body.data.rows[0].rank).toBe(1);
    const cmp = await H.api.get(`/api/v1/statistics/compare?a=${squadA[0]}&b=${squadB[0]}`);
    expect(cmp.status).toBe(200);
    expect(cmp.body.data.a.playerId).toBe(squadA[0]);
    const platform = await H.api.get("/api/v1/statistics/platform");
    expect(platform.status).toBe(200);
    expect(platform.body.data.matches).toBeGreaterThanOrEqual(1);
    expect(platform.body.data.demoMatches).toBe(0);
    expect(platform.body.data.scoringEvents).toBeGreaterThan(200);
  });

  it("runs the tournament workflow: create, register, fixtures, standings, NRR scenarios", async (ctx) => {
    const H = skipIfNoDb(ctx);
    const organiser = await registerUser(H, { email: `org.${randomUUID().slice(0, 6)}@test.local`, fullName: "Ori Organiser", roles: ["tournament_organizer"] });
    const create = await H.api.post("/api/v1/tournaments").set(auth(organiser)).send({
      name: "Bay Area Cup",
      format: "t20",
      type: "round_robin",
      country: "United States",
      city: "San Francisco",
      startDate: "2026-12-01",
      endDate: "2026-12-20",
      maxTeams: 4,
    });
    expect(create.status, JSON.stringify(create.body)).toBe(201);
    const tid = create.body.data.id;
    const open = await H.api.patch(`/api/v1/tournaments/${tid}`).set(auth(organiser)).send({ status: "registration_open" });
    expect(open.status, JSON.stringify(open.body)).toBe(200);
    for (const team of [teamA, teamB]) {
      const reg = await H.api.post(`/api/v1/tournaments/${tid}/register`).set(auth(manager)).send({ teamId: team });
      expect(reg.status, JSON.stringify(reg.body)).toBe(201);
      const decision = await H.api.post(`/api/v1/tournaments/${tid}/teams/${team}/decision`).set(auth(organiser)).send({ status: "approved" });
      expect(decision.status, JSON.stringify(decision.body)).toBe(200);
    }
    const fixtures = await H.api.post(`/api/v1/tournaments/${tid}/fixtures/generate`).set(auth(organiser)).send({ legs: 2, startAt: "2026-12-01T09:00:00Z", intervalHours: 4, matchesPerDay: 2 });
    expect(fixtures.status, JSON.stringify(fixtures.body)).toBe(201);
    expect(fixtures.body.data.fixtures).toHaveLength(2);
    const standings = await H.api.get(`/api/v1/tournaments/${tid}/standings?refresh=true`);
    expect(standings.status).toBe(200);
    expect(standings.body.data.rows).toHaveLength(2);
    const nrr = await H.api.post(`/api/v1/tournaments/${tid}/nrr-scenarios`).set(auth(manager)).send({
      teamId: teamA,
      scenario: { kind: "projected", runsFor: 180, ballsFaced: 120, runsAgainst: 150, ballsBowled: 120 },
    });
    expect(nrr.status, JSON.stringify(nrr.body)).toBe(200);
    // Nothing played yet in this tournament, so the projection is exactly the scenario: 180/20 − 150/20 = +1.5
    expect(nrr.body.data.projectedNrr).toBeCloseTo(1.5, 5);
    const restriction = await H.api.post(`/api/v1/tournaments/${tid}/nrr-scenarios`).set(auth(manager)).send({
      teamId: teamA,
      scenario: { kind: "batting_first_restriction", runsFor: 160, ballsFaced: 120, opponentBalls: 120, targetNrr: 1 },
    });
    expect(restriction.status, JSON.stringify(restriction.body)).toBe(200);
  }, 120_000);

  it("generates, validates and saves Smart Formats", async (ctx) => {
    const H = skipIfNoDb(ctx);
    const rules = await H.api.get("/api/v1/formats/rules");
    expect(rules.status).toBe(200);
    const gen = await H.api.post("/api/v1/formats/generate").set(auth(manager)).send({ input: { players: 8, timeMinutes: 60, groundType: "indoor", skillLevel: "social" } });
    expect(gen.status, JSON.stringify(gen.body)).toBe(200);
    expect(gen.body.data.ballsPerOver).toBeGreaterThan(0);
    expect(gen.body.data.aiGenerated).toBeFalsy();
    expect(gen.body.data.aiAvailable).toBe(false);
    const invalid = await H.api.post("/api/v1/formats/validate").send({ ruleIds: ["five_ball_overs", "eight_ball_overs", "std_overs"], playersPerSide: 8, oversPerInnings: 8 });
    expect(invalid.status).toBe(200);
    expect(invalid.body.data.validation.ok).toBe(false);
    const save = await H.api.post("/api/v1/formats").set(auth(manager)).send({ name: "Indoor Eights", description: "Eight-a-side indoor blast", playersPerSide: gen.body.data.playersPerSide, oversPerInnings: gen.body.data.oversPerInnings, ballsPerOver: gen.body.data.ballsPerOver, maxOversPerBowler: gen.body.data.maxOversPerBowler, ruleIds: gen.body.data.ruleIds, modifiers: gen.body.data.modifiers, isPublic: true });
    expect(save.status, JSON.stringify(save.body)).toBe(201);
    const list = await H.api.get("/api/v1/formats?sort=recent");
    expect(list.body.data.map((f: { id: string }) => f.id)).toContain(save.body.data.id);
    // Ownership checks must accept the creator (regression: snake_case column vs camelCased row).
    const rate = await H.api.post(`/api/v1/formats/${save.body.data.id}/rate`).set(auth(player)).send({ rating: 4, comment: "Fun" });
    expect(rate.status, JSON.stringify(rate.body)).toBe(200);
    const notOwner = await H.api.delete(`/api/v1/formats/${save.body.data.id}`).set(auth(player));
    expect(notOwner.status).toBe(403);
    const removed = await H.api.delete(`/api/v1/formats/${save.body.data.id}`).set(auth(manager));
    expect(removed.status, JSON.stringify(removed.body)).toBe(204);
  });

  it("lets authors manage Smart Play posts and the public feed paginates without a session", async (ctx) => {
    const H = skipIfNoDb(ctx);
    const created = await H.api.post("/api/v1/discovery/posts").set(auth(player)).send({ type: "find_game", title: "Sunday pickup", country: "Canada", city: "Edmonton", date: "2030-01-05", startTime: "10:00", format: "t20", playersNeeded: 4, positionsNeeded: ["bowler"] });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const respond = await H.api.post(`/api/v1/discovery/posts/${created.body.data.id}/respond`).set(auth(manager)).send({ message: "I can bowl" });
    expect(respond.status, JSON.stringify(respond.body)).toBe(201);
    const decision = await H.api.post(`/api/v1/discovery/posts/${created.body.data.id}/responses/${manager.id}/decision`).set(auth(player)).send({ status: "accepted" });
    expect(decision.status, JSON.stringify(decision.body)).toBe(200);
    const closed = await H.api.patch(`/api/v1/discovery/posts/${created.body.data.id}`).set(auth(player)).send({ status: "closed" });
    expect(closed.status, JSON.stringify(closed.body)).toBe(200);
    expect(closed.body.data.status).toBe("closed");
    const feed = await H.api.get("/api/v1/feed?pageSize=5");
    expect(feed.status, JSON.stringify(feed.body)).toBe(200);
    expect(feed.body.meta.pagination.pageSize).toBe(5);
  });

  it("lets professionals create their marketplace profiles and keeps them self-described", async (ctx) => {
    const H = skipIfNoDb(ctx);
    const official = await registerUser(H, { email: `ump.${randomUUID().slice(0, 6)}@test.local`, fullName: "Uma Umpire", roles: ["umpire_scorer"] });
    const before = await H.api.get("/api/v1/officials/me/profile").set(auth(official));
    expect(before.status, JSON.stringify(before.body)).toBe(200);
    expect(before.body.data.profile).toBeNull();
    const saved = await H.api.put("/api/v1/officials/me/profile").set(auth(official)).send({ roles: ["umpire", "scorer"], certificationLevel: "Level 1", experienceYears: 3, ratePerMatch: { amountMinor: 5000, currency: "CAD" }, availability: "weekends", acceptingAssignments: true });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body.data.isVerified).toBe(false);
    const after = await H.api.get("/api/v1/officials/me/profile").set(auth(official));
    expect(after.body.data.profile.ratePerMatchMinor).toBe(5000);
    // A player without the role is refused; a sponsor can manage a sponsor profile.
    const refused = await H.api.put("/api/v1/analysts/me/profile").set(auth(player)).send({ headline: "Not an analyst", bio: "", specializations: ["batting"], experienceYears: 1, basePrice: { amountMinor: 100, currency: "CAD" } });
    expect(refused.status).toBe(403);
    const sponsor = await H.api.put("/api/v1/sponsors/me/profile").set(auth(outsider)).send({ businessName: "Outsider Sports", industry: "Retail", country: "Canada", preferredCategories: ["team"] });
    expect(sponsor.status, JSON.stringify(sponsor.body)).toBe(200);
    const mine = await H.api.get("/api/v1/sponsors/me/profile").set(auth(outsider));
    expect(mine.body.data.businessName).toBe("Outsider Sports");
  });

  it("keeps payments in test mode and never exposes wagering", async (ctx) => {
    const H = skipIfNoDb(ctx);
    const config = await H.api.get("/api/v1/payments/config");
    expect(config.status).toBe(200);
    expect(config.body.data.mode).toBe("test");
    expect(config.body.data.cashWagering).toBe(false);
    expect(config.body.data.liveChargesEnabled).toBe(false);
    const webhook = await H.api.post("/api/v1/payments/webhooks/stripe").send({});
    expect(webhook.status).toBe(503);
  });

  it("serves the role-aware dashboard and notifications for a signed-in user", async (ctx) => {
    const H = skipIfNoDb(ctx);
    const dash = await H.api.get("/api/v1/dashboard").set(auth(manager));
    expect(dash.status, JSON.stringify(dash.body)).toBe(200);
    expect(dash.body.data.user.id).toBe(manager.id);
    expect(Array.isArray(dash.body.data.teams)).toBe(true);
    expect(dash.body.data.teams.map((t: { id: string }) => t.id)).toEqual(expect.arrayContaining([teamA, teamB]));
    const notifications = await H.api.get("/api/v1/notifications").set(auth(player));
    expect(notifications.status, JSON.stringify(notifications.body)).toBe(200);
    expect(notifications.body.data.length).toBeGreaterThan(0);
    const prefs = await H.api.get("/api/v1/notifications/preferences").set(auth(player));
    expect(prefs.status, JSON.stringify(prefs.body)).toBe(200);
  });

  it("streams live updates over SSE when an event is appended", async (ctx) => {
    const H = skipIfNoDb(ctx);
    const received: unknown[] = [];
    const unsubscribe = H.ctx.realtime.subscribe(`match:${matchId}`, (m) => received.push(m));
    H.ctx.realtime.publish(`match:${matchId}`, "test", { ok: true });
    unsubscribe();
    expect(received).toHaveLength(1);
  });
});
