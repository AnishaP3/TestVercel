import type { AppendEventInput, MatchConfig, MatchStatus, ScoringEventPayload, StandingsRules, VerificationLevel } from "@smart-cricket/types";
import {
  buildMatchScorecard,
  computeStandings,
  deriveMatchState,
  matchNrrContributions,
  milestonesForPerformance,
  projectMatch,
  validateEvent,
  type EngineEvent,
  type MatchProjection,
  type MatchState,
  type StandingsMatchResult,
} from "@smart-cricket/cricket-engine";
import type { AuthUser } from "../../auth/users";
import type { AppContext } from "../../context";
import { withTransaction, type Db, type Tx } from "../../db/pool";
import { many, one } from "../../db/sql";
import { audit } from "../../lib/audit";
import { conflict, notFound, unprocessable } from "../../lib/errors";
import { notify } from "../../lib/notify";
import { recomputeCareerStats } from "../statistics/service";

export interface MatchRow {
  id: string;
  title: string | null;
  createdBy: string;
  teamAId: string;
  teamBId: string;
  tournamentId: string | null;
  fixtureId: string | null;
  venueId: string | null;
  status: MatchStatus;
  format: MatchConfig["format"];
  oversPerInnings: number | null;
  ballsPerOver: number;
  playersPerSide: number;
  inningsPerSide: 1 | 2;
  maxOversPerBowler: number | null;
  freeHitOnNoBall: boolean;
  noBallRuns: number;
  wideRuns: number;
  superOverOnTie: boolean;
  superOverBalls: number;
  modifiers: MatchConfig["modifiers"];
  performanceRuleSetId: string | null;
  scheduledAt: string;
  verification: VerificationLevel;
  lastSequence: number;
  stateCache: MatchState | null;
  scoreboard: unknown;
  stateVersion: number;
  isPublic: boolean;
  isDemo: boolean;
}

export function configFromRow(m: MatchRow): MatchConfig {
  return {
    matchId: m.id,
    format: m.format,
    teamAId: m.teamAId,
    teamBId: m.teamBId,
    oversPerInnings: m.oversPerInnings,
    ballsPerOver: m.ballsPerOver,
    playersPerSide: m.playersPerSide,
    inningsPerSide: m.inningsPerSide,
    maxOversPerBowler: m.maxOversPerBowler,
    freeHitOnNoBall: m.freeHitOnNoBall,
    noBallRuns: m.noBallRuns,
    wideRuns: m.wideRuns,
    superOverOnTie: m.superOverOnTie,
    superOverBalls: m.superOverBalls,
    modifiers: m.modifiers ?? {},
  };
}

export async function getMatchRow(db: Db, matchId: string, forUpdate = false): Promise<MatchRow> {
  const row = await one<MatchRow>(db, `select * from public.matches where id = $1 ${forUpdate ? "for update" : ""}`, [matchId]);
  if (!row) throw notFound("Match");
  return row;
}

export async function loadEvents(db: Db, matchId: string): Promise<EngineEvent[]> {
  const rows = await many<{ sequence: number; payload: ScoringEventPayload; recordedAt: string; recordedBy: string | null }>(db, "select sequence, payload, recorded_at, recorded_by from public.match_events where match_id = $1 order by sequence", [matchId]);
  return rows.map((r) => ({ sequence: r.sequence, payload: r.payload, createdAt: r.recordedAt, createdBy: r.recordedBy }));
}

export interface Names {
  resolve: (id: string) => string;
  teamName: (id: string) => string;
  roster: { teamId: string; playerIds: string[] }[];
}

export async function namesFor(db: Db, m: Pick<MatchRow, "id" | "teamAId" | "teamBId">): Promise<Names> {
  const players = await many<{ playerId: string; teamId: string; fullName: string; battingOrder: number | null }>(
    db,
    "select mp.player_id, mp.team_id, u.full_name, mp.batting_order from public.match_players mp join public.users u on u.id = mp.player_id where mp.match_id = $1 order by mp.team_id, mp.batting_order nulls last, u.full_name",
    [m.id],
  );
  const teams = await many<{ id: string; name: string }>(db, "select id, name from public.teams where id = any($1::uuid[])", [[m.teamAId, m.teamBId]]);
  const pName = new Map(players.map((p) => [p.playerId, p.fullName]));
  const tName = new Map(teams.map((t) => [t.id, t.name]));
  const roster = [m.teamAId, m.teamBId].map((teamId) => ({ teamId, playerIds: players.filter((p) => p.teamId === teamId).map((p) => p.playerId) }));
  return {
    resolve: (id) => pName.get(id) ?? id.slice(0, 8),
    teamName: (id) => tName.get(id) ?? id.slice(0, 8),
    roster,
  };
}

