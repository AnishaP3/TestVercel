import { describe, expect, it } from "vitest";
import {
  FORMAT_RULES,
  PRESET_FORMATS,
  balanceTeams,
  buildFormatFromRules,
  computeStandings,
  deriveMatchState,
  generateFixturePlan,
  generateFormat,
  knockoutBracket,
  rankCandidates,
  roundRobinPairs,
  scheduleFixtures,
  validateRuleSet,
  type StandingsMatchResult,
} from "../src";
import { A, B, Script, TEAM_A, TEAM_B } from "./helpers";

describe("SMART FORMATS", () => {
  it("every library rule is self-consistent", () => {
    const ids = new Set(FORMAT_RULES.map((r) => r.id));
    expect(ids.size).toBe(FORMAT_RULES.length);
    for (const r of FORMAT_RULES) {
      for (const inc of r.incompatibleWith) expect(ids.has(inc)).toBe(true);
      for (const req of r.requires) expect(ids.has(req)).toBe(true);
    }
  });

  it("reproduces POWER SIX CRICKET and FIELDING CHALLENGE CRICKET from the approved library", () => {
    const power = buildFormatFromRules({ ...PRESET_FORMATS.powerSix, ruleIds: [...PRESET_FORMATS.powerSix.ruleIds] });
    expect(power.validation.ok).toBe(true);
    expect(power.oversPerInnings).toBe(6);
    expect(power.modifiers.powerOvers).toEqual([6]);
    expect(power.modifiers.powerOverRunMultiplier).toBe(2);
    expect(power.modifiers.impactPlayers).toBe(1);
    expect(power.maxOversPerBowler).toBe(2);

    const fielding = buildFormatFromRules({ ...PRESET_FORMATS.fieldingChallenge, ruleIds: [...PRESET_FORMATS.fieldingChallenge.ruleIds] });
    expect(fielding.validation.ok).toBe(true);
    expect(fielding.oversPerInnings).toBe(8);
    expect(fielding.modifiers.fieldingPointsCountTowardsResult).toBe(true);
    expect(fielding.modifiers.fieldingPointsRuleSetId).toBe("fielding-challenge");
  });

  it("validates compatibility and capacity constraints", () => {
    expect(validateRuleSet(["power_over", "double_power_over"], { playersPerSide: 8, oversPerInnings: 10 }).ok).toBe(false);
    expect(validateRuleSet(["catch_bonus"], { playersPerSide: 8, oversPerInnings: 10 }).errors[0]).toMatch(/requires/);
    // 6 players, 1 over each → only 5 overs can be bowled, so 8 overs is invalid
    expect(validateRuleSet(["max_one_over"], { playersPerSide: 6, oversPerInnings: 8 }).ok).toBe(false);
    expect(validateRuleSet(["std_overs", "max_two_overs"], { playersPerSide: 8, oversPerInnings: 6 }).ok).toBe(true);
    expect(validateRuleSet(["nope"], { playersPerSide: 8, oversPerInnings: 6 }).errors[0]).toMatch(/Unknown rule/);
  });

  it("generates valid, playable formats deterministically for a seed across many inputs", () => {
    const skills = ["beginner", "social", "club", "competitive", "elite"] as const;
    const grounds = ["turf", "artificial", "concrete", "indoor", "hard_tennis_ball"] as const;
    const variations = ["classic", "light", "wild"] as const;
    let count = 0;
    for (const skillLevel of skills)
      for (const groundType of grounds)
        for (const variation of variations)
          for (let seed = 1; seed <= 4; seed++) {
            const input = { players: 10 + (seed % 3) * 4, timeMinutes: 60 + seed * 30, groundType, skillLevel, overs: null, intensity: "balanced" as const, variation, seed };
            const f = generateFormat(input);
            const v = validateRuleSet(f.ruleIds, { playersPerSide: f.playersPerSide, oversPerInnings: f.oversPerInnings });
            expect(v.ok, `${JSON.stringify(input)} → ${v.errors.join("; ")}`).toBe(true);
            expect(f.oversPerInnings).toBeGreaterThanOrEqual(2);
            expect(f.name.length).toBeGreaterThan(3);
            const again = generateFormat(input);
            expect(again.ruleIds).toEqual(f.ruleIds);
            expect(again.name).toBe(f.name);
            count++;
          }
    expect(count).toBe(300);
  });

  it("derives overs from available time when not supplied and regenerates with a new seed", () => {
    const f = generateFormat({ players: 12, timeMinutes: 90, groundType: "turf", skillLevel: "club", overs: null, intensity: "balanced", variation: "light", seed: 7 });
    expect(f.oversPerInnings).toBe(9);
    expect(f.estimatedMinutes).toBeLessThanOrEqual(95);
    const g = generateFormat({ ...f.input, seed: 8 });
    expect(g.seed).toBe(8);
  });

  it("generated modifiers run through the scoring engine", () => {
    const power = buildFormatFromRules({ ...PRESET_FORMATS.powerSix, ruleIds: [...PRESET_FORMATS.powerSix.ruleIds], powerOverChoices: [1] });
    const s = new Script().toss().startInnings(1, TEAM_A, TEAM_B).openers(A(1), A(2), B(1)).four();
    const st = deriveMatchState({ matchId: "33333333-3333-4333-8333-333333333333", format: "custom", teamAId: TEAM_A, teamBId: TEAM_B, oversPerInnings: 6, ballsPerOver: power.ballsPerOver, playersPerSide: power.playersPerSide, inningsPerSide: 1, maxOversPerBowler: power.maxOversPerBowler, freeHitOnNoBall: true, noBallRuns: 1, wideRuns: 1, superOverOnTie: false, superOverBalls: 6, modifiers: power.modifiers }, s.events);
    expect(st.innings[0]!.runs).toBe(8);
  });
});

