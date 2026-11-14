import type pg from "pg";
import type { MatchConfig } from "@smart-cricket/types";
import {
  DEFAULT_FIELDING_RULES,
  DEFAULT_PERFORMANCE_RULES,
  FIELDING_CHALLENGE_RULES,
  PRESET_FORMATS,
  buildFormatFromRules,
  computeStandings,
  generateFixturePlan,
  matchNrrContributions,
  projectMatch,
  simulateMatch,
  type EngineEvent,
  type StandingsMatchResult,
} from "@smart-cricket/cricket-engine";

/**
 * DEMONSTRATION data generated through the real engine so every scoreboard, statistic and standing in the
 * demo is derived from an actual event log (nothing is hand-typed). All rows are flagged is_demo = true.
 */

const ID = {
  admin: "00000000-0000-4000-8000-000000000101",
  scorer: "00000000-0000-4000-8000-000000000108",
  organizer: "00000000-0000-4000-8000-000000000104",
  teams: {
    eagles: "00000000-0000-4000-8000-000000000201",
    rangers: "00000000-0000-4000-8000-000000000202",
    strikers: "00000000-0000-4000-8000-000000000203",
    kings: "00000000-0000-4000-8000-000000000204",
  },
  venue: "00000000-0000-4000-8000-000000000301",
  tournament: "00000000-0000-4000-8000-000000000401",
  matches: {
    completed1: "00000000-0000-4000-8000-000000000501",
    completed2: "00000000-0000-4000-8000-000000000502",
    live: "00000000-0000-4000-8000-000000000503",
    scheduled: "00000000-0000-4000-8000-000000000504",
    friendlyDone: "00000000-0000-4000-8000-000000000505",
  },
  formats: { powerSix: "00000000-0000-4000-8000-000000000601", fieldingChallenge: "00000000-0000-4000-8000-000000000602" },
  ruleSet: "00000000-0000-4000-8000-000000000701",
};

type Db = pg.PoolClient | pg.Client;

async function teamRoster(db: Db, teamId: string): Promise<string[]> {
  const { rows } = await db.query<{ user_id: string }>(
    `select tm.user_id from public.team_members tm where tm.team_id = $1 and tm.status = 'active'
      order by case tm.role when 'owner' then 0 when 'captain' then 1 when 'vice_captain' then 2 else 3 end, tm.jersey_number nulls last, tm.user_id`,
    [teamId],
  );
  return rows.map((r) => r.user_id).slice(0, 11);
}

async function nameMaps(db: Db): Promise<{ resolve: (id: string) => string; teamName: (id: string) => string }> {
  const users = await db.query<{ id: string; full_name: string }>("select id, full_name from public.users where is_demo");
  const teams = await db.query<{ id: string; name: string }>("select id, name from public.teams where is_demo");
  const u = new Map(users.rows.map((r) => [r.id, r.full_name]));
  const t = new Map(teams.rows.map((r) => [r.id, r.name]));
  return { resolve: (id) => u.get(id) ?? id, teamName: (id) => t.get(id) ?? id };
}

function t20Config(matchId: string, teamAId: string, teamBId: string): MatchConfig {
  return {
    matchId,
    format: "t20",
    teamAId,
    teamBId,
    oversPerInnings: 20,
    ballsPerOver: 6,
    playersPerSide: 11,
    inningsPerSide: 1,
    maxOversPerBowler: 4,
    freeHitOnNoBall: true,
    noBallRuns: 1,
    wideRuns: 1,
    superOverOnTie: true,
    superOverBalls: 6,
    modifiers: {},
  };
}

interface DemoMatchSpec {
  id: string;
  title: string;
  teamAId: string;
  teamBId: string;
  scheduledAt: Date;
  seed: number;
  tournament: boolean;
  live?: boolean;
  scheduledOnly?: boolean;
  lookingForPlayers?: boolean;
}

