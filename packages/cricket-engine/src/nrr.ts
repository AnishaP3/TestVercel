import { round3 } from "./overs";
import type { InningsState, MatchState } from "./state";

/**
 * Net Run Rate — all arithmetic is in balls, never decimal overs.
 * NRR = (runs scored / overs faced) − (runs conceded / overs bowled),
 * where a side bowled out is deemed to have faced its full quota of overs.
 */

export interface NrrTotals {
  runsFor: number;
  ballsFaced: number;
  runsAgainst: number;
  ballsBowled: number;
}

export interface NrrRules {
  ballsPerOver: number;
  /** When all out, count the full (possibly revised) quota of balls. ICC standard = true. */
  allOutCountsFullQuota: boolean;
  /** Exclude matches with no result / abandoned (standard). */
  excludeNoResult: boolean;
  /** For DLS-affected matches, use revised quotas/targets per ICC playing conditions. */
  useRevisedQuotaWhenReduced: boolean;
}

export const DEFAULT_NRR_RULES: NrrRules = {
  ballsPerOver: 6,
  allOutCountsFullQuota: true,
  excludeNoResult: true,
  useRevisedQuotaWhenReduced: true,
};

export function computeNrr(t: NrrTotals, ballsPerOver = 6): number | null {
  if (t.ballsFaced === 0 && t.ballsBowled === 0) return null;
  const forRate = t.ballsFaced > 0 ? t.runsFor / (t.ballsFaced / ballsPerOver) : 0;
  const againstRate = t.ballsBowled > 0 ? t.runsAgainst / (t.ballsBowled / ballsPerOver) : 0;
  return round3(forRate - againstRate);
}

/** Balls to count for an innings under NRR rules. */
export function inningsBallsForNrr(inn: Pick<InningsState, "legalBalls" | "endReason" | "oversLimitBalls" | "scheduledBalls" | "wickets">, rules: NrrRules = DEFAULT_NRR_RULES): number {
  if (rules.allOutCountsFullQuota && inn.endReason === "all_out") {
    const quota = rules.useRevisedQuotaWhenReduced ? inn.oversLimitBalls : inn.scheduledBalls;
    if (quota !== null) return quota;
  }
  return inn.legalBalls;
}

export interface MatchNrrContribution {
  teamId: string;
  runsFor: number;
  ballsFaced: number;
  runsAgainst: number;
  ballsBowled: number;
}

/**
 * Per-team NRR contribution from one completed match. Returns [] for no-result/abandoned matches
 * when `excludeNoResult` is set. Super overs are excluded (ICC).
 * For DLS-affected matches where the chasing side's target was revised, the side batting first is
 * credited with (target − 1) runs from the revised number of overs (ICC playing conditions 16.10.3).
 */
export function matchNrrContributions(state: MatchState, rules: NrrRules = DEFAULT_NRR_RULES): MatchNrrContribution[] {
  if (!state.result) return [];
  if (rules.excludeNoResult && (state.result.type === "no_result" || state.result.type === "abandoned")) return [];
  const main = state.innings.filter((i) => !i.isSuperOver);
  if (main.length < 2) return [];
  const first = main[0]!;
  const second = main[1]!;

  let firstRuns = first.runs;
  let firstBalls = inningsBallsForNrr(first, rules);
  const secondRuns = second.runs;
  const secondBalls = inningsBallsForNrr(second, rules);

  if (second.targetMethod && second.targetMethod !== "standard" && second.target !== null && second.oversLimitBalls !== null) {
    firstRuns = second.target - 1;
    firstBalls = second.oversLimitBalls;
  }

  return [
    { teamId: first.battingTeamId, runsFor: firstRuns, ballsFaced: firstBalls, runsAgainst: secondRuns, ballsBowled: secondBalls },
    { teamId: second.battingTeamId, runsFor: secondRuns, ballsFaced: secondBalls, runsAgainst: firstRuns, ballsBowled: firstBalls },
  ];
}

export function addTotals(a: NrrTotals, b: Omit<MatchNrrContribution, "teamId">): NrrTotals {
  return {
    runsFor: a.runsFor + b.runsFor,
    ballsFaced: a.ballsFaced + b.ballsFaced,
    runsAgainst: a.runsAgainst + b.runsAgainst,
    ballsBowled: a.ballsBowled + b.ballsBowled,
  };
}

/* ───────────────────────────── scenarios ───────────────────────────── */

export interface ProjectedNrrInput {
  current: NrrTotals;
  /** Hypothetical result to add. */
  scenario: { runsFor: number; ballsFaced: number; runsAgainst: number; ballsBowled: number };
  ballsPerOver?: number;
}