async function rulesFor(db: Db, m: MatchRow) {
  if (!m.performanceRuleSetId) return {};
  const rs = await one<{ fieldingRules: unknown; performanceRules: unknown }>(db, "select fielding_rules, performance_rules from public.performance_rule_sets where id = $1", [m.performanceRuleSetId]);
  return rs ? { fieldingRules: rs.fieldingRules as never, performanceRules: rs.performanceRules as never } : {};
}

export async function projectionFor(db: Db, m: MatchRow, events?: EngineEvent[]): Promise<MatchProjection & { names: Names }> {
  const names = await namesFor(db, m);
  const evs = events ?? (await loadEvents(db, m.id));
  const rules = await rulesFor(db, m);
  return { ...projectMatch(configFromRow(m), evs, { resolve: names.resolve, teamName: names.teamName, roster: names.roster, ...rules }), names };
}

export interface AppendResult {
  event: { sequence: number; payload: ScoringEventPayload };
  idempotent: boolean;
  warnings: { code: string; message: string }[];
  scoreboard: MatchProjection["scoreboard"];
  lastSequence: number;
  status: MatchStatus;
}

/**
 * Append one scoring event. Runs in a single transaction with the match row locked:
 *   1. optimistic concurrency (`expectedSequence`) and idempotency (`clientEventId`)
 *   2. validation against the derived state (laws of cricket + format rules) — invalid events are rejected
 *   3. insert (sequence trigger enforces monotonicity) and re-projection of caches
 *   4. on completion: performance rows, achievements, summary, standings, career stats, notifications
 */
export async function appendEvent(ctx: AppContext, matchId: string, user: AuthUser, input: AppendEventInput): Promise<AppendResult> {
  const result = await withTransaction(ctx.pool, async (tx) => {
    const m = await getMatchRow(tx, matchId, true);
    if (m.status === "cancelled") throw conflict("The match is cancelled");

    if (input.clientEventId) {
      const dup = await one<{ sequence: number; payload: ScoringEventPayload }>(tx, "select sequence, payload from public.match_events where match_id = $1 and client_event_id = $2", [matchId, input.clientEventId]);
      if (dup) {
        return { event: dup, idempotent: true, warnings: [], scoreboard: m.scoreboard as MatchProjection["scoreboard"], lastSequence: m.lastSequence, status: m.status, completedNow: false, m, projection: null as MatchProjection | null };
      }
    }
    if (input.expectedSequence !== undefined && input.expectedSequence !== m.lastSequence) {
      throw conflict(`Stale state: the match is at sequence ${m.lastSequence}, you sent ${input.expectedSequence}. Refresh and retry.`, { lastSequence: m.lastSequence });
    }

    const config = configFromRow(m);
    const events = await loadEvents(tx, matchId);
    const rules = await rulesFor(tx, m);
    const state = deriveMatchState(config, events, rules);
    const validation = validateEvent(state, input.event, config);
    if (!validation.ok) throw unprocessable("The event is not valid for the current match state", { errors: validation.errors, warnings: validation.warnings, lastSequence: m.lastSequence });

    const sequence = m.lastSequence + 1;
    const p = input.event as { type: string; inningsNumber?: number };
    await tx.query(
      "insert into public.match_events (match_id, sequence, event_type, innings_number, payload, client_event_id, recorded_by) values ($1, $2, $3, $4, $5, $6, $7)",
      [matchId, sequence, p.type, p.inningsNumber ?? null, JSON.stringify(input.event), input.clientEventId ?? null, user.id],
    );
    const all = [...events, { sequence, payload: input.event, createdAt: new Date().toISOString(), createdBy: user.id }];
    const names = await namesFor(tx, m);
    const projection = projectMatch(config, all, { resolve: names.resolve, teamName: names.teamName, roster: names.roster, ...rules });
    const st = projection.state;
    const wasLive = ["toss", "live", "innings_break", "interrupted"].includes(m.status);
    const completedNow = st.status === "completed" && m.status !== "completed";

    await tx.query(
      `update public.matches set status = $2::match_status, toss_won_by_team_id = $3, toss_decision = $4::toss_decision, result_type = $5::match_result_type, winner_team_id = $6, result_summary = $7,
              state_cache = $8, scoreboard = $9, state_version = state_version + 1,
              started_at = case when started_at is null and $2::text in ('live','innings_break','interrupted','completed') then now() else started_at end,
              completed_at = case when $2::text in ('completed','abandoned','no_result') then coalesce(completed_at, now()) else null end
        where id = $1`,
      [
        matchId,
        st.status,
        st.toss?.wonByTeamId ?? null,
        st.toss?.decision ?? null,
        st.result ? (st.result.method === "super_over" ? "super_over" : st.result.type) : null,
        st.result?.winnerTeamId ?? null,
        projection.scoreboard.resultText,
        JSON.stringify(st),
        JSON.stringify(projection.scoreboard),
      ],
    );

    if (st.status === "completed" || st.status === "abandoned" || st.status === "no_result" || m.status === "completed") {
      await persistPerformances(tx, m, projection, names);
    }
    if (completedNow) await onMatchCompleted(tx, m, projection, names);
    if (!wasLive && st.status === "live") await announceStart(tx, m, names);
    await audit(tx, { actorId: user.id, action: `match.event.${p.type}`, entityType: "match", entityId: matchId, after: { sequence, event: input.event } });

    return { event: { sequence, payload: input.event }, idempotent: false, warnings: validation.warnings, scoreboard: projection.scoreboard, lastSequence: sequence, status: st.status, completedNow, m, projection };
  });

  if (!result.idempotent) {
    ctx.realtime.publish(`match:${matchId}`, "event", { sequence: result.event.sequence, eventType: result.event.payload.type, scoreboard: result.scoreboard, status: result.status });
    if (result.completedNow && result.projection) {
      // Career aggregates are recomputed outside the scoring transaction (they touch many rows).
      for (const perf of result.projection.performances) await recomputeCareerStats(ctx.pool, perf.playerId).catch(() => {});
    }
  }
  const { completedNow: _c, m: _m, projection: _p, ...out } = result;
  return out;
}

