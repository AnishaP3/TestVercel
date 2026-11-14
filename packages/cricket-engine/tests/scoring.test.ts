import { describe, expect, it } from "vitest";
import { buildMatchScorecard, deriveMatchState, formatOvers, parseOvers, validateEvent } from "../src";
import { A, B, Script, TEAM_A, TEAM_B, resolve, startT20, t20Config } from "./helpers";

describe("overs helpers", () => {
  it("formats and parses balls ↔ overs", () => {
    expect(formatOvers(0)).toBe("0");
    expect(formatOvers(6)).toBe("1");
    expect(formatOvers(106)).toBe("17.4");
    expect(parseOvers("17.4")).toBe(106);
    expect(parseOvers("20")).toBe(120);
    expect(() => parseOvers("3.6")).toThrow();
  });
});

describe("runs, extras and legal deliveries", () => {
  it("credits bat runs to striker, team and bowler", () => {
    const s = startT20().runs(1).runs(2).four().six().dot().runs(3);
    const st = deriveMatchState(t20Config(), s.events);
    const inn = st.innings[0]!;
    expect(inn.runs).toBe(16);
    expect(inn.legalBalls).toBe(6);
    expect(inn.overs).toHaveLength(1);
    expect(inn.bowlers[B(1)]!.runsConceded).toBe(16);
    expect(inn.bowlers[B(1)]!.balls).toBe(6);
    // Strike: 1 (swap) → A2 faces 2 → A2 faces 4 → A2 faces 6 → A2 dot → A2 3 (swap) → A1
    expect(inn.batters[A(1)]!.runs).toBe(1);
    expect(inn.batters[A(2)]!.runs).toBe(15);
    expect(inn.batters[A(2)]!.fours).toBe(1);
    expect(inn.batters[A(2)]!.sixes).toBe(1);
    expect(inn.batters[A(2)]!.balls).toBe(5);
  });

  it("wides and no-balls are not legal balls and are charged to the bowler", () => {
    const s = startT20().wide().wide(2).noBall().noBall(4).dot();
    const st = deriveMatchState(t20Config(), s.events);
    const inn = st.innings[0]!;
    expect(inn.legalBalls).toBe(1);
    expect(inn.extras.wides).toBe(4); // 1 + (1+2)
    expect(inn.extras.noBalls).toBe(2); // 1 + 1 (bat runs are not extras)
    expect(inn.runs).toBe(4 + 2 + 4);
    expect(inn.bowlers[B(1)]!.runsConceded).toBe(10);
    expect(inn.bowlers[B(1)]!.wides).toBe(2);
    expect(inn.bowlers[B(1)]!.noBalls).toBe(2);
    // striker faced the 2 no-balls + 1 dot, not the wides
    expect(inn.batters[A(1)]!.balls + inn.batters[A(2)]!.balls).toBe(3);
  });

  it("byes and leg byes are legal, count as balls faced and are not charged to the bowler", () => {
    const s = startT20().byes(2).legByes(1).dot();
    const st = deriveMatchState(t20Config(), s.events);
    const inn = st.innings[0]!;
    expect(inn.legalBalls).toBe(3);
    expect(inn.extras.byes).toBe(2);
    expect(inn.extras.legByes).toBe(1);
    expect(inn.runs).toBe(3);
    expect(inn.bowlers[B(1)]!.runsConceded).toBe(0);
  });

  it("penalty runs awarded to the bowling side are credited to their batting total", () => {
    const s = startT20().dot();
    s.push({ type: "penalty_runs", inningsNumber: 1, runs: 5, awardedTo: "bowling", reason: "Ball tampering" });
    for (let i = 0; i < 5; i++) s.dot();
    s.push({ type: "innings_end", inningsNumber: 1, reason: "manual" });
    s.startInnings(2, TEAM_B, TEAM_A).openers(B(1), B(2), A(5));
    const st = deriveMatchState(t20Config(), s.events);
    expect(st.innings[1]!.runs).toBe(5);
    expect(st.innings[1]!.extras.penalties).toBe(5);
    expect(st.innings[1]!.target).toBe(1); // 0 to chase + 1 − 5 credit → clamped to 1 → reached immediately
  });
});

