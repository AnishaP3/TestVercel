import { Router } from "express";
import { z } from "zod";
import { IdParams, NotificationQuery, NotificationType } from "@smart-cricket/types";
import type { AppContext } from "../../context";
import { many, one, Where } from "../../db/sql";
import { paginate } from "../../lib/pagination";
import { route } from "../../lib/route";
import { MATCH_LIST_SQL } from "../matches/router";
import { careerStatsByFormat } from "../statistics/service";

export function notificationsRouter(ctx: AppContext): Router {
  const r = Router();

  route(r, ctx, {
    method: "get",
    path: "/dashboard",
    summary: "Role-aware home: my teams, upcoming and live matches, recent results, pending invitations, stats and notifications",
    description: "One request for the signed-in home screen. Sections are empty arrays (never fabricated) when the user has no data yet.",
    tags: ["Notifications", "Dashboard"],
    handler: async ({ user }) => {
      const uid = user!.id;
      const myTeamsSql = "select team_id from public.team_members where user_id = $1 and status = 'active'";
      const [profile, teams, upcoming, live, recent, invitations, matchInvitations, careerStats, notifications, unread, tournaments, pendingOfficial] = await Promise.all([
        one<{ avatarUrl: string | null; city: string | null; country: string | null; onboardingCompleted: boolean; createdAt: string }>(ctx.pool, "select avatar_url, city, country, onboarding_completed, created_at from public.users where id = $1", [uid]),
        many(
          ctx.pool,
          `select t.id, t.name, t.short_name, t.logo_url, t.primary_color, t.city, t.country, t.preferred_format, t.skill_level, tm.role, tm.playing_role,
                  (select count(*)::int from public.team_members x where x.team_id = t.id and x.status = 'active') as member_count
             from public.team_members tm join public.teams t on t.id = tm.team_id
            where tm.user_id = $1 and tm.status = 'active' and t.is_active order by t.name`,
          [uid],
        ),
        many(ctx.pool, `${MATCH_LIST_SQL} where m.status = 'scheduled' and (m.team_a_id in (${myTeamsSql}) or m.team_b_id in (${myTeamsSql}) or exists (select 1 from public.match_officials o where o.match_id = m.id and o.user_id = $1)) order by m.scheduled_at asc limit 6`, [uid]),
        many(ctx.pool, `${MATCH_LIST_SQL} where m.status in ('toss','live','innings_break','interrupted') and (m.is_public or m.team_a_id in (${myTeamsSql}) or m.team_b_id in (${myTeamsSql})) order by m.started_at desc nulls last limit 6`, [uid]),
        many(ctx.pool, `${MATCH_LIST_SQL} where m.status in ('completed','abandoned','no_result') and (m.team_a_id in (${myTeamsSql}) or m.team_b_id in (${myTeamsSql}) or exists (select 1 from public.match_players mp where mp.match_id = m.id and mp.player_id = $1)) order by coalesce(m.completed_at, m.scheduled_at) desc limit 6`, [uid]),
        many(ctx.pool, `select i.id, i.team_id, t.name as team_name, t.logo_url as team_logo, i.role, i.playing_role, i.message, i.created_at, i.expires_at, u.full_name as invited_by_name from public.team_invitations i join public.teams t on t.id = i.team_id join public.users u on u.id = i.invited_by where i.status = 'pending' and i.expires_at > now() and (i.invited_user_id = $1 or lower(i.invited_email) = lower($2)) order by i.created_at desc`, [uid, user!.email]),
        many(ctx.pool, `select mi.id, mi.match_id, m.title, m.scheduled_at, mi.team_id, t.name as team_name, mi.message, mi.created_at from public.match_invitations mi join public.matches m on m.id = mi.match_id join public.teams t on t.id = mi.team_id where mi.invited_user_id = $1 and mi.status = 'pending' order by mi.created_at desc limit 10`, [uid]),
        careerStatsByFormat(ctx.pool, uid),
        many(ctx.pool, "select * from public.notifications where user_id = $1 order by created_at desc limit 8", [uid]),
        one<{ n: number }>(ctx.pool, "select count(*)::int as n from public.notifications where user_id = $1 and read_at is null", [uid]),
        many(
          ctx.pool,
          `select distinct t.id, t.name, t.status, t.format, t.start_date, t.end_date, t.city, t.country, t.logo_url, (t.organizer_id = $1) as organising
             from public.tournaments t
             left join public.tournament_teams tt on tt.tournament_id = t.id and tt.status = 'approved'
            where t.organizer_id = $1 or tt.team_id in (${myTeamsSql}) or exists (select 1 from public.tournament_officials o where o.tournament_id = t.id and o.user_id = $1)
            order by t.start_date desc limit 8`,
          [uid],
        ),
        many(ctx.pool, `select o.match_id, o.role, m.title, m.scheduled_at from public.match_officials o join public.matches m on m.id = o.match_id where o.user_id = $1 and not o.accepted and m.status = 'scheduled' order by m.scheduled_at limit 10`, [uid]),
      ]);
      return {
        user: { id: user!.id, fullName: user!.fullName, email: user!.email, roles: user!.roles, emailVerified: user!.emailVerified, onboardingCompleted: user!.onboardingCompleted, avatarUrl: profile?.avatarUrl ?? null, city: profile?.city ?? null, country: profile?.country ?? null, memberSince: profile?.createdAt ?? null },
        teams,
        matches: { upcoming, live, recent },
        tournaments,
        invitations: { team: invitations, match: matchInvitations, officiating: pendingOfficial },
        careerStats: careerStats.all,
        careerStatsByFormat: careerStats.byFormat,
        notifications: { recent: notifications, unread: unread?.n ?? 0 },
      };
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/notifications",
    summary: "My notifications (newest first)",
    tags: ["Notifications"],
    query: NotificationQuery,
    handler: async ({ user, query }) => {
      const w = new Where();
      w.add("user_id = ?", user!.id);
      w.addIf(query.unreadOnly, "read_at is null");
      const unread = await one<{ n: number }>(ctx.pool, "select count(*)::int as n from public.notifications where user_id = $1 and read_at is null", [user!.id]);
      return paginate(ctx.pool, query, `select * from public.notifications ${w.sql} order by created_at desc`, `select count(*) from public.notifications ${w.sql}`, w.params, { unread: unread?.n ?? 0 });
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/notifications/:id/read",
    summary: "Mark one notification as read",
    tags: ["Notifications"],
    params: IdParams,
    status: 200,
    handler: async ({ user, params }) => {
      await ctx.pool.query("update public.notifications set read_at = coalesce(read_at, now()) where id = $1 and user_id = $2", [params.id, user!.id]);
      return { read: true };
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/notifications/read-all",
    summary: "Mark all my notifications as read",
    tags: ["Notifications"],
    status: 200,
    handler: async ({ user }) => {
      const res = await ctx.pool.query("update public.notifications set read_at = now() where user_id = $1 and read_at is null", [user!.id]);
      return { updated: res.rowCount ?? 0 };
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/notifications/preferences",
    summary: "My notification preferences",
    tags: ["Notifications"],
    handler: async ({ user }) => (await one(ctx.pool, "select * from public.notification_preferences where user_id = $1", [user!.id])) ?? { userId: user!.id, emailEnabled: true, inAppEnabled: true, mutedTypes: [] },
  });

  route(r, ctx, {
    method: "put",
    path: "/notifications/preferences",
    summary: "Update notification preferences (mute types, toggle channels)",
    tags: ["Notifications"],
    status: 200,
    body: z.object({ emailEnabled: z.boolean().default(true), inAppEnabled: z.boolean().default(true), mutedTypes: z.array(NotificationType).default([]) }),
    handler: async ({ user, body }) =>
      one(
        ctx.pool,
        `insert into public.notification_preferences (user_id, email_enabled, in_app_enabled, muted_types) values ($1, $2, $3, $4::notification_type[])
         on conflict (user_id) do update set email_enabled = excluded.email_enabled, in_app_enabled = excluded.in_app_enabled, muted_types = excluded.muted_types returning *`,
        [user!.id, body.emailEnabled, body.inAppEnabled, body.mutedTypes],
      ),
  });

  route(r, ctx, {
    method: "get",
    path: "/notifications/stream",
    summary: "Server-Sent Events stream of new notifications for the signed-in user",
    tags: ["Notifications", "Realtime"],
    handler: async ({ user, req, res }) => {
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
      const send = (type: string, data: unknown) => res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
      const unread = await one<{ n: number }>(ctx.pool, "select count(*)::int as n from public.notifications where user_id = $1 and read_at is null", [user!.id]);
      send("snapshot", { unread: unread?.n ?? 0 });
      const unsubscribe = ctx.realtime.subscribe(`user:${user!.id}`, (m) => send(m.type, m.payload));
      // Fallback polling (covers notifications inserted by database triggers / other instances without LISTEN).
      let lastSeen = new Date().toISOString();
      const poll = setInterval(async () => {
        try {
          const rows = await many(ctx.pool, "select * from public.notifications where user_id = $1 and created_at > $2 order by created_at", [user!.id, lastSeen]);
          for (const n of rows) {
            send("notification", n);
            lastSeen = (n as { createdAt: string }).createdAt;
          }
        } catch {
          /* connection problems are reported by the pool logger */
        }
      }, 10_000);
      const heartbeat = setInterval(() => res.write(": ping\n\n"), 25_000);
      req.on("close", () => {
        clearInterval(poll);
        clearInterval(heartbeat);
        unsubscribe();
      });
    },
  });

  return r;
}
