import { Router } from "express";
import { z } from "zod";
import { AddMatchOfficialInput, AppendEventInput, CreateMatchInput, IdParams, MatchInvitationInput, MatchListQuery, ScoringEventPayload, SetMatchPlayersInput, UpdateMatchInput, VerificationLevel } from "@smart-cricket/types";
import { buildCommentary, buildDlsPanel, deriveMatchState, dlsScenario } from "@smart-cricket/cricket-engine";
import { isAdmin } from "../../auth/users";
import type { AppContext } from "../../context";
import { withTransaction } from "../../db/pool";
import { insert, many, one, scalar, updateById, Where } from "../../db/sql";
import { audit } from "../../lib/audit";
import { badRequest, conflict, forbidden, notFound } from "../../lib/errors";
import { notify } from "../../lib/notify";
import { paginate } from "../../lib/pagination";
import { reply, route } from "../../lib/route";
import { canScoreMatch, isMatchParticipant, isTeamManager, isTournamentOrganizer, requireScorer, requireTeamManager } from "../shared/access";
import { appendEvent, configFromRow, getMatchRow, loadEvents, namesFor, projectionFor, refreshStandings, scorecardFor, validateOnly, type MatchRow } from "./service";
import { recomputeCareerStats } from "../statistics/service";

export const MATCH_LIST_SQL = `
  select m.id, m.title, m.status, m.format, m.overs_per_innings, m.scheduled_at, m.started_at, m.completed_at, m.ground_name, m.city, m.country, m.venue_id, v.name as venue_name,
         m.team_a_id, ta.name as team_a_name, ta.short_name as team_a_short, ta.logo_url as team_a_logo, ta.primary_color as team_a_color,
         m.team_b_id, tb.name as team_b_name, tb.short_name as team_b_short, tb.logo_url as team_b_logo, tb.primary_color as team_b_color,
         m.tournament_id, t.name as tournament_name, m.result_type, m.winner_team_id, m.result_summary, m.verification, m.scoreboard, m.last_sequence, m.is_public, m.looking_for_players, m.skill_level, m.is_demo, m.created_by
    from public.matches m
    join public.teams ta on ta.id = m.team_a_id
    join public.teams tb on tb.id = m.team_b_id
    left join public.tournaments t on t.id = m.tournament_id
    left join public.venues v on v.id = m.venue_id`;