describe("over progression and strike rotation", () => {
  it("swaps ends at the end of an over and marks maidens", () => {
    const s = startT20();
    for (let i = 0; i < 6; i++) s.dot();
    s.endOver(B(2)).runs(1);
    const st = deriveMatchState(t20Config(), s.events);
    const inn = st.innings[0]!;
    expect(inn.overs[0]!.isMaiden).toBe(true);
    expect(inn.bowlers[B(1)]!.maidens).toBe(1);
    // After over 1, A2 should be on strike and took a single → A1 on strike
    expect(inn.batters[A(2)]!.runs).toBe(1);
    expect(inn.strikerId).toBe(A(1));
    expect(inn.currentOver?.overNumber).toBe(1);
  });

  it("a wide in an otherwise scoreless over is not a maiden", () => {
    const s = startT20();
    s.wide();
    for (let i = 0; i < 6; i++) s.dot();
    const st = deriveMatchState(t20Config(), s.events);
    expect(st.innings[0]!.overs[0]!.isMaiden).toBe(false);
  });

  it("rejects the same bowler bowling consecutive overs", () => {
    const s = startT20().dotOver(B(1));
    const st = deriveMatchState(t20Config(), s.events.slice(0, -1));
    const v = validateEvent(st, { type: "bowler_change", inningsNumber: 1, bowlerId: B(1), midOver: false });
    expect(v.ok).toBe(false);
    expect(v.errors.map((e) => e.code)).toContain("CONSECUTIVE_OVERS");
  });

  it("enforces the bowler's over quota", () => {
    const s = startT20();
    for (let i = 0; i < 4; i++) s.dotOver(i % 2 === 0 ? B(2) : B(1)); // B1 bowls overs 1,3; B2 bowls 2,4
    s.dotOver(B(2)); // B1 over 5? no: current bowler after loop is B(1) (set at end of over 4)
    // Count overs per bowler and attempt one more for a bowler who has 4
    const st = deriveMatchState(t20Config(), s.events);
    const inn = st.innings[0]!;
    const full = Object.values(inn.bowlers).find((b) => b.balls >= 24);
    if (full) {
      const v = validateEvent(st, { type: "bowler_change", inningsNumber: 1, bowlerId: full.playerId, midOver: false });
      expect(v.errors.map((e) => e.code)).toContain("BOWLER_QUOTA");
    } else {
      // Bowl until someone reaches the quota
      const t = startT20();
      t.dotOver(B(2)).dotOver(B(1)).dotOver(B(2)).dotOver(B(1)).dotOver(B(2)).dotOver(B(1)).dotOver(B(2)).dotOver(B(1));
      const st2 = deriveMatchState(t20Config(), t.events.slice(0, -1));
      const v = validateEvent(st2, { type: "bowler_change", inningsNumber: 1, bowlerId: B(1), midOver: false });
      expect(v.errors.map((e) => e.code)).toContain("BOWLER_QUOTA");
    }
  });
});