async function persistPerformances(tx: Tx, m: MatchRow, projection: MatchProjection, names: Names): Promise<void> {
  const matchDate = m.scheduledAt.slice(0, 10);
  const comp = m.tournamentId ? ((await one<{ competitionLevel: string }>(tx, "select competition_level from public.tournaments where id = $1", [m.tournamentId]))?.competitionLevel ?? "club") : "social";
  await tx.query("delete from public.player_match_performances where match_id = $1", [m.id]);
  const bestFielder = projection.awards.bestFielder;
  for (const perf of projection.performances) {
    const awards: string[] = [];
    if (projection.awards.smartImpactPlayer === perf.playerId) awards.push("smart_impact_player");
    if (projection.awards.bestBatter === perf.playerId) awards.push("best_batter");
    if (projection.awards.bestBowler === perf.playerId) awards.push("best_bowler");
    if (projection.awards.bestFielder === perf.playerId) awards.push("best_fielder");
    if (projection.awards.bestAllRounder === perf.playerId) awards.push("best_all_rounder");
    await tx.query(
      `insert into public.player_match_performances (match_id, player_id, team_id, format, verification, match_date, competition_level,
          batted, batting_innings, runs, balls_faced, fours, sixes, not_out, dismissal_type, highest_innings_runs,
          bowled, balls_bowled, runs_conceded, wickets, maidens, dots, wides, no_balls, hat_tricks,
          catches, run_outs_direct, run_outs_assisted, stumpings, dropped_catches, misfields, runs_saved, boundary_saves, successful_throws, wicketkeeping_contributions,
          fielding_points, batting_points, bowling_points, total_points, is_player_of_the_match, awards)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36,$37,$38,$39,$40,$41)`,
      [
        m.id, perf.playerId, perf.teamId, m.format, m.verification, matchDate, comp,
        perf.batted, perf.battingInnings, perf.runs, perf.ballsFaced, perf.fours, perf.sixes, perf.notOut, perf.dismissalType, perf.highestInningsRuns,
        perf.bowled, perf.ballsBowled, perf.runsConceded, perf.wickets, perf.maidens, perf.dots, perf.wides, perf.noBalls, perf.hatTricks,
        perf.fielding.catches, perf.fielding.runOutsDirect, perf.fielding.runOutsAssisted, perf.fielding.stumpings, perf.fielding.droppedCatches, perf.fielding.misfields, perf.fielding.runsSaved, perf.fielding.boundarySaves, perf.fielding.successfulThrows, perf.fielding.wicketkeepingContributions,
        perf.fieldingPoints, perf.battingPoints, perf.bowlingPoints, perf.totalPoints, perf.isPlayerOfTheMatch, awards,
      ],
    );
    if (projection.state.status === "completed") {
      await tx.query("delete from public.player_achievements where match_id = $1 and player_id = $2", [m.id, perf.playerId]);
      for (const code of milestonesForPerformance(perf, bestFielder)) {
        await tx.query("insert into public.player_achievements (player_id, code, match_id, verification, achieved_at, details) values ($1, $2, $3, $4, $5, $6)", [perf.playerId, code, m.id, m.verification, m.scheduledAt, JSON.stringify({ runs: perf.runs, wickets: perf.wickets })]);
      }
    }
  }
  await tx.query(
    "insert into public.match_summaries (match_id, headline, paragraphs, facts, ai_generated) values ($1, $2, $3, $4, false) on conflict (match_id) do update set headline = excluded.headline, paragraphs = excluded.paragraphs, facts = excluded.facts, ai_generated = false, model = null, generated_at = now()",
    [m.id, projection.summary.headline, projection.summary.paragraphs, JSON.stringify({ ...projection.summary.facts, teams: { [m.teamAId]: names.teamName(m.teamAId), [m.teamBId]: names.teamName(m.teamBId) } })],
  );
}