async function upsertMatch(db: Db, spec: DemoMatchSpec, config: MatchConfig): Promise<void> {
  await db.query(
    `insert into public.matches (id, title, created_by, team_a_id, team_b_id, tournament_id, venue_id, ground_name, city, country, scheduled_at, status,
        format, overs_per_innings, balls_per_over, players_per_side, innings_per_side, max_overs_per_bowler, free_hit_on_no_ball, super_over_on_tie, super_over_balls,
        modifiers, ball_type, is_public, looking_for_players, skill_level, verification, is_demo)
     values ($1, $2, $3, $4, $5, $6, $7, 'Riverbend Oval (Demo)', 'Edmonton', 'Canada', $8, 'scheduled',
        $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, 'leather_white', true, $19, 'club', 'self_reported', true)
     on conflict (id) do nothing`,
    [
      spec.id,
      spec.title,
      spec.tournament ? ID.organizer : ID.admin,
      spec.teamAId,
      spec.teamBId,
      spec.tournament ? ID.tournament : null,
      ID.venue,
      spec.scheduledAt.toISOString(),
      config.format,
      config.oversPerInnings,
      config.ballsPerOver,
      config.playersPerSide,
      config.inningsPerSide,
      config.maxOversPerBowler,
      config.freeHitOnNoBall,
      config.superOverOnTie,
      config.superOverBalls,
      JSON.stringify(config.modifiers),
      spec.lookingForPlayers ?? false,
    ],
  );
  await db.query(
    `insert into public.match_officials (match_id, user_id, role, assigned_by, accepted) values ($1, $2, 'scorer', $3, true), ($1, $2, 'umpire', $3, true) on conflict do nothing`,
    [spec.id, ID.scorer, ID.admin],
  );
}

async function setMatchPlayers(db: Db, matchId: string, teamId: string, playerIds: string[]): Promise<void> {
  for (const [i, pid] of playerIds.entries()) {
    await db.query(
      `insert into public.match_players (match_id, team_id, player_id, is_playing_xi, is_captain, is_wicketkeeper, batting_order, confirmed)
       values ($1, $2, $3, true, $4, $5, $6, true) on conflict do nothing`,
      [matchId, teamId, pid, i === 0, i === 6, i + 1],
    );
  }
}