describe("wickets and dismissal rules", () => {
  it("credits bowler for bowled/caught/lbw/stumped/hit wicket but not run out", () => {
    const s = startT20();
    s.out("bowled", { nextBatter: A(3) });
    s.out("caught", { fielderIds: [B(5)], nextBatter: A(4) });
    s.out("run_out", { fielderIds: [B(6)], isDirectHit: true, batRuns: 1, nextBatter: A(5) });
    const st = deriveMatchState(t20Config(), s.events);
    const inn = st.innings[0]!;
    expect(inn.wickets).toBe(3);
    expect(inn.bowlers[B(1)]!.wickets).toBe(2);
    expect(inn.fallOfWickets).toHaveLength(3);
    const catches = inn.fieldingEvents.filter((f) => f.kind === "catch");
    expect(catches).toHaveLength(1);
    expect(catches[0]!.fielderId).toBe(B(5));
    expect(inn.fieldingEvents.find((f) => f.kind === "direct_hit_run_out")?.fielderId).toBe(B(6));
    expect(inn.runs).toBe(1);
  });

  it("disallows bowled off a wide / no-ball and lbw on a free hit", () => {
    const st = deriveMatchState(t20Config(), startT20().noBall().events);
    expect(st.innings[0]!.freeHitPending).toBe(true);
    const lbwOnFreeHit = validateEvent(st, { type: "delivery", inningsNumber: 1, strikerId: A(1), nonStrikerId: A(2), bowlerId: B(1), batRuns: 0, extraType: "none", extraRuns: 0, isFour: false, isSix: false, wicket: { type: "lbw", batterOutId: A(1), fielderIds: [] } });
    expect(lbwOnFreeHit.errors.map((e) => e.code)).toContain("DISMISSAL_NOT_ALLOWED");
    const bowledOffWide = validateEvent(st, { type: "delivery", inningsNumber: 1, strikerId: A(1), nonStrikerId: A(2), bowlerId: B(1), batRuns: 0, extraType: "wide", extraRuns: 0, isFour: false, isSix: false, wicket: { type: "bowled", batterOutId: A(1), fielderIds: [] } });
    expect(bowledOffWide.ok).toBe(false);
    const runOutOnFreeHit = validateEvent(st, { type: "delivery", inningsNumber: 1, strikerId: A(1), nonStrikerId: A(2), bowlerId: B(1), batRuns: 1, extraType: "none", extraRuns: 0, isFour: false, isSix: false, wicket: { type: "run_out", batterOutId: A(2), fielderIds: [B(3)] } });
    expect(runOutOnFreeHit.ok).toBe(true);
  });

  it("free hit carries over when the free-hit ball is a wide and clears after a legal ball", () => {
    const st1 = deriveMatchState(t20Config(), startT20().noBall().wide().events);
    expect(st1.innings[0]!.freeHitPending).toBe(true);
    const st2 = deriveMatchState(t20Config(), startT20().noBall().wide().dot().events);
    expect(st2.innings[0]!.freeHitPending).toBe(false);
    expect(st2.innings[0]!.deliveries[2]!.isFreeHit).toBe(true);
  });

  it("records a hat-trick for three wickets in three consecutive bowler-credited balls", () => {
    const s = startT20();
    s.out("bowled", { nextBatter: A(3) });
    s.out("lbw", { nextBatter: A(4) });
    s.out("caught", { fielderIds: [B(2)], nextBatter: A(5) });
    const st = deriveMatchState(t20Config(), s.events);
    expect(st.innings[0]!.bowlers[B(1)]!.hatTricks).toBe(1);
  });

  it("batters crossing on a catch puts the non-striker on strike", () => {
    const s = startT20();
    s.out("caught", { fielderIds: [B(4)], batsmenCrossed: true });
    s.batterIn(A(3));
    const st = deriveMatchState(t20Config(), s.events);
    expect(st.innings[0]!.strikerId).toBe(A(2));
    expect(st.innings[0]!.nonStrikerId).toBe(A(3));
  });

  it("ends the innings when all out and computes the result", () => {
    const s = startT20();
    for (let i = 3; i <= 11; i++) s.out("bowled", { nextBatter: A(i) });
    s.out("bowled"); // 10th wicket
    const st = deriveMatchState(t20Config(), s.events);
    expect(st.innings[0]!.status).toBe("completed");
    expect(st.innings[0]!.endReason).toBe("all_out");
    expect(st.innings[0]!.wickets).toBe(10);
    expect(st.status).toBe("innings_break");
  });

  it("retired hurt batter can return and is not counted as a wicket", () => {
    const s = startT20().runs(1);
    s.push({ type: "retired", inningsNumber: 1, batterId: A(2), kind: "hurt" });
    s.striker = A(2) === s.striker ? "" : s.striker;
    s.batterIn(A(3));
    s.ball({ batRuns: 2 });
    const st = deriveMatchState(t20Config(), s.events);
    const inn = st.innings[0]!;
    expect(inn.wickets).toBe(0);
    expect(inn.batters[A(2)]!.status).toBe("retired_hurt");
    expect(inn.retiredAvailable).toContain(A(2));
    // return
    s.push({ type: "retired", inningsNumber: 1, batterId: A(3), kind: "hurt" });
    s.push({ type: "batter_in", inningsNumber: 1, batterId: A(2) });
    const st2 = deriveMatchState(t20Config(), s.events);
    expect(st2.innings[0]!.batters[A(2)]!.status).toBe("not_out");
    expect(st2.innings[0]!.retiredAvailable).not.toContain(A(2));
  });
});

