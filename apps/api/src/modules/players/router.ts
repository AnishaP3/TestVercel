import { Router } from "express";
import { z } from "zod";
import { IdParams, MatchFormat, PlayerDirectoryQuery, PlayerProfileInput, VerificationLevel } from "@smart-cricket/types";
import { MILESTONES } from "@smart-cricket/cricket-engine";
import type { AppContext } from "../../context";
import { many, one, Where } from "../../db/sql";
import { audit } from "../../lib/audit";
import { notFound } from "../../lib/errors";
import { paginate } from "../../lib/pagination";
import { route } from "../../lib/route";
import { careerStatsFor, recomputeCareerStats } from "../statistics/service";

const StatsQuery = z.object({
  format: MatchFormat.or(z.literal("all")).default("all"),
  verification: z
    .string()
    .optional()
    .transform((v) => (v ? v.split(",").map((s) => s.trim()) : []))
    .pipe(z.array(VerificationLevel)),
});

const PUBLIC_PROFILE_SQL = `
  select p.*, u.full_name, u.avatar_url, u.city, u.state, u.country, u.country_code, u.is_demo, u.status as user_status,
         coalesce(s.matches, 0) as matches, coalesce(s.runs, 0) as runs, coalesce(s.wickets, 0) as wickets, coalesce(s.performance_points, 0) as performance_points
    from public.player_profiles p
    join public.users u on u.id = p.user_id
    left join lateral (
      select sum(matches)::int as matches, sum(runs)::int as runs, sum(wickets)::int as wickets, sum(performance_points) as performance_points
        from public.player_career_stats cs where cs.player_id = p.user_id
    ) s on true`;

