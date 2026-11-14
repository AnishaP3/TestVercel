import type { CompetitionLevel, MatchFormat, PlayingRole, VerificationLevel } from "@smart-cricket/types";
import { DEFAULT_FIELDING_RULES, type FieldingPointsRules } from "./fielding";
import { round2 } from "./overs";
import type { PlayerMatchPerformance } from "./stats";

/**
 * Configurable, transparent performance-points rules (PDF Module 6, pp. 13–14).
 * Every number here is a parameter; organizers can store alternative rule sets.
 */
export interface PerformanceRules {
  id: string;
  name: string;
  batting: {
    pointsPerRun: number;
    pointsPerFour: number;
    pointsPerSix: number;
    /** Bonuses on reaching milestones (cumulative: 50 and 100 both apply at 100+). */
    bonusAt30: number;
    bonusAt50: number;
    bonusAt100: number;
    duckPenalty: number;
    /** Strike-rate bonus/penalty applied only when at least `strikeRateMinBalls` were faced. */
    strikeRateMinBalls: number;
    strikeRateBands: { min: number; points: number }[];
  };
  bowling: {
    pointsPerWicket: number;
    pointsPerMaiden: number;
    pointsPerDot: number;
    bonusAt3Wickets: number;
    bonusAt5Wickets: number;
    hatTrickBonus: number;
    /** Economy bonus/penalty applied only when at least `economyMinBalls` were bowled. */
    economyMinBalls: number;
    economyBands: { max: number; points: number }[];
    lbwOrBowledBonus: number;
  };
  fielding: FieldingPointsRules;
  /** Weight multipliers applied to a match's points when building a career rating. */
  careerWeights: {
    byVerification: Record<VerificationLevel, number>;
    byCompetitionLevel: Record<CompetitionLevel, number>;
    byFormat: Record<MatchFormat, number>;
    /** Multiplier for recent matches (index 0 = most recent). Older than the array → last value. */
    recencyDecay: number[];
    /** Opposition strength multiplier range: 1 + k × (oppositionRating − 1000)/1000, clamped. */
    oppositionStrengthK: number;
    roleBalance: Record<PlayingRole, { batting: number; bowling: number; fielding: number }>;
  };
}

export const DEFAULT_PERFORMANCE_RULES: PerformanceRules = {
  id: "default",
  name: "SMART CRICKET default rating (configurable)",
  batting: {
    pointsPerRun: 1,
    pointsPerFour: 1,
    pointsPerSix: 2,
    bonusAt30: 5,
    bonusAt50: 10,
    bonusAt100: 25,
    duckPenalty: -3,
    strikeRateMinBalls: 10,
    strikeRateBands: [
      { min: 170, points: 8 },
      { min: 140, points: 5 },
      { min: 110, points: 2 },
      { min: 80, points: 0 },
      { min: 60, points: -2 },
      { min: 0, points: -4 },
    ],
  },
  bowling: {
    pointsPerWicket: 20,
    pointsPerMaiden: 8,
    pointsPerDot: 0.5,
    bonusAt3Wickets: 8,
    bonusAt5Wickets: 20,
    hatTrickBonus: 25,
    economyMinBalls: 12,
    economyBands: [
      { max: 4, points: 8 },
      { max: 6, points: 5 },
      { max: 8, points: 2 },
      { max: 10, points: 0 },
      { max: 12, points: -2 },
      { max: Infinity, points: -4 },
    ],
    lbwOrBowledBonus: 2,
  },
  fielding: DEFAULT_FIELDING_RULES,
  careerWeights: {
    byVerification: { self_reported: 0.5, scorer_verified: 1, organizer_verified: 1.1, officially_certified: 1.25 },
    byCompetitionLevel: { social: 0.8, club: 1, district: 1.1, regional: 1.2, national: 1.35, international: 1.5 },
    byFormat: { t10: 0.9, t20: 1, odi: 1.1, test: 1.2, the_hundred: 1, custom: 0.85 },
    recencyDecay: [1, 1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6],
    oppositionStrengthK: 0.25,
    roleBalance: {
      batter: { batting: 1, bowling: 0.8, fielding: 1 },
      bowler: { batting: 0.8, bowling: 1, fielding: 1 },
      all_rounder: { batting: 1, bowling: 1, fielding: 1 },
      wicketkeeper: { batting: 0.9, bowling: 0.5, fielding: 1.2 },
      wicketkeeper_batter: { batting: 1, bowling: 0.5, fielding: 1.15 },
    },
  },
};

