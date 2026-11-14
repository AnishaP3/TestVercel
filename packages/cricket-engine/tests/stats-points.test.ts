import { describe, expect, it } from "vitest";
import {
  DEFAULT_FIELDING_RULES,
  DEFAULT_PERFORMANCE_RULES,
  aggregateBatting,
  aggregateBowling,
  aggregateFielding,
  applyPointsAndAwards,
  battingPoints,
  bowlingPoints,
  buildCommentary,
  buildMatchSummary,
  careerRating,
  deriveMatchState,
  derivePlayerPerformances,
  milestonesForPerformance,
  pointsForFieldingEvent,
  tallyFielding,
  teamFieldingSummary,
} from "../src";
import { A, B, TEAM_A, TEAM_B, resolve, startT20, t20Config, teamName } from "./helpers";

function playedMatch() {
  const cfg = t20Config({ oversPerInnings: 2 });
  const s = startT20();
  // Over 1 (B1): 4, 6, W(caught by B5), new batter A3, 1, 2, 0
  s.four().six();
  s.out("caught", { fielderIds: [B(5)], nextBatter: A(3) });
  s.runs(1).runs(2).dot();
  s.endOver(B(2));
  // Over 2 (B2): 0 0 0 W(run out direct by B6) 0 0 — end
  s.dot().dot().dot();
  s.out("run_out", { fielderIds: [B(6)], isDirectHit: true, nextBatter: A(4) });
  s.push({ type: "fielding", inningsNumber: 1, fielderId: B(7), kind: "dropped_catch" });
  s.push({ type: "fielding", inningsNumber: 1, fielderId: B(8), kind: "runs_saved", runs: 2 });
  s.dot().dot();
  s.startInnings(2, TEAM_B, TEAM_A).openers(B(1), B(2), A(6));
  s.four().four().four().dot().dot().dot();
  s.endOver(A(7));
  s.runs(2);
  return { cfg, s };
}