describe("innings completion and chases", () => {
  it("completes the innings when overs are bowled and sets the chase target", () => {
    const cfg = t20Config({ oversPerInnings: 2 });
    const s = startT20();
    s.four().four().dot().dot().dot().dot().endOver(B(2));
    s.six().dot().dot().dot().dot().dot();
    s.startInnings(2, TEAM_B, TEAM_A).openers(B(1), B(2), A(6));
    const st = deriveMatchState(cfg, s.events);
    expect(st.innings[0]!.status).toBe("completed");
    expect(st.innings[0]!.endReason).toBe("overs_completed");
    expect(st.innings[1]!.target).toBe(15);
  });

  it("chasing side wins by wickets with balls remaining", () => {
    const cfg = t20Config({ oversPerInnings: 1 });
    const s = startT20().runs(1).runs(1).runs(1).dot().dot().dot();
    s.startInnings(2, TEAM_B, TEAM_A).openers(B(1), B(2), A(6));
    s.four();
    const st = deriveMatchState(cfg, s.events);
    expect(st.status).toBe("completed");
    expect(st.result?.type).toBe("win");
    expect(st.result?.winnerTeamId).toBe(TEAM_B);
    expect(st.result?.marginWickets).toBe(10);
    expect(st.result?.ballsRemaining).toBe(5);
  });

  it("defending side wins by runs; equal scores tie", () => {
    const cfg = t20Config({ oversPerInnings: 1 });
    const s = startT20().runs(2).dot().dot().dot().dot().dot();
    s.startInnings(2, TEAM_B, TEAM_A).openers(B(1), B(2), A(6));
    s.runs(1).dot().dot().dot().dot().dot();
    const st = deriveMatchState(cfg, s.events);
    expect(st.result?.type).toBe("win");
    expect(st.result?.winnerTeamId).toBe(TEAM_A);
    expect(st.result?.marginRuns).toBe(1);

    const t = startT20().runs(2).dot().dot().dot().dot().dot();
    t.startInnings(2, TEAM_B, TEAM_A).openers(B(1), B(2), A(6));
    t.runs(2).dot().dot().dot().dot().dot();
    const tie = deriveMatchState(cfg, t.events);
    expect(tie.result?.type).toBe("tie");
  });

  it("super over decides a tie when enabled", () => {
    const cfg = t20Config({ oversPerInnings: 1, superOverOnTie: true });
    const s = startT20().runs(2).dot().dot().dot().dot().dot();
    s.startInnings(2, TEAM_B, TEAM_A).openers(B(1), B(2), A(6));
    s.runs(2).dot().dot().dot().dot().dot();
    s.startInnings(3, TEAM_A, TEAM_B, { isSuperOver: true }).openers(A(1), A(2), B(1));
    s.six().six().six().six().six().six();
    s.startInnings(4, TEAM_B, TEAM_A, { isSuperOver: true }).openers(B(1), B(2), A(1));
    s.dot().dot();
    const st = deriveMatchState(cfg, s.events);
    expect(st.innings[2]!.isSuperOver).toBe(true);
    expect(st.innings[3]!.target).toBe(37);
    s.out("bowled", { nextBatter: B(3) }).out("bowled");
    const done = deriveMatchState(cfg, s.events);
    expect(done.innings[3]!.endReason).toBe("all_out");
    expect(done.result?.method).toBe("super_over");
    expect(done.result?.winnerTeamId).toBe(TEAM_A);
  });

  it("abandonment produces a no-result/abandoned result", () => {
    const s = startT20().runs(1);
    s.push({ type: "interruption", inningsNumber: 1, reason: "rain" });
    s.push({ type: "abandon", reason: "Persistent rain", resultType: "abandoned" });
    const st = deriveMatchState(t20Config(), s.events);
    expect(st.status).toBe("abandoned");
    expect(st.result?.type).toBe("abandoned");
  });
});