export interface PointsBreakdown {
  batting: { base: number; boundaries: number; milestones: number; strikeRate: number; total: number };
  bowling: { wickets: number; maidens: number; dots: number; milestones: number; economy: number; total: number };
  fielding: { total: number };
  total: number;
}

export function battingPoints(p: Pick<PlayerMatchPerformance, "batted" | "runs" | "fours" | "sixes" | "ballsFaced" | "notOut" | "highestInningsRuns">, rules: PerformanceRules = DEFAULT_PERFORMANCE_RULES): PointsBreakdown["batting"] {
  if (!p.batted) return { base: 0, boundaries: 0, milestones: 0, strikeRate: 0, total: 0 };
  const r = rules.batting;
  const base = p.runs * r.pointsPerRun;
  const boundaries = p.fours * r.pointsPerFour + p.sixes * r.pointsPerSix;
  let milestones = 0;
  if (p.highestInningsRuns >= 30) milestones += r.bonusAt30;
  if (p.highestInningsRuns >= 50) milestones += r.bonusAt50;
  if (p.highestInningsRuns >= 100) milestones += r.bonusAt100;
  if (p.runs === 0 && !p.notOut) milestones += r.duckPenalty;
  let strikeRate = 0;
  if (p.ballsFaced >= r.strikeRateMinBalls) {
    const sr = (p.runs / p.ballsFaced) * 100;
    const band = r.strikeRateBands.find((b) => sr >= b.min);
    strikeRate = band?.points ?? 0;
  }
  const total = round2(base + boundaries + milestones + strikeRate);
  return { base, boundaries, milestones, strikeRate, total };
}

export function bowlingPoints(p: Pick<PlayerMatchPerformance, "bowled" | "wickets" | "maidens" | "dots" | "ballsBowled" | "runsConceded" | "hatTricks">, rules: PerformanceRules = DEFAULT_PERFORMANCE_RULES, ballsPerOver = 6): PointsBreakdown["bowling"] {
  if (!p.bowled) return { wickets: 0, maidens: 0, dots: 0, milestones: 0, economy: 0, total: 0 };
  const r = rules.bowling;
  const wickets = p.wickets * r.pointsPerWicket;
  const maidens = p.maidens * r.pointsPerMaiden;
  const dots = p.dots * r.pointsPerDot;
  let milestones = 0;
  if (p.wickets >= 3) milestones += r.bonusAt3Wickets;
  if (p.wickets >= 5) milestones += r.bonusAt5Wickets;
  milestones += p.hatTricks * r.hatTrickBonus;
  let economy = 0;
  if (p.ballsBowled >= r.economyMinBalls) {
    const econ = p.runsConceded / (p.ballsBowled / ballsPerOver);
    const band = r.economyBands.find((b) => econ < b.max || (b.max === Infinity));
    economy = band?.points ?? 0;
  }
  const total = round2(wickets + maidens + dots + milestones + economy);
  return { wickets, maidens, dots, milestones, economy, total };
}

export function computeMatchPoints(p: PlayerMatchPerformance, rules: PerformanceRules = DEFAULT_PERFORMANCE_RULES, ballsPerOver = 6): PointsBreakdown {
  const batting = battingPoints(p, rules);
  const bowling = bowlingPoints(p, rules, ballsPerOver);
  const fielding = { total: round2(p.fielding.fieldingPoints) };
  return { batting, bowling, fielding, total: round2(batting.total + bowling.total + fielding.total) };
}

export interface MatchAwards {
  bestBatter: string | null;
  bestBowler: string | null;
  bestFielder: string | null;
  bestAllRounder: string | null;
  /** Highest total points — the "Smart Impact Player" / Player of the Match. */
  smartImpactPlayer: string | null;
}

