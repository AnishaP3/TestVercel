import { DISMISSAL_LABELS, type DismissalType } from "@smart-cricket/types";
import { formatOvers, round2, runRate } from "./overs";
import type { BatterState, BowlerState, InningsState, MatchState } from "./state";

export type NameResolver = (playerId: string) => string;

export interface BattingCardRow {
  playerId: string;
  name: string;
  position: number;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number | null;
  status: BatterState["status"];
  dismissalText: string;
  isOnStrike: boolean;
  isAtCrease: boolean;
}

export interface BowlingCardRow {
  playerId: string;
  name: string;
  overs: string;
  balls: number;
  maidens: number;
  runs: number;
  wickets: number;
  economy: number | null;
  dots: number;
  wides: number;
  noBalls: number;
  isBowling: boolean;
}

export interface InningsScorecard {
  inningsNumber: number;
  battingTeamId: string;
  bowlingTeamId: string;
  isSuperOver: boolean;
  title: string;
  runs: number;
  wickets: number;
  overs: string;
  balls: number;
  runRate: number | null;
  extras: InningsState["extras"];
  bonusRuns: number;
  penaltyDeductions: number;
  target: number | null;
  targetMethod: InningsState["targetMethod"];
  requiredRuns: number | null;
  ballsRemaining: number | null;
  requiredRunRate: number | null;
  status: InningsState["status"];
  endReason: InningsState["endReason"];
  batting: BattingCardRow[];
  didNotBat: { playerId: string; name: string }[];
  bowling: BowlingCardRow[];
  fallOfWickets: { wicketNumber: number; score: number; overs: string; batterId: string; name: string }[];
  partnerships: { batter1: string; batter2: string; runs: number; balls: number; wicketNumber: number }[];
  currentPartnership: { runs: number; balls: number } | null;
  recentDeliveries: string[];
  projectedScore: number | null;
}

export interface MatchScorecard {
  status: MatchState["status"];
  toss: { wonByTeamId: string; decision: "bat" | "bowl" } | null;
  innings: InningsScorecard[];
  result: MatchState["result"];
  lastSequence: number;
  warnings: string[];
}

export function dismissalText(batter: BatterState, resolve: NameResolver): string {
  switch (batter.status) {
    case "not_out":
      return "not out";
    case "retired_hurt":
      return "retired hurt";
    case "retired_not_out":
      return "retired not out";
    case "retired_out":
      return "retired out";
    case "out":
      break;
  }
  const d = batter.dismissal;
  if (!d) return "out";
  const bowler = d.bowlerId ? resolve(d.bowlerId) : "";
  const f = d.fielderIds.map(resolve);
  switch (d.type as DismissalType) {
    case "bowled":
      return `b ${bowler}`;
    case "lbw":
      return `lbw b ${bowler}`;
    case "caught":
      return `c ${f[0] ?? "?"} b ${bowler}`;
    case "caught_and_bowled":
      return `c & b ${bowler}`;
    case "stumped":
      return `st ${f[0] ?? "?"} b ${bowler}`;
    case "hit_wicket":
      return `hit wicket b ${bowler}`;
    case "run_out":
      return `run out (${f.join("/") || "?"})${d.isDirectHit ? " — direct hit" : ""}`;
    case "obstructing_the_field":
      return "obstructing the field";
    case "hit_the_ball_twice":
      return "hit the ball twice";
    case "timed_out":
      return "timed out";
    case "retired_out":
      return "retired out";
    default:
      return DISMISSAL_LABELS[d.type] ?? "out";
  }
}