describe("interruptions, revised overs and manual targets", () => {
  it("applies revised overs and an officially entered target", () => {
    const cfg = t20Config({ oversPerInnings: 20 });
    const s = startT20();
    s.six().six().six().six().six().six();
    s.push({ type: "innings_end", inningsNumber: 1, reason: "manual" });
    s.startInnings(2, TEAM_B, TEAM_A).openers(B(1), B(2), A(6));
    s.four().dot();
    s.push({ type: "interruption", inningsNumber: 2, reason: "rain" });
    const during = deriveMatchState(cfg, s.events);
    expect(during.status).toBe("interrupted");
    expect(validateEvent(during, { type: "delivery", inningsNumber: 2, strikerId: B(1), nonStrikerId: B(2), bowlerId: A(6), batRuns: 0, extraType: "none", extraRuns: 0, isFour: false, isSix: false }).errors.map((e) => e.code)).toContain("INTERRUPTED");
    s.push({ type: "resume", inningsNumber: 2, revisedOversBalls: 60 });
    s.push({ type: "target_set", inningsNumber: 2, target: 20, method: "manual_official", revisedOversBalls: 60 });
    const st = deriveMatchState(cfg, s.events);
    const inn = st.innings[1]!;
    expect(inn.oversLimitBalls).toBe(60);
    expect(inn.target).toBe(20);
    expect(inn.targetMethod).toBe("manual_official");
    expect(st.dls?.applied).toBe(true);
    expect(inn.interruptions[0]!.resumedAtSequence).not.toBeNull();
  });
});

describe("corrections and undo", () => {
  it("voiding a delivery recalculates the scoreboard", () => {
    const s = startT20().four().six().runs(1);
    const before = deriveMatchState(t20Config(), s.events);
    expect(before.innings[0]!.runs).toBe(11);
    const sixSeq = s.events[s.events.length - 2]!.sequence;
    s.push({ type: "void", targetSequence: sixSeq, reason: "Scorer error — was a dot ball" });
    const after = deriveMatchState(t20Config(), s.events);
    expect(after.innings[0]!.runs).toBe(5);
    expect(after.innings[0]!.legalBalls).toBe(2);
    expect(after.voidedSequences).toEqual([sixSeq]);
    expect(after.lastSequence).toBe(s.events.length);
  });

  it("correcting a delivery replaces it in place and preserves order", () => {
    const s = startT20().four().six().runs(1);
    const sixSeq = s.events[s.events.length - 2]!.sequence;
    s.push({
      type: "correct",
      targetSequence: sixSeq,
      reason: "It was a four, not a six",
      replacement: { type: "delivery", inningsNumber: 1, strikerId: A(1), nonStrikerId: A(2), bowlerId: B(1), batRuns: 4, extraType: "none", extraRuns: 0, isFour: true, isSix: false },
    });
    const st = deriveMatchState(t20Config(), s.events);
    const inn = st.innings[0]!;
    expect(inn.runs).toBe(9);
    expect(inn.batters[A(1)]!.sixes).toBe(0);
    expect(inn.batters[A(1)]!.fours).toBe(2);
    expect(inn.deliveries[1]!.corrected).toBe(true);
    expect(st.correctedSequences).toEqual([sixSeq]);
  });

  it("correcting a wicket away restores the batter (statistics recalculated)", () => {
    const s = startT20();
    s.out("bowled", { nextBatter: A(3) });
    const wicketSeq = s.events.find((e) => e.payload.type === "delivery")!.sequence;
    s.runs(2);
    s.push({ type: "correct", targetSequence: wicketSeq, reason: "Umpire reversed on review", replacement: { type: "delivery", inningsNumber: 1, strikerId: A(1), nonStrikerId: A(2), bowlerId: B(1), batRuns: 0, extraType: "none", extraRuns: 0, isFour: false, isSix: false } });
    const st = deriveMatchState(t20Config(), s.events);
    expect(st.innings[0]!.wickets).toBe(0);
    expect(st.innings[0]!.batters[A(1)]!.status).toBe("not_out");
    expect(st.innings[0]!.bowlers[B(1)]!.wickets).toBe(0);
    // Three batters have now appeared — flagged for the scorer to resolve
    expect(st.warnings.length).toBeGreaterThan(0);
  });
});

