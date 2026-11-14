import { Router } from "express";
import { z } from "zod";
import { BalanceTeamsInput, ChallengeDecisionInput, ChallengeInput, DiscoveryPostInput, DiscoveryQuery, IdParams, type Availability, type PlayingRole, type SkillLevel } from "@smart-cricket/types";
import { balanceTeams, rankCandidates, type CandidateProfile } from "@smart-cricket/cricket-engine";
import { isAdmin } from "../../auth/users";
import type { AppContext } from "../../context";
import { withTransaction } from "../../db/pool";
import { insert, many, one, updateById, Where } from "../../db/sql";
import { audit } from "../../lib/audit";
import { badRequest, conflict, forbidden, notFound } from "../../lib/errors";
import { notify } from "../../lib/notify";
import { paginate } from "../../lib/pagination";
import { route } from "../../lib/route";
import { isTeamManager, requireOwner, requireTeamManager } from "../shared/access";

const POST_SQL = `
  select p.*, u.full_name as author_name, u.avatar_url as author_avatar, t.name as team_name, v.name as venue_name,
         (select count(*)::int from public.discovery_responses r where r.post_id = p.id) as response_count
    from public.discovery_posts p
    join public.users u on u.id = p.author_id
    left join public.teams t on t.id = p.team_id
    left join public.venues v on v.id = p.venue_id`;

const CHALLENGE_SQL = `
  select c.*, a.name as challenger_name, a.short_name as challenger_short, b.name as challenged_name, b.short_name as challenged_short, v.name as venue_name
    from public.challenges c join public.teams a on a.id = c.challenger_team_id join public.teams b on b.id = c.challenged_team_id left join public.venues v on v.id = c.venue_id`;