export function projectedNrr(input: ProjectedNrrInput): number | null {
  return computeNrr(addTotals(input.current, input.scenario), input.ballsPerOver ?? 6);
}

export interface BattingFirstRequirement {
  /** Team scored `runsFor` in `ballsFaced`; opponent will face `opponentBalls` (full quota). */
  maxOpponentRuns: number | null;
  achievable: boolean;
  explanation: string;
}

/**
 * Batting first: we scored S in B balls. To reach `targetNrr`, the opponent (using their full quota
 * of `opponentBalls`) must be restricted to at most X runs. Solve for X.
 */
export function requiredRestriction(current: NrrTotals, runsFor: number, ballsFaced: number, opponentBalls: number, targetNrr: number, ballsPerOver = 6): BattingFirstRequirement {
  const totalFor = current.runsFor + runsFor;
  const totalFaced = current.ballsFaced + ballsFaced;
  const forRate = totalFaced > 0 ? totalFor / (totalFaced / ballsPerOver) : 0;
  const requiredAgainstRate = forRate - targetNrr;
  const totalBowled = current.ballsBowled + opponentBalls;
  const maxTotalAgainst = requiredAgainstRate * (totalBowled / ballsPerOver);
  const maxOpponentRuns = Math.floor(maxTotalAgainst - current.runsAgainst);
  if (maxOpponentRuns < 0) {
    return { maxOpponentRuns: null, achievable: false, explanation: `Even bowling the opponent out for 0 would leave NRR below ${targetNrr}` };
  }
  return {
    maxOpponentRuns,
    achievable: true,
    explanation: `Restrict the opponent to ${maxOpponentRuns} or fewer runs in ${opponentBalls / ballsPerOver} overs (or bowl them out) to reach NRR ${targetNrr}`,
  };
}

export interface ChaseRequirement {
  /** Latest ball (1-based count of legal balls faced) by which the target must be reached. */
  maxBalls: number | null;
  achievable: boolean;
  explanation: string;
}

/**
 * Chasing: opponent scored `opponentRuns` in `opponentBalls`; we need `target` runs. To reach `targetNrr`
 * we must finish the chase within N balls. Solve for N (the chase-time calculation).
 * The chasing side's runs are taken as exactly `target` (finishing with a boundary may add extra runs, which only helps).
 */
export function requiredChaseBalls(current: NrrTotals, opponentRuns: number, opponentBalls: number, target: number, maxBalls: number, targetNrr: number, ballsPerOver = 6): ChaseRequirement {
  const totalAgainst = current.runsAgainst + opponentRuns;
  const totalBowled = current.ballsBowled + opponentBalls;
  const againstRate = totalBowled > 0 ? totalAgainst / (totalBowled / ballsPerOver) : 0;
  const requiredForRate = targetNrr + againstRate;
  const totalFor = current.runsFor + target;
  if (requiredForRate <= 0) {
    return { maxBalls, achievable: true, explanation: `Any successful chase within ${maxBalls / ballsPerOver} overs reaches NRR ${targetNrr}` };
  }
  const maxTotalFacedBalls = (totalFor / requiredForRate) * ballsPerOver;
  const allowedBalls = Math.floor(maxTotalFacedBalls - current.ballsFaced);
  if (allowedBalls < 1) {
    return { maxBalls: null, achievable: false, explanation: `The target cannot be chased quickly enough to reach NRR ${targetNrr}` };
  }
  const capped = Math.min(allowedBalls, maxBalls);
  return {
    maxBalls: capped,
    achievable: true,
    explanation: `Chase ${target} within ${Math.floor(capped / ballsPerOver)}.${capped % ballsPerOver} overs to reach NRR ${targetNrr}`,
  };
}

/**
 * Victory-margin scenario: how many runs must we win by (batting first, both sides using full quota) to reach target NRR.
 */
export function requiredVictoryMargin(current: NrrTotals, quotaBalls: number, ourRuns: number, targetNrr: number, ballsPerOver = 6): { minMargin: number | null; explanation: string } {
  const r = requiredRestriction(current, ourRuns, quotaBalls, quotaBalls, targetNrr, ballsPerOver);
  if (!r.achievable || r.maxOpponentRuns === null) return { minMargin: null, explanation: r.explanation };
  const margin = ourRuns - r.maxOpponentRuns;
  return { minMargin: margin, explanation: `Win by at least ${margin} run${margin === 1 ? "" : "s"} (opponent ≤ ${r.maxOpponentRuns}) to reach NRR ${targetNrr}` };
}