async function onMatchCompleted(tx: Tx, m: MatchRow, projection: MatchProjection, names: Names): Promise<void> {
  const st = projection.state;
  // Rivalry record
  const [a, b] = [m.teamAId, m.teamBId].sort();
  const winner = st.result?.winnerTeamId ?? null;
  await tx.query(
    `insert into public.team_rivalries (team_a_id, team_b_id, matches, team_a_wins, team_b_wins, ties, no_results, last_match_id)
     values ($1, $2, 1, $3, $4, $5, $6, $7)
     on conflict (team_a_id, team_b_id) do update set matches = public.team_rivalries.matches + 1, team_a_wins = public.team_rivalries.team_a_wins + excluded.team_a_wins,
       team_b_wins = public.team_rivalries.team_b_wins + excluded.team_b_wins, ties = public.team_rivalries.ties + excluded.ties, no_results = public.team_rivalries.no_results + excluded.no_results, last_match_id = excluded.last_match_id, updated_at = now()`,
    [a, b, winner === a ? 1 : 0, winner === b ? 1 : 0, st.result?.type === "tie" ? 1 : 0, st.result && (st.result.type === "no_result" || st.result.type === "abandoned") ? 1 : 0, m.id],
  );
  if (m.fixtureId) await tx.query("update public.tournament_fixtures set winner_team_id = $2 where id = $1", [m.fixtureId, winner]);
  if (m.tournamentId) await refreshStandings(tx, m.tournamentId);
  await tx.query("update public.custom_formats set times_played = times_played + 1 where id = (select custom_format_id from public.matches where id = $1)", [m.id]);

  const participants = await many<{ userId: string }>(tx, "select player_id as user_id from public.match_players where match_id = $1 union select user_id from public.match_officials where match_id = $1", [m.id]);
  const followers = await many<{ userId: string }>(tx, "select follower_id as user_id from public.follows where (target_type = 'team' and target_id = any($1::uuid[])) or (target_type = 'player' and target_id in (select player_id from public.match_players where match_id = $2))", [[m.teamAId, m.teamBId], m.id]);
  const recipients = new Set([...participants, ...followers].map((p) => p.userId));
  const headline = projection.scoreboard.resultText ?? "Match completed";
  await notify(tx, [...recipients].map((userId) => ({ userId, type: "match_result" as const, title: `${names.teamName(m.teamAId)} v ${names.teamName(m.teamBId)}: ${headline}`, data: { matchId: m.id }, link: `/matches/${m.id}` })));
}

