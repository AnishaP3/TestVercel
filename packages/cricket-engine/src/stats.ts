import type { BattingCareerStats, BowlingCareerStats, FieldingCareerStats } from "@smart-cricket/types";
import { DEFAULT_FIELDING_RULES, emptyFieldingTally, tallyFielding, type FieldingPointsRules, type FieldingTally } from "./fielding";
import { round2 } from "./overs";
import type { MatchState } from "./state";

/** One player's contribution in one match — the unit persisted to `player_match_performances`. */
export interface PlayerMatchPerformance {
  playerId: string;
  teamId: string;
  batted: boolean;
  battingInnings: number;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  notOut: boolean;
  dismissalType: string | null;
  highestInningsRuns: number;
  bowled: boolean;
  ballsBowled: number;
  runsConceded: number;
  wickets: number;
  maidens: number;
  dots: number;
  wides: number;
  noBalls: number;
  hatTricks: number;
  fielding: FieldingTally;
  /** Filled by performance.ts */
  battingPoints: number;
  bowlingPoints: number;
  fieldingPoints: number;
  totalPoints: number;
  isPlayerOfTheMatch: boolean;
}

export function derivePlayerPerformances(
  state: MatchState,
  roster: { teamId: string; playerIds: string[] }[] = [],
  fieldingRules: FieldingPointsRules = DEFAULT_FIELDING_RULES,
): PlayerMatchPerformance[] {
  const perfs = new Map<string, PlayerMatchPerformance>();
  const teamOf = new Map<string, string>();
  for (const r of roster) for (const id of r.playerIds) teamOf.set(id, r.teamId);

  const ensure = (playerId: string, teamId: string) => {
    let p = perfs.get(playerId);
    if (!p) {
      p = {
        playerId,
        teamId,
        batted: false,
        battingInnings: 0,
        runs: 0,
        ballsFaced: 0,
        fours: 0,
        sixes: 0,
        notOut: false,
        dismissalType: null,
        highestInningsRuns: 0,
        bowled: false,
        ballsBowled: 0,
        runsConceded: 0,
        wickets: 0,
        maidens: 0,
        dots: 0,
        wides: 0,
        noBalls: 0,
        hatTricks: 0,
        fielding: emptyFieldingTally(playerId, teamId),
        battingPoints: 0,
        bowlingPoints: 0,
        fieldingPoints: 0,
        totalPoints: 0,
        isPlayerOfTheMatch: false,
      };
      perfs.set(playerId, p);
    }
    return p;
  };

  for (const r of roster) for (const id of r.playerIds) ensure(id, r.teamId);

  for (const inn of state.innings) {
    if (inn.isSuperOver) continue; // super-over stats are not career statistics
    for (const id of inn.battingOrder) {
      const b = inn.batters[id]!;
      const p = ensure(id, inn.battingTeamId);
      p.batted = true;
      p.battingInnings += 1;
      p.runs += b.runs;
      p.ballsFaced += b.balls;
      p.fours += b.fours;
      p.sixes += b.sixes;
      p.highestInningsRuns = Math.max(p.highestInningsRuns, b.runs);
      const out = b.status === "out" || b.status === "retired_out";
      p.notOut = !out;
      p.dismissalType = out ? (b.dismissal?.type ?? "retired_out") : null;
    }
    for (const id of inn.bowlingOrder) {
      const b = inn.bowlers[id]!;
      const p = ensure(id, inn.bowlingTeamId);
      p.bowled = true;
      p.ballsBowled += b.balls;
      p.runsConceded += b.runsConceded;
      p.wickets += b.wickets;
      p.maidens += b.maidens;
      p.dots += b.dots;
      p.wides += b.wides;
      p.noBalls += b.noBalls;
      p.hatTricks += b.hatTricks;
    }
  }
  const fielding = tallyFielding(state.innings.filter((i) => !i.isSuperOver), fieldingRules);
  for (const [id, tally] of fielding) {
    const p = ensure(id, tally.teamId);
    p.fielding = tally;
  }
  return [...perfs.values()];
}

/* ───────────────────────────── career aggregation ───────────────────────────── */

export interface PerformanceLike {
  batted: boolean;
  battingInnings: number;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  notOut: boolean;
  highestInningsRuns: number;
  bowled: boolean;
  ballsBowled: number;
  runsConceded: number;
  wickets: number;
  maidens: number;
  wides: number;
  noBalls: number;
  hatTricks: number;
  fielding: Pick<FieldingTally, "catches" | "runOutsDirect" | "runOutsAssisted" | "stumpings" | "droppedCatches" | "misfields" | "runsSaved" | "boundarySaves" | "successfulThrows" | "wicketkeepingContributions" | "fieldingPoints">;
}

