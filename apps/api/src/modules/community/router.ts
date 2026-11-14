import { Router } from "express";
import { z } from "zod";
import { CreateGroupInput, FollowInput, IdParams, MessageInput, PaginationQuery, PostInput, ReportInput, SportsmanshipRatingInput, Uuid } from "@smart-cricket/types";
import { isAdmin } from "../../auth/users";
import type { AppContext } from "../../context";
import { insert, many, one, Where } from "../../db/sql";
import { audit } from "../../lib/audit";
import { conflict, forbidden, notFound } from "../../lib/errors";
import { notify } from "../../lib/notify";
import { paginate } from "../../lib/pagination";
import { route } from "../../lib/route";
import { isTeamMember } from "../shared/access";

const POST_SELECT = `select p.*, u.full_name as author_name, u.avatar_url as author_avatar, u.is_demo,
    g.name as group_name, t.name as team_name, m.title as match_title, m.result_summary,
    exists(select 1 from public.post_likes l where l.post_id = p.id and l.user_id = $1) as liked_by_me
  from public.posts p join public.users u on u.id = p.author_id
  left join public.community_groups g on g.id = p.group_id left join public.teams t on t.id = p.team_id left join public.matches m on m.id = p.match_id`;

export function communityRouter(ctx: AppContext): Router {
  const r = Router();

  /* ───────── follows ───────── */
  route(r, ctx, {
    method: "post",
    path: "/follows",
    summary: "Follow a player, team or tournament (toggles)",
    tags: ["Community"],
    body: FollowInput,
    status: 200,
    handler: async ({ user, body }) => {
      const existing = await one(ctx.pool, "select 1 from public.follows where follower_id = $1 and target_type = $2 and target_id = $3", [user!.id, body.targetType, body.targetId]);
      if (existing) {
        await ctx.pool.query("delete from public.follows where follower_id = $1 and target_type = $2 and target_id = $3", [user!.id, body.targetType, body.targetId]);
        return { following: false };
      }
      await ctx.pool.query("insert into public.follows (follower_id, target_type, target_id) values ($1, $2, $3)", [user!.id, body.targetType, body.targetId]);
      return { following: true };
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/follows/mine",
    summary: "Everything I follow",
    tags: ["Community"],
    handler: async ({ user }) =>
      many(ctx.pool, `select f.target_type, f.target_id, f.created_at,
          case f.target_type when 'player' then (select full_name from public.users where id = f.target_id) when 'team' then (select name from public.teams where id = f.target_id) else (select name from public.tournaments where id = f.target_id) end as name,
          case f.target_type when 'player' then (select avatar_url from public.users where id = f.target_id) when 'team' then (select logo_url from public.teams where id = f.target_id) else (select logo_url from public.tournaments where id = f.target_id) end as image_url
        from public.follows f where f.follower_id = $1 order by f.created_at desc`, [user!.id]),
  });

  route(r, ctx, {
    method: "get",
    path: "/follows/status",
    summary: "Follower count and whether I follow a target",
    tags: ["Community"],
    auth: "optional",
    query: FollowInput,
    handler: async ({ user, query }) => {
      const count = await one<{ n: number }>(ctx.pool, "select count(*)::int as n from public.follows where target_type = $1 and target_id = $2", [query.targetType, query.targetId]);
      const mine = user ? await one(ctx.pool, "select 1 from public.follows where follower_id = $1 and target_type = $2 and target_id = $3", [user.id, query.targetType, query.targetId]) : null;
      return { followers: count?.n ?? 0, following: Boolean(mine) };
    },
  });

  /* ───────── feed & posts ───────── */
  route(r, ctx, {
    method: "get",
    path: "/feed",
    summary: "Activity feed: posts from followed players/teams, my teams and groups, plus public highlights",
    tags: ["Community"],
    auth: "optional",
    query: PaginationQuery.extend({ scope: z.enum(["following", "public"]).default("public"), groupId: Uuid.optional(), teamId: Uuid.optional() }),
    handler: async ({ user, query }) => {
      const w = new Where(1);
      if (query.groupId) w.add("p.group_id = ?", query.groupId);
      else if (query.teamId) w.add("p.team_id = ?", query.teamId);
      else if (query.scope === "following" && user) {
        w.add(
          `(p.author_id = $1
            or p.author_id in (select target_id from public.follows where follower_id = $1 and target_type = 'player')
            or p.team_id in (select target_id from public.follows where follower_id = $1 and target_type = 'team')
            or p.team_id in (select team_id from public.team_members where user_id = $1 and status = 'active')
            or p.group_id in (select group_id from public.community_group_members where user_id = $1))`,
        );
      } else {
        w.add("(p.group_id is null or not exists (select 1 from public.community_groups g2 where g2.id = p.group_id and g2.is_private))");
      }
      if (user) w.add("p.author_id not in (select blocked_id from public.user_blocks where blocker_id = $1)");
      // The count query must reference every bound parameter ($1 = viewer id) or PostgreSQL rejects the bind.
      return paginate(ctx.pool, query, `${POST_SELECT} ${w.sql} order by p.created_at desc`, `select count(*) from public.posts p ${w.sql} ${w.sql ? "and" : "where"} ($1::uuid is null or true)`, [user?.id ?? null, ...w.params]);
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/posts",
    summary: "Create a post (optionally inside a group or team, optionally attached to a match)",
    tags: ["Community"],
    body: PostInput.extend({ groupId: Uuid.optional().nullable(), teamId: Uuid.optional().nullable() }),
    handler: async ({ user, body }) => {
      if (body.groupId) {
        const member = await one(ctx.pool, "select 1 from public.community_group_members where group_id = $1 and user_id = $2", [body.groupId, user!.id]);
        if (!member && !isAdmin(user)) throw forbidden("Join the group before posting in it");
      }
      if (body.teamId && !(await isTeamMember(ctx.pool, body.teamId, user!.id)) && !isAdmin(user)) throw forbidden("Only team members can post on the team wall");
      const row = await insert(ctx.pool, "public.posts", { authorId: user!.id, groupId: body.groupId ?? null, teamId: body.teamId ?? null, matchId: body.matchId ?? null, body: body.body, mediaUrls: body.mediaUrls });
      return one(ctx.pool, `${POST_SELECT} where p.id = $2`, [user!.id, row.id]);
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/posts/:id",
    summary: "Post with comments",
    tags: ["Community"],
    auth: "optional",
    params: IdParams,
    handler: async ({ params, user }) => {
      const post = await one(ctx.pool, `${POST_SELECT} where p.id = $2`, [user?.id ?? null, params.id]);
      if (!post) throw notFound("Post");
      const comments = await many(ctx.pool, "select c.*, u.full_name as author_name, u.avatar_url as author_avatar from public.post_comments c join public.users u on u.id = c.author_id where c.post_id = $1 order by c.created_at", [params.id]);
      return { ...post, comments };
    },
  });

  route(r, ctx, {
    method: "delete",
    path: "/posts/:id",
    summary: "Delete my post (admins can delete any)",
    tags: ["Community"],
    params: IdParams,
    handler: async ({ params, user, req }) => {
      const post = await one<{ authorId: string }>(ctx.pool, "select * from public.posts where id = $1", [params.id]);
      if (!post) throw notFound("Post");
      if (post.authorId !== user!.id && !isAdmin(user)) throw forbidden();
      await ctx.pool.query("delete from public.posts where id = $1", [params.id]);
      await audit(ctx.pool, { actorId: user!.id, action: "post.delete", entityType: "post", entityId: params.id, before: post, req });
      return null;
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/posts/:id/like",
    summary: "Like / unlike a post",
    tags: ["Community"],
    params: IdParams,
    status: 200,
    handler: async ({ params, user }) => {
      const existing = await one(ctx.pool, "select 1 from public.post_likes where post_id = $1 and user_id = $2", [params.id, user!.id]);
      if (existing) {
        await ctx.pool.query("delete from public.post_likes where post_id = $1 and user_id = $2", [params.id, user!.id]);
      } else {
        await ctx.pool.query("insert into public.post_likes (post_id, user_id) values ($1, $2)", [params.id, user!.id]);
      }
      const count = await one<{ likeCount: number }>(ctx.pool, "select like_count from public.posts where id = $1", [params.id]);
      return { liked: !existing, likeCount: count?.likeCount ?? 0 };
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/posts/:id/comments",
    summary: "Comment on a post",
    tags: ["Community"],
    params: IdParams,
    body: MessageInput,
    handler: async ({ params, user, body }) => {
      const post = await one<{ authorId: string }>(ctx.pool, "select author_id from public.posts where id = $1", [params.id]);
      if (!post) throw notFound("Post");
      const c = await insert(ctx.pool, "public.post_comments", { postId: params.id, authorId: user!.id, body: body.body });
      if (post.authorId !== user!.id) await notify(ctx.pool, { userId: post.authorId, type: "system", title: `${user!.fullName} commented on your post`, body: body.body.slice(0, 140), link: `/community/posts/${params.id}` });
      return c;
    },
  });

  /* ───────── groups ───────── */
  route(r, ctx, {
    method: "get",
    path: "/groups",
    summary: "Community groups (local cricket communities)",
    tags: ["Community"],
    auth: "optional",
    query: PaginationQuery.extend({ q: z.string().optional(), country: z.string().optional(), city: z.string().optional(), mine: z.coerce.boolean().optional() }),
    handler: async ({ user, query }) => {
      const w = new Where();
      w.addIf(query.q, "g.name ilike '%' || ? || '%'", query.q);
      w.addIf(query.country, "g.country ilike ?", query.country);
      w.addIf(query.city, "g.city ilike ?", query.city);
      w.addIf(query.mine && user, "exists (select 1 from public.community_group_members gm where gm.group_id = g.id and gm.user_id = ?)", user?.id);
      const memberSql = user ? `exists (select 1 from public.community_group_members gm where gm.group_id = g.id and gm.user_id = '${user.id}')` : "false";
      return paginate(ctx.pool, query, `select g.*, u.full_name as owner_name, ${memberSql} as is_member from public.community_groups g join public.users u on u.id = g.owner_id ${w.sql} order by g.member_count desc, g.name`, `select count(*) from public.community_groups g ${w.sql}`, w.params);
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/groups",
    summary: "Create a group",
    tags: ["Community"],
    body: CreateGroupInput,
    handler: async ({ user, body }) => {
      const slug = `${body.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")}-${Date.now().toString(36)}`;
      const g = await insert(ctx.pool, "public.community_groups", { ownerId: user!.id, slug, ...body, memberCount: 1 });
      await ctx.pool.query("insert into public.community_group_members (group_id, user_id, role) values ($1, $2, 'owner')", [g.id, user!.id]);
      return g;
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/groups/:id/join",
    summary: "Join or leave a public group",
    tags: ["Community"],
    params: IdParams,
    status: 200,
    handler: async ({ params, user }) => {
      const g = await one<{ isPrivate: boolean; ownerId: string }>(ctx.pool, "select * from public.community_groups where id = $1", [params.id]);
      if (!g) throw notFound("Group");
      const member = await one(ctx.pool, "select 1 from public.community_group_members where group_id = $1 and user_id = $2", [params.id, user!.id]);
      if (member) {
        if (g.ownerId === user!.id) throw conflict("The owner cannot leave the group");
        await ctx.pool.query("delete from public.community_group_members where group_id = $1 and user_id = $2", [params.id, user!.id]);
        await ctx.pool.query("update public.community_groups set member_count = greatest(0, member_count - 1) where id = $1", [params.id]);
        return { member: false };
      }
      if (g.isPrivate) throw forbidden("This group is private — ask a moderator for an invitation");
      await ctx.pool.query("insert into public.community_group_members (group_id, user_id) values ($1, $2)", [params.id, user!.id]);
      await ctx.pool.query("update public.community_groups set member_count = member_count + 1 where id = $1", [params.id]);
      return { member: true };
    },
  });

  /* ───────── sportsmanship, blocks, reports ───────── */
  route(r, ctx, {
    method: "post",
    path: "/sportsmanship",
    summary: "Rate the opposition's sportsmanship after a completed match (participants only)",
    tags: ["Community"],
    body: SportsmanshipRatingInput,
    status: 200,
    handler: async ({ user, body }) => {
      const m = await one<{ status: string; teamAId: string; teamBId: string }>(ctx.pool, "select status, team_a_id, team_b_id from public.matches where id = $1", [body.matchId]);
      if (!m) throw notFound("Match");
      if (m.status !== "completed") throw conflict("Sportsmanship can be rated once the match is completed");
      const myTeam = await one<{ teamId: string }>(ctx.pool, "select team_id from public.match_players where match_id = $1 and player_id = $2", [body.matchId, user!.id]);
      if (!myTeam) throw forbidden("Only match participants can rate sportsmanship");
      if (myTeam.teamId === body.ratedTeamId) throw conflict("Rate the opposition, not your own team");
      if (![m.teamAId, m.teamBId].includes(body.ratedTeamId)) throw conflict("That team did not play this match");
      return insert(ctx.pool, "public.sportsmanship_ratings", { matchId: body.matchId, raterId: user!.id, ratedTeamId: body.ratedTeamId, rating: body.rating, comment: body.comment ?? null }, { onConflict: "on conflict (match_id, rater_id, rated_team_id) do update set rating = excluded.rating, comment = excluded.comment" });
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/users/:id/block",
    summary: "Block / unblock a user (hides their posts and prevents contact)",
    tags: ["Community", "Safety"],
    params: IdParams,
    status: 200,
    handler: async ({ params, user }) => {
      if (params.id === user!.id) throw conflict("You cannot block yourself");
      const existing = await one(ctx.pool, "select 1 from public.user_blocks where blocker_id = $1 and blocked_id = $2", [user!.id, params.id]);
      if (existing) {
        await ctx.pool.query("delete from public.user_blocks where blocker_id = $1 and blocked_id = $2", [user!.id, params.id]);
        return { blocked: false };
      }
      await ctx.pool.query("insert into public.user_blocks (blocker_id, blocked_id) values ($1, $2)", [user!.id, params.id]);
      return { blocked: true };
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/reports",
    summary: "Report content or a user to the moderation team",
    tags: ["Safety"],
    body: ReportInput,
    handler: async ({ user, body, req }) => {
      const row = await insert(ctx.pool, "public.reports", { reporterId: user!.id, ...body });
      await audit(ctx.pool, { actorId: user!.id, action: "report.create", entityType: body.targetType, entityId: body.targetId, after: row, req });
      const admins = await many<{ userId: string }>(ctx.pool, "select user_id from public.user_roles where role = 'administrator'");
      await notify(ctx.pool, admins.map((a) => ({ userId: a.userId, type: "system" as const, title: `New ${body.reason.replace(/_/g, " ")} report on a ${body.targetType.replace(/_/g, " ")}`, link: "/admin/reports" })));
      return row;
    },
  });

  return r;
}