async function announceStart(tx: Tx, m: MatchRow, names: Names): Promise<void> {
  const followers = await many<{ userId: string }>(tx, "select distinct follower_id as user_id from public.follows where target_type = 'team' and target_id = any($1::uuid[])", [[m.teamAId, m.teamBId]]);
  await notify(tx, followers.map((f) => ({ userId: f.userId, type: "match_started" as const, title: `${names.teamName(m.teamAId)} v ${names.teamName(m.teamBId)} is live`, data: { matchId: m.id }, link: `/matches/${m.id}` })));
}

/** Recompute cached standings for a tournament from its completed matches' event-derived states. */
export async function refreshStandings(db: Db, tournamentId: string): Promise<void> {
  const t = await one<{ standingsRules: Partial<StandingsRules> | null }>(db, "select standings_rules from public.tournaments where id = $1", [tournamentId]);
  if (!t) return;
  const teams = await many<{ teamId: string; teamName: string; groupKey: string | null }>(db, "select tt.team_id, tm.name as team_name, tt.group_key from public.tournament_teams tt join public.teams tm on tm.id = tt.team_id where tt.tournament_id = $1 and tt.status = 'approved' order by tt.seed nulls last, tm.name", [tournamentId]);
  const matches = await many<{ id: string; teamAId: string; teamBId: string; resultType: string | null; winnerTeamId: string | null; completedAt: string | null; stateCache: MatchState | null; fixtureGroup: string | null }>(
    db,
    "select m.id, m.team_a_id, m.team_b_id, m.result_type, m.winner_team_id, m.completed_at, m.state_cache, f.group_key as fixture_group from public.matches m left join public.tournament_fixtures f on f.id = m.fixture_id where m.tournament_id = $1 and m.status in ('completed','no_result','abandoned') and (f.id is null or f.stage in ('league','group'))",
    [tournamentId],
  );
  const results: StandingsMatchResult[] = matches.map((m) => {
    const contributions = m.stateCache ? matchNrrContributions(m.stateCache) : [];
    const st = m.stateCache;
    const fieldingPoints: Record<string, number> = {};
    if (st) for (const inn of st.innings) fieldingPoints[inn.bowlingTeamId] = (fieldingPoints[inn.bowlingTeamId] ?? 0) + inn.fieldingPointsForBowlingSide;
    return {
      matchId: m.id,
      groupKey: m.fixtureGroup,
      teamAId: m.teamAId,
      teamBId: m.teamBId,
      resultType: (m.resultType === "super_over" ? "win" : (m.resultType ?? "no_result")) as StandingsMatchResult["resultType"],
      winnerTeamId: m.winnerTeamId,
      completedAt: m.completedAt ?? new Date().toISOString(),
      nrr: contributions.length ? Object.fromEntries(contributions.map((c) => [c.teamId, { runsFor: c.runsFor, ballsFaced: c.ballsFaced, runsAgainst: c.runsAgainst, ballsBowled: c.ballsBowled }])) : null,
      fieldingPoints,
    };
  });
  const rules = t.standingsRules && Object.keys(t.standingsRules).length ? (t.standingsRules as StandingsRules) : undefined;
  const rows = computeStandings(teams, results, rules);
  await db.query("delete from public.tournament_standings where tournament_id = $1", [tournamentId]);
  for (const r of rows) {
    await db.query(
      `insert into public.tournament_standings (tournament_id, team_id, group_key, played, won, lost, tied, no_result, points, bonus_points, runs_for, balls_faced, runs_against, balls_bowled, nrr, fielding_points, rank, form)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
      [tournamentId, r.teamId, r.groupKey, r.played, r.won, r.lost, r.tied, r.noResult, r.points, r.bonusPoints, r.runsFor, r.ballsFaced, r.runsAgainst, r.ballsBowled, r.nrr, r.fieldingPoints, r.rank, r.form],
    );
  }
}

/** Dry-run validation used by the scoring UI to show errors/warnings before committing a ball. */
export async function validateOnly(db: Db, matchId: string, payload: ScoringEventPayload) {
  const m = await getMatchRow(db, matchId);
  const config = configFromRow(m);
  const state = m.stateCache ?? deriveMatchState(config, await loadEvents(db, matchId));
  return { ...validateEvent(state, payload, config), lastSequence: m.lastSequence };
}

export async function scorecardFor(db: Db, m: MatchRow) {
  const names = await namesFor(db, m);
  const state = m.stateCache ?? deriveMatchState(configFromRow(m), await loadEvents(db, m.id));
  return buildMatchScorecard(state, names.resolve, names.roster);
}