export function discoveryRouter(ctx: AppContext): Router {
  const r = Router();

  route(r, ctx, {
    method: "get",
    path: "/discovery/posts",
    summary: "SMART PLAY feed: find a game, opponent, substitute or practice partner",
    tags: ["Discovery"],
    auth: "optional",
    query: DiscoveryQuery,
    handler: async ({ query }) => {
      const w = new Where().add("p.status = 'open' and p.expires_at > now()");
      w.addIf(query.type, "p.type = ?", query.type);
      w.addIf(query.country, "p.country ilike ?", query.country);
      w.addIf(query.state, "p.state ilike ?", query.state);
      w.addIf(query.city, "p.city ilike ?", query.city);
      w.addIf(query.dateFrom, "p.date >= ?", query.dateFrom);
      w.addIf(query.dateTo, "p.date <= ?", query.dateTo);
      w.addIf(query.timeFrom, "(p.start_time is null or p.start_time >= ?::time)", query.timeFrom);
      w.addIf(query.timeTo, "(p.start_time is null or p.start_time <= ?::time)", query.timeTo);
      w.addIf(query.format, "p.format = ?", query.format);
      w.addIf(query.skillLevel, "p.skill_level = ?", query.skillLevel);
      w.addIf(query.position, "(cardinality(p.positions_needed) = 0 or ? = any(p.positions_needed))", query.position);
      w.addIf(query.discipline, "p.discipline = ?", query.discipline);
      let distance = "null::double precision as distance_km";
      if (query.lat !== undefined && query.lng !== undefined) {
        // Geo filter: the same lat/lng parameters are referenced by both the WHERE clause and the projected distance.
        const latParam = w.params.length + 1;
        w.add("p.latitude is not null and p.longitude is not null and public.distance_km(p.latitude, p.longitude, ?, ?) <= ?", query.lat, query.lng, query.radiusKm ?? 50);
        distance = `public.distance_km(p.latitude, p.longitude, $${latParam}, $${latParam + 1}) as distance_km`;
      }
      return paginate(ctx.pool, query, `${POST_SQL.replace("select p.*,", `select p.*, ${distance},`)} ${w.sql} order by p.date asc, p.start_time asc nulls last`, `select count(*) from public.discovery_posts p ${w.sql}`, w.params);
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/discovery/posts",
    summary: "Create a discovery post",
    tags: ["Discovery"],
    body: DiscoveryPostInput,
    handler: async ({ user, body, req }) => {
      if (body.teamId && !(await isTeamManager(ctx.pool, body.teamId, user!.id))) throw forbidden("Only team managers can post on behalf of a team");
      const date = body.date ?? new Date().toISOString().slice(0, 10);
      const p = await insert<{ id: string }>(ctx.pool, "public.discovery_posts", {
        authorId: user!.id,
        type: body.type,
        title: body.title,
        description: body.description ?? null,
        country: body.country,
        state: body.state ?? null,
        city: body.city,
        latitude: body.latitude ?? null,
        longitude: body.longitude ?? null,
        date,
        startTime: body.startTime ?? null,
        format: body.format ?? null,
        skillLevel: body.skillLevel ?? null,
        teamId: body.teamId ?? null,
        matchId: body.matchId ?? null,
        venueId: body.venueId ?? null,
        positionsNeeded: body.positionsNeeded,
        playersNeeded: body.playersNeeded ?? null,
        discipline: body.discipline ?? null,
        expiresAt: body.expiresAt ?? new Date(new Date(`${date}T23:59:59Z`).getTime() + 24 * 3600_000).toISOString(),
      });
      await audit(ctx.pool, { actorId: user!.id, action: "discovery.post.create", entityType: "discovery_post", entityId: p.id, after: body, req });
      return one(ctx.pool, `${POST_SQL} where p.id = $1`, [p.id]);
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/discovery/posts/:id",
    summary: "Discovery post detail (responses visible to the author)",
    tags: ["Discovery"],
    auth: "optional",
    params: IdParams,
    handler: async ({ params, user }) => {
      const p = await one<{ authorId: string }>(ctx.pool, `${POST_SQL} where p.id = $1`, [params.id]);
      if (!p) throw notFound("Post");
      const mine = user && (user.id === p.authorId || isAdmin(user));
      const responses = mine
        ? await many(ctx.pool, "select r.*, u.full_name, u.avatar_url, pp.primary_role, pp.skill_level, pp.career_rating from public.discovery_responses r join public.users u on u.id = r.responder_id left join public.player_profiles pp on pp.user_id = r.responder_id where r.post_id = $1 order by r.created_at", [params.id])
        : user
          ? await many(ctx.pool, "select r.* from public.discovery_responses r where r.post_id = $1 and r.responder_id = $2", [params.id, user.id])
          : [];
      return { ...p, responses };
    },
  });

  route(r, ctx, {
    method: "patch",
    path: "/discovery/posts/:id",
    summary: "Update or close your post",
    tags: ["Discovery"],
    params: IdParams,
    body: DiscoveryPostInput.partial().extend({ status: z.enum(["open", "filled", "closed"]).optional() }),
    handler: async ({ params, user, body }) => {
      await requireOwner(ctx.pool, "public.discovery_posts", params.id, "author_id", user!, "Post");
      return updateById(ctx.pool, "public.discovery_posts", params.id, body);
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/discovery/posts/:id/respond",
    summary: "Respond to a post (I'm available / we'll play you)",
    tags: ["Discovery"],
    params: IdParams,
    body: z.object({ message: z.string().trim().max(1000).optional(), teamId: z.string().uuid().optional().nullable() }),
    handler: async ({ params, user, body }) => {
      const p = await one<{ authorId: string; status: string; title: string; expiresAt: string }>(ctx.pool, "select * from public.discovery_posts where id = $1", [params.id]);
      if (!p) throw notFound("Post");
      if (p.status !== "open" || new Date(p.expiresAt) < new Date()) throw conflict("This post is no longer open");
      if (p.authorId === user!.id) throw badRequest("You cannot respond to your own post");
      if (body.teamId) await requireTeamManager(ctx.pool, body.teamId, user!);
      await ctx.pool.query("insert into public.discovery_responses (post_id, responder_id, team_id, message) values ($1, $2, $3, $4) on conflict (post_id, responder_id) do update set message = excluded.message, team_id = excluded.team_id, status = 'pending'", [params.id, user!.id, body.teamId ?? null, body.message ?? null]);
      await notify(ctx.pool, { userId: p.authorId, type: "system", title: `${user!.fullName} responded to "${p.title}"`, data: { postId: params.id }, link: `/play/posts/${params.id}` });
      return one(ctx.pool, "select * from public.discovery_responses where post_id = $1 and responder_id = $2", [params.id, user!.id]);
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/discovery/posts/:id/responses/:responderId/decision",
    summary: "Accept or decline a response (post author)",
    tags: ["Discovery"],
    status: 200,
    params: z.object({ id: z.string().uuid(), responderId: z.string().uuid() }),
    body: z.object({ status: z.enum(["accepted", "declined"]) }),
    handler: async ({ params, user, body }) => {
      const p = await requireOwner<{ title: string; matchId: string | null; teamId: string | null; type: string }>(ctx.pool, "public.discovery_posts", params.id, "author_id", user!, "Post");
      await ctx.pool.query("update public.discovery_responses set status = $3 where post_id = $1 and responder_id = $2", [params.id, params.responderId, body.status]);
      if (body.status === "accepted" && p.matchId && p.teamId && p.type === "find_substitute") {
        await ctx.pool.query("insert into public.match_invitations (match_id, team_id, role, invited_user_id, invited_by, message) values ($1, $2, 'player', $3, $4, $5)", [p.matchId, p.teamId, params.responderId, user!.id, `Accepted via SMART PLAY: ${p.title}`]);
      }
      await notify(ctx.pool, { userId: params.responderId, type: "system", title: `Your response to "${p.title}" was ${body.status}`, data: { postId: params.id }, link: `/play/posts/${params.id}` });
      return one(ctx.pool, "select * from public.discovery_responses where post_id = $1 and responder_id = $2", [params.id, params.responderId]);
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/discovery/recommendations",
    summary: "Explainable player recommendations for a seeker (skill, role, availability, distance, reliability, history)",
    tags: ["Discovery"],
    query: z.object({
      skillLevel: z.enum(["beginner", "social", "club", "competitive", "elite"]).optional(),
      roles: z.string().optional(),
      availability: z.enum(["weekdays", "weekends", "evenings", "flexible", "unavailable"]).optional(),
      maxDistanceKm: z.coerce.number().min(1).max(500).default(50),
      limit: z.coerce.number().int().min(1).max(50).default(20),
      city: z.string().optional(),
      country: z.string().optional(),
    }),
    handler: async ({ query, user }) => {
      const me = await one<{ skillLevel: SkillLevel | null; availability: Availability | null; city: string | null; country: string | null }>(ctx.pool, "select p.skill_level, p.availability, u.city, u.country from public.users u left join public.player_profiles p on p.user_id = u.id where u.id = $1", [user!.id]);
      // Player locations are city-level (no GPS is stored for people); distance scoring therefore uses city matching.
      const seeker = {
        skillLevel: query.skillLevel ?? me?.skillLevel ?? "social",
        rolesNeeded: (query.roles?.split(",").map((s) => s.trim()).filter(Boolean) ?? []) as PlayingRole[],
        availability: query.availability ?? me?.availability ?? "flexible",
        latitude: null,
        longitude: null,
        city: query.city ?? me?.city ?? null,
        maxDistanceKm: query.maxDistanceKm,
      };
      const country = query.country ?? me?.country ?? null;
      const candidates = await many<CandidateProfile & { fullName: string }>(
        ctx.pool,
        `select u.id, u.full_name, u.full_name as name, p.skill_level, p.primary_role as role, p.availability,
                null::double precision as latitude, null::double precision as longitude, u.city,
                (select case when count(*) = 0 then null else (count(*) filter (where mi.status = 'accepted'))::float / count(*) end from public.match_invitations mi where mi.invited_user_id = u.id and mi.status in ('accepted','declined','expired')) as reliability,
                coalesce(p.career_rating, 0)::float as rating,
                (select count(*)::int from public.match_players a join public.match_players b on a.match_id = b.match_id where a.player_id = $1 and b.player_id = u.id) as shared_matches
           from public.users u join public.player_profiles p on p.user_id = u.id
          where u.id <> $1 and u.status = 'active' and p.is_searchable and ($2::text is null or u.country ilike $2)
          limit 500`,
        [user!.id, country],
      );
      const ranked = rankCandidates(seeker, candidates, query.limit);
      const byId = new Map(candidates.map((c) => [c.id, c]));
      return { seeker, results: ranked.map((s) => ({ ...s, player: byId.get(s.id) })) };
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/discovery/balance-teams",
    summary: "Balanced team split for a pickup game (snake draft on ratings with role spreading)",
    tags: ["Discovery"],
    status: 200,
    body: BalanceTeamsInput,
    handler: async ({ body }) => {
      const players = await many<{ id: string; name: string; rating: number; role: PlayingRole }>(ctx.pool, "select u.id, u.full_name as name, coalesce(p.career_rating, 0)::float as rating, coalesce(p.primary_role, 'batter') as role from public.users u left join public.player_profiles p on p.user_id = u.id where u.id = any($1::uuid[])", [body.playerIds]);
      const order = new Map(body.playerIds.map((id, i) => [id, i]));
      players.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
      const result = balanceTeams(players, body.teamCount, body.locks);
      const byId = new Map(players.map((p) => [p.id, p]));
      return { ...result, teams: result.teams.map((t) => ({ ...t, players: t.playerIds.map((id) => byId.get(id)) })) };
    },
  });

  /* ───────────── challenges ───────────── */

  route(r, ctx, {
    method: "get",
    path: "/challenges",
    summary: "Challenges involving my teams",
    tags: ["Discovery", "Teams"],
    query: z.object({ status: z.enum(["proposed", "accepted", "declined", "scheduled", "completed", "cancelled"]).optional(), teamId: z.string().uuid().optional() }),
    handler: async ({ query, user }) => {
      const w = new Where().add("exists (select 1 from public.team_members tm where tm.user_id = ? and tm.status = 'active' and tm.team_id in (c.challenger_team_id, c.challenged_team_id))", user!.id);
      w.addIf(query.status, "c.status = ?", query.status);
      w.addIf(query.teamId, "(c.challenger_team_id = ? or c.challenged_team_id = ?)", query.teamId, query.teamId);
      return many(ctx.pool, `${CHALLENGE_SQL} ${w.sql} order by c.created_at desc limit 100`, w.params);
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/challenges",
    summary: "Challenge another team (or request a rematch)",
    tags: ["Discovery", "Teams"],
    body: ChallengeInput,
    handler: async ({ user, body, req }) => {
      await requireTeamManager(ctx.pool, body.challengerTeamId, user!);
      const c = await insert<{ id: string }>(ctx.pool, "public.challenges", {
        challengerTeamId: body.challengerTeamId,
        challengedTeamId: body.challengedTeamId,
        createdBy: user!.id,
        format: body.format,
        proposedAt: body.proposedAt,
        venueId: body.venueId ?? null,
        message: body.message ?? null,
        rematchOfMatchId: body.rematchOfMatchId ?? null,
      });
      const managers = await many<{ userId: string }>(ctx.pool, "select user_id from public.team_members where team_id = $1 and status = 'active' and role in ('owner','captain','vice_captain','manager')", [body.challengedTeamId]);
      const challenger = await one<{ name: string }>(ctx.pool, "select name from public.teams where id = $1", [body.challengerTeamId]);
      await notify(ctx.pool, managers.map((m) => ({ userId: m.userId, type: "challenge" as const, title: `${challenger?.name ?? "A team"} has challenged your team`, body: body.message ?? "", data: { challengeId: c.id }, link: `/play/challenges/${c.id}` })));
      await audit(ctx.pool, { actorId: user!.id, action: "challenge.create", entityType: "challenge", entityId: c.id, after: body, req });
      return one(ctx.pool, `${CHALLENGE_SQL} where c.id = $1`, [c.id]);
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/challenges/:id/decision",
    summary: "Accept (creates a scheduled match), decline or cancel a challenge",
    tags: ["Discovery", "Teams"],
    status: 200,
    params: IdParams,
    body: ChallengeDecisionInput,
    handler: async ({ params, user, body, req }) => {
      const c = await one<{ id: string; challengerTeamId: string; challengedTeamId: string; status: string; format: string; proposedAt: string; venueId: string | null; createdBy: string; matchId: string | null }>(ctx.pool, "select * from public.challenges where id = $1", [params.id]);
      if (!c) throw notFound("Challenge");
      if (c.status !== "proposed") throw conflict(`Challenge is already ${c.status}`);
      if (body.status === "cancelled") await requireTeamManager(ctx.pool, c.challengerTeamId, user!);
      else await requireTeamManager(ctx.pool, c.challengedTeamId, user!);
      const result = await withTransaction(ctx.pool, async (tx) => {
        let matchId: string | null = null;
        if (body.status === "accepted") {
          const teams = await many<{ id: string; city: string | null; country: string }>(tx, "select id, city, country from public.teams where id = any($1::uuid[])", [[c.challengerTeamId, c.challengedTeamId]]);
          const home = teams.find((t) => t.id === c.challengedTeamId) ?? teams[0]!;
          const venue = c.venueId ? await one<{ name: string; city: string; country: string }>(tx, "select name, city, country from public.venues where id = $1", [c.venueId]) : null;
          const overs = c.format === "t10" ? 10 : c.format === "odi" ? 50 : c.format === "the_hundred" ? 20 : c.format === "test" ? null : 20;
          const m = await insert<{ id: string }>(tx, "public.matches", {
            title: "Challenge match",
            createdBy: user!.id,
            teamAId: c.challengedTeamId,
            teamBId: c.challengerTeamId,
            venueId: c.venueId,
            groundName: venue?.name ?? null,
            city: venue?.city ?? home.city,
            country: venue?.country ?? home.country,
            scheduledAt: body.counterProposedAt ?? c.proposedAt,
            status: "scheduled",
            format: c.format,
            oversPerInnings: overs,
            maxOversPerBowler: overs ? Math.ceil(overs / 5) : null,
            inningsPerSide: c.format === "test" ? 2 : 1,
            modifiers: "{}",
            isPublic: true,
          });
          matchId = m.id;
          for (const teamId of [c.challengerTeamId, c.challengedTeamId]) {
            await tx.query(
              `insert into public.match_players (match_id, team_id, player_id, is_playing_xi, is_captain, batting_order)
               select $1, tm.team_id, tm.user_id, row_number() over (order by case tm.role when 'captain' then 0 when 'owner' then 1 else 2 end, tm.joined_at) <= 11, tm.user_id = t.captain_user_id, row_number() over (order by case tm.role when 'captain' then 0 when 'owner' then 1 else 2 end, tm.joined_at)
                 from public.team_members tm join public.teams t on t.id = tm.team_id where tm.team_id = $2 and tm.status = 'active' on conflict do nothing`,
              [m.id, teamId],
            );
          }
          await tx.query("insert into public.match_officials (match_id, user_id, role, assigned_by, accepted) values ($1, $2, 'scorer', $2, true), ($1, $3, 'scorer', $2, true) on conflict do nothing", [m.id, user!.id, c.createdBy]);
        }
        await tx.query("update public.challenges set status = $2, counter_proposed_at = $3, note = $4, decided_by = $5, match_id = $6 where id = $1", [c.id, body.status === "accepted" ? "scheduled" : body.status, body.counterProposedAt ?? null, body.note ?? null, user!.id, matchId]);
        await audit(tx, { actorId: user!.id, action: "challenge.decision", entityType: "challenge", entityId: c.id, after: { ...body, matchId }, req });
        return matchId;
      });
      await notify(ctx.pool, { userId: c.createdBy, type: "challenge", title: `Your challenge was ${body.status}`, data: { challengeId: c.id, matchId: result }, link: result ? `/matches/${result}` : `/play/challenges/${c.id}` });
      return one(ctx.pool, `${CHALLENGE_SQL} where c.id = $1`, [c.id]);
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/teams/:id/rivalries",
    summary: "Head-to-head records against other teams",
    tags: ["Teams", "Statistics"],
    auth: "none",
    params: IdParams,
    handler: async ({ params }) =>
      many(
        ctx.pool,
        `select r.*, case when r.team_a_id = $1 then r.team_b_id else r.team_a_id end as opponent_id, o.name as opponent_name, o.short_name as opponent_short, o.logo_url as opponent_logo,
                case when r.team_a_id = $1 then r.team_a_wins else r.team_b_wins end as wins, case when r.team_a_id = $1 then r.team_b_wins else r.team_a_wins end as losses
           from public.team_rivalries r join public.teams o on o.id = case when r.team_a_id = $1 then r.team_b_id else r.team_a_id end
          where r.team_a_id = $1 or r.team_b_id = $1 order by r.matches desc`,
        [params.id],
      ),
  });

  return r;
}
