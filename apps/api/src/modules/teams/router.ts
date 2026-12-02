import { Router } from "express";
import { z } from "zod";
import { CreateTeamInput, IdParams, InviteTeamMemberInput, JoinRequestInput, TeamAnnouncementInput, TeamListQuery, UpdateTeamInput, UpdateTeamMemberInput } from "@smart-cricket/types";
import { isAdmin } from "../../auth/users";
import type { AppContext } from "../../context";
import { withTransaction } from "../../db/pool";
import { insert, many, one, scalar, updateById, Where } from "../../db/sql";
import { audit } from "../../lib/audit";
import { badRequest, conflict, forbidden, notFound } from "../../lib/errors";
import { notify } from "../../lib/notify";
import { paginate } from "../../lib/pagination";
import { reply, route } from "../../lib/route";
import { requireTeamManager, isTeamMember } from "../shared/access";

const TEAM_SQL = `
  select t.*, u.full_name as owner_name, c.full_name as captain_name, v.name as home_venue_name,
         (select count(*)::int from public.team_members tm where tm.team_id = t.id and tm.status = 'active') as member_count,
         coalesce(rec.matches, 0)::int as matches_played, coalesce(rec.wins, 0)::int as wins, coalesce(rec.losses, 0)::int as losses, coalesce(rec.ties, 0)::int as ties, coalesce(rec.no_results, 0)::int as no_results
    from public.teams t
    join public.users u on u.id = t.owner_id
    left join public.users c on c.id = t.captain_user_id
    left join public.venues v on v.id = t.home_venue_id
    left join public.team_records rec on rec.team_id = t.id`;

async function uniqueSlug(db: AppContext["pool"], base: string): Promise<string> {
  const root = (await scalar<string>(db, "select public.slugify($1)", [base])) || "team";
  let slug = root;
  for (let i = 2; await scalar<number>(db, "select count(*) from public.teams where slug = $1", [slug]); i++) slug = `${root}-${i}`;
  return slug;
}

const MemberParams = z.object({ id: z.string().uuid(), userId: z.string().uuid() });

