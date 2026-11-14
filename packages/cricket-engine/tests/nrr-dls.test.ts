import { describe, expect, it } from "vitest";
import {
  buildDlsPanel,
  computeNrr,
  deriveMatchState,
  dlsScenario,
  inningsBallsForNrr,
  matchNrrContributions,
  projectedNrr,
  providerFromJson,
  requiredChaseBalls,
  requiredRestriction,
  requiredVictoryMargin,
  standardEditionTarget,
  type ResourceTableProvider,
} from "../src";
import { A, B, TEAM_A, TEAM_B, startT20, t20Config } from "./helpers";

describe("NRR", () => {
  it("computes NRR from balls, not decimal overs", () => {
    // 150 in 20 overs (120 balls) vs 120 in 19.3 overs (117 balls)
    const nrr = computeNrr({ runsFor: 150, ballsFaced: 120, runsAgainst: 120, ballsBowled: 117 });
    expect(nrr).toBe(7.5 - 120 / 19.5 === 7.5 - 6.153846153846154 ? 1.346 : nrr);
    expect(nrr).toBe(1.346);
    expect(computeNrr({ runsFor: 0, ballsFaced: 0, runsAgainst: 0, ballsBowled: 0 })).toBeNull();
  });

  it("counts the full quota when a side is all out", () => {
    expect(inningsBallsForNrr({ legalBalls: 90, endReason: "all_out", oversLimitBalls: 120, scheduledBalls: 120, wickets: 10 })).toBe(120);
    expect(inningsBallsForNrr({ legalBalls: 90, endReason: "overs_completed", oversLimitBalls: 90, scheduledBalls: 120, wickets: 5 })).toBe(90);
    expect(inningsBallsForNrr({ legalBalls: 70, endReason: "all_out", oversLimitBalls: 90, scheduledBalls: 120, wickets: 10 })).toBe(90); // revised quota
    expect(inningsBallsForNrr({ legalBalls: 70, endReason: "all_out", oversLimitBalls: 90, scheduledBalls: 120, wickets: 10 }, { ballsPerOver: 6, allOutCountsFullQuota: false, excludeNoResult: true, useRevisedQuotaWhenReduced: true })).toBe(70);
  });

  it("derives per-team contributions from a completed match and excludes no-results", () => {
    const cfg = t20Config({ oversPerInnings: 1 });
    const s = startT20().runs(2).dot().dot().dot().dot().dot();
    s.startInnings(2, TEAM_B, TEAM_A).openers(B(1), B(2), A(6));
    s.four();
    const st = deriveMatchState(cfg, s.events);
    const c = matchNrrContributions(st);
    expect(c).toHaveLength(2);
    const a = c.find((x) => x.teamId === TEAM_A)!;
    expect(a).toMatchObject({ runsFor: 2, ballsFaced: 6, runsAgainst: 4, ballsBowled: 1 });
    const abandoned = startT20().runs(1);
    abandoned.push({ type: "abandon", reason: "rain", resultType: "no_result" });
    expect(matchNrrContributions(deriveMatchState(cfg, abandoned.events))).toEqual([]);
  });

  it("uses the revised target for DLS-affected chases", () => {
    const cfg = t20Config({ oversPerInnings: 20 });
    const s = startT20();
    for (let i = 0; i < 6; i++) s.six();
    s.push({ type: "innings_end", inningsNumber: 1, reason: "manual" });
    s.startInnings(2, TEAM_B, TEAM_A).openers(B(1), B(2), A(6));
    s.push({ type: "interruption", inningsNumber: 2, reason: "rain" });
    s.push({ type: "resume", inningsNumber: 2, revisedOversBalls: 30 });
    s.push({ type: "target_set", inningsNumber: 2, target: 21, method: "manual_official", revisedOversBalls: 30 });
    for (let i = 0; i < 4; i++) s.six(); // 24 ≥ 21 → chase complete
    const st = deriveMatchState(cfg, s.events);
    expect(st.status).toBe("completed");
    const a = matchNrrContributions(st).find((c) => c.teamId === TEAM_A)!;
    expect(a.runsFor).toBe(20); // target − 1
    expect(a.ballsFaced).toBe(30);
  });

  it("projects NRR and solves qualification scenarios", () => {
    const current = { runsFor: 600, ballsFaced: 480, runsAgainst: 560, ballsBowled: 480 };
    expect(computeNrr(current)).toBe(0.5);
    // (780 / 100 overs) − (710 / 100 overs) = 7.8 − 7.1
    expect(projectedNrr({ current, scenario: { runsFor: 180, ballsFaced: 120, runsAgainst: 150, ballsBowled: 120 } })).toBe(0.7);

    const restrict = requiredRestriction(current, 180, 120, 120, 0.8);
    expect(restrict.achievable).toBe(true);
    // Verify: with opponent at maxOpponentRuns NRR ≥ 0.8 and one more run would drop below
    const ok = projectedNrr({ current, scenario: { runsFor: 180, ballsFaced: 120, runsAgainst: restrict.maxOpponentRuns!, ballsBowled: 120 } })!;
    const notOk = projectedNrr({ current, scenario: { runsFor: 180, ballsFaced: 120, runsAgainst: restrict.maxOpponentRuns! + 1, ballsBowled: 120 } })!;
    expect(ok).toBeGreaterThanOrEqual(0.8);
    expect(notOk).toBeLessThan(0.8);

    const chase = requiredChaseBalls(current, 150, 120, 151, 120, 0.9);
    expect(chase.achievable).toBe(true);
    const nrrAtLimit = projectedNrr({ current, scenario: { runsFor: 151, ballsFaced: chase.maxBalls!, runsAgainst: 150, ballsBowled: 120 } })!;
    const nrrOneLater = projectedNrr({ current, scenario: { runsFor: 151, ballsFaced: chase.maxBalls! + 1, runsAgainst: 150, ballsBowled: 120 } })!;
    expect(nrrAtLimit).toBeGreaterThanOrEqual(0.9);
    expect(nrrOneLater).toBeLessThan(0.9);

    const impossible = requiredChaseBalls(current, 300, 120, 301, 120, 5);
    expect(impossible.achievable).toBe(false);

    const margin = requiredVictoryMargin(current, 120, 160, 0.75);
    expect(margin.minMargin).not.toBeNull();
  });
});

