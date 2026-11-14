import type { CareerStats, MatchFormat, PlayingRole, VerificationLevel } from "@smart-cricket/types";
import { aggregateBatting, aggregateBowling, aggregateFielding, careerRating, type PerformanceLike, type RatedMatch } from "@smart-cricket/cricket-engine";
import type { Db } from "../../db/pool";
import { many, one } from "../../db/sql";

interface PerfRow {
  matchId: string;
  format: MatchFormat;
  verification: VerificationLevel;
  matchDate: string;
  competitionLevel: RatedMatch["competitionLevel"];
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
  catches: number;
  runOutsDirect: number;
  runOutsAssisted: number;
  stumpings: number;
  droppedCatches: number;
  misfields: number;
  runsSaved: number;
  boundarySaves: number;
  successfulThrows: number;
  wicketkeepingContributions: number;
  fieldingPoints: number;
  battingPoints: number;
  bowlingPoints: number;
  totalPoints: number;
  isPlayerOfTheMatch: boolean;
}

const ALL_LEVELS: VerificationLevel[] = ["self_reported", "scorer_verified", "organizer_verified", "officially_certified"];

export async function performanceRows(db: Db, playerId: string, filter: { format?: MatchFormat | "all"; verification?: VerificationLevel[] } = {}): Promise<PerfRow[]> {
  const levels = filter.verification?.length ? filter.verification : ALL_LEVELS;
  const params: unknown[] = [playerId, levels];
  let sql = `select * from public.player_match_performances where player_id = $1 and verification = any($2::verification_level[])`;
  if (filter.format && filter.format !== "all") {
    params.push(filter.format);
    sql += ` and format = $${params.length}`;
  }
  sql += " order by match_date desc";
  return many<PerfRow>(db, sql, params);
}

function toPerformanceLike(r: PerfRow): PerformanceLike {
  return {
    batted: r.batted,
    battingInnings: r.battingInnings,
    runs: r.runs,
    ballsFaced: r.ballsFaced,
    fours: r.fours,
    sixes: r.sixes,
    notOut: r.notOut,
    highestInningsRuns: r.highestInningsRuns,
    bowled: r.bowled,
    ballsBowled: r.ballsBowled,
    runsConceded: r.runsConceded,
    wickets: r.wickets,
    maidens: r.maidens,
    wides: r.wides,
    noBalls: r.noBalls,
    hatTricks: r.hatTricks,
    fielding: {
      catches: r.catches,
      runOutsDirect: r.runOutsDirect,
      runOutsAssisted: r.runOutsAssisted,
      stumpings: r.stumpings,
      droppedCatches: r.droppedCatches,
      misfields: r.misfields,
      runsSaved: r.runsSaved,
      boundarySaves: r.boundarySaves,
      successfulThrows: r.successfulThrows,
      wicketkeepingContributions: r.wicketkeepingContributions,
      fieldingPoints: Number(r.fieldingPoints),
    },
  };
}

/** Career statistics derived from per-match performance rows (never from user-typed totals). */
/**
 * Career statistics for the dashboard: the all-format aggregate plus one entry per format the player has
 * actually appeared in. Computed from scored performances (never from the cached table) so it is always
 * consistent with `/players/:id/stats`.
 */
export async function careerStatsByFormat(db: Db, playerId: string): Promise<{ all: CareerStats; byFormat: CareerStats[] }> {
  const formats = await many<{ format: MatchFormat }>(db, "select distinct format from public.player_match_performances where player_id = $1 order by format", [playerId]);
  const [all, ...byFormat] = await Promise.all([careerStatsFor(db, playerId), ...formats.map((f) => careerStatsFor(db, playerId, { format: f.format }))]);
  return { all: all!, byFormat };
}