/** Apply points to every performance (mutates) and determine awards. */
export function applyPointsAndAwards(perfs: PlayerMatchPerformance[], rules: PerformanceRules = DEFAULT_PERFORMANCE_RULES, ballsPerOver = 6, options: { fieldingAffectsAwards?: boolean } = {}): MatchAwards {
  const fieldingAffectsAwards = options.fieldingAffectsAwards ?? true;
  for (const p of perfs) {
    const b = computeMatchPoints(p, rules, ballsPerOver);
    p.battingPoints = b.batting.total;
    p.bowlingPoints = b.bowling.total;
    p.fieldingPoints = b.fielding.total;
    p.totalPoints = fieldingAffectsAwards ? b.total : round2(b.batting.total + b.bowling.total);
  }
  const top = (score: (p: PlayerMatchPerformance) => number, filter: (p: PlayerMatchPerformance) => boolean = () => true) => {
    let best: PlayerMatchPerformance | null = null;
    for (const p of perfs) {
      if (!filter(p)) continue;
      if (!best || score(p) > score(best)) best = p;
    }
    return best && score(best) > 0 ? best.playerId : null;
  };
  const awards: MatchAwards = {
    bestBatter: top((p) => p.battingPoints, (p) => p.batted),
    bestBowler: top((p) => p.bowlingPoints, (p) => p.bowled),
    bestFielder: top((p) => p.fielding.fieldingPoints),
    bestAllRounder: top((p) => (p.batted && p.bowled ? Math.min(p.battingPoints, p.bowlingPoints) * 2 + p.fieldingPoints : 0), (p) => p.batted && p.bowled),
    smartImpactPlayer: top((p) => p.totalPoints),
  };
  for (const p of perfs) p.isPlayerOfTheMatch = p.playerId === awards.smartImpactPlayer;
  return awards;
}

/* ───────────────────────────── career rating ───────────────────────────── */

export interface RatedMatch {
  matchDate: string;
  format: MatchFormat;
  competitionLevel: CompetitionLevel;
  verification: VerificationLevel;
  /** Opposition team rating (1000 = average). */
  oppositionRating: number | null;
  battingPoints: number;
  bowlingPoints: number;
  fieldingPoints: number;
}

export interface CareerRating {
  rating: number;
  battingRating: number;
  bowlingRating: number;
  fieldingRating: number;
  matchesConsidered: number;
  verifiedMatches: number;
  explanation: string[];
}

/**
 * Long-term rating = weighted mean of per-match points × 10, where weights account for format,
 * competition level, verification, recency and opposition strength, balanced by player role.
 */
export function careerRating(matches: readonly RatedMatch[], role: PlayingRole, rules: PerformanceRules = DEFAULT_PERFORMANCE_RULES): CareerRating {
  const sorted = [...matches].sort((a, b) => (a.matchDate < b.matchDate ? 1 : -1));
  const w = rules.careerWeights;
  const balance = w.roleBalance[role];
  let num = 0;
  let bat = 0;
  let bowl = 0;
  let field = 0;
  let den = 0;
  sorted.forEach((m, index) => {
    const recency = w.recencyDecay[Math.min(index, w.recencyDecay.length - 1)] ?? 0.5;
    const opp = m.oppositionRating === null ? 1 : Math.min(1.5, Math.max(0.5, 1 + (w.oppositionStrengthK * (m.oppositionRating - 1000)) / 1000));
    const weight = recency * w.byVerification[m.verification] * w.byCompetitionLevel[m.competitionLevel] * w.byFormat[m.format] * opp;
    bat += m.battingPoints * balance.batting * weight;
    bowl += m.bowlingPoints * balance.bowling * weight;
    field += m.fieldingPoints * balance.fielding * weight;
    num += (m.battingPoints * balance.batting + m.bowlingPoints * balance.bowling + m.fieldingPoints * balance.fielding) * weight;
    den += weight;
  });
  const verified = matches.filter((m) => m.verification !== "self_reported").length;
  // Confidence scales with the number of verified matches (full confidence at 10).
  const confidence = Math.min(1, 0.4 + 0.06 * verified);
  const scale = den > 0 ? (10 * confidence) / den : 0;
  return {
    rating: round2(num * scale),
    battingRating: round2(bat * scale),
    bowlingRating: round2(bowl * scale),
    fieldingRating: round2(field * scale),
    matchesConsidered: matches.length,
    verifiedMatches: verified,
    explanation: [
      `Weighted mean of per-match points over ${matches.length} match(es)`,
      `Recency decay ${w.recencyDecay[0]} → ${w.recencyDecay[w.recencyDecay.length - 1]}`,
      `Verification weights: self-reported ×${w.byVerification.self_reported}, scorer ×${w.byVerification.scorer_verified}, organizer ×${w.byVerification.organizer_verified}, certified ×${w.byVerification.officially_certified}`,
      `Role balance (${role}): batting ×${balance.batting}, bowling ×${balance.bowling}, fielding ×${balance.fielding}`,
      `Confidence ${Math.round(confidence * 100)}% from ${verified} verified match(es)`,
    ],
  };
}