export function teamsRouter(ctx: AppContext): Router {
  const r = Router();

  route(r, ctx, {
    method: "get",
    path: "/teams",
    summary: "Browse teams",
    tags: ["Teams"],
    auth: "optional",
    query: TeamListQuery,
    handler: async ({ query, user }) => {
      const w = new Where().add("t.is_active");
      w.addIf(query.q, "(t.name ilike ? or t.short_name ilike ?)", `%${query.q}%`, `%${query.q}%`);
      w.addIf(query.country, "t.country ilike ?", query.country);
      w.addIf(query.city, "t.city ilike ?", query.city);
      w.addIf(query.format, "t.preferred_format = ?", query.format);
      w.addIf(query.skillLevel, "t.skill_level = ?", query.skillLevel);
      w.addIf(query.recruiting, "t.is_recruiting");
      if (query.mine) {
        if (!user) throw forbidden("Sign in to list your teams");
        w.add("exists (select 1 from public.team_members tm where tm.team_id = t.id and tm.user_id = ? and tm.status = 'active')", user.id);
      }
      return paginate(ctx.pool, query, `${TEAM_SQL} ${w.sql} order by t.created_at desc`, `select count(*) from public.teams t ${w.sql}`, w.params);
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/teams",
    summary: "Create a team (creator becomes owner and captain)",
    tags: ["Teams"],
    body: CreateTeamInput,
    handler: async ({ user, body, req }) => {
      const team = await withTransaction(ctx.pool, async (tx) => {
        const slug = await uniqueSlug(ctx.pool, body.name);
        const captainId = body.captainUserId ?? user!.id;
        const t = await insert<{ id: string }>(tx, "public.teams", {
          name: body.name,
          slug,
          shortName: body.shortName ?? body.name.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase(),
          logoUrl: body.logoUrl ?? null,
          description: body.description ?? null,
          country: body.country,
          countryCode: body.countryCode ?? null,
          state: body.state ?? null,
          city: body.city ?? null,
          homeGroundName: body.homeGroundName ?? null,
          homeVenueId: body.homeVenueId ?? null,
          preferredFormat: body.preferredFormat,
          skillLevel: body.skillLevel,
          ownerId: user!.id,
          captainUserId: captainId,
          viceCaptainUserId: body.viceCaptainUserId ?? null,
          isRecruiting: body.isRecruiting,
          primaryColor: body.primaryColor ?? null,
        });
        await tx.query("insert into public.team_members (team_id, user_id, role) values ($1, $2, 'owner') on conflict do nothing", [t.id, user!.id]);
        if (captainId !== user!.id) await tx.query("insert into public.team_members (team_id, user_id, role) values ($1, $2, 'captain') on conflict (team_id, user_id) do update set role = 'captain'", [t.id, captainId]);
        if (body.viceCaptainUserId && body.viceCaptainUserId !== user!.id) await tx.query("insert into public.team_members (team_id, user_id, role) values ($1, $2, 'vice_captain') on conflict (team_id, user_id) do update set role = 'vice_captain'", [t.id, body.viceCaptainUserId]);
        await tx.query("insert into public.user_roles (user_id, role) values ($1, 'team_captain') on conflict do nothing", [user!.id]);
        await audit(tx, { actorId: user!.id, action: "team.create", entityType: "team", entityId: t.id, after: body, req });
        return t;
      });
      return one(ctx.pool, `${TEAM_SQL} where t.id = $1`, [team.id]);
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/teams/:id",
    summary: "Team profile with members, upcoming fixtures and record",
    tags: ["Teams"],
    auth: "optional",
    params: IdParams,
    handler: async ({ params, user }) => {
      const team = await one<{ id: string; isActive: boolean; ownerId: string }>(ctx.pool, `${TEAM_SQL} where t.id = $1`, [params.id]);
      if (!team || (!team.isActive && user?.id !== team.ownerId && !isAdmin(user))) throw notFound("Team");
      const [members, upcoming, recent, stats] = await Promise.all([
        many(ctx.pool, `select tm.*, u.full_name, u.avatar_url, u.city, p.display_name, p.primary_role, p.batting_style, p.bowling_style, p.skill_level, p.career_rating
                          from public.team_members tm join public.users u on u.id = tm.user_id left join public.player_profiles p on p.user_id = tm.user_id
                         where tm.team_id = $1 and tm.status = 'active' order by case tm.role when 'owner' then 0 when 'captain' then 1 when 'vice_captain' then 2 when 'manager' then 3 else 4 end, u.full_name`, [params.id]),
        many(ctx.pool, `select m.id, m.title, m.scheduled_at, m.status, m.format, m.ground_name, m.city, m.team_a_id, m.team_b_id, ta.name as team_a_name, tb.name as team_b_name, m.scoreboard from public.matches m join public.teams ta on ta.id = m.team_a_id join public.teams tb on tb.id = m.team_b_id
                         where (m.team_a_id = $1 or m.team_b_id = $1) and m.status in ('scheduled','toss','live','innings_break','interrupted') order by m.scheduled_at asc limit 5`, [params.id]),
        many(ctx.pool, `select m.id, m.title, m.scheduled_at, m.status, m.format, m.result_summary, m.winner_team_id, m.team_a_id, m.team_b_id, ta.name as team_a_name, tb.name as team_b_name, m.scoreboard from public.matches m join public.teams ta on ta.id = m.team_a_id join public.teams tb on tb.id = m.team_b_id
                         where (m.team_a_id = $1 or m.team_b_id = $1) and m.status in ('completed','no_result','abandoned') order by m.scheduled_at desc limit 5`, [params.id]),
        teamStats(ctx, params.id),
      ]);
      const viewerMembership = user ? await one(ctx.pool, "select role, status from public.team_members where team_id = $1 and user_id = $2", [params.id, user.id]) : null;
      // Opposition-submitted sportsmanship ratings (community module) — aggregate only, never affects statistics.
      const sportsmanship = await one<{ avg: number | null; count: number }>(ctx.pool, "select round(avg(rating)::numeric, 2) as avg, count(*)::int as count from public.sportsmanship_ratings where rated_team_id = $1", [params.id]);
      return { ...team, members, upcomingMatches: upcoming, recentMatches: recent, stats, viewerMembership, sportsmanship: { average: sportsmanship?.avg ?? null, count: sportsmanship?.count ?? 0 } };
    },
  });

  route(r, ctx, {
    method: "patch",
    path: "/teams/:id",
    summary: "Update team details (managers)",
    tags: ["Teams"],
    params: IdParams,
    body: UpdateTeamInput,
    handler: async ({ params, user, body, req }) => {
      await requireTeamManager(ctx.pool, params.id, user!);
      const before = await one(ctx.pool, "select * from public.teams where id = $1", [params.id]);
      if (!before) throw notFound("Team");
      const { captainUserId, viceCaptainUserId, ...rest } = body;
      await updateById(ctx.pool, "public.teams", params.id, { ...rest, captainUserId, viceCaptainUserId });
      if (captainUserId) await ctx.pool.query("insert into public.team_members (team_id, user_id, role) values ($1, $2, 'captain') on conflict (team_id, user_id) do update set role = case when public.team_members.role = 'owner' then 'owner' else 'captain' end, status = 'active'", [params.id, captainUserId]);
      if (viceCaptainUserId) await ctx.pool.query("insert into public.team_members (team_id, user_id, role) values ($1, $2, 'vice_captain') on conflict (team_id, user_id) do update set role = case when public.team_members.role in ('owner','captain') then public.team_members.role else 'vice_captain' end, status = 'active'", [params.id, viceCaptainUserId]);
      const after = await one(ctx.pool, `${TEAM_SQL} where t.id = $1`, [params.id]);
      await audit(ctx.pool, { actorId: user!.id, action: "team.update", entityType: "team", entityId: params.id, before, after: body, req });
      return after;
    },
  });

  route(r, ctx, {
    method: "delete",
    path: "/teams/:id",
    summary: "Deactivate a team (owner)",
    tags: ["Teams"],
    params: IdParams,
    handler: async ({ params, user, req }) => {
      const team = await one<{ ownerId: string }>(ctx.pool, "select owner_id from public.teams where id = $1", [params.id]);
      if (!team) throw notFound("Team");
      if (team.ownerId !== user!.id && !isAdmin(user)) throw forbidden("Only the owner can deactivate a team");
      await updateById(ctx.pool, "public.teams", params.id, { isActive: false });
      await audit(ctx.pool, { actorId: user!.id, action: "team.deactivate", entityType: "team", entityId: params.id, req });
      return null;
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/teams/:id/stats",
    summary: "Team statistics (record, runs, wickets, fielding, recent form)",
    tags: ["Teams", "Statistics"],
    auth: "none",
    params: IdParams,
    handler: async ({ params }) => teamStats(ctx, params.id),
  });

  route(r, ctx, {
    method: "get",
    path: "/teams/:id/matches",
    summary: "All matches for a team",
    tags: ["Teams", "Matches"],
    auth: "none",
    params: IdParams,
    query: z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) }),
    handler: async ({ params, query }) =>
      paginate(
        ctx.pool,
        query,
        `select m.id, m.title, m.scheduled_at, m.status, m.format, m.result_summary, m.winner_team_id, m.team_a_id, m.team_b_id, m.tournament_id, ta.name as team_a_name, tb.name as team_b_name, m.scoreboard, m.is_demo
           from public.matches m join public.teams ta on ta.id = m.team_a_id join public.teams tb on tb.id = m.team_b_id where (m.team_a_id = $1 or m.team_b_id = $1) order by m.scheduled_at desc`,
        "select count(*) from public.matches m where m.team_a_id = $1 or m.team_b_id = $1",
        [params.id],
      ),
  });

  /* ───────────── members ───────────── */

  route(r, ctx, {
    method: "patch",
    path: "/teams/:id/members/:userId",
    summary: "Update a member's role, playing role, jersey or availability",
    description: "Members may update their own availability; roles require a manager.",
    tags: ["Teams"],
    params: MemberParams,
    body: UpdateTeamMemberInput,
    handler: async ({ params, user, body, req }) => {
      const self = params.userId === user!.id;
      if (!self || body.role) await requireTeamManager(ctx.pool, params.id, user!);
      if (body.role === "owner") throw badRequest("Ownership is transferred with POST /teams/:id/transfer-ownership");
      const before = await one(ctx.pool, "select * from public.team_members where team_id = $1 and user_id = $2", [params.id, params.userId]);
      if (!before) throw notFound("Member");
      const entries = Object.entries(body).filter(([, v]) => v !== undefined);
      const sets = entries.map(([k], i) => `"${k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)}" = $${i + 3}`);
      if (sets.length) await ctx.pool.query(`update public.team_members set ${sets.join(", ")} where team_id = $1 and user_id = $2`, [params.id, params.userId, ...entries.map(([, v]) => v)]);
      if (body.role === "captain") await ctx.pool.query("update public.teams set captain_user_id = $2 where id = $1", [params.id, params.userId]);
      if (body.role === "vice_captain") await ctx.pool.query("update public.teams set vice_captain_user_id = $2 where id = $1", [params.id, params.userId]);
      const after = await one(ctx.pool, "select * from public.team_members where team_id = $1 and user_id = $2", [params.id, params.userId]);
      await audit(ctx.pool, { actorId: user!.id, action: "team.member.update", entityType: "team", entityId: params.id, before, after, req });
      return after;
    },
  });

  route(r, ctx, {
    method: "delete",
    path: "/teams/:id/members/:userId",
    summary: "Remove a member (managers) or leave the team (self)",
    tags: ["Teams"],
    params: MemberParams,
    handler: async ({ params, user, req }) => {
      const self = params.userId === user!.id;
      if (!self) await requireTeamManager(ctx.pool, params.id, user!);
      const member = await one<{ role: string }>(ctx.pool, "select role from public.team_members where team_id = $1 and user_id = $2 and status = 'active'", [params.id, params.userId]);
      if (!member) throw notFound("Member");
      if (member.role === "owner") throw badRequest("Transfer ownership before removing the owner");
      await ctx.pool.query("update public.team_members set status = $3, left_at = now() where team_id = $1 and user_id = $2", [params.id, params.userId, self ? "left" : "removed"]);
      await ctx.pool.query("update public.teams set captain_user_id = nullif(captain_user_id, $2), vice_captain_user_id = nullif(vice_captain_user_id, $2) where id = $1", [params.id, params.userId]);
      await audit(ctx.pool, { actorId: user!.id, action: self ? "team.member.leave" : "team.member.remove", entityType: "team", entityId: params.id, after: { userId: params.userId }, req });
      return null;
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/teams/:id/transfer-ownership",
    summary: "Transfer team ownership to another active member (owner only)",
    tags: ["Teams"],
    status: 200,
    params: IdParams,
    body: z.object({ userId: z.string().uuid() }),
    handler: async ({ params, user, body, req }) => {
      const team = await one<{ ownerId: string }>(ctx.pool, "select owner_id from public.teams where id = $1", [params.id]);
      if (!team) throw notFound("Team");
      if (team.ownerId !== user!.id && !isAdmin(user)) throw forbidden("Only the owner can transfer ownership");
      if (!(await isTeamMember(ctx.pool, params.id, body.userId))) throw badRequest("The new owner must be an active member");
      await withTransaction(ctx.pool, async (tx) => {
        await tx.query("update public.teams set owner_id = $2 where id = $1", [params.id, body.userId]);
        await tx.query("update public.team_members set role = 'owner' where team_id = $1 and user_id = $2", [params.id, body.userId]);
        await tx.query("update public.team_members set role = 'player' where team_id = $1 and user_id = $2", [params.id, team.ownerId]);
        await audit(tx, { actorId: user!.id, action: "team.transfer_ownership", entityType: "team", entityId: params.id, before: { ownerId: team.ownerId }, after: { ownerId: body.userId }, req });
      });
      return one(ctx.pool, `${TEAM_SQL} where t.id = $1`, [params.id]);
    },
  });

  /* ───────────── invitations ───────────── */

  route(r, ctx, {
    method: "post",
    path: "/teams/:id/invitations",
    summary: "Invite a player by user id or email (managers)",
    tags: ["Teams"],
    params: IdParams,
    body: InviteTeamMemberInput,
    handler: async ({ params, user, body, req }) => {
      await requireTeamManager(ctx.pool, params.id, user!);
      let invitedUserId = body.userId ?? null;
      if (!invitedUserId && body.email) invitedUserId = (await scalar<string | null>(ctx.pool, "select id from public.users where email = $1", [body.email])) ?? null;
      if (invitedUserId && (await isTeamMember(ctx.pool, params.id, invitedUserId))) throw conflict("That player is already a member");
      const dup = await scalar<number>(ctx.pool, "select count(*) from public.team_invitations where team_id = $1 and status = 'pending' and (invited_user_id = $2 or invited_email = $3)", [params.id, invitedUserId, body.email ?? null]);
      if (Number(dup) > 0) throw conflict("An invitation is already pending");
      const inv = await insert<{ id: string; token: string }>(ctx.pool, "public.team_invitations", {
        teamId: params.id,
        invitedUserId,
        invitedEmail: body.email ?? null,
        invitedBy: user!.id,
        role: body.role,
        playingRole: body.playingRole ?? null,
        message: body.message ?? null,
      });
      const teamName = await scalar<string>(ctx.pool, "select name from public.teams where id = $1", [params.id]);
      if (invitedUserId) await notify(ctx.pool, { userId: invitedUserId, type: "team_invitation", title: `Invitation to join ${teamName}`, body: body.message ?? "", data: { teamId: params.id, invitationId: inv.id }, link: `/teams/${params.id}?invitation=${inv.id}` });
      await audit(ctx.pool, { actorId: user!.id, action: "team.invite", entityType: "team", entityId: params.id, after: { invitedUserId, email: body.email, role: body.role }, req });
      // Email delivery for non-members requires an email provider; the invitation link is returned so organisers can share it meanwhile.
      return { ...inv, inviteLink: `${ctx.env.WEB_BASE_URL}/invitations/${inv.token}`, emailDelivery: invitedUserId ? "in_app" : "share_link" };
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/teams/:id/invitations",
    summary: "List invitations for a team (managers)",
    tags: ["Teams"],
    params: IdParams,
    handler: async ({ params, user }) => {
      await requireTeamManager(ctx.pool, params.id, user!);
      return many(ctx.pool, `select i.*, u.full_name as invited_name, b.full_name as invited_by_name from public.team_invitations i left join public.users u on u.id = i.invited_user_id join public.users b on b.id = i.invited_by where i.team_id = $1 order by i.created_at desc`, [params.id]);
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/invitations/mine",
    summary: "Pending team and match invitations for the current user",
    tags: ["Teams", "Matches"],
    handler: async ({ user }) => {
      const [teams, matches] = await Promise.all([
        many(ctx.pool, `select i.*, t.name as team_name, t.logo_url as team_logo, b.full_name as invited_by_name from public.team_invitations i join public.teams t on t.id = i.team_id join public.users b on b.id = i.invited_by
                         where i.status = 'pending' and i.expires_at > now() and (i.invited_user_id = $1 or i.invited_email = $2) order by i.created_at desc`, [user!.id, user!.email]),
        many(ctx.pool, `select i.*, m.title, m.scheduled_at, ta.name as team_a_name, tb.name as team_b_name, b.full_name as invited_by_name from public.match_invitations i join public.matches m on m.id = i.match_id join public.teams ta on ta.id = m.team_a_id join public.teams tb on tb.id = m.team_b_id join public.users b on b.id = i.invited_by
                         where i.status = 'pending' and i.expires_at > now() and (i.invited_user_id = $1 or i.invited_email = $2) order by m.scheduled_at`, [user!.id, user!.email]),
      ]);
      return { teamInvitations: teams, matchInvitations: matches };
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/invitations/:token",
    summary: "Preview an invitation by token (for shared links)",
    tags: ["Teams"],
    auth: "none",
    params: z.object({ token: z.string().min(10) }),
    handler: async ({ params }) => {
      const inv = await one(ctx.pool, `select i.id, i.status, i.role, i.expires_at, t.id as team_id, t.name as team_name, t.logo_url, t.city, t.country, b.full_name as invited_by_name from public.team_invitations i join public.teams t on t.id = i.team_id join public.users b on b.id = i.invited_by where i.token = $1`, [params.token]);
      if (!inv) throw notFound("Invitation");
      return inv;
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/invitations/:id/respond",
    summary: "Accept or decline a team invitation",
    tags: ["Teams"],
    status: 200,
    params: IdParams,
    body: z.object({ decision: z.enum(["accepted", "declined"]), token: z.string().optional() }),
    handler: async ({ params, user, body, req }) => {
      const inv = await one<{ id: string; teamId: string; invitedUserId: string | null; invitedEmail: string | null; token: string; status: string; expiresAt: string; role: string; playingRole: string | null; invitedBy: string }>(ctx.pool, "select * from public.team_invitations where id = $1", [params.id]);
      if (!inv) throw notFound("Invitation");
      const addressed = inv.invitedUserId === user!.id || (inv.invitedEmail && inv.invitedEmail.toLowerCase() === user!.email.toLowerCase()) || (body.token && body.token === inv.token);
      if (!addressed) throw forbidden("This invitation is not addressed to you");
      if (inv.status !== "pending") throw conflict(`Invitation already ${inv.status}`);
      if (new Date(inv.expiresAt) < new Date()) throw conflict("Invitation has expired");
      await withTransaction(ctx.pool, async (tx) => {
        await tx.query("update public.team_invitations set status = $2, responded_at = now(), invited_user_id = coalesce(invited_user_id, $3) where id = $1", [inv.id, body.decision, user!.id]);
        if (body.decision === "accepted") {
          await tx.query(
            `insert into public.team_members (team_id, user_id, role, playing_role) values ($1, $2, $3, $4)
             on conflict (team_id, user_id) do update set status = 'active', role = excluded.role, playing_role = coalesce(excluded.playing_role, public.team_members.playing_role), left_at = null`,
            [inv.teamId, user!.id, inv.role === "owner" ? "player" : inv.role, inv.playingRole],
          );
          await tx.query("insert into public.user_roles (user_id, role) values ($1, 'player') on conflict do nothing", [user!.id]);
        }
        await notify(tx, { userId: inv.invitedBy, type: "team_invitation", title: `${user!.fullName} ${body.decision} your team invitation`, data: { teamId: inv.teamId }, link: `/teams/${inv.teamId}` });
        await audit(tx, { actorId: user!.id, action: `team.invitation.${body.decision}`, entityType: "team", entityId: inv.teamId, req });
      });
      return one(ctx.pool, "select * from public.team_invitations where id = $1", [inv.id]);
    },
  });

  route(r, ctx, {
    method: "delete",
    path: "/teams/:id/invitations/:invitationId",
    summary: "Revoke a pending invitation (managers)",
    tags: ["Teams"],
    params: z.object({ id: z.string().uuid(), invitationId: z.string().uuid() }),
    handler: async ({ params, user }) => {
      await requireTeamManager(ctx.pool, params.id, user!);
      await ctx.pool.query("update public.team_invitations set status = 'revoked' where id = $1 and team_id = $2 and status = 'pending'", [params.invitationId, params.id]);
      return null;
    },
  });

  /* ───────────── join requests ───────────── */

  route(r, ctx, {
    method: "post",
    path: "/teams/:id/join-requests",
    summary: "Ask to join a team",
    tags: ["Teams"],
    params: IdParams,
    body: JoinRequestInput,
    handler: async ({ params, user, body }) => {
      if (await isTeamMember(ctx.pool, params.id, user!.id)) throw conflict("You are already a member");
      const existing = await scalar<number>(ctx.pool, "select count(*) from public.team_join_requests where team_id = $1 and user_id = $2 and status = 'pending'", [params.id, user!.id]);
      if (Number(existing) > 0) throw conflict("You already have a pending request");
      const jr = await insert(ctx.pool, "public.team_join_requests", { teamId: params.id, userId: user!.id, playingRole: body.playingRole ?? null, message: body.message ?? null });
      const managers = await many<{ userId: string }>(ctx.pool, "select user_id from public.team_members where team_id = $1 and status = 'active' and role in ('owner','captain','vice_captain','manager')", [params.id]);
      await notify(ctx.pool, managers.map((m) => ({ userId: m.userId, type: "team_join_request" as const, title: `${user!.fullName} wants to join your team`, data: { teamId: params.id }, link: `/teams/${params.id}/manage` })));
      return jr;
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/teams/:id/join-requests",
    summary: "Pending join requests (managers)",
    tags: ["Teams"],
    params: IdParams,
    handler: async ({ params, user }) => {
      await requireTeamManager(ctx.pool, params.id, user!);
      return many(ctx.pool, `select jr.*, u.full_name, u.avatar_url, u.city, p.primary_role, p.skill_level, p.career_rating from public.team_join_requests jr join public.users u on u.id = jr.user_id left join public.player_profiles p on p.user_id = jr.user_id where jr.team_id = $1 and jr.status = 'pending' order by jr.created_at`, [params.id]);
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/teams/:id/join-requests/:requestId/decide",
    summary: "Approve or decline a join request (managers)",
    tags: ["Teams"],
    status: 200,
    params: z.object({ id: z.string().uuid(), requestId: z.string().uuid() }),
    body: z.object({ decision: z.enum(["accepted", "declined"]) }),
    handler: async ({ params, user, body, req }) => {
      await requireTeamManager(ctx.pool, params.id, user!);
      const jr = await one<{ userId: string; playingRole: string | null; status: string }>(ctx.pool, "select * from public.team_join_requests where id = $1 and team_id = $2", [params.requestId, params.id]);
      if (!jr) throw notFound("Join request");
      if (jr.status !== "pending") throw conflict(`Request already ${jr.status}`);
      await withTransaction(ctx.pool, async (tx) => {
        await tx.query("update public.team_join_requests set status = $2, decided_by = $3, decided_at = now() where id = $1", [params.requestId, body.decision, user!.id]);
        if (body.decision === "accepted") {
          await tx.query("insert into public.team_members (team_id, user_id, role, playing_role) values ($1, $2, 'player', $3) on conflict (team_id, user_id) do update set status = 'active', left_at = null", [params.id, jr.userId, jr.playingRole]);
          await tx.query("insert into public.user_roles (user_id, role) values ($1, 'player') on conflict do nothing", [jr.userId]);
        }
        const teamName = await scalar<string>(tx, "select name from public.teams where id = $1", [params.id]);
        await notify(tx, { userId: jr.userId, type: "team_join_request", title: `Your request to join ${teamName} was ${body.decision}`, data: { teamId: params.id }, link: `/teams/${params.id}` });
        await audit(tx, { actorId: user!.id, action: `team.join_request.${body.decision}`, entityType: "team", entityId: params.id, after: { userId: jr.userId }, req });
      });
      return one(ctx.pool, "select * from public.team_join_requests where id = $1", [params.requestId]);
    },
  });

  /* ───────────── announcements ───────────── */

  route(r, ctx, {
    method: "get",
    path: "/teams/:id/announcements",
    summary: "Team announcements (members)",
    tags: ["Teams"],
    params: IdParams,
    handler: async ({ params, user }) => {
      if (!isAdmin(user) && !(await isTeamMember(ctx.pool, params.id, user!.id))) throw forbidden("Members only");
      return many(ctx.pool, "select a.*, u.full_name as author_name from public.team_announcements a join public.users u on u.id = a.author_id where a.team_id = $1 order by a.pinned desc, a.created_at desc", [params.id]);
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/teams/:id/announcements",
    summary: "Post an announcement to all members (managers)",
    tags: ["Teams"],
    params: IdParams,
    body: TeamAnnouncementInput,
    handler: async ({ params, user, body }) => {
      await requireTeamManager(ctx.pool, params.id, user!);
      const a = await insert<{ id: string }>(ctx.pool, "public.team_announcements", { teamId: params.id, authorId: user!.id, title: body.title, body: body.body, pinned: body.pinned });
      const members = await many<{ userId: string }>(ctx.pool, "select user_id from public.team_members where team_id = $1 and status = 'active' and user_id <> $2", [params.id, user!.id]);
      await notify(ctx.pool, members.map((m) => ({ userId: m.userId, type: "system" as const, title: body.title, body: body.body.slice(0, 200), data: { teamId: params.id, announcementId: a.id }, link: `/teams/${params.id}` })));
      return a;
    },
  });

  route(r, ctx, {
    method: "delete",
    path: "/teams/:id/announcements/:announcementId",
    summary: "Delete an announcement (managers)",
    tags: ["Teams"],
    params: z.object({ id: z.string().uuid(), announcementId: z.string().uuid() }),
    handler: async ({ params, user }) => {
      await requireTeamManager(ctx.pool, params.id, user!);
      await ctx.pool.query("delete from public.team_announcements where id = $1 and team_id = $2", [params.announcementId, params.id]);
      return null;
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/teams/:id/availability",
    summary: "Member availability for the next match (members)",
    tags: ["Teams"],
    params: IdParams,
    handler: async ({ params, user }) => {
      if (!isAdmin(user) && !(await isTeamMember(ctx.pool, params.id, user!.id))) throw forbidden("Members only");
      const rows = await many(ctx.pool, "select tm.user_id, u.full_name, tm.availability, tm.is_available_next_match, tm.playing_role from public.team_members tm join public.users u on u.id = tm.user_id where tm.team_id = $1 and tm.status = 'active' order by u.full_name", [params.id]);
      return reply(rows, { meta: { available: rows.filter((x) => (x as { isAvailableNextMatch: boolean | null }).isAvailableNextMatch === true).length } });
    },
  });

  /* ───────────── Team page Trend Charts ───────────── */
  route(r, ctx, {
    method: "get",
    path: "/teams/:id/analytics",
    summary: "The team's last 10 completed matches and current team player totals",
    tags: ["Teams"],
    auth: "none",
    params: IdParams,
    handler: async ({ params }) => {
      const [trend, players] = await Promise.all([
        many<{
          matchId: string;
          matchDate: string;
          opponentName: string;
          result: string;
          battingRuns: number;
          wicketsTaken: number;
        }>(
          ctx.pool,
          `select recent.match_id, recent.match_date, recent.opponent_name, recent.result, recent.batting_runs, recent.wickets_taken
             from (
               select m.id as match_id,
                      m.scheduled_at as match_date,
                      case when m.team_a_id = $1 then tb.name else ta.name end as opponent_name,
                      case
                        when m.winner_team_id = $1 then 'win'
                        when m.winner_team_id is not null then 'loss'
                        when m.result_type in ('tie', 'draw') then 'tie'
                        else 'no_result'
                      end as result,
                      coalesce(perf.batting_runs, 0)::int as batting_runs,
                      coalesce(perf.wickets_taken, 0)::int as wickets_taken
                 from public.matches m
                 join public.teams ta on ta.id = m.team_a_id
                 join public.teams tb on tb.id = m.team_b_id
                 left join lateral (
                   select sum(p.runs)::int as batting_runs, sum(p.wickets)::int as wickets_taken
                     from public.player_match_performances p
                    where p.match_id = m.id and p.team_id = $1
                 ) perf on true
                where (m.team_a_id = $1 or m.team_b_id = $1) and m.status = 'completed'
                order by coalesce(m.completed_at, m.scheduled_at) desc, m.id desc
                limit 10
             ) recent
            order by recent.match_date asc, recent.match_id asc`,
          [params.id],
        ),
        many<{
          userId: string;
          fullName: string;
          playingRole: string | null;
          matchesPlayed: number;
          runs: number;
          wickets: number;
          catches: number;
        }>(
          ctx.pool,
          `select tm.user_id, u.full_name, tm.playing_role,
                  coalesce(perf.matches_played, 0)::int as matches_played,
                  coalesce(perf.runs, 0)::int as runs,
                  coalesce(perf.wickets, 0)::int as wickets,
                  coalesce(perf.catches, 0)::int as catches
             from public.team_members tm
             join public.users u on u.id = tm.user_id
             left join (
               select p.player_id, count(distinct p.match_id)::int as matches_played,
                      sum(p.runs)::int as runs, sum(p.wickets)::int as wickets, sum(p.catches)::int as catches
                 from public.player_match_performances p
                 join public.matches m on m.id = p.match_id
                where p.team_id = $1 and m.status = 'completed'
                group by p.player_id
             ) perf on perf.player_id = tm.user_id
            where tm.team_id = $1 and tm.status = 'active'
            order by u.full_name`,
          [params.id],
        ),
      ]);
      return { trend, players };
    },
  });

  return r;
}

async function teamStats(ctx: AppContext, teamId: string) {
  const rec = await one<{ matches: number; wins: number; losses: number; ties: number; noResults: number }>(ctx.pool, "select matches, wins, losses, ties, no_results from public.team_records where team_id = $1", [teamId]);
  const agg = await one<{ totalRuns: number; totalWicketsTaken: number; totalCatches: number; totalRunOuts: number; totalStumpings: number; fieldingPoints: number }>(
    ctx.pool,
    `select coalesce(sum(runs),0)::int as total_runs, coalesce(sum(wickets),0)::int as total_wickets_taken, coalesce(sum(catches),0)::int as total_catches,
            coalesce(sum(run_outs_direct + run_outs_assisted),0)::int as total_run_outs, coalesce(sum(stumpings),0)::int as total_stumpings, coalesce(sum(fielding_points),0) as fielding_points
       from public.player_match_performances where team_id = $1`,
    [teamId],
  );
  const form = await many<{ resultType: string | null; winnerTeamId: string | null }>(ctx.pool, "select result_type, winner_team_id from public.matches where (team_a_id = $1 or team_b_id = $1) and status in ('completed','no_result','abandoned') order by scheduled_at desc limit 10", [teamId]);
  const matches = rec?.matches ?? 0;
  return {
    teamId,
    matches,
    wins: rec?.wins ?? 0,
    losses: rec?.losses ?? 0,
    ties: rec?.ties ?? 0,
    noResults: rec?.noResults ?? 0,
    totalRuns: agg?.totalRuns ?? 0,
    totalWicketsTaken: agg?.totalWicketsTaken ?? 0,
    totalCatches: agg?.totalCatches ?? 0,
    totalRunOuts: agg?.totalRunOuts ?? 0,
    totalStumpings: agg?.totalStumpings ?? 0,
    fieldingPoints: Number(agg?.fieldingPoints ?? 0),
    winPercentage: matches ? Math.round(((rec?.wins ?? 0) / matches) * 1000) / 10 : null,
    recentForm: form.map((m) => (m.resultType === "tie" ? "T" : m.resultType === "win" || m.resultType === "super_over" ? (m.winnerTeamId === teamId ? "W" : "L") : "N")),
  };
}