/** Write a simulated event log + projections for one match (idempotent: skips matches that already have events). */
async function materialise(db: Db, spec: DemoMatchSpec, config: MatchConfig, events: EngineEvent[], rosters: { teamId: string; playerIds: string[] }[], names: Awaited<ReturnType<typeof nameMaps>>): Promise<void> {
  const existing = await db.query<{ last_sequence: number }>("select last_sequence from public.matches where id = $1", [spec.id]);
  if ((existing.rows[0]?.last_sequence ?? 0) > 0) return;

  for (const ev of events) {
    const p = ev.payload as { type: string; inningsNumber?: number };
    await db.query(
      `insert into public.match_events (match_id, sequence, event_type, innings_number, payload, recorded_by, recorded_at)
       values ($1, $2, $3, $4, $5, $6, coalesce($7::timestamptz, now()))`,
      [spec.id, ev.sequence, p.type, p.inningsNumber ?? null, JSON.stringify(ev.payload), ID.scorer, ev.createdAt ?? null],
    );
  }

  const projection = projectMatch(config, events, { resolve: names.resolve, teamName: names.teamName, roster: rosters });
  const st = projection.state;
  const dbStatus = st.status === "completed" ? "completed" : st.status === "innings_break" ? "innings_break" : st.status === "interrupted" ? "interrupted" : st.status === "toss" ? "toss" : "live";
  const startedAt = events.find((e) => e.payload.type === "innings_start")?.createdAt ?? spec.scheduledAt.toISOString();
  const completedAt = st.status === "completed" ? events[events.length - 1]?.createdAt ?? null : null;

  await db.query(
    `update public.matches set status = $2, started_at = $3, completed_at = $4, toss_won_by_team_id = $5, toss_decision = $6,
        result_type = $7::match_result_type, winner_team_id = $8, result_summary = $9, state_cache = $10, scoreboard = $11, verification = 'scorer_verified', verified_by = $12, verified_at = case when $7::text is null then null else now() end
      where id = $1`,
    [
      spec.id,
      dbStatus,
      startedAt,
      completedAt,
      st.toss?.wonByTeamId ?? null,
      st.toss?.decision ?? null,
      st.result ? (st.result.method === "super_over" ? "super_over" : st.result.type) : null,
      st.result?.winnerTeamId ?? null,
      projection.scoreboard.resultText,
      JSON.stringify(st),
      JSON.stringify(projection.scoreboard),
      ID.scorer,
    ],
  );

  if (st.status === "completed") {
    const matchDate = spec.scheduledAt.toISOString().slice(0, 10);
    for (const perf of projection.performances) {
      await db.query(
        `insert into public.player_match_performances (match_id, player_id, team_id, format, verification, match_date, competition_level,
            batted, batting_innings, runs, balls_faced, fours, sixes, not_out, dismissal_type, highest_innings_runs,
            bowled, balls_bowled, runs_conceded, wickets, maidens, dots, wides, no_balls, hat_tricks,
            catches, run_outs_direct, run_outs_assisted, stumpings, dropped_catches, misfields, runs_saved, boundary_saves, successful_throws, wicketkeeping_contributions,
            fielding_points, batting_points, bowling_points, total_points, is_player_of_the_match, awards)
         values ($1,$2,$3,'t20','scorer_verified',$4,'club',
            $5,$6,$7,$8,$9,$10,$11,$12,$13,
            $14,$15,$16,$17,$18,$19,$20,$21,$22,
            $23,$24,$25,$26,$27,$28,$29,$30,$31,$32,
            $33,$34,$35,$36,$37,$38)
         on conflict (match_id, player_id) do nothing`,
        [
          spec.id, perf.playerId, perf.teamId, matchDate,
          perf.batted, perf.battingInnings, perf.runs, perf.ballsFaced, perf.fours, perf.sixes, perf.notOut, perf.dismissalType, perf.highestInningsRuns,
          perf.bowled, perf.ballsBowled, perf.runsConceded, perf.wickets, perf.maidens, perf.dots, perf.wides, perf.noBalls, perf.hatTricks,
          perf.fielding.catches, perf.fielding.runOutsDirect, perf.fielding.runOutsAssisted, perf.fielding.stumpings, perf.fielding.droppedCatches, perf.fielding.misfields, perf.fielding.runsSaved, perf.fielding.boundarySaves, perf.fielding.successfulThrows, perf.fielding.wicketkeepingContributions,
          perf.fieldingPoints, perf.battingPoints, perf.bowlingPoints, perf.totalPoints, perf.isPlayerOfTheMatch,
          awardsFor(perf.playerId, projection.awards),
        ],
      );
    }
    await db.query(
      `insert into public.match_summaries (match_id, headline, paragraphs, facts, ai_generated) values ($1, $2, $3, $4, false) on conflict (match_id) do nothing`,
      [spec.id, projection.summary.headline, projection.summary.paragraphs, JSON.stringify(projection.summary.facts)],
    );
  }
}

function awardsFor(playerId: string, awards: ReturnType<typeof projectMatch>["awards"]): string[] {
  const out: string[] = [];
  if (awards.smartImpactPlayer === playerId) out.push("smart_impact_player");
  if (awards.bestBatter === playerId) out.push("best_batter");
  if (awards.bestBowler === playerId) out.push("best_bowler");
  if (awards.bestFielder === playerId) out.push("best_fielder");
  if (awards.bestAllRounder === playerId) out.push("best_all_rounder");
  return out;
}