describe("fixtures", () => {
  it("round robin: every pair meets once (twice with two legs), odd counts get byes", () => {
    const teams = ["t1", "t2", "t3", "t4", "t5"];
    const pairs = roundRobinPairs(teams);
    expect(pairs).toHaveLength(10);
    const seen = new Set(pairs.map((p) => [p.a, p.b].sort().join("-")));
    expect(seen.size).toBe(10);
    expect(Math.max(...pairs.map((p) => p.round))).toBe(5);
    expect(roundRobinPairs(teams, 2)).toHaveLength(20);
  });

  it("knockout brackets seed 1 v N with byes", () => {
    const fx = knockoutBracket(["s1", "s2", "s3", "s4", "s5", "s6"].map((t) => ({ kind: "team" as const, teamId: t })));
    const r1 = fx.filter((f) => f.round === 1);
    expect(r1).toHaveLength(2); // s1 and s2 get byes
    expect(fx.find((f) => f.stage === "final")).toBeDefined();
    expect(fx.filter((f) => f.stage === "semi_final")).toHaveLength(2);
  });

  it("builds group stage + playoffs and league + IPL-style playoffs", () => {
    const plan = generateFixturePlan({ type: "group_stage", teamIds: ["a", "b", "c", "d", "e", "f", "g", "h"], groupCount: 2, advancingPerGroup: 2, seed: 3 });
    expect(plan.groups).toHaveLength(2);
    expect(plan.fixtures.filter((f) => f.stage === "group")).toHaveLength(12);
    expect(plan.fixtures.filter((f) => f.stage === "semi_final")).toHaveLength(2);
    expect(plan.fixtures.filter((f) => f.stage === "final")).toHaveLength(1);

    const league = generateFixturePlan({ type: "league_playoffs", teamIds: ["a", "b", "c", "d", "e", "f"], advancingPerGroup: 4 });
    expect(league.fixtures.filter((f) => f.stage === "league")).toHaveLength(15);
    expect(league.fixtures.map((f) => f.stage)).toEqual(expect.arrayContaining(["qualifier_1", "eliminator", "qualifier_2", "final"]));

    const de = generateFixturePlan({ type: "double_elimination", teamIds: ["a", "b", "c", "d"] });
    expect(de.fixtures.find((f) => f.stage === "grand_final")).toBeDefined();
    expect(de.fixtures.filter((f) => f.stage === "losers_bracket")).toHaveLength(2);
  });

  it("schedules fixtures across days and venues", () => {
    const plan = generateFixturePlan({ type: "round_robin", teamIds: ["a", "b", "c", "d"] });
    const scheduled = scheduleFixtures(plan.fixtures, { startAt: new Date("2026-06-01T09:00:00Z"), intervalHours: 4, matchesPerDay: 2, venueIds: ["v1", "v2"] });
    expect(scheduled[0]!.scheduledAt).toBe("2026-06-01T09:00:00.000Z");
    expect(scheduled[1]!.scheduledAt).toBe("2026-06-01T13:00:00.000Z");
    expect(scheduled[2]!.scheduledAt).toBe("2026-06-02T09:00:00.000Z");
    expect(scheduled.map((s) => s.venueId)).toEqual(["v1", "v2", "v1", "v2", "v1", "v2"]);
  });
});