export function buildInningsScorecard(
  state: MatchState,
  inn: InningsState,
  resolve: NameResolver,
  roster?: { teamId: string; playerIds: string[] }[],
): InningsScorecard {
  const cfg = state.config;
  const bpo = cfg.ballsPerOver;
  const batting: BattingCardRow[] = inn.battingOrder.map((id) => {
    const b = inn.batters[id]!;
    return {
      playerId: id,
      name: resolve(id),
      position: b.battingPosition,
      runs: b.runs,
      balls: b.balls,
      fours: b.fours,
      sixes: b.sixes,
      strikeRate: b.balls > 0 ? round2((b.runs / b.balls) * 100) : null,
      status: b.status,
      dismissalText: dismissalText(b, resolve),
      isOnStrike: inn.strikerId === id,
      isAtCrease: inn.strikerId === id || inn.nonStrikerId === id,
    };
  });
  const battingRoster = roster?.find((r) => r.teamId === inn.battingTeamId)?.playerIds ?? [];
  const didNotBat = battingRoster.filter((id) => !inn.batters[id]).map((id) => ({ playerId: id, name: resolve(id) }));

  const bowling: BowlingCardRow[] = inn.bowlingOrder.map((id) => {
    const b: BowlerState = inn.bowlers[id]!;
    return {
      playerId: id,
      name: resolve(id),
      overs: formatOvers(b.balls, bpo),
      balls: b.balls,
      maidens: b.maidens,
      runs: b.runsConceded,
      wickets: b.wickets,
      economy: b.balls > 0 ? round2(b.runsConceded / (b.balls / bpo)) : null,
      dots: b.dots,
      wides: b.wides,
      noBalls: b.noBalls,
      isBowling: inn.currentBowlerId === id,
    };
  });

  const ballsRemaining = inn.oversLimitBalls !== null ? Math.max(0, inn.oversLimitBalls - inn.legalBalls) : null;
  const requiredRuns = inn.target !== null ? Math.max(0, inn.target - inn.runs) : null;
  const requiredRunRate = requiredRuns !== null && ballsRemaining !== null && ballsRemaining > 0 ? round2(requiredRuns / (ballsRemaining / bpo)) : null;
  const crr = runRate(inn.runs, inn.legalBalls, bpo);
  const projectedScore = inn.target === null && inn.oversLimitBalls !== null && inn.legalBalls > 0 && inn.status !== "completed" ? Math.round(inn.runs + (crr ?? 0) * ((inn.oversLimitBalls - inn.legalBalls) / bpo)) : null;
  const lastPartnership = inn.partnerships[inn.partnerships.length - 1];

  return {
    inningsNumber: inn.inningsNumber,
    battingTeamId: inn.battingTeamId,
    bowlingTeamId: inn.bowlingTeamId,
    isSuperOver: inn.isSuperOver,
    title: inn.isSuperOver ? `Super Over — innings ${inn.inningsNumber}` : `Innings ${inn.inningsNumber}`,
    runs: inn.runs,
    wickets: inn.wickets,
    overs: formatOvers(inn.legalBalls, bpo),
    balls: inn.legalBalls,
    runRate: crr,
    extras: inn.extras,
    bonusRuns: inn.bonusRuns,
    penaltyDeductions: inn.penaltyDeductions,
    target: inn.target,
    targetMethod: inn.targetMethod,
    requiredRuns,
    ballsRemaining,
    requiredRunRate,
    status: inn.status,
    endReason: inn.endReason,
    batting,
    didNotBat,
    bowling,
    fallOfWickets: inn.fallOfWickets.map((f) => ({ wicketNumber: f.wicketNumber, score: f.score, overs: formatOvers(f.balls, bpo), batterId: f.batterId, name: resolve(f.batterId) })),
    partnerships: inn.partnerships.map((p) => ({ batter1: resolve(p.batter1Id), batter2: resolve(p.batter2Id), runs: p.runs, balls: p.balls, wicketNumber: p.wicketNumber })),
    currentPartnership: lastPartnership && lastPartnership.endBalls === null ? { runs: lastPartnership.runs, balls: lastPartnership.balls } : null,
    recentDeliveries: inn.deliveries.slice(-12).map(deliveryShort),
    projectedScore,
  };
}

export function deliveryShort(d: { batRuns: number; extraType: string; extraRuns: number; wicket: unknown; isFour: boolean; isSix: boolean; teamRuns: number }): string {
  if (d.wicket) return "W";
  switch (d.extraType) {
    case "wide":
      return d.extraRuns > 0 ? `${d.extraRuns + 1}wd` : "wd";
    case "no_ball":
      return d.batRuns + d.extraRuns > 0 ? `${d.batRuns + d.extraRuns}nb` : "nb";
    case "bye":
      return `${d.extraRuns}b`;
    case "leg_bye":
      return `${d.extraRuns}lb`;
    default:
      if (d.isSix) return "6";
      if (d.isFour) return "4";
      return String(d.batRuns);
  }
}

export function buildMatchScorecard(state: MatchState, resolve: NameResolver, roster?: { teamId: string; playerIds: string[] }[]): MatchScorecard {
  return {
    status: state.status,
    toss: state.toss,
    innings: state.innings.map((inn) => buildInningsScorecard(state, inn, resolve, roster)),
    result: state.result,
    lastSequence: state.lastSequence,
    warnings: state.warnings,
  };
}
