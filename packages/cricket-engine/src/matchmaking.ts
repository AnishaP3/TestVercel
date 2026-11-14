import type { Availability, PlayingRole, SkillLevel } from "@smart-cricket/types";
import { round2 } from "./overs";

/**
 * SMART PLAY — deterministic, explainable recommendation scoring and team balancing
 * (PDF Module 11, pp. 20–21). No machine learning; every score comes with reasons.
 */

export interface CandidateProfile {
  id: string;
  name: string;
  skillLevel: SkillLevel;
  role: PlayingRole;
  availability: Availability;
  latitude: number | null;
  longitude: number | null;
  city: string | null;
  /** 0–1: share of accepted invitations actually attended. */
  reliability: number | null;
  /** Current performance rating (career rating or 0). */
  rating: number;
  /** Number of past matches with/against the seeker. */
  sharedMatches: number;
}

export interface SeekerContext {
  skillLevel: SkillLevel;
  rolesNeeded: PlayingRole[];
  availability: Availability;
  latitude: number | null;
  longitude: number | null;
  city: string | null;
  maxDistanceKm: number;
}

const SKILL_RANK: Record<SkillLevel, number> = { beginner: 0, social: 1, club: 2, competitive: 3, elite: 4 };

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export interface RecommendationScore {
  id: string;
  score: number;
  reasons: string[];
  distanceKm: number | null;
}

export function scoreCandidate(seeker: SeekerContext, c: CandidateProfile): RecommendationScore {
  const reasons: string[] = [];
  let score = 0;

  // Skill compatibility (30)
  const diff = Math.abs(SKILL_RANK[seeker.skillLevel] - SKILL_RANK[c.skillLevel]);
  const skill = Math.max(0, 30 - diff * 10);
  score += skill;
  reasons.push(diff === 0 ? "Same skill level" : diff === 1 ? "Adjacent skill level" : "Different skill level");

  // Location (25)
  let distanceKm: number | null = null;
  if (seeker.latitude !== null && seeker.longitude !== null && c.latitude !== null && c.longitude !== null) {
    distanceKm = round2(haversineKm(seeker.latitude, seeker.longitude, c.latitude, c.longitude));
    const loc = distanceKm <= seeker.maxDistanceKm ? 25 * (1 - distanceKm / Math.max(seeker.maxDistanceKm, 1)) : 0;
    score += loc;
    reasons.push(distanceKm <= seeker.maxDistanceKm ? `${distanceKm} km away` : `Beyond ${seeker.maxDistanceKm} km`);
  } else if (seeker.city && c.city && seeker.city.toLowerCase() === c.city.toLowerCase()) {
    score += 20;
    reasons.push("Same city");
  } else {
    reasons.push("Location unknown");
  }

  // Availability (15)
  if (c.availability === "unavailable") reasons.push("Currently unavailable");
  else if (c.availability === seeker.availability || c.availability === "flexible" || seeker.availability === "flexible") {
    score += 15;
    reasons.push("Availability matches");
  } else {
    score += 5;
    reasons.push("Availability differs");
  }

  // Role fit (15)
  if (seeker.rolesNeeded.length === 0) {
    score += 8;
  } else if (seeker.rolesNeeded.includes(c.role)) {
    score += 15;
    reasons.push(`Fills needed role: ${c.role.replace(/_/g, " ")}`);
  } else if (c.role === "all_rounder" || (c.role === "wicketkeeper_batter" && seeker.rolesNeeded.includes("wicketkeeper"))) {
    score += 10;
    reasons.push("Versatile role");
  }

  // Reliability (10)
  if (c.reliability !== null) {
    score += 10 * c.reliability;
    reasons.push(`${Math.round(c.reliability * 100)}% attendance`);
  } else {
    score += 5;
  }

  // Match history (5)
  if (c.sharedMatches > 0) {
    score += Math.min(5, c.sharedMatches);
    reasons.push(`${c.sharedMatches} previous match${c.sharedMatches === 1 ? "" : "es"} together`);
  }

  return { id: c.id, score: round2(score), reasons, distanceKm };
}

