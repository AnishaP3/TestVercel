import { Router } from "express";
import { z } from "zod";
import { LeaderboardQuery } from "@smart-cricket/types";
import type { AppContext } from "../../context";
import { many, one, Where } from "../../db/sql";
import { badRequest } from "../../lib/errors";
import { route } from "../../lib/route";
import { careerStatsFor } from "./service";

/**
 * Leaderboards are computed from per-match performance rows (player_match_performances), never from
 * user-typed totals. Every response carries the verification filter that was applied so the UI can label it.
 */
const METRICS: Record<string, { select: string; order: string; having?: string }> = {
  runs: { select: "sum(p.runs)::int as value", order: "value desc" },
  wickets: { select: "sum(p.wickets)::int as value", order: "value desc" },
  batting_average: { select: "round(sum(p.runs)::numeric / nullif(count(*) filter (where p.batted and not p.not_out), 0), 2) as value", order: "value desc nulls last", having: "count(*) filter (where p.batted) >= 1" },
  strike_rate: { select: "round(100 * sum(p.runs)::numeric / nullif(sum(p.balls_faced), 0), 2) as value", order: "value desc nulls last", having: "sum(p.balls_faced) >= 30" },
  economy: { select: "round(sum(p.runs_conceded)::numeric / nullif(sum(p.balls_bowled)::numeric / 6, 0), 2) as value", order: "value asc nulls last", having: "sum(p.balls_bowled) >= 24" },
  fielding_points: { select: "sum(p.fielding_points)::numeric as value", order: "value desc" },
  performance_points: { select: "sum(p.total_points)::numeric as value", order: "value desc" },
  sixes: { select: "sum(p.sixes)::int as value", order: "value desc" },
  catches: { select: "sum(p.catches)::int as value", order: "value desc" },
};

export function statisticsRouter(ctx: AppContext): Router {
  const r = Router();

  route(r, ctx, {
    method: "get",
    path: "/leaderboards",
    summary: "Player leaderboards by metric, format, scope (global/country/state/city), age category and verification",
    tags: ["Statistics"],
    auth: "none",
    query: LeaderboardQuery,
    handler: async ({ query }) => {
      const metric = METRICS[query.metric];
      if (!metric) throw badRequest("Unknown metric");
      const w = new Where().add("m.status = 'completed'");
      w.addIf(query.format !== "all", "p.format = ?", query.format);
      w.addIf(query.verifiedOnly, "p.verification <> 'self_reported'");
      if (query.scope === "country") w.addIf(query.country, "u.country ilike ?", query.country);
      if (query.scope === "state") {
        w.addIf(query.country, "u.country ilike ?", query.country);
        w.addIf(query.state, "u.state ilike ?", query.state);
      }
      if (query.scope === "city") {
        w.addIf(query.country, "u.country ilike ?", query.country);
        w.addIf(query.city, "u.city ilike ?", query.city);
      }
      w.addIf(query.ageCategory, "pp.age_category = ?", query.ageCategory);
      const having = [`count(*) >= $${w.params.length + 1}`, metric.having].filter(Boolean).join(" and ");
      const rows = await many(
        ctx.pool,
        `select p.player_id, u.full_name, u.avatar_url, u.country, u.city, pp.primary_role, pp.age_category, count(*)::int as matches, ${metric.select},
                bool_and(p.verification <> 'self_reported') as all_verified
           from public.player_match_performances p
           join public.matches m on m.id = p.match_id
           join public.users u on u.id = p.player_id
           left join public.player_profiles pp on pp.user_id = p.player_id
          ${w.sql}
          group by p.player_id, u.full_name, u.avatar_url, u.country, u.city, pp.primary_role, pp.age_category
         having ${having}
          order by ${metric.order}, matches desc
          limit $${w.params.length + 2}`,
        [...w.params, query.minMatches, query.limit],
      );
      return { metric: query.metric, format: query.format, scope: query.scope, verifiedOnly: query.verifiedOnly, minMatches: query.minMatches, rows: rows.map((row, i) => ({ rank: i + 1, ...row })) };
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/statistics/compare",
    summary: "Compare two players' career statistics (same filters)",
    tags: ["Statistics"],
    auth: "none",
    query: z.object({ a: z.string().uuid(), b: z.string().uuid(), format: z.enum(["t10", "t20", "odi", "test", "the_hundred", "custom", "all"]).default("all"), verifiedOnly: z.coerce.boolean().default(false) }),
    handler: async ({ query }) => {
      const verification = query.verifiedOnly ? (["scorer_verified", "organizer_verified", "officially_certified"] as const) : undefined;
      const [a, b, names] = await Promise.all([
        careerStatsFor(ctx.pool, query.a, { format: query.format, verification: verification ? [...verification] : undefined }),
        careerStatsFor(ctx.pool, query.b, { format: query.format, verification: verification ? [...verification] : undefined }),
        many<{ id: string; fullName: string }>(ctx.pool, "select id, full_name from public.users where id = any($1::uuid[])", [[query.a, query.b]]),
      ]);
      const h2h = await one(ctx.pool, "select count(*)::int as matches from public.match_players x join public.match_players y on x.match_id = y.match_id where x.player_id = $1 and y.player_id = $2", [query.a, query.b]);
      return { a: { ...a, name: names.find((n) => n.id === query.a)?.fullName }, b: { ...b, name: names.find((n) => n.id === query.b)?.fullName }, sharedMatches: (h2h as { matches: number } | null)?.matches ?? 0 };
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/statistics/platform",
    summary: "Platform-wide counters for the landing page and admin dashboard (real counts; demo rows labelled)",
    tags: ["Statistics"],
    auth: "none",
    handler: async () =>
      one(
        ctx.pool,
        `select (select count(*)::int from public.users where status = 'active' and not is_demo) as users,
                (select count(*)::int from public.users where is_demo) as demo_users,
                (select count(*)::int from public.teams where is_active and not is_demo) as teams,
                (select count(*)::int from public.teams where is_demo) as demo_teams,
                (select count(*)::int from public.matches where not is_demo) as matches,
                (select count(*)::int from public.matches where is_demo) as demo_matches,
                (select count(*)::int from public.matches where status in ('toss','live','innings_break','interrupted')) as live_matches,
                (select count(*)::int from public.match_events) as scoring_events,
                (select count(*)::int from public.tournaments where not is_demo) as tournaments,
                (select count(*)::int from public.venues where is_active and not is_demo) as venues,
                (select count(distinct country) from public.users where country is not null) as countries`,
      ),
  });

  return r;
}
