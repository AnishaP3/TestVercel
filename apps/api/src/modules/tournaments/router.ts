import { Router } from "express";
import { z } from "zod";
import { AssignOfficialsInput, CreateTournamentInput, GenerateFixturesInput, IdParams, RegisterTeamInput, TournamentAwardInput, TournamentListQuery, UpdateTournamentInput, type StandingRow } from "@smart-cricket/types";
import { generateFixturePlan, projectedNrr, requiredChaseBalls, requiredRestriction, requiredVictoryMargin, scheduleFixtures, type FixtureSlot } from "@smart-cricket/cricket-engine";
import { isAdmin } from "../../auth/users";
import type { AppContext } from "../../context";
import { withTransaction } from "../../db/pool";
import { insert, many, one, scalar, updateById, Where } from "../../db/sql";
import { audit } from "../../lib/audit";
import { badRequest, conflict, forbidden, notFound } from "../../lib/errors";
import { notify } from "../../lib/notify";
import { paginate } from "../../lib/pagination";
import { route } from "../../lib/route";
import { isTeamManager, isTournamentOrganizer, requireTeamManager, requireTournamentOrganizer } from "../shared/access";
import { refreshStandings } from "../matches/service";

const TOURNAMENT_SQL = `
  select t.*, u.full_name as organizer_name,
         (select count(*)::int from public.tournament_teams tt where tt.tournament_id = t.id and tt.status = 'approved') as approved_teams,
         (select count(*)::int from public.tournament_teams tt where tt.tournament_id = t.id and tt.status = 'pending') as pending_teams,
         (select count(*)::int from public.matches m where m.tournament_id = t.id) as match_count,
         (select count(*)::int from public.matches m where m.tournament_id = t.id and m.status in ('completed','no_result','abandoned')) as completed_matches
    from public.tournaments t
    join public.users u on u.id = t.organizer_id`;

async function uniqueSlug(db: AppContext["pool"], base: string): Promise<string> {
  const root = (await scalar<string>(db, "select public.slugify($1)", [base])) || "tournament";
  let slug = root;
  for (let i = 2; await scalar<number>(db, "select count(*) from public.tournaments where slug = $1", [slug]); i++) slug = `${root}-${i}`;
  return slug;
}

interface TournamentRow {
  id: string;
  organizerId: string;
  name: string;
  type: string;
  status: string;
  format: string;
  oversPerInnings: number | null;
  customFormatId: string | null;
  groupCount: number | null;
  advancingPerGroup: number | null;
  maxTeams: number;
  registrationOpen: boolean;
  registrationFeeMinor: number;
  currency: string;
  isPublic: boolean;
  performanceRuleSetId: string | null;
  country: string;
  city: string | null;
}

async function getTournament(ctx: AppContext, id: string): Promise<TournamentRow> {
  const t = await one<TournamentRow>(ctx.pool, "select * from public.tournaments where id = $1", [id]);
  if (!t) throw notFound("Tournament");
  return t;
}

function slotLabel(slot: FixtureSlot, teamNames: Map<string, string>): string {
  switch (slot.kind) {
    case "team":
      return teamNames.get(slot.teamId) ?? "Team";
    case "winner":
      return `Winner of ${slot.fixtureKey}`;
    case "loser":
      return `Loser of ${slot.fixtureKey}`;
    case "group_position":
      return `Group ${slot.groupKey} #${slot.position}`;
    case "league_position":
      return `League #${slot.position}`;
    case "bye":
      return "Bye";
  }
}