export function matchesRouter(ctx: AppContext): Router {
  const r = Router();

  route(r, ctx, {
    method: "get",
    path: "/matches",
    summary: "List matches (live, upcoming, results) with filters",
    tags: ["Matches"],
    auth: "optional",
    query: MatchListQuery,
    handler: async ({ query, user }) => {
      const w = new Where();
      if (user) w.add("(m.is_public or public.is_match_participant(m.id, ?))", user.id);
      else w.add("m.is_public");
      w.addIf(query.status, "m.status = ?", query.status);
      w.addIf(query.live, "m.status in ('toss','live','innings_break','interrupted')");
      w.addIf(query.teamId, "(m.team_a_id = ? or m.team_b_id = ?)", query.teamId, query.teamId);
      w.addIf(query.tournamentId, "m.tournament_id = ?", query.tournamentId);
      w.addIf(query.playerId, "exists (select 1 from public.match_players mp where mp.match_id = m.id and mp.player_id = ?)", query.playerId);
      w.addIf(query.country, "m.country ilike ?", query.country);
      w.addIf(query.city, "m.city ilike ?", query.city);
      w.addIf(query.format, "m.format = ?", query.format);
      w.addIf(query.from, "m.scheduled_at >= ?", query.from);
      w.addIf(query.to, "m.scheduled_at <= ?", query.to);
      w.addIf(query.lookingForPlayers, "m.looking_for_players and m.status = 'scheduled'");
      if (query.mine) {
        if (!user) throw forbidden("Sign in to list your matches");
        w.add("public.is_match_participant(m.id, ?)", user.id);
      }
      const order = query.live ? "m.started_at desc nulls last" : query.status === "completed" ? "m.scheduled_at desc" : "case when m.status in ('toss','live','innings_break','interrupted') then 0 when m.status = 'scheduled' then 1 else 2 end, m.scheduled_at asc";
      return paginate(ctx.pool, query, `${MATCH_LIST_SQL} ${w.sql} order by ${order}`, `select count(*) from public.matches m ${w.sql}`, w.params);
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/matches/live",
    summary: "Matches currently in progress (public)",
    tags: ["Matches", "Realtime"],
    auth: "none",
    handler: async () => many(ctx.pool, `${MATCH_LIST_SQL} where m.is_public and m.status in ('toss','live','innings_break','interrupted') order by m.started_at desc nulls last limit 50`),
  });

  route(r, ctx, {
    method: "post",
    path: "/matches",
    summary: "Create a match",
    description: "The creator must manage one of the teams, organise the tournament, or be an administrator. Player lists can be set afterwards.",
    tags: ["Matches"],
    body: CreateMatchInput,
    handler: async ({ user, body, req }) => {
      const manages = (await isTeamManager(ctx.pool, body.teamAId, user!.id)) || (await isTeamManager(ctx.pool, body.teamBId, user!.id));
      const organises = body.tournamentId ? await isTournamentOrganizer(ctx.pool, body.tournamentId, user!.id) : false;
      if (!manages && !organises && !isAdmin(user)) throw forbidden("You must manage one of the teams or organise the tournament to create this match");
      let modifiers = body.modifiers ?? {};
      let overs = body.oversPerInnings;
      let ballsPerOver = body.ballsPerOver;
      let playersPerSide = body.playersPerSide;
      let maxOvers = body.maxOversPerBowler ?? null;
      if (body.customFormatId) {
        const f = await one<{ modifiers: Record<string, unknown>; oversPerInnings: number; ballsPerOver: number; playersPerSide: number; maxOversPerBowler: number | null }>(ctx.pool, "select * from public.custom_formats where id = $1", [body.customFormatId]);
        if (!f) throw notFound("Custom format");
        modifiers = { ...f.modifiers, ...modifiers };
        overs = f.oversPerInnings;
        ballsPerOver = f.ballsPerOver;
        playersPerSide = f.playersPerSide;
        maxOvers = f.maxOversPerBowler;
      }
      const venue = body.venueId ? await one<{ name: string; city: string; country: string }>(ctx.pool, "select name, city, country from public.venues where id = $1", [body.venueId]) : null;
      const teams = await many<{ id: string; city: string | null; country: string }>(ctx.pool, "select id, city, country from public.teams where id = any($1::uuid[])", [[body.teamAId, body.teamBId]]);
      if (teams.length !== 2) throw badRequest("Both teams must exist");
      const home = teams.find((t) => t.id === body.teamAId)!;
      const m = await insert<{ id: string }>(ctx.pool, "public.matches", {
        title: body.title ?? null,
        createdBy: user!.id,
        teamAId: body.teamAId,
        teamBId: body.teamBId,
        tournamentId: body.tournamentId ?? null,
        venueId: body.venueId ?? null,
        groundName: body.groundName ?? venue?.name ?? null,
        city: body.city ?? venue?.city ?? home.city,
        country: body.country ?? venue?.country ?? home.country,
        scheduledAt: body.scheduledAt,
        status: "scheduled",
        format: body.format,
        oversPerInnings: overs,
        ballsPerOver,
        playersPerSide,
        inningsPerSide: body.inningsPerSide,
        maxOversPerBowler: maxOvers,
        freeHitOnNoBall: body.freeHitOnNoBall,
        superOverOnTie: body.superOverOnTie,
        customFormatId: body.customFormatId ?? null,
        modifiers: JSON.stringify(modifiers),
        ballType: body.ballType,
        playingConditions: body.playingConditions ?? null,
        skillLevel: body.skillLevel ?? null,
        isPublic: body.isPublic,
        lookingForPlayers: body.lookingForPlayers,
      });
      await ctx.pool.query("insert into public.match_officials (match_id, user_id, role, assigned_by, accepted) values ($1, $2, 'scorer', $2, true) on conflict do nothing", [m.id, user!.id]);
      // Default playing lists from active squads (captains can edit before the toss).
      // A person who belongs to both clubs can only appear for one side, so the second team skips anyone already listed.
      for (const teamId of [body.teamAId, body.teamBId]) {
        await ctx.pool.query(
          `insert into public.match_players (match_id, team_id, player_id, is_playing_xi, is_captain, batting_order)
           select $1, tm.team_id, tm.user_id, row_number() over (order by case tm.role when 'captain' then 0 when 'owner' then 1 else 2 end, tm.joined_at) <= $3, tm.user_id = t.captain_user_id, row_number() over (order by case tm.role when 'captain' then 0 when 'owner' then 1 else 2 end, tm.joined_at)
             from public.team_members tm join public.teams t on t.id = tm.team_id
            where tm.team_id = $2 and tm.status = 'active'
              and not exists (select 1 from public.match_players mp where mp.match_id = $1 and mp.player_id = tm.user_id)
           on conflict do nothing`,
          [m.id, teamId, playersPerSide],
        );
      }
      const managers = await many<{ userId: string }>(ctx.pool, "select distinct user_id from public.team_members where team_id = any($1::uuid[]) and status = 'active' and role in ('owner','captain','vice_captain','manager') and user_id <> $2", [[body.teamAId, body.teamBId], user!.id]);
      await notify(ctx.pool, managers.map((x) => ({ userId: x.userId, type: "match_scheduled" as const, title: "A new match has been scheduled for your team", data: { matchId: m.id }, link: `/matches/${m.id}` })));
      await audit(ctx.pool, { actorId: user!.id, action: "match.create", entityType: "match", entityId: m.id, after: body, req });
      return one(ctx.pool, `${MATCH_LIST_SQL} where m.id = $1`, [m.id]);
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/matches/:id",
    summary: "Match detail: teams, players, officials, scoreboard and viewer permissions",
    tags: ["Matches"],
    auth: "optional",
    params: IdParams,
    handler: async ({ params, user }) => {
      const m = await one<MatchRow & { isPublic: boolean }>(ctx.pool, `${MATCH_LIST_SQL} where m.id = $1`, [params.id]);
      if (!m) throw notFound("Match");
      if (!m.isPublic && !(user && (isAdmin(user) || (await isMatchParticipant(ctx.pool, m.id, user.id))))) throw notFound("Match");
      const [players, officials, full] = await Promise.all([
        many(ctx.pool, "select mp.*, u.full_name, u.avatar_url, p.primary_role, p.batting_style, p.bowling_style from public.match_players mp join public.users u on u.id = mp.player_id left join public.player_profiles p on p.user_id = mp.player_id where mp.match_id = $1 order by mp.team_id, mp.batting_order nulls last, u.full_name", [params.id]),
        many(ctx.pool, "select mo.*, u.full_name, u.avatar_url from public.match_officials mo join public.users u on u.id = mo.user_id where mo.match_id = $1", [params.id]),
        getMatchRow(ctx.pool, params.id),
      ]);
      const session = await one(ctx.pool, "select s.*, u.full_name as scorer_name from public.match_scoring_sessions s join public.users u on u.id = s.scorer_id where s.match_id = $1", [params.id]);
      const summary = await one(ctx.pool, "select * from public.match_summaries where match_id = $1", [params.id]);
      const config = configFromRow(full);
      return {
        ...m,
        config,
        players,
        officials,
        scoringSession: session,
        summary,
        viewer: {
          canScore: user ? await canScoreMatch(ctx.pool, params.id, user.id) : false,
          canManage: user ? isAdmin(user) || m.createdBy === user.id || (await isTeamManager(ctx.pool, m.teamAId, user.id)) || (await isTeamManager(ctx.pool, m.teamBId, user.id)) || (m.tournamentId ? await isTournamentOrganizer(ctx.pool, m.tournamentId, user.id) : false) : false,
          isParticipant: user ? await isMatchParticipant(ctx.pool, params.id, user.id) : false,
        },
      };
    },
  });

  route(r, ctx, {
    method: "patch",
    path: "/matches/:id",
    summary: "Update match logistics or cancel it (managers)",
    tags: ["Matches"],
    params: IdParams,
    body: UpdateMatchInput,
    handler: async ({ params, user, body, req }) => {
      const m = await getMatchRow(ctx.pool, params.id);
      await requireMatchManager(ctx, m, user!);
      if (body.status === "cancelled" && !["draft", "scheduled"].includes(m.status)) throw conflict("Only matches that have not started can be cancelled; use an abandon event otherwise");
      const after = await updateById(ctx.pool, "public.matches", params.id, body);
      await audit(ctx.pool, { actorId: user!.id, action: "match.update", entityType: "match", entityId: params.id, after: body, req });
      return after;
    },
  });

  route(r, ctx, {
    method: "put",
    path: "/matches/:id/players",
    summary: "Set a team's playing list for the match (team managers)",
    tags: ["Matches"],
    status: 200,
    params: IdParams,
    body: SetMatchPlayersInput,
    handler: async ({ params, user, body, req }) => {
      const m = await getMatchRow(ctx.pool, params.id);
      if (body.teamId !== m.teamAId && body.teamId !== m.teamBId) throw badRequest("Team is not part of this match");
      if (m.createdBy !== user!.id) await requireTeamManager(ctx.pool, body.teamId, user!);
      if (!["draft", "scheduled", "toss"].includes(m.status) && !isAdmin(user)) throw conflict("Playing lists are locked once the match is live (use substitute/impact player events)");
      const xi = body.players.filter((p) => p.isPlayingXi);
      if (xi.length > m.playersPerSide) throw badRequest(`At most ${m.playersPerSide} players can be in the playing side`);
      const members = await many<{ userId: string }>(ctx.pool, "select user_id from public.team_members where team_id = $1 and status = 'active'", [body.teamId]);
      const memberIds = new Set(members.map((x) => x.userId));
      const outsiders = body.players.filter((p) => !memberIds.has(p.playerId));
      if (outsiders.length) throw badRequest("All selected players must be active team members (invite them first)", { playerIds: outsiders.map((o) => o.playerId) });
      await withTransaction(ctx.pool, async (tx) => {
        await tx.query("delete from public.match_players where match_id = $1 and team_id = $2", [params.id, body.teamId]);
        for (const p of body.players) {
          await tx.query("insert into public.match_players (match_id, team_id, player_id, is_playing_xi, is_substitute, is_captain, is_wicketkeeper, batting_order, confirmed) values ($1,$2,$3,$4,$5,$6,$7,$8,true)", [params.id, body.teamId, p.playerId, p.isPlayingXi, p.isSubstitute, p.isCaptain, p.isWicketkeeper, p.battingOrder ?? null]);
        }
        await audit(tx, { actorId: user!.id, action: "match.players.set", entityType: "match", entityId: params.id, after: body, req });
      });
      return many(ctx.pool, "select mp.*, u.full_name from public.match_players mp join public.users u on u.id = mp.player_id where mp.match_id = $1 and mp.team_id = $2 order by mp.batting_order nulls last", [params.id, body.teamId]);
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/matches/:id/officials",
    summary: "Assign a scorer, umpire, referee or volunteer",
    tags: ["Matches"],
    params: IdParams,
    body: AddMatchOfficialInput,
    handler: async ({ params, user, body, req }) => {
      const m = await getMatchRow(ctx.pool, params.id);
      await requireMatchManager(ctx, m, user!);
      await ctx.pool.query("insert into public.match_officials (match_id, user_id, role, assigned_by, accepted) values ($1, $2, $3, $4, false) on conflict do nothing", [params.id, body.userId, body.role, user!.id]);
      await notify(ctx.pool, { userId: body.userId, type: "match_invitation", title: `You have been assigned as ${body.role}`, data: { matchId: params.id, role: body.role }, link: `/matches/${params.id}` });
      await audit(ctx.pool, { actorId: user!.id, action: "match.official.add", entityType: "match", entityId: params.id, after: body, req });
      return many(ctx.pool, "select mo.*, u.full_name from public.match_officials mo join public.users u on u.id = mo.user_id where mo.match_id = $1", [params.id]);
    },
  });

  route(r, ctx, {
    method: "delete",
    path: "/matches/:id/officials/:userId/:role",
    summary: "Remove an official",
    tags: ["Matches"],
    params: z.object({ id: z.string().uuid(), userId: z.string().uuid(), role: AddMatchOfficialInput.shape.role }),
    handler: async ({ params, user }) => {
      const m = await getMatchRow(ctx.pool, params.id);
      await requireMatchManager(ctx, m, user!);
      await ctx.pool.query("delete from public.match_officials where match_id = $1 and user_id = $2 and role = $3", [params.id, params.userId, params.role]);
      return null;
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/matches/:id/officials/accept",
    summary: "Accept an official assignment (the assigned user)",
    tags: ["Matches"],
    status: 200,
    params: IdParams,
    handler: async ({ params, user }) => {
      await ctx.pool.query("update public.match_officials set accepted = true where match_id = $1 and user_id = $2", [params.id, user!.id]);
      return many(ctx.pool, "select * from public.match_officials where match_id = $1 and user_id = $2", [params.id, user!.id]);
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/matches/:id/invitations",
    summary: "Invite a player, scorer, umpire or volunteer to the match",
    tags: ["Matches"],
    params: IdParams,
    body: MatchInvitationInput,
    handler: async ({ params, user, body, req }) => {
      const m = await getMatchRow(ctx.pool, params.id);
      if (body.role === "player" && body.teamId) {
        if (m.createdBy !== user!.id) await requireTeamManager(ctx.pool, body.teamId, user!);
      } else await requireMatchManager(ctx, m, user!);
      let invitedUserId = body.userId ?? null;
      if (!invitedUserId && body.email) invitedUserId = (await scalar<string | null>(ctx.pool, "select id from public.users where email = $1", [body.email])) ?? null;
      const inv = await insert<{ id: string; token: string }>(ctx.pool, "public.match_invitations", {
        matchId: params.id,
        teamId: body.teamId ?? null,
        role: body.role,
        invitedUserId,
        invitedEmail: body.email ?? null,
        invitedBy: user!.id,
        message: body.message ?? null,
        expiresAt: new Date(Date.now() + body.expiresInHours * 3600_000).toISOString(),
      });
      if (invitedUserId) await notify(ctx.pool, { userId: invitedUserId, type: "match_invitation", title: `Invitation to ${body.role === "player" ? "play in" : `${body.role} at`} a match`, body: body.message ?? "", data: { matchId: params.id, invitationId: inv.id }, link: `/matches/${params.id}?invitation=${inv.id}` });
      await audit(ctx.pool, { actorId: user!.id, action: "match.invite", entityType: "match", entityId: params.id, after: body, req });
      return { ...inv, inviteLink: `${ctx.env.WEB_BASE_URL}/matches/${params.id}?invite=${inv.token}` };
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/matches/:id/invitations/:invitationId/respond",
    summary: "Accept or decline a match invitation",
    tags: ["Matches"],
    status: 200,
    params: z.object({ id: z.string().uuid(), invitationId: z.string().uuid() }),
    body: z.object({ decision: z.enum(["accepted", "declined"]), token: z.string().optional() }),
    handler: async ({ params, user, body }) => {
      const inv = await one<{ id: string; teamId: string | null; role: string; invitedUserId: string | null; invitedEmail: string | null; token: string; status: string; expiresAt: string; invitedBy: string }>(ctx.pool, "select * from public.match_invitations where id = $1 and match_id = $2", [params.invitationId, params.id]);
      if (!inv) throw notFound("Invitation");
      const addressed = inv.invitedUserId === user!.id || (inv.invitedEmail && inv.invitedEmail.toLowerCase() === user!.email.toLowerCase()) || (body.token && body.token === inv.token);
      if (!addressed) throw forbidden("This invitation is not addressed to you");
      if (inv.status !== "pending") throw conflict(`Invitation already ${inv.status}`);
      if (new Date(inv.expiresAt) < new Date()) throw conflict("Invitation has expired");
      await withTransaction(ctx.pool, async (tx) => {
        await tx.query("update public.match_invitations set status = $2, responded_at = now(), invited_user_id = coalesce(invited_user_id, $3) where id = $1", [inv.id, body.decision, user!.id]);
        if (body.decision === "accepted") {
          if (inv.role === "player" && inv.teamId) {
            await tx.query("insert into public.team_members (team_id, user_id, role) values ($1, $2, 'player') on conflict (team_id, user_id) do update set status = 'active', left_at = null", [inv.teamId, user!.id]);
            await tx.query("insert into public.match_players (match_id, team_id, player_id, is_playing_xi, is_substitute, confirmed) values ($1, $2, $3, true, false, true) on conflict (match_id, player_id) do update set confirmed = true", [params.id, inv.teamId, user!.id]);
          } else {
            await tx.query("insert into public.match_officials (match_id, user_id, role, assigned_by, accepted) values ($1, $2, $3, $4, true) on conflict (match_id, user_id, role) do update set accepted = true", [params.id, user!.id, inv.role, inv.invitedBy]);
          }
        }
        await notify(tx, { userId: inv.invitedBy, type: "match_invitation", title: `${user!.fullName} ${body.decision} your match invitation`, data: { matchId: params.id }, link: `/matches/${params.id}` });
      });
      return one(ctx.pool, "select * from public.match_invitations where id = $1", [inv.id]);
    },
  });

  /* ───────────── scoring ───────────── */

  route(r, ctx, {
    method: "get",
    path: "/matches/:id/state",
    summary: "Full derived match state (for the scoring console)",
    tags: ["Scoring"],
    auth: "optional",
    params: IdParams,
    handler: async ({ params, user }) => {
      const m = await getMatchRow(ctx.pool, params.id);
      await assertVisible(ctx, m, user);
      const state = m.stateCache ?? deriveMatchState(configFromRow(m), await loadEvents(ctx.pool, m.id));
      const names = await namesFor(ctx.pool, m);
      return { state, lastSequence: m.lastSequence, stateVersion: m.stateVersion, names: { players: Object.fromEntries(names.roster.flatMap((t) => t.playerIds.map((id) => [id, names.resolve(id)]))), teams: { [m.teamAId]: names.teamName(m.teamAId), [m.teamBId]: names.teamName(m.teamBId) } }, roster: names.roster };
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/matches/:id/scorecard",
    summary: "Full scorecard (batting, bowling, fall of wickets, partnerships)",
    tags: ["Scoring", "Matches"],
    auth: "optional",
    params: IdParams,
    handler: async ({ params, user }) => {
      const m = await getMatchRow(ctx.pool, params.id);
      await assertVisible(ctx, m, user);
      return scorecardFor(ctx.pool, m);
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/matches/:id/events",
    summary: "Raw event log (append-only, with corrections)",
    tags: ["Scoring"],
    auth: "optional",
    params: IdParams,
    query: z.object({ after: z.coerce.number().int().min(0).default(0), limit: z.coerce.number().int().min(1).max(2000).default(2000) }),
    handler: async ({ params, query, user }) => {
      const m = await getMatchRow(ctx.pool, params.id);
      await assertVisible(ctx, m, user);
      const rows = await many(ctx.pool, "select e.sequence, e.event_type, e.innings_number, e.payload, e.client_event_id, e.recorded_at, e.recorded_by, u.full_name as recorded_by_name from public.match_events e left join public.users u on u.id = e.recorded_by where e.match_id = $1 and e.sequence > $2 order by e.sequence limit $3", [params.id, query.after, query.limit]);
      return reply(rows, { meta: { lastSequence: m.lastSequence } });
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/matches/:id/events",
    summary: "Append a scoring event (ball, wicket, toss, innings change, interruption, correction…)",
    description: "Validated against the derived state. Send `expectedSequence` for optimistic concurrency (409 when stale) and `clientEventId` for safe retries. Returns the updated scoreboard.",
    tags: ["Scoring"],
    params: IdParams,
    body: AppendEventInput,
    handler: async ({ params, user, body }) => {
      await requireScorer(ctx.pool, params.id, user!);
      const result = await appendEvent(ctx, params.id, user!, body);
      return reply(result, { status: result.idempotent ? 200 : 201 });
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/matches/:id/events/validate",
    summary: "Dry-run validation of an event (no write)",
    tags: ["Scoring"],
    status: 200,
    params: IdParams,
    body: z.object({ event: ScoringEventPayload }),
    handler: async ({ params, user, body }) => {
      await requireScorer(ctx.pool, params.id, user!);
      return validateOnly(ctx.pool, params.id, body.event);
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/matches/:id/scoring-session",
    summary: "Claim the scoring console for this match (one active scorer; others see read-only)",
    tags: ["Scoring"],
    status: 200,
    params: IdParams,
    body: z.object({ deviceLabel: z.string().max(80).optional(), takeOver: z.boolean().default(false) }),
    handler: async ({ params, user, body }) => {
      await requireScorer(ctx.pool, params.id, user!);
      const existing = await one<{ scorerId: string; heartbeatAt: string }>(ctx.pool, "select scorer_id, heartbeat_at from public.match_scoring_sessions where match_id = $1", [params.id]);
      const stale = existing ? Date.now() - new Date(existing.heartbeatAt).getTime() > 2 * 60_000 : true;
      if (existing && existing.scorerId !== user!.id && !stale && !body.takeOver) throw conflict("Another scorer currently holds this match. Ask them to release it or take over explicitly.", { scorerId: existing.scorerId });
      await ctx.pool.query("insert into public.match_scoring_sessions (match_id, scorer_id, device_label) values ($1, $2, $3) on conflict (match_id) do update set scorer_id = excluded.scorer_id, device_label = excluded.device_label, started_at = now(), heartbeat_at = now()", [params.id, user!.id, body.deviceLabel ?? null]);
      return one(ctx.pool, "select * from public.match_scoring_sessions where match_id = $1", [params.id]);
    },
  });

  route(r, ctx, {
    method: "delete",
    path: "/matches/:id/scoring-session",
    summary: "Release the scoring console",
    tags: ["Scoring"],
    params: IdParams,
    handler: async ({ params, user }) => {
      await ctx.pool.query("delete from public.match_scoring_sessions where match_id = $1 and (scorer_id = $2 or $3)", [params.id, user!.id, isAdmin(user)]);
      return null;
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/matches/:id/commentary",
    summary: "Ball-by-ball commentary generated from the event log",
    tags: ["Scoring", "Matches"],
    auth: "optional",
    params: IdParams,
    query: z.object({ limit: z.coerce.number().int().min(1).max(1000).default(200) }),
    handler: async ({ params, query, user }) => {
      const m = await getMatchRow(ctx.pool, params.id);
      await assertVisible(ctx, m, user);
      const names = await namesFor(ctx.pool, m);
      const state = m.stateCache ?? deriveMatchState(configFromRow(m), await loadEvents(ctx.pool, m.id));
      return buildCommentary(state, names.resolve, names.teamName, query.limit);
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/matches/:id/summary",
    summary: "Factual match summary (optionally rephrased by AI, always labelled)",
    tags: ["Matches", "AI"],
    auth: "optional",
    params: IdParams,
    query: z.object({ ai: z.coerce.boolean().default(false) }),
    handler: async ({ params, query, user }) => {
      const m = await getMatchRow(ctx.pool, params.id);
      await assertVisible(ctx, m, user);
      const stored = await one<{ headline: string; paragraphs: string[]; facts: Record<string, unknown>; aiGenerated: boolean; model: string | null }>(ctx.pool, "select * from public.match_summaries where match_id = $1", [params.id]);
      const projection = stored ? null : await projectionFor(ctx.pool, m);
      const base = stored ?? { headline: projection!.summary.headline, paragraphs: projection!.summary.paragraphs, facts: projection!.summary.facts, aiGenerated: false, model: null };
      if (!query.ai || !ctx.ai.enabled || m.status !== "completed") return { ...base, aiAvailable: ctx.ai.enabled };
      const text = await ctx.ai.complete(`Rewrite this cricket match report as 2 short, engaging paragraphs. Use ONLY these facts and numbers, do not add any others.\n\nHEADLINE: ${base.headline}\nFACTS:\n${base.paragraphs.join("\n")}`, { maxTokens: 400, temperature: 0.6 });
      if (!text) return { ...base, aiAvailable: true, aiError: "The AI service did not respond; showing the factual summary." };
      await ctx.pool.query("update public.match_summaries set paragraphs = $2, ai_generated = true, model = $3, generated_at = now() where match_id = $1", [params.id, text.split(/\n{2,}/), ctx.ai.model]);
      return { ...base, paragraphs: text.split(/\n{2,}/), aiGenerated: true, model: ctx.ai.model, aiAvailable: true };
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/matches/:id/performances",
    summary: "Per-player performance rows, points and awards",
    tags: ["Statistics", "Matches"],
    auth: "optional",
    params: IdParams,
    handler: async ({ params, user }) => {
      const m = await getMatchRow(ctx.pool, params.id);
      await assertVisible(ctx, m, user);
      const stored = await many(ctx.pool, "select pmp.*, u.full_name from public.player_match_performances pmp join public.users u on u.id = pmp.player_id where pmp.match_id = $1 order by pmp.total_points desc", [params.id]);
      if (stored.length) return stored;
      const p = await projectionFor(ctx.pool, m);
      return p.performances.map((x) => ({ ...x, fullName: p.names.resolve(x.playerId), provisional: true }));
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/matches/:id/dls",
    summary: "DLS panel: interruptions, resources, revised target — labelled OFFICIAL / PROVISIONAL / UNAVAILABLE",
    tags: ["Scoring", "DLS"],
    auth: "optional",
    params: IdParams,
    handler: async ({ params, user }) => {
      const m = await getMatchRow(ctx.pool, params.id);
      await assertVisible(ctx, m, user);
      const state = m.stateCache ?? deriveMatchState(configFromRow(m), await loadEvents(ctx.pool, m.id));
      return buildDlsPanel(state, { provider: ctx.dls });
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/matches/:id/dls/scenario",
    summary: "Hypothetical DLS scenario (what if the chase is reduced to N overs now?)",
    tags: ["Scoring", "DLS"],
    status: 200,
    params: IdParams,
    body: z.object({ revisedOversBalls: z.number().int().min(1), atBalls: z.number().int().min(0).optional(), wicketsLost: z.number().int().min(0).max(10).optional() }),
    handler: async ({ params, user, body }) => {
      const m = await getMatchRow(ctx.pool, params.id);
      await assertVisible(ctx, m, user);
      const state = m.stateCache ?? deriveMatchState(configFromRow(m), await loadEvents(ctx.pool, m.id));
      return dlsScenario(state, { provider: ctx.dls, ...body });
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/matches/:id/verify",
    summary: "Set the verification level of a match's statistics",
    description: "Scorer officials may set scorer_verified, tournament organisers organizer_verified, administrators officially_certified. Never applied automatically.",
    tags: ["Matches", "Statistics"],
    status: 200,
    params: IdParams,
    body: z.object({ level: VerificationLevel, note: z.string().max(500).optional() }),
    handler: async ({ params, user, body, req }) => {
      const m = await getMatchRow(ctx.pool, params.id);
      const allowed: VerificationLevel[] = ["self_reported"];
      const isScorer = Boolean(await scalar<number>(ctx.pool, "select count(*) from public.match_officials where match_id = $1 and user_id = $2 and role in ('scorer','umpire','referee')", [params.id, user!.id]));
      if (isScorer && user!.roles.includes("umpire_scorer")) allowed.push("scorer_verified");
      if (m.tournamentId && (await isTournamentOrganizer(ctx.pool, m.tournamentId, user!.id))) allowed.push("scorer_verified", "organizer_verified");
      if (isAdmin(user)) allowed.push("scorer_verified", "organizer_verified", "officially_certified");
      if (!allowed.includes(body.level)) throw forbidden(`You may set: ${allowed.join(", ")}`);
      await withTransaction(ctx.pool, async (tx) => {
        await tx.query("update public.matches set verification = $2, verified_by = $3, verified_at = now() where id = $1", [params.id, body.level, user!.id]);
        await tx.query("update public.player_match_performances set verification = $2 where match_id = $1", [params.id, body.level]);
        await tx.query("update public.player_achievements set verification = $2 where match_id = $1", [params.id, body.level]);
        await audit(tx, { actorId: user!.id, action: "match.verify", entityType: "match", entityId: params.id, before: { level: m.verification }, after: { level: body.level, note: body.note }, req });
      });
      const players = await many<{ playerId: string }>(ctx.pool, "select player_id from public.player_match_performances where match_id = $1", [params.id]);
      for (const p of players) await recomputeCareerStats(ctx.pool, p.playerId);
      if (m.tournamentId) await refreshStandings(ctx.pool, m.tournamentId);
      return getMatchRow(ctx.pool, params.id);
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/matches/:id/stream",
    summary: "Server-Sent Events stream of live updates (event appended, status changes)",
    tags: ["Realtime", "Scoring"],
    auth: "optional",
    params: IdParams,
    handler: async ({ params, user, req, res }) => {
      const m = await getMatchRow(ctx.pool, params.id);
      await assertVisible(ctx, m, user);
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
      const send = (type: string, data: unknown) => res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
      send("snapshot", { status: m.status, lastSequence: m.lastSequence, scoreboard: m.scoreboard });
      const unsubscribe = ctx.realtime.subscribe(`match:${params.id}`, (msg) => send(msg.type, msg.payload));
      const heartbeat = setInterval(() => res.write(": ping\n\n"), 25_000);
      req.on("close", () => {
        clearInterval(heartbeat);
        unsubscribe();
      });
    },
  });

  return r;
}

async function requireMatchManager(ctx: AppContext, m: MatchRow, user: NonNullable<Parameters<typeof requireScorer>[2]>): Promise<void> {
  if (isAdmin(user) || m.createdBy === user.id) return;
  if ((await isTeamManager(ctx.pool, m.teamAId, user.id)) || (await isTeamManager(ctx.pool, m.teamBId, user.id))) return;
  if (m.tournamentId && (await isTournamentOrganizer(ctx.pool, m.tournamentId, user.id))) return;
  throw forbidden("Only match managers can do that");
}

async function assertVisible(ctx: AppContext, m: MatchRow, user: Parameters<typeof isAdmin>[0]): Promise<void> {
  if (m.isPublic) return;
  if (user && (isAdmin(user) || (await isMatchParticipant(ctx.pool, m.id, user.id)))) return;
  throw notFound("Match");
}