export function rankCandidates(seeker: SeekerContext, candidates: readonly CandidateProfile[], limit = 20): RecommendationScore[] {
  return candidates
    .map((c) => scoreCandidate(seeker, c))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/* ───────────────────────────── team balancing ───────────────────────────── */

export interface BalancePlayer {
  id: string;
  name: string;
  rating: number;
  role: PlayingRole;
}

export interface BalancedTeam {
  index: number;
  playerIds: string[];
  totalRating: number;
  roles: Record<PlayingRole, number>;
}

export interface BalanceResult {
  teams: BalancedTeam[];
  ratingSpread: number;
  explanation: string[];
}

const emptyRoles = (): Record<PlayingRole, number> => ({ batter: 0, bowler: 0, all_rounder: 0, wicketkeeper: 0, wicketkeeper_batter: 0 });

/**
 * Snake draft by rating with role spreading; locked players (captain adjustments) are honoured first.
 * Deterministic for the same input order.
 */
export function balanceTeams(players: readonly BalancePlayer[], teamCount = 2, locks: readonly { playerId: string; team: number }[] = []): BalanceResult {
  const teams: BalancedTeam[] = Array.from({ length: teamCount }, (_, i) => ({ index: i, playerIds: [], totalRating: 0, roles: emptyRoles() }));
  const byId = new Map(players.map((p) => [p.id, p]));
  const assigned = new Set<string>();
  const explanation: string[] = [];

  for (const lock of locks) {
    const p = byId.get(lock.playerId);
    const t = teams[lock.team];
    if (!p || !t || assigned.has(p.id)) continue;
    t.playerIds.push(p.id);
    t.totalRating += p.rating;
    t.roles[p.role] += 1;
    assigned.add(p.id);
    explanation.push(`${p.name} locked to team ${lock.team + 1}`);
  }

  // Wicketkeepers first so each team gets one where possible, then by rating.
  const remaining = players.filter((p) => !assigned.has(p.id));
  const keepers = remaining.filter((p) => p.role === "wicketkeeper" || p.role === "wicketkeeper_batter").sort((a, b) => b.rating - a.rating);
  const others = remaining.filter((p) => !(p.role === "wicketkeeper" || p.role === "wicketkeeper_batter")).sort((a, b) => b.rating - a.rating);

  const weakestTeam = (preferNoRole?: PlayingRole) => {
    const sorted = [...teams].sort((a, b) => a.playerIds.length - b.playerIds.length || a.totalRating - b.totalRating);
    if (preferNoRole) {
      const without = sorted.filter((t) => t.roles[preferNoRole] === 0 && (preferNoRole !== "wicketkeeper" || t.roles.wicketkeeper_batter === 0));
      if (without.length > 0) return without[0]!;
    }
    return sorted[0]!;
  };

  for (const k of keepers) {
    const t = weakestTeam("wicketkeeper");
    t.playerIds.push(k.id);
    t.totalRating += k.rating;
    t.roles[k.role] += 1;
  }
  // Snake draft for the rest: assign each next-best player to the team with the lowest total rating
  // among teams with the fewest players (keeps sizes equal and ratings close).
  for (const p of others) {
    const minSize = Math.min(...teams.map((t) => t.playerIds.length));
    const candidates = teams.filter((t) => t.playerIds.length === minSize);
    const roleNeedy = candidates.filter((t) => (p.role === "bowler" ? t.roles.bowler <= Math.min(...candidates.map((c) => c.roles.bowler)) : true));
    const pool = roleNeedy.length > 0 ? roleNeedy : candidates;
    const target = pool.sort((a, b) => a.totalRating - b.totalRating)[0]!;
    target.playerIds.push(p.id);
    target.totalRating += p.rating;
    target.roles[p.role] += 1;
  }

  const ratings = teams.map((t) => t.totalRating);
  const spread = round2(Math.max(...ratings) - Math.min(...ratings));
  explanation.push(`Players drafted by rating with wicketkeepers and bowlers spread across teams; rating spread ${spread}`);
  return { teams, ratingSpread: spread, explanation };
}