export async function careerStatsFor(db: Db, playerId: string, filter: { format?: MatchFormat | "all"; verification?: VerificationLevel[] } = {}): Promise<CareerStats> {
  const rows = await performanceRows(db, playerId, filter);
  const likes = rows.map(toPerformanceLike);
  return {
    playerId,
    format: filter.format ?? "all",
    verificationFilter: filter.verification?.length ? filter.verification : ALL_LEVELS,
    matches: rows.length,
    batting: aggregateBatting(likes),
    bowling: aggregateBowling(likes),
    fielding: aggregateFielding(likes),
    performancePoints: round2(rows.reduce((s, r) => s + Number(r.totalPoints), 0)),
    battingPoints: round2(rows.reduce((s, r) => s + Number(r.battingPoints), 0)),
    bowlingPoints: round2(rows.reduce((s, r) => s + Number(r.bowlingPoints), 0)),
    playerOfTheMatchAwards: rows.filter((r) => r.isPlayerOfTheMatch).length,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Persist the per-(format, verification) aggregates used by directories and leaderboards, plus the career rating. */
/**
 * Rebuilds the career-stat cache for every player who has scored performances but no cached rows
 * (e.g. freshly seeded demo data or a restored database). Idempotent; safe to run on every boot.
 */
export async function warmCareerStatsCache(db: Db): Promise<number> {
  const stale = await many<{ playerId: string }>(
    db,
    `select distinct pmp.player_id from public.player_match_performances pmp
      where not exists (select 1 from public.player_career_stats cs where cs.player_id = pmp.player_id)`,
  );
  for (const row of stale) await recomputeCareerStats(db, row.playerId);
  return stale.length;
}

export async function recomputeCareerStats(db: Db, playerId: string): Promise<void> {
  const rows = await performanceRows(db, playerId);
  const groups = new Map<string, PerfRow[]>();
  for (const r of rows) {
    const key = `${r.format}|${r.verification}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  await db.query("delete from public.player_career_stats where player_id = $1", [playerId]);
  for (const [key, group] of groups) {
    const [format, verification] = key.split("|") as [MatchFormat, VerificationLevel];
    const likes = group.map(toPerformanceLike);
    const bat = aggregateBatting(likes);
    const bowl = aggregateBowling(likes);
    const field = aggregateFielding(likes);
    await db.query(
      `insert into public.player_career_stats (player_id, format, verification, matches, batting_innings, not_outs, runs, balls_faced, highest_score, highest_score_not_out, fours, sixes, fifties, hundreds, ducks,
         bowling_innings, balls_bowled, runs_conceded, wickets, maidens, best_figures_wickets, best_figures_runs, five_wicket_hauls, hat_tricks, wides, no_balls,
         catches, run_outs_direct, run_outs_assisted, stumpings, dropped_catches, misfields, runs_saved, boundary_saves, successful_throws, wicketkeeping_contributions, fielding_points,
         batting_points, bowling_points, performance_points, player_of_the_match_awards, updated_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36,$37,$38,$39,$40,$41, now())`,
      [
        playerId, format, verification, group.length, bat.innings, bat.notOuts, bat.runs, bat.ballsFaced, bat.highestScore, bat.highestScoreNotOut, bat.fours, bat.sixes, bat.fifties, bat.hundreds, bat.ducks,
        bowl.innings, bowl.balls, bowl.runsConceded, bowl.wickets, bowl.maidens, bowl.bestFiguresWickets, bowl.bestFiguresRuns, bowl.fiveWicketHauls, bowl.hatTricks, bowl.wides, bowl.noBalls,
        field.catches, field.runOutsDirect, field.runOutsAssisted, field.stumpings, field.droppedCatches, field.misfields, field.runsSaved, field.boundarySaves, field.successfulThrows, field.wicketkeepingContributions, field.fieldingPoints,
        round2(group.reduce((s, r) => s + Number(r.battingPoints), 0)), round2(group.reduce((s, r) => s + Number(r.bowlingPoints), 0)), round2(group.reduce((s, r) => s + Number(r.totalPoints), 0)), group.filter((r) => r.isPlayerOfTheMatch).length,
      ],
    );
  }

  const profile = await one<{ primaryRole: PlayingRole }>(db, "select primary_role from public.player_profiles where user_id = $1", [playerId]);
  if (profile) {
    const rated: RatedMatch[] = rows.map((r) => ({
      matchDate: r.matchDate,
      format: r.format,
      competitionLevel: r.competitionLevel,
      verification: r.verification,
      oppositionRating: null,
      battingPoints: Number(r.battingPoints),
      bowlingPoints: Number(r.bowlingPoints),
      fieldingPoints: Number(r.fieldingPoints),
    }));
    const rating = careerRating(rated, profile.primaryRole);
    await db.query("update public.player_profiles set career_rating = $2, career_rating_breakdown = $3 where user_id = $1", [playerId, rating.rating, JSON.stringify(rating)]);
  }
}
