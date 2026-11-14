import type { MatchConfig, ScoringEventRecord } from "@smart-cricket/types";
import { type FieldingPointsRules, fieldingRulesById } from "./fielding";
import { formatOvers, round2 } from "./overs";
import { DEFAULT_PERFORMANCE_RULES, applyPointsAndAwards, type MatchAwards, type PerformanceRules } from "./performance";
import { deriveMatchState, type EngineEvent } from "./reducer";
import { buildMatchScorecard, type MatchScorecard, type NameResolver } from "./scorecard";
import type { MatchState } from "./state";
import { derivePlayerPerformances, type PlayerMatchPerformance } from "./stats";
import { buildMatchSummary, type SummaryFacts } from "./summary";

/**
 * Compact scoreboard stored in `matches.scoreboard` and pushed over realtime — enough for list cards,
 * the live ticker and the dashboard without shipping the full derived state.
 */
export interface ScoreboardSummary {
  status: MatchState["status"];
  toss: MatchState["toss"];
  innings: {
    inningsNumber: number;
    battingTeamId: string;
    bowlingTeamId: string;
    isSuperOver: boolean;
    runs: number;
    wickets: number;
    overs: string;
    balls: number;
    runRate: number | null;
    target: number | null;
    targetMethod: MatchState["innings"][number]["targetMethod"];
    requiredRuns: number | null;
    ballsRemaining: number | null;
    requiredRunRate: number | null;
    status: MatchState["innings"][number]["status"];
    batters: { playerId: string; name: string; runs: number; balls: number; onStrike: boolean }[];
    bowler: { playerId: string; name: string; overs: string; runs: number; wickets: number } | null;
    recentDeliveries: string[];
  }[];
  currentInningsIndex: number | null;
  result: MatchState["result"];
  resultText: string | null;
  lastSequence: number;
  dls: MatchState["dls"];
  warnings: string[];
}

export interface ProjectionOptions {
  resolve?: NameResolver;
  teamName?: (teamId: string) => string;
  roster?: { teamId: string; playerIds: string[] }[];
  fieldingRules?: FieldingPointsRules;
  performanceRules?: PerformanceRules;
}

export interface MatchProjection {
  state: MatchState;
  scorecard: MatchScorecard;
  scoreboard: ScoreboardSummary;
  performances: PlayerMatchPerformance[];
  awards: MatchAwards;
  summary: SummaryFacts;
}

export function buildScoreboard(state: MatchState, resolve: NameResolver = (id) => id, teamName: (id: string) => string = (id) => id): ScoreboardSummary {
  const bpo = state.config.ballsPerOver;
  const card = buildMatchScorecard(state, resolve);
  return {
    status: state.status,
    toss: state.toss,
    innings: state.innings.map((inn, idx) => {
      const sc = card.innings[idx]!;
      const batters = [inn.strikerId, inn.nonStrikerId]
        .filter((id): id is string => Boolean(id))
        .map((id) => {
          const b = inn.batters[id]!;
          return { playerId: id, name: resolve(id), runs: b.runs, balls: b.balls, onStrike: id === inn.strikerId };
        });
      const bowler = inn.currentBowlerId ? inn.bowlers[inn.currentBowlerId] ?? null : null;
      return {
        inningsNumber: inn.inningsNumber,
        battingTeamId: inn.battingTeamId,
        bowlingTeamId: inn.bowlingTeamId,
        isSuperOver: inn.isSuperOver,
        runs: inn.runs,
        wickets: inn.wickets,
        overs: formatOvers(inn.legalBalls, bpo),
        balls: inn.legalBalls,
        runRate: inn.legalBalls > 0 ? round2((inn.runs * bpo) / inn.legalBalls) : null,
        target: inn.target,
        targetMethod: inn.targetMethod,
        requiredRuns: sc.requiredRuns,
        ballsRemaining: sc.ballsRemaining,
        requiredRunRate: sc.requiredRunRate,
        status: inn.status,
        batters,
        bowler: bowler ? { playerId: bowler.playerId, name: resolve(bowler.playerId), overs: formatOvers(bowler.balls, bpo), runs: bowler.runsConceded, wickets: bowler.wickets } : null,
        recentDeliveries: sc.recentDeliveries,
      };
    }),
    currentInningsIndex: state.currentInningsIndex,
    result: state.result,
    resultText: state.result ? (state.result.type === "win" && state.result.winnerTeamId ? `${teamName(state.result.winnerTeamId)} ${state.result.description}` : state.result.description) : null,
    lastSequence: state.lastSequence,
    dls: state.dls,
    warnings: state.warnings,
  };
}

/**
 * Single entry point used by the API (after every append, inside the same transaction) and by seeds:
 * events → state → scorecard, scoreboard, per-player performances, awards and factual summary.
 */
export function projectMatch(config: MatchConfig, events: readonly (EngineEvent | ScoringEventRecord)[], options: ProjectionOptions = {}): MatchProjection {
  const resolve = options.resolve ?? ((id: string) => id);
  const teamName = options.teamName ?? ((id: string) => id);
  const fieldingRules = options.fieldingRules ?? fieldingRulesById(config.modifiers?.fieldingPointsRuleSetId ?? null);
  const performanceRules = options.performanceRules ?? DEFAULT_PERFORMANCE_RULES;
  const state = deriveMatchState(config, events, { fieldingRules });
  const scorecard = buildMatchScorecard(state, resolve, options.roster);
  const scoreboard = buildScoreboard(state, resolve, teamName);
  const performances = derivePlayerPerformances(state, options.roster ?? [], fieldingRules);
  const awards = applyPointsAndAwards(performances, performanceRules, config.ballsPerOver, { fieldingAffectsAwards: Boolean(config.modifiers?.fieldingPointsCountTowardsResult) });
  const summary = buildMatchSummary(state, resolve, teamName, performances, state.status === "completed" ? awards : null);
  return { state, scorecard, scoreboard, performances, awards, summary };
}