export function playersRouter(ctx: AppContext): Router {
  const r = Router();

  route(r, ctx, {
    method: "get",
    path: "/players/me/profile",
    summary: "Own player profile (null when not yet created)",
    tags: ["Players"],
    handler: async ({ user }) => one(ctx.pool, `${PUBLIC_PROFILE_SQL} where p.user_id = $1`, [user!.id]),
  });

  route(r, ctx, {
    method: "put",
    path: "/players/me/profile",
    summary: "Create or replace own player profile",
    description: "Statistics are never entered here — they are derived from scored matches. Identity verification is a separate administrator workflow.",
    tags: ["Players"],
    status: 200,
    body: PlayerProfileInput,
    handler: async ({ user, body, req }) => {
      const before = await one(ctx.pool, "select * from public.player_profiles where user_id = $1", [user!.id]);
      await ctx.pool.query(
        `insert into public.player_profiles (user_id, display_name, bio, photo_url, age_category, preferred_formats, availability, skill_level, batting_style, bowling_style, primary_role, secondary_role, can_keep_wicket, club_affiliations, previous_teams, is_searchable, is_open_to_recruitment, sponsorship_interests, highlight_video_urls)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
         on conflict (user_id) do update set display_name = excluded.display_name, bio = excluded.bio, photo_url = excluded.photo_url, age_category = excluded.age_category,
           preferred_formats = excluded.preferred_formats, availability = excluded.availability, skill_level = excluded.skill_level, batting_style = excluded.batting_style,
           bowling_style = excluded.bowling_style, primary_role = excluded.primary_role, secondary_role = excluded.secondary_role, can_keep_wicket = excluded.can_keep_wicket,
           club_affiliations = excluded.club_affiliations, previous_teams = excluded.previous_teams, is_searchable = excluded.is_searchable,
           is_open_to_recruitment = excluded.is_open_to_recruitment, sponsorship_interests = excluded.sponsorship_interests, highlight_video_urls = excluded.highlight_video_urls`,
        [
          user!.id, body.displayName, body.bio ?? null, body.photoUrl ?? null, body.ageCategory, body.preferredFormats, body.availability, body.skillLevel, body.battingStyle, body.bowlingStyle,
          body.primaryRole, body.secondaryRole ?? null, body.canKeepWicket, body.clubAffiliations, body.previousTeams, body.isSearchable, body.isOpenToRecruitment, body.sponsorshipInterests ?? null, body.highlightVideoUrls,
        ],
      );
      await ctx.pool.query("insert into public.user_roles (user_id, role) values ($1, 'player') on conflict do nothing", [user!.id]);
      await recomputeCareerStats(ctx.pool, user!.id);
      const after = await one(ctx.pool, `${PUBLIC_PROFILE_SQL} where p.user_id = $1`, [user!.id]);
      await audit(ctx.pool, { actorId: user!.id, action: before ? "player.profile.update" : "player.profile.create", entityType: "player_profile", entityId: user!.id, before, after, req });
      return after;
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/players",
    summary: "Searchable player directory",
    tags: ["Players"],
    auth: "optional",
    query: PlayerDirectoryQuery,
    handler: async ({ query, user }) => {
      const w = new Where();
      w.add("p.is_searchable and u.status = 'active'");
      w.addIf(query.q, "(p.display_name ilike ? or u.full_name ilike ?)", `%${query.q}%`, `%${query.q}%`);
      w.addIf(query.country, "u.country ilike ?", query.country);
      w.addIf(query.state, "u.state ilike ?", query.state);
      w.addIf(query.city, "u.city ilike ?", query.city);
      w.addIf(query.role, "(p.primary_role = ? or p.secondary_role = ?)", query.role, query.role);
      w.addIf(query.format, "? = any(p.preferred_formats)", query.format);
      w.addIf(query.skillLevel, "p.skill_level = ?", query.skillLevel);
      w.addIf(query.ageCategory, "p.age_category = ?", query.ageCategory);
      w.addIf(query.availability, "p.availability = ?", query.availability);
      w.addIf(query.openToRecruitment, "p.is_open_to_recruitment");
      w.addIf(query.minRuns !== undefined, "coalesce(s.runs, 0) >= ?", query.minRuns);
      w.addIf(query.minWickets !== undefined, "coalesce(s.wickets, 0) >= ?", query.minWickets);
      if (user) w.add("not exists (select 1 from public.user_blocks b where (b.blocker_id = ? and b.blocked_id = p.user_id) or (b.blocked_id = ? and b.blocker_id = p.user_id))", user.id, user.id);
      const order = { recent: "p.updated_at desc", runs: "runs desc", wickets: "wickets desc", points: "performance_points desc", name: "p.display_name asc" }[query.sort];
      return paginate(ctx.pool, query, `${PUBLIC_PROFILE_SQL} ${w.sql} order by ${order}, p.user_id`, `select count(*) from public.player_profiles p join public.users u on u.id = p.user_id left join lateral (select sum(runs)::int as runs, sum(wickets)::int as wickets, sum(performance_points) as performance_points from public.player_career_stats cs where cs.player_id = p.user_id) s on true ${w.sql}`, w.params);
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/players/:id",
    summary: "Public player profile with career summary, teams and achievements",
    tags: ["Players"],
    auth: "optional",
    params: IdParams,
    handler: async ({ params, user }) => {
      const profile = await one<{ isSearchable: boolean; userId: string }>(ctx.pool, `${PUBLIC_PROFILE_SQL} where p.user_id = $1`, [params.id]);
      if (!profile || (!profile.isSearchable && user?.id !== params.id && !user?.roles.includes("administrator"))) throw notFound("Player");
      const [teams, achievements, recent, stats] = await Promise.all([
        many(ctx.pool, `select t.id, t.name, t.short_name, t.logo_url, tm.role, tm.playing_role, tm.jersey_number from public.team_members tm join public.teams t on t.id = tm.team_id where tm.user_id = $1 and tm.status = 'active' order by t.name`, [params.id]),
        many(ctx.pool, `select code, count(*)::int as count, min(achieved_at) as first_achieved_at, max(verification) as verification_level from public.player_achievements where player_id = $1 group by code order by count desc`, [params.id]),
        many(ctx.pool, `select pmp.match_id, pmp.match_date, pmp.format, pmp.verification, pmp.runs, pmp.balls_faced, pmp.not_out, pmp.wickets, pmp.runs_conceded, pmp.balls_bowled, pmp.total_points, pmp.is_player_of_the_match, m.title, m.result_summary, ta.name as team_a_name, tb.name as team_b_name
                          from public.player_match_performances pmp join public.matches m on m.id = pmp.match_id join public.teams ta on ta.id = m.team_a_id join public.teams tb on tb.id = m.team_b_id
                         where pmp.player_id = $1 order by pmp.match_date desc limit 10`, [params.id]),
        careerStatsFor(ctx.pool, params.id),
      ]);
      const milestoneMeta = Object.fromEntries(MILESTONES.map((m) => [m.code, { title: m.title, description: m.description }]));
      return {
        ...profile,
        teams,
        achievements: achievements.map((a) => ({ ...a, ...(milestoneMeta[(a as { code: string }).code] ?? {}) })),
        recentMatches: recent,
        careerStats: stats,
      };
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/players/:id/stats",
    summary: "Career statistics filtered by format and verification level",
    tags: ["Players", "Statistics"],
    auth: "none",
    params: IdParams,
    query: StatsQuery,
    handler: async ({ params, query }) => careerStatsFor(ctx.pool, params.id, { format: query.format, verification: query.verification }),
  });

  route(r, ctx, {
    method: "get",
    path: "/players/:id/matches",
    summary: "Match-by-match performance history",
    tags: ["Players", "Statistics"],
    auth: "none",
    params: IdParams,
    query: z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20), format: MatchFormat.optional() }),
    handler: async ({ params, query }) => {
      const w = new Where().add("pmp.player_id = ?", params.id).addIf(query.format, "pmp.format = ?", query.format);
      return paginate(
        ctx.pool,
        query,
        `select pmp.*, m.title, m.scheduled_at, m.result_summary, m.winner_team_id, m.tournament_id, ta.name as team_a_name, tb.name as team_b_name
           from public.player_match_performances pmp join public.matches m on m.id = pmp.match_id join public.teams ta on ta.id = m.team_a_id join public.teams tb on tb.id = m.team_b_id ${w.sql} order by pmp.match_date desc`,
        `select count(*) from public.player_match_performances pmp ${w.sql}`,
        w.params,
      );
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/players/:id/achievements",
    summary: "Achievement badges with first-achieved dates and verification",
    tags: ["Players"],
    auth: "none",
    params: IdParams,
    handler: async ({ params }) => {
      const rows = await many<{ code: string }>(ctx.pool, `select code, count(*)::int as count, min(achieved_at) as first_achieved_at, max(verification) as verification_level from public.player_achievements where player_id = $1 group by code order by count desc`, [params.id]);
      const meta = Object.fromEntries(MILESTONES.map((m) => [m.code, m]));
      return rows.map((a) => ({ ...a, title: meta[a.code]?.title ?? a.code, description: meta[a.code]?.description ?? "" }));
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/players/:id/recompute-stats",
    summary: "Recompute cached career aggregates from match performances (administrators)",
    tags: ["Players", "Admin"],
    roles: ["administrator"],
    status: 200,
    params: IdParams,
    handler: async ({ params }) => {
      await recomputeCareerStats(ctx.pool, params.id);
      return careerStatsFor(ctx.pool, params.id);
    },
  });

  return r;
}