describe("format modifiers", () => {
  it("doubles batting runs in a power over and adds boundary bonuses", () => {
    const cfg = t20Config({ oversPerInnings: 2, modifiers: { powerOvers: [1], powerOverRunMultiplier: 2, boundaryBonusFour: 1 } });
    const s = startT20().four().runs(1);
    const st = deriveMatchState(cfg, s.events);
    const inn = st.innings[0]!;
    // four → 8 bat runs + 1 boundary bonus; A1 keeps strike (boundary) and the single → 2
    expect(inn.runs).toBe(11);
    expect(inn.batters[A(1)]!.runs).toBe(10);
    expect(inn.batters[A(1)]!.bonusRuns).toBe(5);
    expect(inn.bonusRuns).toBe(6);
  });

  it("fielding points can decide the result when the format says so", () => {
    const cfg = t20Config({ oversPerInnings: 1, modifiers: { fieldingPointsCountTowardsResult: true } });
    const s = startT20().runs(2).dot().dot().dot().dot().dot();
    s.startInnings(2, TEAM_B, TEAM_A).openers(B(1), B(2), A(6));
    s.runs(1).dot().dot().dot().dot();
    s.push({ type: "fielding", inningsNumber: 2, fielderId: A(7), kind: "runs_saved", runs: 3 });
    s.dot();
    const st = deriveMatchState(cfg, s.events);
    // Team A: 2 runs + fielding 3 points (3 runs saved × 1) = 5; Team B: 1 + 0 (A's fielding events in innings 1: none)
    expect(st.result?.winnerTeamId).toBe(TEAM_A);
    expect(st.result?.method).toBe("fielding_points");
  });
});

describe("scorecard", () => {
  it("builds batting/bowling cards with dismissal text", () => {
    const s = startT20().four();
    s.out("caught", { fielderIds: [B(5)], nextBatter: A(3) });
    s.runs(1);
    const st = deriveMatchState(t20Config(), s.events);
    const card = buildMatchScorecard(st, resolve, [{ teamId: TEAM_A, playerIds: [A(1), A(2), A(3), A(4)] }]);
    const inn = card.innings[0]!;
    expect(inn.batting[0]!.dismissalText).toBe("c B5 b B1");
    expect(inn.batting[0]!.runs).toBe(4);
    expect(inn.didNotBat.map((d) => d.name)).toEqual(["A4"]);
    expect(inn.bowling[0]!.wickets).toBe(1);
    expect(inn.recentDeliveries).toEqual(["4", "W", "1"]);
    expect(inn.fallOfWickets[0]!.score).toBe(4);
  });
});