export function aggregateBatting(perfs: readonly PerformanceLike[]): BattingCareerStats {
  const batted = perfs.filter((p) => p.batted);
  const innings = batted.reduce((s, p) => s + p.battingInnings, 0);
  const notOuts = batted.filter((p) => p.notOut).length;
  const runs = batted.reduce((s, p) => s + p.runs, 0);
  const balls = batted.reduce((s, p) => s + p.ballsFaced, 0);
  const dismissals = innings - notOuts;
  let highest = 0;
  let highestNotOut = false;
  for (const p of batted) {
    if (p.highestInningsRuns > highest || (p.highestInningsRuns === highest && p.notOut && !highestNotOut)) {
      highest = p.highestInningsRuns;
      highestNotOut = p.notOut;
    }
  }
  return {
    matches: perfs.length,
    innings,
    notOuts,
    runs,
    ballsFaced: balls,
    highestScore: highest,
    highestScoreNotOut: highestNotOut,
    average: dismissals > 0 ? round2(runs / dismissals) : null,
    strikeRate: balls > 0 ? round2((runs / balls) * 100) : null,
    fours: batted.reduce((s, p) => s + p.fours, 0),
    sixes: batted.reduce((s, p) => s + p.sixes, 0),
    fifties: batted.filter((p) => p.highestInningsRuns >= 50 && p.highestInningsRuns < 100).length,
    hundreds: batted.filter((p) => p.highestInningsRuns >= 100).length,
    ducks: batted.filter((p) => p.runs === 0 && !p.notOut && p.battingInnings > 0).length,
  };
}

export function aggregateBowling(perfs: readonly PerformanceLike[], ballsPerOver = 6): BowlingCareerStats {
  const bowled = perfs.filter((p) => p.bowled);
  const balls = bowled.reduce((s, p) => s + p.ballsBowled, 0);
  const runs = bowled.reduce((s, p) => s + p.runsConceded, 0);
  const wickets = bowled.reduce((s, p) => s + p.wickets, 0);
  let bestW = 0;
  let bestR: number | null = null;
  for (const p of bowled) {
    if (p.wickets > bestW || (p.wickets === bestW && (bestR === null || p.runsConceded < bestR))) {
      bestW = p.wickets;
      bestR = p.runsConceded;
    }
  }
  return {
    innings: bowled.length,
    balls,
    runsConceded: runs,
    wickets,
    maidens: bowled.reduce((s, p) => s + p.maidens, 0),
    average: wickets > 0 ? round2(runs / wickets) : null,
    economy: balls > 0 ? round2(runs / (balls / ballsPerOver)) : null,
    strikeRate: wickets > 0 ? round2(balls / wickets) : null,
    bestFiguresWickets: bestW,
    bestFiguresRuns: bestR,
    fiveWicketHauls: bowled.filter((p) => p.wickets >= 5).length,
    hatTricks: bowled.reduce((s, p) => s + p.hatTricks, 0),
    wides: bowled.reduce((s, p) => s + p.wides, 0),
    noBalls: bowled.reduce((s, p) => s + p.noBalls, 0),
  };
}

export function aggregateFielding(perfs: readonly PerformanceLike[]): FieldingCareerStats {
  const sum = (k: keyof PerformanceLike["fielding"]) => perfs.reduce((s, p) => s + (p.fielding[k] as number), 0);
  return {
    catches: sum("catches"),
    runOutsDirect: sum("runOutsDirect"),
    runOutsAssisted: sum("runOutsAssisted"),
    stumpings: sum("stumpings"),
    droppedCatches: sum("droppedCatches"),
    misfields: sum("misfields"),
    runsSaved: sum("runsSaved"),
    boundarySaves: sum("boundarySaves"),
    successfulThrows: sum("successfulThrows"),
    wicketkeepingContributions: sum("wicketkeepingContributions"),
    fieldingPoints: round2(sum("fieldingPoints")),
  };
}

export interface MilestoneDefinition {
  code: string;
  title: string;
  description: string;
}

export const MILESTONES: MilestoneDefinition[] = [
  { code: "century", title: "Century", description: "Scored 100 or more runs in an innings" },
  { code: "half_century", title: "Half-century", description: "Scored 50–99 runs in an innings" },
  { code: "five_wicket_haul", title: "Five-wicket haul", description: "Took five or more wickets in an innings" },
  { code: "hat_trick", title: "Hat-trick", description: "Three wickets in three consecutive deliveries" },
  { code: "player_of_the_match", title: "Player of the Match", description: "Top performance points in a match" },
  { code: "best_fielder", title: "Best fielder", description: "Highest fielding points in a match" },
];

/** Milestones achieved in a single match performance (used to emit achievements on finalization). */
export function milestonesForPerformance(p: PlayerMatchPerformance, bestFielderId: string | null): string[] {
  const out: string[] = [];
  if (p.highestInningsRuns >= 100) out.push("century");
  else if (p.highestInningsRuns >= 50) out.push("half_century");
  if (p.wickets >= 5) out.push("five_wicket_haul");
  if (p.hatTricks > 0) out.push("hat_trick");
  if (p.isPlayerOfTheMatch) out.push("player_of_the_match");
  if (bestFielderId === p.playerId) out.push("best_fielder");
  return out;
}