describe("standings", () => {
  const teams = [
    { teamId: "a", teamName: "Alpha", groupKey: null },
    { teamId: "b", teamName: "Bravo", groupKey: null },
    { teamId: "c", teamName: "Charlie", groupKey: null },
  ];
  const results: StandingsMatchResult[] = [
    { matchId: "m1", groupKey: null, teamAId: "a", teamBId: "b", resultType: "win", winnerTeamId: "a", completedAt: "2026-06-01", nrr: { a: { runsFor: 180, ballsFaced: 120, runsAgainst: 150, ballsBowled: 120 }, b: { runsFor: 150, ballsFaced: 120, runsAgainst: 180, ballsBowled: 120 } } },
    { matchId: "m2", groupKey: null, teamAId: "b", teamBId: "c", resultType: "win", winnerTeamId: "c", completedAt: "2026-06-02", nrr: { b: { runsFor: 100, ballsFaced: 120, runsAgainst: 101, ballsBowled: 60 }, c: { runsFor: 101, ballsFaced: 60, runsAgainst: 100, ballsBowled: 120 } } },
    { matchId: "m3", groupKey: null, teamAId: "a", teamBId: "c", resultType: "no_result", winnerTeamId: null, completedAt: "2026-06-03", nrr: null },
  ];

  it("awards points, computes NRR and ranks with tie-breakers", () => {
    const rows = computeStandings(teams, results);
    const byId = Object.fromEntries(rows.map((r) => [r.teamId, r]));
    expect(byId.a!.points).toBe(3);
    expect(byId.c!.points).toBe(3);
    expect(byId.b!.points).toBe(0);
    expect(byId.a!.nrr).toBe(1.5);
    expect(byId.c!.nrr).toBe(5.1);
    expect(byId.c!.rank).toBe(1); // higher NRR
    expect(byId.a!.rank).toBe(2);
    expect(byId.b!.rank).toBe(3);
    expect(byId.b!.form).toEqual(["L", "L"]);
    expect(byId.a!.form).toEqual(["W", "N"]);
  });

  it("head-to-head tie-breaker", () => {
    const h2h: StandingsMatchResult[] = [
      { matchId: "x", groupKey: null, teamAId: "a", teamBId: "b", resultType: "win", winnerTeamId: "b", completedAt: "2026-06-01", nrr: { a: { runsFor: 100, ballsFaced: 120, runsAgainst: 101, ballsBowled: 120 }, b: { runsFor: 101, ballsFaced: 120, runsAgainst: 100, ballsBowled: 120 } } },
      { matchId: "y", groupKey: null, teamAId: "a", teamBId: "c", resultType: "win", winnerTeamId: "a", completedAt: "2026-06-02", nrr: { a: { runsFor: 101, ballsFaced: 120, runsAgainst: 100, ballsBowled: 120 }, c: { runsFor: 100, ballsFaced: 120, runsAgainst: 101, ballsBowled: 120 } } },
      { matchId: "z", groupKey: null, teamAId: "b", teamBId: "c", resultType: "win", winnerTeamId: "c", completedAt: "2026-06-03", nrr: { b: { runsFor: 100, ballsFaced: 120, runsAgainst: 101, ballsBowled: 120 }, c: { runsFor: 101, ballsFaced: 120, runsAgainst: 100, ballsBowled: 120 } } },
    ];
    const rows = computeStandings(teams, h2h, { pointsForWin: 2, pointsForTie: 1, pointsForNoResult: 1, pointsForLoss: 0, bonusPointEnabled: false, bonusPointRunRateRatio: 1.25, tieBreakers: ["head_to_head", "nrr"], fieldingPointsAffectAwards: false });
    // All on 2 points with NRR 0 → head-to-head is circular; falls to name order
    expect(rows.map((r) => r.points)).toEqual([2, 2, 2]);
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3]);
  });
});

describe("SMART PLAY matchmaking", () => {
  it("ranks candidates with explainable reasons", () => {
    const ranked = rankCandidates(
      { skillLevel: "club", rolesNeeded: ["bowler"], availability: "weekends", latitude: 53.54, longitude: -113.49, city: "Edmonton", maxDistanceKm: 50 },
      [
        { id: "p1", name: "Near bowler", skillLevel: "club", role: "bowler", availability: "weekends", latitude: 53.55, longitude: -113.5, city: "Edmonton", reliability: 0.9, rating: 1200, sharedMatches: 2 },
        { id: "p2", name: "Far elite batter", skillLevel: "elite", role: "batter", availability: "weekdays", latitude: 51.04, longitude: -114.07, city: "Calgary", reliability: 1, rating: 1500, sharedMatches: 0 },
      ],
    );
    expect(ranked[0]!.id).toBe("p1");
    expect(ranked[0]!.reasons).toContain("Fills needed role: bowler");
    expect(ranked[0]!.distanceKm).toBeLessThan(2);
    expect(ranked[1]!.reasons).toContain("Beyond 50 km");
  });

  it("balances teams by rating with wicketkeepers spread and locks honoured", () => {
    const roleFor = (i: number): "wicketkeeper" | "bowler" | "batter" | "all_rounder" => (i < 2 ? "wicketkeeper" : i < 6 ? "bowler" : i < 10 ? "batter" : "all_rounder");
    const players = Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, rating: 1000 + i * 50, role: roleFor(i) }));
    const res = balanceTeams(players, 2, [{ playerId: "p11", team: 0 }]);
    expect(res.teams[0]!.playerIds).toHaveLength(6);
    expect(res.teams[1]!.playerIds).toHaveLength(6);
    expect(res.teams[0]!.playerIds).toContain("p11");
    expect(res.teams[0]!.roles.wicketkeeper).toBe(1);
    expect(res.teams[1]!.roles.wicketkeeper).toBe(1);
    expect(res.ratingSpread).toBeLessThanOrEqual(150);
  });
});