export async function seedDemo(db: Db, log: (m: string) => void = () => {}): Promise<void> {
  // Platform default rule set + preset SMART FORMATS
  await db.query(
    `insert into public.performance_rule_sets (id, owner_id, name, description, fielding_rules, performance_rules, is_default)
     values ($1, null, 'Platform default', 'Default fielding and performance points (PDF sample values); organisers may create their own.', $2, $3, true)
     on conflict (id) do nothing`,
    [ID.ruleSet, JSON.stringify(DEFAULT_FIELDING_RULES), JSON.stringify(DEFAULT_PERFORMANCE_RULES)],
  );
  await db.query(
    `insert into public.performance_rule_sets (id, owner_id, name, description, fielding_rules, performance_rules, is_default)
     values ('00000000-0000-4000-8000-000000000702', null, 'Fielding Challenge', 'Higher fielding weights for FIELDING CHALLENGE CRICKET.', $1, $2, false)
     on conflict (id) do nothing`,
    [JSON.stringify(FIELDING_CHALLENGE_RULES), JSON.stringify(DEFAULT_PERFORMANCE_RULES)],
  );

  for (const [id, preset] of [
    [ID.formats.powerSix, PRESET_FORMATS.powerSix],
    [ID.formats.fieldingChallenge, PRESET_FORMATS.fieldingChallenge],
  ] as const) {
    const built = buildFormatFromRules({ ...preset, ruleIds: [...preset.ruleIds] });
    if (!built.validation.ok) throw new Error(`Preset ${preset.name} failed validation: ${built.validation.errors.join("; ")}`);
    await db.query(
      `insert into public.custom_formats (id, creator_id, name, tagline, description, players_per_side, overs_per_innings, balls_per_over, max_overs_per_bowler, rule_ids, modifiers, is_public, ai_generated_copy)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, true, false) on conflict (id) do nothing`,
      [id, ID.admin, built.name, built.tagline, built.description, built.playersPerSide, built.oversPerInnings, built.ballsPerOver, built.maxOversPerBowler, built.ruleIds, JSON.stringify(built.modifiers)],
    );
  }
  log("rule sets and preset formats ready");

  const names = await nameMaps(db);
  const rosters: Record<string, string[]> = {};
  for (const teamId of Object.values(ID.teams)) rosters[teamId] = await teamRoster(db, teamId);
  for (const [teamId, roster] of Object.entries(rosters)) {
    if (roster.length < 11) throw new Error(`Demo team ${names.teamName(teamId)} has ${roster.length} members; expected 11 (run 0001_demo_core.sql first)`);
  }

  const now = new Date();
  const daysAgo = (d: number, hour = 10) => {
    const x = new Date(now);
    x.setUTCDate(x.getUTCDate() - d);
    x.setUTCHours(hour, 0, 0, 0);
    return x;
  };

  const specs: DemoMatchSpec[] = [
    { id: ID.matches.completed1, title: "Match 1 · Eagles v Rangers (Demo)", teamAId: ID.teams.eagles, teamBId: ID.teams.rangers, scheduledAt: daysAgo(6), seed: 2026_01, tournament: true },
    { id: ID.matches.completed2, title: "Match 2 · Strikers v Kings (Demo)", teamAId: ID.teams.strikers, teamBId: ID.teams.kings, scheduledAt: daysAgo(5), seed: 2026_02, tournament: true },
    { id: ID.matches.friendlyDone, title: "Friendly · Kings v Eagles (Demo)", teamAId: ID.teams.kings, teamBId: ID.teams.eagles, scheduledAt: daysAgo(3), seed: 2026_03, tournament: false },
    { id: ID.matches.live, title: "Match 3 · Eagles v Strikers (Demo, live)", teamAId: ID.teams.eagles, teamBId: ID.teams.strikers, scheduledAt: new Date(now.getTime() - 95 * 60_000), seed: 2026_04, tournament: true, live: true },
    { id: ID.matches.scheduled, title: "Match 4 · Rangers v Kings (Demo)", teamAId: ID.teams.rangers, teamBId: ID.teams.kings, scheduledAt: daysAgo(-3, 15), seed: 2026_05, tournament: true, scheduledOnly: true, lookingForPlayers: true },
  ];

  for (const spec of specs) {
    const config = t20Config(spec.id, spec.teamAId, spec.teamBId);
    await upsertMatch(db, spec, config);
    await setMatchPlayers(db, spec.id, spec.teamAId, rosters[spec.teamAId]!);
    await setMatchPlayers(db, spec.id, spec.teamBId, rosters[spec.teamBId]!);
    if (spec.scheduledOnly) continue;
    const sim = simulateMatch({
      config,
      teamA: { id: spec.teamAId, playerIds: rosters[spec.teamAId]! },
      teamB: { id: spec.teamBId, playerIds: rosters[spec.teamBId]! },
      seed: spec.seed,
      startAt: spec.scheduledAt,
      stopWhen: spec.live ? (s) => s.innings.length === 2 && (s.innings[1]?.legalBalls ?? 0) >= 51 : undefined,
    });
    await materialise(
      db,
      spec,
      config,
      sim.events,
      [
        { teamId: spec.teamAId, playerIds: rosters[spec.teamAId]! },
        { teamId: spec.teamBId, playerIds: rosters[spec.teamBId]! },
      ],
      names,
    );
    log(`${spec.title}: ${sim.state.status} (${sim.events.length} events)`);
  }

  // Tournament fixtures (round robin for the four demo teams) linked to the demo matches.
  const teamIds = [ID.teams.eagles, ID.teams.rangers, ID.teams.strikers, ID.teams.kings];
  const plan = generateFixturePlan({ type: "round_robin", teamIds, seed: 11 });
  const linkByPair = new Map<string, string>();
  for (const spec of specs.filter((s) => s.tournament)) linkByPair.set([spec.teamAId, spec.teamBId].sort().join("|"), spec.id);
  for (const fx of plan.fixtures) {
    const home = fx.teamA.kind === "team" ? fx.teamA.teamId : null;
    const away = fx.teamB.kind === "team" ? fx.teamB.teamId : null;
    const matchId = home && away ? linkByPair.get([home, away].sort().join("|")) ?? null : null;
    await db.query(
      `insert into public.tournament_fixtures (tournament_id, code, stage, round, match_number, group_key, home_slot, away_slot, home_team_id, away_team_id, venue_id, scheduled_at, match_id)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       on conflict (tournament_id, code) do update set match_id = excluded.match_id`,
      [ID.tournament, fx.key, fx.stage, fx.round, fx.order, fx.groupKey, JSON.stringify(fx.teamA), JSON.stringify(fx.teamB), home, away, ID.venue, daysAgo(7 - fx.round * 2, 10).toISOString(), matchId],
    );
    if (matchId) await db.query("update public.matches set fixture_id = (select id from public.tournament_fixtures where tournament_id = $1 and code = $2) where id = $3", [ID.tournament, fx.key, matchId]);
  }

  // Standings from completed tournament matches (derived from each match's event log).
  const completed = await db.query<{ id: string; team_a_id: string; team_b_id: string; result_type: string | null; winner_team_id: string | null; completed_at: string | null; state_cache: unknown }>(
    "select id, team_a_id, team_b_id, result_type, winner_team_id, completed_at, state_cache from public.matches where tournament_id = $1 and status = 'completed'",
    [ID.tournament],
  );
  const results: StandingsMatchResult[] = completed.rows.map((m) => {
    const contributions = matchNrrContributions(m.state_cache as Parameters<typeof matchNrrContributions>[0]);
    const nrr = Object.fromEntries(contributions.map((c) => [c.teamId, { runsFor: c.runsFor, ballsFaced: c.ballsFaced, runsAgainst: c.runsAgainst, ballsBowled: c.ballsBowled }]));
    return {
      matchId: m.id,
      groupKey: null,
      teamAId: m.team_a_id,
      teamBId: m.team_b_id,
      resultType: (m.result_type ?? "no_result") as StandingsMatchResult["resultType"],
      winnerTeamId: m.winner_team_id,
      completedAt: m.completed_at ?? new Date().toISOString(),
      nrr: contributions.length ? nrr : null,
    };
  });
  const rows = computeStandings(teamIds.map((teamId) => ({ teamId, teamName: names.teamName(teamId), groupKey: null })), results);
  for (const r of rows) {
    await db.query(
      `insert into public.tournament_standings (tournament_id, team_id, group_key, played, won, lost, tied, no_result, points, bonus_points, runs_for, balls_faced, runs_against, balls_bowled, nrr, fielding_points, rank, form, updated_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18, now())
       on conflict (tournament_id, team_id) do update set played = excluded.played, won = excluded.won, lost = excluded.lost, tied = excluded.tied, no_result = excluded.no_result,
         points = excluded.points, bonus_points = excluded.bonus_points, runs_for = excluded.runs_for, balls_faced = excluded.balls_faced, runs_against = excluded.runs_against,
         balls_bowled = excluded.balls_bowled, nrr = excluded.nrr, fielding_points = excluded.fielding_points, rank = excluded.rank, form = excluded.form, updated_at = now()`,
      [ID.tournament, r.teamId, r.groupKey, r.played, r.won, r.lost, r.tied, r.noResult, r.points, r.bonusPoints, r.runsFor, r.ballsFaced, r.runsAgainst, r.ballsBowled, r.nrr, r.fieldingPoints, r.rank, r.form],
    );
  }
  log(`tournament fixtures (${plan.fixtures.length}) and standings (${rows.length}) written`);
}