/**
 * SYNTHETIC resource table used only to test the arithmetic of the DLS framework.
 * It is NOT an official DLS table and is never shipped to the application.
 */
function syntheticProvider(validated = false): ResourceTableProvider {
  const table: Record<string, number[]> = {};
  for (let overs = 1; overs <= 50; overs++) {
    const row: number[] = [];
    for (let w = 0; w < 10; w++) {
      // Monotone in overs and wickets; 100 at 50 overs & 0 wickets.
      const base = (overs / 50) * 100;
      row.push(Math.round(base * (1 - w / 10) * 10) / 10);
    }
    table[String(overs)] = row;
  }
  return providerFromJson({ name: "Synthetic test table", edition: "test", validated, maxOvers: 50, g50: 245, table });
}

describe("DLS workflow", () => {
  it("is unavailable without a configured provider and offers manual entry", () => {
    const cfg = t20Config({ oversPerInnings: 20 });
    const st = deriveMatchState(cfg, startT20().runs(1).events);
    const panel = buildDlsPanel(st);
    expect(panel.available).toBe(false);
    expect(panel.label).toBe("UNAVAILABLE");
    expect(panel.reason).toMatch(/manual official entry/i);
    expect(panel.adoptedTarget).toBeNull();
  });

  it("standard edition arithmetic", () => {
    expect(standardEditionTarget(250, 100, 50, 245)).toBe(126);
    expect(standardEditionTarget(250, 80, 100, 245)).toBe(250 + 49 + 1);
    expect(standardEditionTarget(100, 0, 50, 245)).toBe(101);
  });

  it("labels results PROVISIONAL for an unvalidated table and OFFICIAL for a validated one", () => {
    // 5-over match: team 1 makes 36/0 from its full 5 overs; team 2 is reduced from 5 to 3 overs after 1 over (4/0).
    const cfg = t20Config({ oversPerInnings: 5, format: "custom" });
    const s = startT20();
    for (let i = 0; i < 6; i++) s.six();
    s.endOver(B(2)).dotOver(B(1)).dotOver(B(2)).dotOver(B(1)).dotOver(B(2));
    s.startInnings(2, TEAM_B, TEAM_A).openers(B(1), B(2), A(6));
    s.four().dot().dot().dot().dot().dot();
    s.push({ type: "interruption", inningsNumber: 2, reason: "rain" });
    s.push({ type: "resume", inningsNumber: 2, revisedOversBalls: 18 });
    const st = deriveMatchState(cfg, s.events);
    expect(st.innings[0]!.status).toBe("completed");
    expect(st.innings[0]!.runs).toBe(36);
    const provisional = buildDlsPanel(st, { provider: syntheticProvider(false) });
    expect(provisional.available).toBe(true);
    expect(provisional.label).toBe("PROVISIONAL");
    // Synthetic table: R1 = 10%, R2 = 10% − (8% − 4%) = 6% → T = floor(36 × 6 / 10) + 1 = 22
    expect(provisional.team1Resources).toBe(10);
    expect(provisional.team2Resources).toBe(6);
    expect(provisional.revisedTarget).toBe(22);
    expect(provisional.runsRequired).toBe(18);
    expect(provisional.ballsRemaining).toBe(12);
    expect(provisional.inputs.interruptions).toHaveLength(1);
    expect(provisional.history.length).toBeGreaterThan(0);
    const official = buildDlsPanel(st, { provider: syntheticProvider(true) });
    expect(official.label).toBe("OFFICIAL");
    expect(official.revisedTarget).toBe(provisional.revisedTarget);
  });

  it("scenario calculator is always flagged hypothetical", () => {
    const cfg = t20Config({ oversPerInnings: 20 });
    const s = startT20();
    for (let i = 0; i < 6; i++) s.six();
    s.push({ type: "innings_end", inningsNumber: 1, reason: "manual" });
    s.startInnings(2, TEAM_B, TEAM_A).openers(B(1), B(2), A(6));
    const st = deriveMatchState(cfg, s.events);
    const sc = dlsScenario(st, { provider: syntheticProvider(false), revisedOversBalls: 60 });
    expect(sc.hypothetical).toBe(true);
    expect(sc.label).toBe("PROVISIONAL");
    expect(sc.revisedTarget).toBeGreaterThan(0);
    expect(sc.reason).toMatch(/HYPOTHETICAL/);
    const none = dlsScenario(st, { provider: null, revisedOversBalls: 60 });
    expect(none.label).toBe("UNAVAILABLE");
  });

  it("rejects malformed resource tables", () => {
    expect(() => providerFromJson({ name: "bad", edition: "x", maxOvers: 50, table: { "50": [1, 2, 3] } })).toThrow();
  });
});