export function tournamentsRouter(ctx: AppContext): Router {
  const r = Router();

  route(r, ctx, {
    method: "get",
    path: "/tournaments",
    summary: "Browse tournaments",
    tags: ["Tournaments"],
    auth: "optional",
    query: TournamentListQuery,
    handler: async ({ query, user }) => {
      const w = new Where();
      if (user) w.add("(t.is_public or t.organizer_id = ? or public.is_tournament_organizer(t.id, ?))", user.id, user.id);
      else w.add("t.is_public");
      w.addIf(query.q, "t.name ilike ?", `%${query.q}%`);
      w.addIf(query.country, "t.country ilike ?", query.country);
      w.addIf(query.city, "t.city ilike ?", query.city);
      w.addIf(query.format, "t.format = ?", query.format);
      w.addIf(query.status, "t.status = ?", query.status);
      if (query.mine) {
        if (!user) throw forbidden("Sign in to list your tournaments");
        w.add("(t.organizer_id = ? or public.is_tournament_organizer(t.id, ?) or exists (select 1 from public.tournament_teams tt join public.team_members tm on tm.team_id = tt.team_id where tt.tournament_id = t.id and tm.user_id = ? and tm.status = 'active'))", user.id, user.id, user.id);
      }
      return paginate(ctx.pool, query, `${TOURNAMENT_SQL} ${w.sql} order by case t.status when 'in_progress' then 0 when 'registration_open' then 1 when 'registration_closed' then 2 else 3 end, t.start_date desc`, `select count(*) from public.tournaments t ${w.sql}`, w.params);
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/tournaments",
    summary: "Create a tournament (organizer)",
    tags: ["Tournaments"],
    roles: ["tournament_organizer", "club_association", "administrator"],
    body: CreateTournamentInput,
    handler: async ({ user, body, req }) => {
      const t = await withTransaction(ctx.pool, async (tx) => {
        const slug = body.slug ?? (await uniqueSlug(ctx.pool, body.name));
        const row = await insert<{ id: string }>(tx, "public.tournaments", {
          organizerId: user!.id,
          name: body.name,
          slug,
          description: body.description ?? null,
          logoUrl: body.logoUrl ?? null,
          bannerUrl: body.bannerUrl ?? null,
          country: body.country,
          state: body.state ?? null,
          city: body.city ?? null,
          format: body.format,
          oversPerInnings: body.oversPerInnings,
          customFormatId: body.customFormatId ?? null,
          type: body.type,
          status: body.registrationOpen ? "registration_open" : "draft",
          startDate: body.startDate,
          endDate: body.endDate,
          maxTeams: body.maxTeams,
          groupCount: body.groupCount,
          advancingPerGroup: body.advancingPerGroup,
          registrationFeeMinor: body.registrationFee?.amountMinor ?? 0,
          currency: body.registrationFee?.currency ?? "USD",
          rules: body.rules ?? null,
          prizeInfo: body.prizeInfo ?? null,
          competitionLevel: body.competitionLevel,
          standingsRules: JSON.stringify(body.standingsRules),
          isPublic: body.isPublic,
          registrationOpen: body.registrationOpen,
        });
        for (const venueId of body.venueIds) await tx.query("insert into public.tournament_venues (tournament_id, venue_id) values ($1, $2) on conflict do nothing", [row.id, venueId]);
        await audit(tx, { actorId: user!.id, action: "tournament.create", entityType: "tournament", entityId: row.id, after: body, req });
        return row;
      });
      return one(ctx.pool, `${TOURNAMENT_SQL} where t.id = $1`, [t.id]);
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/tournaments/:id",
    summary: "Tournament detail: teams, venues, officials, fixtures, standings, awards",
    tags: ["Tournaments"],
    auth: "optional",
    params: IdParams,
    handler: async ({ params, user }) => {
      const t = await one<TournamentRow & { isPublic: boolean }>(ctx.pool, `${TOURNAMENT_SQL} where t.id = $1`, [params.id]);
      if (!t) throw notFound("Tournament");
      const organiser = user ? isAdmin(user) || (await isTournamentOrganizer(ctx.pool, t.id, user.id)) : false;
      if (!t.isPublic && !organiser) throw notFound("Tournament");
      const [teams, venues, officials, fixtures, standings, awards] = await Promise.all([
        many(ctx.pool, "select tt.*, tm.name, tm.short_name, tm.logo_url, tm.primary_color, tm.city, p.status as payment_status, u.full_name as registered_by_name from public.tournament_teams tt join public.teams tm on tm.id = tt.team_id left join public.payments p on p.id = tt.payment_id left join public.users u on u.id = tt.registered_by where tt.tournament_id = $1 order by tt.status, tt.seed nulls last, tm.name", [t.id]),
        many(ctx.pool, "select v.id, v.name, v.city, v.country, v.ground_type from public.tournament_venues tv join public.venues v on v.id = tv.venue_id where tv.tournament_id = $1", [t.id]),
        many(ctx.pool, "select o.*, u.full_name, u.avatar_url from public.tournament_officials o join public.users u on u.id = o.user_id where o.tournament_id = $1", [t.id]),
        fixturesFor(ctx, t.id),
        many<StandingRow>(ctx.pool, "select s.*, tm.name as team_name from public.tournament_standings s join public.teams tm on tm.id = s.team_id where s.tournament_id = $1 order by s.group_key nulls first, s.rank", [t.id]),
        many(ctx.pool, "select a.*, u.full_name as player_name, tm.name as team_name from public.tournament_awards a left join public.users u on u.id = a.player_id left join public.teams tm on tm.id = a.team_id where a.tournament_id = $1 order by a.created_at", [t.id]),
      ]);
      return { ...t, teams: organiser ? teams : teams.filter((x) => (x as { status: string }).status === "approved"), venues, officials, fixtures, standings, awards, viewer: { canManage: organiser } };
    },
  });

  route(r, ctx, {
    method: "patch",
    path: "/tournaments/:id",
    summary: "Update tournament settings or status (organizer)",
    tags: ["Tournaments"],
    params: IdParams,
    body: UpdateTournamentInput,
    handler: async ({ params, user, body, req }) => {
      await requireTournamentOrganizer(ctx.pool, params.id, user!);
      const { venueIds, registrationFee, standingsRules, ...rest } = body;
      const data: Record<string, unknown> = { ...rest };
      if (registrationFee !== undefined) {
        data.registrationFeeMinor = registrationFee?.amountMinor ?? 0;
        data.currency = registrationFee?.currency ?? "USD";
      }
      if (standingsRules !== undefined) data.standingsRules = JSON.stringify(standingsRules);
      if (body.registrationOpen === true && !body.status) data.status = "registration_open";
      const row = await updateById(ctx.pool, "public.tournaments", params.id, data);
      if (venueIds) {
        await ctx.pool.query("delete from public.tournament_venues where tournament_id = $1", [params.id]);
        for (const v of venueIds) await ctx.pool.query("insert into public.tournament_venues (tournament_id, venue_id) values ($1, $2) on conflict do nothing", [params.id, v]);
      }
      if (standingsRules !== undefined) await refreshStandings(ctx.pool, params.id);
      await audit(ctx.pool, { actorId: user!.id, action: "tournament.update", entityType: "tournament", entityId: params.id, after: body, req });
      return row;
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/tournaments/:id/register",
    summary: "Register a team (team manager). Approval by the organizer is required.",
    tags: ["Tournaments"],
    params: IdParams,
    body: RegisterTeamInput,
    handler: async ({ params, user, body, req }) => {
      const t = await getTournament(ctx, params.id);
      await requireTeamManager(ctx.pool, body.teamId, user!);
      if (!t.registrationOpen || !["draft", "registration_open"].includes(t.status)) throw conflict("Registration is closed for this tournament");
      const approved = await scalar<number>(ctx.pool, "select count(*) from public.tournament_teams where tournament_id = $1 and status in ('approved','pending')", [t.id]);
      if (Number(approved) >= t.maxTeams) throw conflict(`This tournament already has ${t.maxTeams} teams registered`);
      let paymentId: string | null = null;
      if (t.registrationFeeMinor > 0) {
        const p = await insert<{ id: string }>(ctx.pool, "public.payments", {
          payerId: user!.id,
          payeeId: t.organizerId,
          category: "tournament_registration",
          referenceType: "tournament_team",
          referenceId: t.id,
          amountMinor: t.registrationFeeMinor,
          currency: t.currency,
          description: `Registration fee — ${t.name}`,
          provider: ctx.env.PAYMENTS_PROVIDER,
          mode: "test",
          status: "requested",
        });
        paymentId = p.id;
      }
      await ctx.pool.query(
        `insert into public.tournament_teams (tournament_id, team_id, status, squad_player_ids, note, registered_by, payment_id)
         values ($1, $2, 'pending', $3, $4, $5, $6)
         on conflict (tournament_id, team_id) do update set status = 'pending', squad_player_ids = excluded.squad_player_ids, note = excluded.note, registered_by = excluded.registered_by, payment_id = coalesce(public.tournament_teams.payment_id, excluded.payment_id), decided_at = null`,
        [t.id, body.teamId, body.squadPlayerIds, body.note ?? null, user!.id, paymentId],
      );
      await notify(ctx.pool, { userId: t.organizerId, type: "tournament_update", title: "New team registration", body: `A team has registered for ${t.name}`, data: { tournamentId: t.id, teamId: body.teamId }, link: `/tournaments/${t.id}?tab=teams` });
      await audit(ctx.pool, { actorId: user!.id, action: "tournament.register", entityType: "tournament", entityId: t.id, after: body, req });
      return { ...(await one(ctx.pool, "select * from public.tournament_teams where tournament_id = $1 and team_id = $2", [t.id, body.teamId])), payment: paymentId ? { id: paymentId, mode: "test", status: "requested", note: "Payments run in TEST mode; no money is moved until a provider is configured and verified." } : null };
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/tournaments/:id/teams/:teamId/decision",
    summary: "Approve, reject or seed a registered team (organizer)",
    tags: ["Tournaments"],
    status: 200,
    params: z.object({ id: z.string().uuid(), teamId: z.string().uuid() }),
    body: z.object({ status: z.enum(["approved", "rejected", "withdrawn"]), seed: z.number().int().min(1).max(128).optional().nullable(), groupKey: z.string().max(10).optional().nullable() }),
    handler: async ({ params, user, body, req }) => {
      const t = await getTournament(ctx, params.id);
      const manager = body.status === "withdrawn" && (await isTeamManager(ctx.pool, params.teamId, user!.id));
      if (!manager) await requireTournamentOrganizer(ctx.pool, params.id, user!);
      await ctx.pool.query("update public.tournament_teams set status = $3, seed = coalesce($4, seed), group_key = coalesce($5, group_key), decided_at = now() where tournament_id = $1 and team_id = $2", [params.id, params.teamId, body.status, body.seed ?? null, body.groupKey ?? null]);
      const managers = await many<{ userId: string }>(ctx.pool, "select user_id from public.team_members where team_id = $1 and status = 'active' and role in ('owner','captain','manager')", [params.teamId]);
      await notify(ctx.pool, managers.map((m) => ({ userId: m.userId, type: "tournament_update" as const, title: `Your team was ${body.status} for ${t.name}`, data: { tournamentId: t.id }, link: `/tournaments/${t.id}` })));
      await audit(ctx.pool, { actorId: user!.id, action: "tournament.team.decision", entityType: "tournament", entityId: params.id, after: { teamId: params.teamId, ...body }, req });
      await refreshStandings(ctx.pool, params.id);
      return one(ctx.pool, "select * from public.tournament_teams where tournament_id = $1 and team_id = $2", [params.id, params.teamId]);
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/tournaments/:id/officials",
    summary: "Add a tournament-level official (scorer, umpire, referee, volunteer)",
    tags: ["Tournaments"],
    params: IdParams,
    body: z.object({ userId: z.string().uuid(), role: z.enum(["scorer", "umpire", "referee", "volunteer"]) }),
    handler: async ({ params, user, body }) => {
      await requireTournamentOrganizer(ctx.pool, params.id, user!);
      await ctx.pool.query("insert into public.tournament_officials (tournament_id, user_id, role) values ($1, $2, $3) on conflict do nothing", [params.id, body.userId, body.role]);
      await notify(ctx.pool, { userId: body.userId, type: "tournament_update", title: `You were added as a tournament ${body.role}`, data: { tournamentId: params.id }, link: `/tournaments/${params.id}` });
      return many(ctx.pool, "select o.*, u.full_name from public.tournament_officials o join public.users u on u.id = o.user_id where o.tournament_id = $1", [params.id]);
    },
  });

  route(r, ctx, {
    method: "delete",
    path: "/tournaments/:id/officials/:userId/:role",
    summary: "Remove a tournament official",
    tags: ["Tournaments"],
    params: z.object({ id: z.string().uuid(), userId: z.string().uuid(), role: z.enum(["scorer", "umpire", "referee", "volunteer"]) }),
    handler: async ({ params, user }) => {
      await requireTournamentOrganizer(ctx.pool, params.id, user!);
      await ctx.pool.query("delete from public.tournament_officials where tournament_id = $1 and user_id = $2 and role = $3", [params.id, params.userId, params.role]);
      return null;
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/tournaments/:id/fixtures/generate",
    summary: "Generate fixtures (round robin, knockout, groups + playoffs, IPL-style playoffs, double elimination)",
    description: "Uses approved teams (ordered by seed). Placeholder slots (e.g. 'Winner of SF1') are resolved automatically when earlier matches complete.",
    tags: ["Tournaments"],
    params: IdParams,
    body: GenerateFixturesInput,
    handler: async ({ params, user, body, req }) => {
      const t = await getTournament(ctx, params.id);
      await requireTournamentOrganizer(ctx.pool, params.id, user!);
      const teams = await many<{ teamId: string; name: string }>(ctx.pool, "select tt.team_id, tm.name from public.tournament_teams tt join public.teams tm on tm.id = tt.team_id where tt.tournament_id = $1 and tt.status = 'approved' order by tt.seed nulls last, tt.created_at", [t.id]);
      if (teams.length < 2) throw badRequest("At least two approved teams are required before generating fixtures");
      const existing = await scalar<number>(ctx.pool, "select count(*) from public.tournament_fixtures where tournament_id = $1", [t.id]);
      if (Number(existing) > 0 && !body.replaceExisting) throw conflict("Fixtures already exist. Pass replaceExisting=true to regenerate (fixtures linked to played matches are kept).");
      const type = body.type ?? (t.type as GenerateFixturesInput["type"]) ?? "round_robin";
      const plan = generateFixturePlan({ type: type!, teamIds: teams.map((x) => x.teamId), groupCount: t.groupCount ?? 1, advancingPerGroup: t.advancingPerGroup ?? 2, legs: body.legs, seed: body.seed });
      const venueIds = body.venueIds.length ? body.venueIds : (await many<{ venueId: string }>(ctx.pool, "select venue_id from public.tournament_venues where tournament_id = $1", [t.id])).map((v) => v.venueId);
      const scheduled = scheduleFixtures(plan.fixtures, { startAt: new Date(body.startAt), intervalHours: body.intervalHours, matchesPerDay: body.matchesPerDay, venueIds });
      const teamNames = new Map(teams.map((x) => [x.teamId, x.name]));
      await withTransaction(ctx.pool, async (tx) => {
        if (body.replaceExisting) await tx.query("delete from public.tournament_fixtures where tournament_id = $1 and match_id is null", [t.id]);
        for (const g of plan.groups) for (const teamId of g.teamIds) await tx.query("update public.tournament_teams set group_key = $3 where tournament_id = $1 and team_id = $2", [t.id, teamId, g.key]);
        for (const fx of scheduled) {
          const home = fx.teamA.kind === "team" ? fx.teamA.teamId : null;
          const away = fx.teamB.kind === "team" ? fx.teamB.teamId : null;
          await tx.query(
            `insert into public.tournament_fixtures (tournament_id, code, stage, round, match_number, group_key, home_slot, away_slot, home_team_id, away_team_id, venue_id, scheduled_at)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
             on conflict (tournament_id, code) do update set stage = excluded.stage, round = excluded.round, match_number = excluded.match_number, group_key = excluded.group_key, home_slot = excluded.home_slot, away_slot = excluded.away_slot,
               home_team_id = coalesce(public.tournament_fixtures.home_team_id, excluded.home_team_id), away_team_id = coalesce(public.tournament_fixtures.away_team_id, excluded.away_team_id), venue_id = excluded.venue_id, scheduled_at = excluded.scheduled_at
             where public.tournament_fixtures.match_id is null`,
            [t.id, fx.key, fx.stage, fx.round, fx.order, fx.groupKey, JSON.stringify({ ...fx.teamA, label: slotLabel(fx.teamA, teamNames) }), JSON.stringify({ ...fx.teamB, label: slotLabel(fx.teamB, teamNames) }), home, away, fx.venueId, fx.scheduledAt],
          );
        }
        if (t.status === "draft" || t.status === "registration_open") await tx.query("update public.tournaments set status = 'registration_closed', registration_open = false where id = $1", [t.id]);
        await audit(tx, { actorId: user!.id, action: "tournament.fixtures.generate", entityType: "tournament", entityId: t.id, after: { ...body, fixtures: scheduled.length }, req });
      });
      await refreshStandings(ctx.pool, t.id);
      return { warnings: plan.warnings, groups: plan.groups, fixtures: await fixturesFor(ctx, t.id) };
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/tournaments/:id/fixtures",
    summary: "Fixture list with linked matches",
    tags: ["Tournaments"],
    auth: "none",
    params: IdParams,
    handler: async ({ params }) => fixturesFor(ctx, params.id),
  });

  route(r, ctx, {
    method: "patch",
    path: "/tournaments/:id/fixtures/:fixtureId",
    summary: "Reschedule a fixture, set its venue, or resolve placeholder teams manually (organizer)",
    tags: ["Tournaments"],
    params: z.object({ id: z.string().uuid(), fixtureId: z.string().uuid() }),
    body: z.object({ scheduledAt: z.string().datetime({ offset: true }).optional(), venueId: z.string().uuid().optional().nullable(), homeTeamId: z.string().uuid().optional().nullable(), awayTeamId: z.string().uuid().optional().nullable() }),
    handler: async ({ params, user, body }) => {
      await requireTournamentOrganizer(ctx.pool, params.id, user!);
      const fx = await updateById<{ matchId: string | null }>(ctx.pool, "public.tournament_fixtures", params.fixtureId, body);
      if (!fx) throw notFound("Fixture");
      if (fx.matchId && (body.scheduledAt || body.venueId !== undefined)) await updateById(ctx.pool, "public.matches", fx.matchId, { scheduledAt: body.scheduledAt, venueId: body.venueId });
      return fx;
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/tournaments/:id/fixtures/:fixtureId/match",
    summary: "Create the match for a fixture (both teams must be resolved)",
    tags: ["Tournaments", "Matches"],
    params: z.object({ id: z.string().uuid(), fixtureId: z.string().uuid() }),
    body: z.object({ scorerUserIds: z.array(z.string().uuid()).max(2).default([]), umpireUserIds: z.array(z.string().uuid()).max(3).default([]) }).default({}),
    handler: async ({ params, user, body, req }) => {
      const t = await getTournament(ctx, params.id);
      await requireTournamentOrganizer(ctx.pool, params.id, user!);
      const fx = await one<{ id: string; homeTeamId: string | null; awayTeamId: string | null; venueId: string | null; scheduledAt: string | null; matchId: string | null; code: string; stage: string }>(ctx.pool, "select * from public.tournament_fixtures where id = $1 and tournament_id = $2", [params.fixtureId, params.id]);
      if (!fx) throw notFound("Fixture");
      if (fx.matchId) throw conflict("A match already exists for this fixture", { matchId: fx.matchId });
      if (!fx.homeTeamId || !fx.awayTeamId) throw conflict("Both teams must be known before the match can be created (earlier fixtures still pending)");
      let config: Record<string, unknown> = { format: t.format, oversPerInnings: t.oversPerInnings, ballsPerOver: 6, playersPerSide: 11, maxOversPerBowler: t.oversPerInnings ? Math.ceil(t.oversPerInnings / 5) : null, modifiers: {} };
      if (t.customFormatId) {
        const f = await one<{ oversPerInnings: number; ballsPerOver: number; playersPerSide: number; maxOversPerBowler: number | null; modifiers: unknown }>(ctx.pool, "select * from public.custom_formats where id = $1", [t.customFormatId]);
        if (f) config = { format: "custom", oversPerInnings: f.oversPerInnings, ballsPerOver: f.ballsPerOver, playersPerSide: f.playersPerSide, maxOversPerBowler: f.maxOversPerBowler, modifiers: f.modifiers };
      }
      const venue = fx.venueId ? await one<{ name: string; city: string; country: string }>(ctx.pool, "select name, city, country from public.venues where id = $1", [fx.venueId]) : null;
      const match = await withTransaction(ctx.pool, async (tx) => {
        const m = await insert<{ id: string }>(tx, "public.matches", {
          title: `${t.name} — ${fx.code}`,
          createdBy: user!.id,
          teamAId: fx.homeTeamId,
          teamBId: fx.awayTeamId,
          tournamentId: t.id,
          fixtureId: fx.id,
          venueId: fx.venueId,
          groundName: venue?.name ?? null,
          city: venue?.city ?? t.city,
          country: venue?.country ?? t.country,
          scheduledAt: fx.scheduledAt ?? new Date().toISOString(),
          status: "scheduled",
          format: config.format,
          oversPerInnings: config.oversPerInnings,
          ballsPerOver: config.ballsPerOver,
          playersPerSide: config.playersPerSide,
          inningsPerSide: 1,
          maxOversPerBowler: config.maxOversPerBowler,
          customFormatId: t.customFormatId,
          modifiers: JSON.stringify(config.modifiers ?? {}),
          performanceRuleSetId: t.performanceRuleSetId,
          isPublic: t.isPublic,
          superOverOnTie: fx.stage !== "league" && fx.stage !== "group",
        });
        await tx.query("update public.tournament_fixtures set match_id = $2 where id = $1", [fx.id, m.id]);
        for (const teamId of [fx.homeTeamId, fx.awayTeamId]) {
          await tx.query(
            `insert into public.match_players (match_id, team_id, player_id, is_playing_xi, is_captain, batting_order)
             select $1, tt.team_id, pid, ord <= $3, pid = tm.captain_user_id, ord
               from public.tournament_teams tt join public.teams tm on tm.id = tt.team_id, unnest(tt.squad_player_ids) with ordinality as s(pid, ord)
              where tt.tournament_id = $4 and tt.team_id = $2 on conflict do nothing`,
            [m.id, teamId, config.playersPerSide, t.id],
          );
          await tx.query(
            `insert into public.match_players (match_id, team_id, player_id, is_playing_xi, is_captain, batting_order)
             select $1, tm.team_id, tm.user_id, row_number() over (order by case tm.role when 'captain' then 0 when 'owner' then 1 else 2 end, tm.joined_at) <= $3, tm.user_id = t.captain_user_id, row_number() over (order by case tm.role when 'captain' then 0 when 'owner' then 1 else 2 end, tm.joined_at)
               from public.team_members tm join public.teams t on t.id = tm.team_id where tm.team_id = $2 and tm.status = 'active'
                and not exists (select 1 from public.match_players mp where mp.match_id = $1 and mp.team_id = $2) on conflict do nothing`,
            [m.id, teamId, config.playersPerSide],
          );
        }
        for (const uid of body.scorerUserIds) await tx.query("insert into public.match_officials (match_id, user_id, role, assigned_by, accepted) values ($1, $2, 'scorer', $3, false) on conflict do nothing", [m.id, uid, user!.id]);
        for (const uid of body.umpireUserIds) await tx.query("insert into public.match_officials (match_id, user_id, role, assigned_by, accepted) values ($1, $2, 'umpire', $3, false) on conflict do nothing", [m.id, uid, user!.id]);
        await audit(tx, { actorId: user!.id, action: "tournament.fixture.match", entityType: "match", entityId: m.id, after: { fixtureId: fx.id }, req });
        return m;
      });
      const managers = await many<{ userId: string }>(ctx.pool, "select distinct user_id from public.team_members where team_id = any($1::uuid[]) and status = 'active' and role in ('owner','captain','manager')", [[fx.homeTeamId, fx.awayTeamId]]);
      await notify(ctx.pool, [...managers.map((x) => x.userId), ...body.scorerUserIds, ...body.umpireUserIds].map((userId) => ({ userId, type: "match_scheduled" as const, title: `${t.name}: ${fx.code} has been scheduled`, data: { matchId: match.id, tournamentId: t.id }, link: `/matches/${match.id}` })));
      return one(ctx.pool, "select * from public.matches where id = $1", [match.id]);
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/tournaments/:id/assign-officials",
    summary: "Assign umpires/scorers/venue to a tournament match",
    tags: ["Tournaments"],
    status: 200,
    params: IdParams,
    body: AssignOfficialsInput,
    handler: async ({ params, user, body }) => {
      await requireTournamentOrganizer(ctx.pool, params.id, user!);
      const m = await one<{ id: string; tournamentId: string | null }>(ctx.pool, "select id, tournament_id from public.matches where id = $1", [body.matchId]);
      if (!m || m.tournamentId !== params.id) throw notFound("Match in this tournament");
      for (const uid of body.umpireUserIds) await ctx.pool.query("insert into public.match_officials (match_id, user_id, role, assigned_by, accepted) values ($1, $2, 'umpire', $3, false) on conflict do nothing", [m.id, uid, user!.id]);
      for (const uid of body.scorerUserIds) await ctx.pool.query("insert into public.match_officials (match_id, user_id, role, assigned_by, accepted) values ($1, $2, 'scorer', $3, false) on conflict do nothing", [m.id, uid, user!.id]);
      if (body.venueId !== undefined) await updateById(ctx.pool, "public.matches", m.id, { venueId: body.venueId });
      await notify(ctx.pool, [...body.umpireUserIds, ...body.scorerUserIds].map((userId) => ({ userId, type: "match_invitation" as const, title: "You have been assigned to a tournament match", data: { matchId: m.id }, link: `/matches/${m.id}` })));
      return many(ctx.pool, "select mo.*, u.full_name from public.match_officials mo join public.users u on u.id = mo.user_id where mo.match_id = $1", [m.id]);
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/tournaments/:id/standings",
    summary: "Points table with NRR (recomputed from event-derived match states)",
    tags: ["Tournaments", "Statistics"],
    auth: "none",
    params: IdParams,
    query: z.object({ refresh: z.coerce.boolean().default(false) }),
    handler: async ({ params, query }) => {
      if (query.refresh) await refreshStandings(ctx.pool, params.id);
      const rows = await many(ctx.pool, "select s.*, tm.name as team_name, tm.short_name, tm.logo_url, tm.primary_color from public.tournament_standings s join public.teams tm on tm.id = s.team_id where s.tournament_id = $1 order by s.group_key nulls first, s.rank", [params.id]);
      const t = await one<{ standingsRules: unknown; updatedAt: string }>(ctx.pool, "select standings_rules, updated_at from public.tournaments where id = $1", [params.id]);
      return { rows, rules: t?.standingsRules ?? {}, note: "NRR uses the full quota of balls when a side is bowled out, per ICC playing conditions." };
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/tournaments/:id/nrr-scenarios",
    summary: "NRR what-if calculator for a team: projected NRR, required restriction / chase pace / victory margin",
    tags: ["Tournaments", "Statistics"],
    status: 200,
    params: IdParams,
    body: z.object({
      teamId: z.string().uuid(),
      scenario: z.discriminatedUnion("kind", [
        z.object({ kind: z.literal("projected"), runsFor: z.number().int().min(0), ballsFaced: z.number().int().min(0), runsAgainst: z.number().int().min(0), ballsBowled: z.number().int().min(0) }),
        z.object({ kind: z.literal("batting_first_restriction"), runsFor: z.number().int().min(0), ballsFaced: z.number().int().min(1), opponentBalls: z.number().int().min(1), targetNrr: z.number() }),
        z.object({ kind: z.literal("chase_pace"), opponentRuns: z.number().int().min(0), opponentBalls: z.number().int().min(1), target: z.number().int().min(1), maxBalls: z.number().int().min(1), targetNrr: z.number() }),
        z.object({ kind: z.literal("victory_margin"), quotaBalls: z.number().int().min(1), ourRuns: z.number().int().min(0), targetNrr: z.number() }),
      ]),
    }),
    handler: async ({ params, body }) => {
      const s = await one<{ runsFor: number; ballsFaced: number; runsAgainst: number; ballsBowled: number; nrr: number | null }>(ctx.pool, "select runs_for, balls_faced, runs_against, balls_bowled, nrr from public.tournament_standings where tournament_id = $1 and team_id = $2", [params.id, body.teamId]);
      if (!s) throw notFound("Team standing in this tournament");
      const bpo = (await scalar<number>(ctx.pool, "select coalesce((select balls_per_over from public.matches where tournament_id = $1 limit 1), 6)", [params.id])) ?? 6;
      const current = { runsFor: s.runsFor, ballsFaced: s.ballsFaced, runsAgainst: s.runsAgainst, ballsBowled: s.ballsBowled };
      const sc = body.scenario;
      switch (sc.kind) {
        case "projected":
          return { current: { ...current, nrr: s.nrr }, projectedNrr: projectedNrr({ current, scenario: { runsFor: sc.runsFor, ballsFaced: sc.ballsFaced, runsAgainst: sc.runsAgainst, ballsBowled: sc.ballsBowled }, ballsPerOver: bpo }) };
        case "batting_first_restriction":
          return { current: { ...current, nrr: s.nrr }, ...requiredRestriction(current, sc.runsFor, sc.ballsFaced, sc.opponentBalls, sc.targetNrr, bpo) };
        case "chase_pace":
          return { current: { ...current, nrr: s.nrr }, ...requiredChaseBalls(current, sc.opponentRuns, sc.opponentBalls, sc.target, sc.maxBalls, sc.targetNrr, bpo) };
        case "victory_margin":
          return { current: { ...current, nrr: s.nrr }, ...requiredVictoryMargin(current, sc.quotaBalls, sc.ourRuns, sc.targetNrr, bpo) };
      }
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/tournaments/:id/leaders",
    summary: "Tournament statistics leaders (runs, wickets, fielding points, performance points)",
    tags: ["Tournaments", "Statistics"],
    auth: "none",
    params: IdParams,
    handler: async ({ params }) => {
      const base = `from public.player_match_performances p join public.matches m on m.id = p.match_id join public.users u on u.id = p.player_id join public.teams tm on tm.id = p.team_id where m.tournament_id = $1 and m.status = 'completed' group by p.player_id, u.full_name, tm.name, tm.id`;
      const [runs, wickets, fielding, points] = await Promise.all([
        many(ctx.pool, `select p.player_id, u.full_name, tm.name as team_name, tm.id as team_id, sum(p.runs)::int as runs, count(*) filter (where p.batted)::int as innings, max(p.runs)::int as best, sum(p.balls_faced)::int as balls ${base} order by runs desc limit 10`, [params.id]),
        many(ctx.pool, `select p.player_id, u.full_name, tm.name as team_name, tm.id as team_id, sum(p.wickets)::int as wickets, sum(p.runs_conceded)::int as runs_conceded, sum(p.balls_bowled)::int as balls ${base} order by wickets desc, runs_conceded asc limit 10`, [params.id]),
        many(ctx.pool, `select p.player_id, u.full_name, tm.name as team_name, tm.id as team_id, sum(p.fielding_points)::numeric as fielding_points, sum(p.catches)::int as catches, sum(p.run_outs_direct + p.run_outs_assisted)::int as run_outs, sum(p.stumpings)::int as stumpings ${base} order by fielding_points desc limit 10`, [params.id]),
        many(ctx.pool, `select p.player_id, u.full_name, tm.name as team_name, tm.id as team_id, sum(p.total_points)::numeric as points, count(*)::int as matches ${base} order by points desc limit 10`, [params.id]),
      ]);
      const verification = await many<{ verification: string; n: number }>(ctx.pool, "select verification, count(*)::int as n from public.matches where tournament_id = $1 and status = 'completed' group by verification", [params.id]);
      return { runs, wickets, fielding, points, verification };
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/tournaments/:id/awards",
    summary: "Record a tournament award (organizer). Suggested winners are computed from statistics but never auto-assigned.",
    tags: ["Tournaments"],
    params: IdParams,
    body: TournamentAwardInput,
    handler: async ({ params, user, body, req }) => {
      await requireTournamentOrganizer(ctx.pool, params.id, user!);
      const a = await insert(ctx.pool, "public.tournament_awards", { tournamentId: params.id, awardType: body.awardType, title: body.title, playerId: body.playerId ?? null, teamId: body.teamId ?? null, note: body.note ?? null, computed: false });
      if (body.playerId) {
        await ctx.pool.query("insert into public.player_achievements (player_id, code, verification, details) values ($1, 'tournament_award', 'organizer_verified', $2::jsonb)", [body.playerId, JSON.stringify({ awardType: body.awardType, title: body.title, note: body.note ?? null, tournamentId: params.id, awardId: (a as { id: string }).id })]);
        await notify(ctx.pool, { userId: body.playerId, type: "achievement", title: `Award: ${body.title}`, data: { tournamentId: params.id }, link: `/tournaments/${params.id}` });
      }
      await audit(ctx.pool, { actorId: user!.id, action: "tournament.award", entityType: "tournament", entityId: params.id, after: body, req });
      return a;
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/tournaments/:id/awards/suggestions",
    summary: "Statistically suggested award winners (organizer confirms manually)",
    tags: ["Tournaments"],
    auth: "none",
    params: IdParams,
    handler: async ({ params }) => {
      const base = `from public.player_match_performances p join public.matches m on m.id = p.match_id join public.users u on u.id = p.player_id where m.tournament_id = $1 and m.status = 'completed' group by p.player_id, u.full_name`;
      const [batter, bowler, fielder, allRounder, impact] = await Promise.all([
        one(ctx.pool, `select p.player_id, u.full_name, sum(p.runs)::int as runs ${base} order by runs desc limit 1`, [params.id]),
        one(ctx.pool, `select p.player_id, u.full_name, sum(p.wickets)::int as wickets, sum(p.runs_conceded)::int as runs_conceded ${base} order by wickets desc, runs_conceded asc limit 1`, [params.id]),
        one(ctx.pool, `select p.player_id, u.full_name, sum(p.fielding_points)::numeric as fielding_points ${base} order by fielding_points desc limit 1`, [params.id]),
        one(ctx.pool, `select p.player_id, u.full_name, sum(p.batting_points + p.bowling_points)::numeric as all_round_points ${base} having sum(p.runs) > 0 and sum(p.wickets) > 0 order by all_round_points desc limit 1`, [params.id]),
        one(ctx.pool, `select p.player_id, u.full_name, sum(p.total_points)::numeric as points ${base} order by points desc limit 1`, [params.id]),
      ]);
      return { best_batter: batter, best_bowler: bowler, best_fielder: fielder, best_all_rounder: allRounder, smart_impact_player: impact, note: "Suggestions derived from recorded performances; organisers confirm awards explicitly." };
    },
  });

  return r;
}

async function fixturesFor(ctx: AppContext, tournamentId: string) {
  return many(
    ctx.pool,
    `select f.*, ha.name as home_team_name, ha.short_name as home_short, aw.name as away_team_name, aw.short_name as away_short, v.name as venue_name,
            m.status as match_status, m.scoreboard, m.result_summary, m.winner_team_id as match_winner_team_id
       from public.tournament_fixtures f
       left join public.teams ha on ha.id = f.home_team_id
       left join public.teams aw on aw.id = f.away_team_id
       left join public.venues v on v.id = f.venue_id
       left join public.matches m on m.id = f.match_id
      where f.tournament_id = $1 order by f.round, f.match_number`,
    [tournamentId],
  );
}