describe("player performances and career aggregation", () => {
  it("derives batting, bowling and fielding lines from match state", () => {
    const { cfg, s } = playedMatch();
    const st = deriveMatchState(cfg, s.events);
    expect(st.status).toBe("completed");
    const perfs = derivePlayerPerformances(st, [
      { teamId: TEAM_A, playerIds: [A(1), A(2), A(3), A(4), A(5), A(6), A(7)] },
      { teamId: TEAM_B, playerIds: [B(1), B(2), B(3), B(5), B(6), B(7), B(8)] },
    ]);
    const a1 = perfs.find((p) => p.playerId === A(1))!;
    expect(a1.batted).toBe(true);
    expect(a1.runs).toBe(10);
    expect(a1.ballsFaced).toBe(3);
    expect(a1.dismissalType).toBe("caught");
    const b1 = perfs.find((p) => p.playerId === B(1))!;
    expect(b1.bowled).toBe(true);
    expect(b1.wickets).toBe(1);
    expect(b1.runsConceded).toBe(13);
    expect(b1.ballsBowled).toBe(6);
    const b5 = perfs.find((p) => p.playerId === B(5))!;
    expect(b5.fielding.catches).toBe(1);
    expect(b5.fielding.fieldingPoints).toBe(DEFAULT_FIELDING_RULES.catch);
    const b6 = perfs.find((p) => p.playerId === B(6))!;
    expect(b6.fielding.runOutsDirect).toBe(1);
    const b7 = perfs.find((p) => p.playerId === B(7))!;
    expect(b7.fielding.droppedCatches).toBe(1);
    expect(b7.fielding.fieldingPoints).toBe(-5);
    const b8 = perfs.find((p) => p.playerId === B(8))!;
    expect(b8.fielding.runsSaved).toBe(2);
    const a5 = perfs.find((p) => p.playerId === A(5))!;
    expect(a5.batted).toBe(false);
    expect(a5.bowled).toBe(false);
  });

  it("aggregates career statistics with averages, strike rates and economy", () => {
    const perfs = [
      { batted: true, battingInnings: 1, runs: 55, ballsFaced: 40, fours: 6, sixes: 1, notOut: false, highestInningsRuns: 55, bowled: true, ballsBowled: 24, runsConceded: 30, wickets: 2, maidens: 0, wides: 1, noBalls: 0, hatTricks: 0, fielding: f({ catches: 1 }) },
      { batted: true, battingInnings: 1, runs: 20, ballsFaced: 10, fours: 2, sixes: 1, notOut: true, highestInningsRuns: 20, bowled: true, ballsBowled: 12, runsConceded: 10, wickets: 5, maidens: 1, wides: 0, noBalls: 1, hatTricks: 1, fielding: f({ stumpings: 1 }) },
      { batted: true, battingInnings: 1, runs: 0, ballsFaced: 2, fours: 0, sixes: 0, notOut: false, highestInningsRuns: 0, bowled: false, ballsBowled: 0, runsConceded: 0, wickets: 0, maidens: 0, wides: 0, noBalls: 0, hatTricks: 0, fielding: f({ droppedCatches: 1 }) },
    ];
    const bat = aggregateBatting(perfs);
    expect(bat.runs).toBe(75);
    expect(bat.average).toBe(37.5); // 75 / 2 dismissals
    expect(bat.strikeRate).toBe(144.23);
    expect(bat.fifties).toBe(1);
    expect(bat.ducks).toBe(1);
    expect(bat.highestScore).toBe(55);
    const bowl = aggregateBowling(perfs);
    expect(bowl.wickets).toBe(7);
    expect(bowl.average).toBe(5.71);
    expect(bowl.economy).toBe(6.67);
    expect(bowl.fiveWicketHauls).toBe(1);
    expect(bowl.bestFiguresWickets).toBe(5);
    expect(bowl.bestFiguresRuns).toBe(10);
    expect(bowl.hatTricks).toBe(1);
    const field = aggregateFielding(perfs);
    expect(field.catches).toBe(1);
    expect(field.stumpings).toBe(1);
    expect(field.droppedCatches).toBe(1);
  });
});

function f(partial: Partial<ReturnType<typeof base>>) {
  return { ...base(), ...partial };
}
function base() {
  return { catches: 0, runOutsDirect: 0, runOutsAssisted: 0, stumpings: 0, droppedCatches: 0, misfields: 0, runsSaved: 0, boundarySaves: 0, successfulThrows: 0, wicketkeepingContributions: 0, fieldingPoints: 0 };
}

describe("fielding points", () => {
  it("uses the configurable rule set", () => {
    expect(pointsForFieldingEvent("catch", 0, DEFAULT_FIELDING_RULES)).toBe(8);
    expect(pointsForFieldingEvent("direct_hit_run_out", 0, DEFAULT_FIELDING_RULES)).toBe(12);
    expect(pointsForFieldingEvent("assisted_run_out", 0, DEFAULT_FIELDING_RULES)).toBe(6);
    expect(pointsForFieldingEvent("stumping", 0, DEFAULT_FIELDING_RULES)).toBe(10);
    expect(pointsForFieldingEvent("dropped_catch", 0, DEFAULT_FIELDING_RULES)).toBe(-5);
    expect(pointsForFieldingEvent("runs_saved", 3, DEFAULT_FIELDING_RULES)).toBe(3);
    const custom = { ...DEFAULT_FIELDING_RULES, catch: 20 };
    expect(pointsForFieldingEvent("catch", 0, custom)).toBe(20);
  });

  it("produces team fielding summaries", () => {
    const { cfg, s } = playedMatch();
    const st = deriveMatchState(cfg, s.events);
    const summary = teamFieldingSummary(st.innings, TEAM_B);
    expect(summary.catches).toBe(1);
    expect(summary.droppedCatches).toBe(1);
    expect(summary.runOuts).toBe(1);
    expect(summary.catchEfficiency).toBe(50);
    expect(summary.fieldingPoints).toBe(8 + 12 - 5 + 2);
    expect(tallyFielding(st.innings).size).toBe(4);
  });
});

