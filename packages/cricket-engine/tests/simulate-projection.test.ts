import { describe, expect, it } from "vitest";
import { projectMatch, simulateMatch, validateEvent, deriveMatchState } from "../src";
import { A, B, TEAM_A, TEAM_B, t20Config, teamName } from "./helpers";

const XI_A = Array.from({ length: 11 }, (_, i) => A(i + 1));
const XI_B = Array.from({ length: 11 }, (_, i) => B(i + 1));

describe("simulateMatch (demonstration data generator)", () => {
  it("produces a complete, legal T20 with a result, deterministically per seed", () => {
    const cfg = t20Config({ oversPerInnings: 20, maxOversPerBowler: 4 });
    const a = simulateMatch({ config: cfg, teamA: { id: TEAM_A, playerIds: XI_A }, teamB: { id: TEAM_B, playerIds: XI_B }, seed: 42 });
    const b = simulateMatch({ config: cfg, teamA: { id: TEAM_A, playerIds: XI_A }, teamB: { id: TEAM_B, playerIds: XI_B }, seed: 42 });
    expect(a.state.status).toBe("completed");
    expect(a.state.result).not.toBeNull();
    expect(a.events.map((e) => e.payload)).toEqual(b.events.map((e) => e.payload));
    expect(a.state.warnings).toEqual([]);
    for (const inn of a.state.innings) {
      expect(inn.legalBalls).toBeLessThanOrEqual(120);
      expect(inn.wickets).toBeLessThanOrEqual(10);
      for (const bw of Object.values(inn.bowlers)) expect(Math.floor(bw.balls / 6)).toBeLessThanOrEqual(4);
    }
    // Replaying the log through the reducer yields the same scoreboard.
    const replay = deriveMatchState(cfg, a.events);
    expect(replay.innings.map((i) => [i.runs, i.wickets, i.legalBalls])).toEqual(a.state.innings.map((i) => [i.runs, i.wickets, i.legalBalls]));
  });

  it("different seeds give different matches and all remain valid", () => {
    const cfg = t20Config({ oversPerInnings: 10, maxOversPerBowler: 2 });
    const results = new Set<string>();
    for (let seed = 1; seed <= 8; seed++) {
      const sim = simulateMatch({ config: cfg, teamA: { id: TEAM_A, playerIds: XI_A }, teamB: { id: TEAM_B, playerIds: XI_B }, seed });
      expect(sim.state.status).toBe("completed");
      results.add(sim.state.innings.map((i) => `${i.runs}/${i.wickets}`).join("|"));
    }
    expect(results.size).toBeGreaterThan(4);
  });

  it("can stop mid-match to leave a live state", () => {
    const cfg = t20Config({ oversPerInnings: 20, maxOversPerBowler: 4 });
    const sim = simulateMatch({
      config: cfg,
      teamA: { id: TEAM_A, playerIds: XI_A },
      teamB: { id: TEAM_B, playerIds: XI_B },
      seed: 7,
      stopWhen: (s) => s.innings.length === 2 && (s.innings[1]?.legalBalls ?? 0) >= 42,
    });
    expect(sim.state.status).toBe("live");
    expect(sim.state.innings[1]!.legalBalls).toBe(42);
    expect(sim.state.innings[1]!.target).toBe(sim.state.innings[0]!.runs + 1);
    // The next legal delivery validates against the live state
    const inn = sim.state.innings[1]!;
    const v = validateEvent(sim.state, { type: "delivery", inningsNumber: 2, strikerId: inn.strikerId!, nonStrikerId: inn.nonStrikerId!, bowlerId: inn.currentBowlerId!, batRuns: 1, extraType: "none", extraRuns: 0, isFour: false, isSix: false });
    expect(v.ok).toBe(true);
  });
});

describe("projectMatch", () => {
  it("derives scorecard, scoreboard, performances, awards and summary from the log", () => {
    const cfg = t20Config({ oversPerInnings: 8, maxOversPerBowler: 2 });
    const sim = simulateMatch({ config: cfg, teamA: { id: TEAM_A, playerIds: XI_A }, teamB: { id: TEAM_B, playerIds: XI_B }, seed: 99 });
    const roster = [
      { teamId: TEAM_A, playerIds: XI_A },
      { teamId: TEAM_B, playerIds: XI_B },
    ];
    const p = projectMatch(cfg, sim.events, { teamName, roster });
    expect(p.state.status).toBe("completed");
    expect(p.scoreboard.innings).toHaveLength(2);
    expect(p.scoreboard.resultText).toBeTruthy();
    expect(p.scoreboard.innings[0]!.runs).toBe(p.state.innings[0]!.runs);
    expect(p.performances).toHaveLength(22);
    const totalRuns = p.performances.reduce((s, x) => s + x.runs, 0);
    const batRunsInLog = p.state.innings.reduce((s, inn) => s + Object.values(inn.batters).reduce((t, b) => t + b.runs, 0), 0);
    expect(totalRuns).toBe(batRunsInLog);
    expect(p.performances.filter((x) => x.isPlayerOfTheMatch)).toHaveLength(1);
    expect(p.awards.smartImpactPlayer).toBeTruthy();
    expect(p.summary.headline).toMatch(/won by|tied|Tie/i);
    expect(p.scorecard.innings[0]!.batting.length).toBeGreaterThan(1);
  });
});