describe("performance points and awards", () => {
  it("computes batting and bowling points with milestone bonuses", () => {
    const bp = battingPoints({ batted: true, runs: 52, fours: 5, sixes: 2, ballsFaced: 30, notOut: false, highestInningsRuns: 52 });
    // 52 + (5×1 + 2×2) + (5 + 10) + SR 173 → 8
    expect(bp.total).toBe(52 + 9 + 15 + 8);
    const duck = battingPoints({ batted: true, runs: 0, fours: 0, sixes: 0, ballsFaced: 3, notOut: false, highestInningsRuns: 0 });
    expect(duck.total).toBe(-3);
    const wp = bowlingPoints({ bowled: true, wickets: 3, maidens: 1, dots: 10, ballsBowled: 24, runsConceded: 20, hatTricks: 0 });
    // 60 + 8 + 5 + 8 (3 wkts) + economy 5.0 → 5
    expect(wp.total).toBe(60 + 8 + 5 + 8 + 5);
  });

  it("applies points to performances and picks awards", () => {
    const { cfg, s } = playedMatch();
    const st = deriveMatchState(cfg, s.events);
    const perfs = derivePlayerPerformances(st);
    const awards = applyPointsAndAwards(perfs, DEFAULT_PERFORMANCE_RULES, cfg.ballsPerOver);
    expect(awards.bestBatter).toBe(B(1)); // 12 off 3 balls in chase
    expect(awards.bestBowler).toBe(B(1));
    expect(awards.bestFielder).toBe(B(6)); // direct hit 12 pts
    expect(awards.smartImpactPlayer).not.toBeNull();
    const pom = perfs.find((p) => p.isPlayerOfTheMatch)!;
    expect(pom.playerId).toBe(awards.smartImpactPlayer);
    expect(perfs.every((p) => Number.isFinite(p.totalPoints))).toBe(true);
    expect(milestonesForPerformance({ ...pom, highestInningsRuns: 120, wickets: 5, hatTricks: 1 }, pom.playerId)).toEqual(["century", "five_wicket_haul", "hat_trick", "player_of_the_match", "best_fielder"]);
  });

  it("computes an explainable career rating", () => {
    const rating = careerRating(
      [
        { matchDate: "2026-10-01", format: "t20", competitionLevel: "club", verification: "scorer_verified", oppositionRating: 1000, battingPoints: 60, bowlingPoints: 0, fieldingPoints: 8 },
        { matchDate: "2026-09-01", format: "t20", competitionLevel: "club", verification: "self_reported", oppositionRating: null, battingPoints: 20, bowlingPoints: 0, fieldingPoints: 0 },
      ],
      "batter",
    );
    expect(rating.rating).toBeGreaterThan(0);
    expect(rating.verifiedMatches).toBe(1);
    expect(rating.explanation.length).toBeGreaterThan(3);
    const none = careerRating([], "bowler");
    expect(none.rating).toBe(0);
  });
});

describe("commentary and summary", () => {
  it("generates commentary and a factual summary", () => {
    const { cfg, s } = playedMatch();
    const st = deriveMatchState(cfg, s.events);
    const lines = buildCommentary(st, resolve, teamName);
    expect(lines.some((l) => l.kind === "wicket" && l.text.includes("OUT!"))).toBe(true);
    expect(lines.some((l) => l.text.startsWith("End of over 1"))).toBe(true);
    const perfs = derivePlayerPerformances(st);
    const awards = applyPointsAndAwards(perfs);
    const summary = buildMatchSummary(st, resolve, teamName, perfs, awards);
    expect(summary.headline).toContain("Team B won by");
    expect(summary.paragraphs.join(" ")).toContain("Team A 13/2");
    expect(summary.facts).toHaveProperty("innings");
  });
});
