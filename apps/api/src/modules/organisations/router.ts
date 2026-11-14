import { Router } from "express";
import { z } from "zod";
import { AcademyInput, AcademyProgramInput, ApplicationDecisionInput, ClubInput, ClubMemberInput, EnrolmentDecisionInput, IdParams, OfficialListQuery, OfficialProfileInput, OfficialRatingInput, OrgListQuery, RecruitmentPostInput, RecruitmentQuery, Uuid } from "@smart-cricket/types";
import { isAdmin } from "../../auth/users";
import type { AppContext } from "../../context";
import { insert, many, one, updateById, Where } from "../../db/sql";
import { audit } from "../../lib/audit";
import { conflict, forbidden, notFound } from "../../lib/errors";
import { notify } from "../../lib/notify";
import { paginate } from "../../lib/pagination";
import { route } from "../../lib/route";
import { requireOwner, requireTeamManager } from "../shared/access";

const slug = (s: string) => `${s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")}-${Date.now().toString(36)}`;

/** Clubs & associations (16), academies & coaching (17), umpires & scorers (18), recruitment (15). */
export function organisationsRouter(ctx: AppContext): Router {
  const r = Router();

  /* ───────── clubs ───────── */
  route(r, ctx, {
    method: "get",
    path: "/clubs",
    summary: "Clubs and associations",
    tags: ["Organisations"],
    auth: "optional",
    query: OrgListQuery,
    handler: async ({ query, user }) => {
      const w = new Where();
      w.addIf(query.q, "c.name ilike '%' || ? || '%'", query.q);
      w.addIf(query.country, "c.country ilike ?", query.country);
      w.addIf(query.city, "c.city ilike ?", query.city);
      w.addIf(query.mine && user, "c.owner_id = ? or exists (select 1 from public.club_members m where m.club_id = c.id and m.user_id = ?)", user?.id, user?.id);
      return paginate(ctx.pool, query, `select c.*, (select count(*) from public.club_members m where m.club_id = c.id)::int as member_count, (select count(*) from public.club_teams t where t.club_id = c.id)::int as team_count from public.clubs c ${w.sql} order by c.is_verified desc, c.name`, `select count(*) from public.clubs c ${w.sql}`, w.params);
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/clubs",
    summary: "Register a club or association",
    tags: ["Organisations"],
    roles: ["club_association", "tournament_organizer"],
    body: ClubInput,
    handler: async ({ user, body, req }) => {
      const { membershipFee, ...rest } = body;
      const row = await insert(ctx.pool, "public.clubs", { ownerId: user!.id, slug: slug(body.name), ...rest, membershipFeeMinor: membershipFee?.amountMinor ?? null, currency: membershipFee?.currency ?? "USD" });
      await ctx.pool.query("insert into public.club_members (club_id, user_id, role) values ($1, $2, 'owner')", [row.id, user!.id]);
      await audit(ctx.pool, { actorId: user!.id, action: "club.create", entityType: "club", entityId: row.id as string, after: row, req });
      return row;
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/clubs/:id",
    summary: "Club detail with teams, members and upcoming matches",
    tags: ["Organisations"],
    auth: "optional",
    params: IdParams,
    handler: async ({ params, user }) => {
      const club = await one<{ ownerId: string }>(ctx.pool, "select * from public.clubs where id = $1", [params.id]);
      if (!club) throw notFound("Club");
      const [teams, members, matches] = await Promise.all([
        many(ctx.pool, "select t.id, t.name, t.short_name, t.logo_url, t.city, t.skill_level from public.club_teams ct join public.teams t on t.id = ct.team_id where ct.club_id = $1 order by t.name", [params.id]),
        many(ctx.pool, "select m.*, u.full_name, u.avatar_url from public.club_members m join public.users u on u.id = m.user_id where m.club_id = $1 order by m.role, u.full_name", [params.id]),
        many(ctx.pool, "select m.id, m.title, m.scheduled_at, m.status, ta.name as team_a_name, tb.name as team_b_name, m.result_summary from public.matches m join public.teams ta on ta.id = m.team_a_id join public.teams tb on tb.id = m.team_b_id where (m.team_a_id in (select team_id from public.club_teams where club_id = $1) or m.team_b_id in (select team_id from public.club_teams where club_id = $1)) and m.is_public order by m.scheduled_at desc limit 20", [params.id]),
      ]);
      return { ...club, teams, members, matches, canManage: Boolean(user && (user.id === club.ownerId || isAdmin(user))) };
    },
  });

  route(r, ctx, {
    method: "patch",
    path: "/clubs/:id",
    summary: "Update a club",
    tags: ["Organisations"],
    params: IdParams,
    body: ClubInput.partial(),
    handler: async ({ params, user, body }) => {
      await requireOwner(ctx.pool, "public.clubs", params.id, "ownerId", user!, "Club");
      const { membershipFee, ...rest } = body;
      return updateById(ctx.pool, "public.clubs", params.id, { ...rest, membershipFeeMinor: membershipFee?.amountMinor, currency: membershipFee?.currency });
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/clubs/:id/teams",
    summary: "Attach a team you manage to the club",
    tags: ["Organisations"],
    params: IdParams,
    body: z.object({ teamId: Uuid }),
    status: 200,
    handler: async ({ params, user, body }) => {
      const club = await one<{ ownerId: string }>(ctx.pool, "select owner_id from public.clubs where id = $1", [params.id]);
      if (!club) throw notFound("Club");
      if (club.ownerId !== user!.id) await requireTeamManager(ctx.pool, body.teamId, user!);
      await ctx.pool.query("insert into public.club_teams (club_id, team_id) values ($1, $2) on conflict do nothing", [params.id, body.teamId]);
      return { attached: true };
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/clubs/:id/members",
    summary: "Add or update a club member (owner/committee)",
    tags: ["Organisations"],
    params: IdParams,
    body: ClubMemberInput,
    status: 200,
    handler: async ({ params, user, body }) => {
      const me = await one<{ role: string }>(ctx.pool, "select role from public.club_members where club_id = $1 and user_id = $2", [params.id, user!.id]);
      if (!isAdmin(user) && !(me && ["owner", "committee"].includes(me.role))) throw forbidden("Only the club owner or committee can manage members");
      return one(ctx.pool, "insert into public.club_members (club_id, user_id, role, membership_valid_until) values ($1, $2, $3, $4) on conflict (club_id, user_id) do update set role = excluded.role, membership_valid_until = excluded.membership_valid_until returning *", [params.id, body.userId, body.role, body.membershipValidUntil ?? null]);
    },
  });

  /* ───────── academies ───────── */
  route(r, ctx, {
    method: "get",
    path: "/academies",
    summary: "Academies and coaching programmes",
    tags: ["Organisations"],
    auth: "optional",
    query: OrgListQuery,
    handler: async ({ query, user }) => {
      const w = new Where();
      w.addIf(query.q, "a.name ilike '%' || ? || '%'", query.q);
      w.addIf(query.country, "a.country ilike ?", query.country);
      w.addIf(query.city, "a.city ilike ?", query.city);
      w.addIf(query.mine && user, "a.owner_id = ?", user?.id);
      return paginate(ctx.pool, query, `select a.*, (select count(*) from public.academy_programs p where p.academy_id = a.id and p.is_active)::int as program_count from public.academies a ${w.sql} order by a.is_verified desc, a.name`, `select count(*) from public.academies a ${w.sql}`, w.params);
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/academies",
    summary: "Register an academy",
    tags: ["Organisations"],
    roles: ["coach_academy", "club_association"],
    body: AcademyInput,
    handler: async ({ user, body, req }) => {
      const { monthlyFee, ...rest } = body;
      const row = await insert(ctx.pool, "public.academies", { ownerId: user!.id, slug: slug(body.name), ...rest, monthlyFeeMinor: monthlyFee?.amountMinor ?? null, currency: monthlyFee?.currency ?? "USD" });
      await audit(ctx.pool, { actorId: user!.id, action: "academy.create", entityType: "academy", entityId: row.id as string, after: row, req });
      return row;
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/academies/:id",
    summary: "Academy detail with programmes (owners see enrolments)",
    tags: ["Organisations"],
    auth: "optional",
    params: IdParams,
    handler: async ({ params, user }) => {
      const a = await one<{ ownerId: string }>(ctx.pool, "select * from public.academies where id = $1", [params.id]);
      if (!a) throw notFound("Academy");
      const canManage = Boolean(user && (user.id === a.ownerId || isAdmin(user)));
      const programs = await many(ctx.pool, `select p.*, (select count(*) from public.academy_enrolments e where e.program_id = p.id and e.status = 'enrolled')::int as enrolled from public.academy_programs p where p.academy_id = $1 ${canManage ? "" : "and p.is_active"} order by p.starts_on nulls last, p.name`, [params.id]);
      const enrolments = canManage
        ? await many(ctx.pool, "select e.*, u.full_name, u.avatar_url, p.name as program_name from public.academy_enrolments e join public.academy_programs p on p.id = e.program_id join public.users u on u.id = e.student_id where p.academy_id = $1 order by e.created_at desc", [params.id])
        : user
          ? await many(ctx.pool, "select e.*, p.name as program_name from public.academy_enrolments e join public.academy_programs p on p.id = e.program_id where p.academy_id = $1 and e.student_id = $2", [params.id, user.id])
          : [];
      return { ...a, programs, enrolments, canManage };
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/academies/:id/programs",
    summary: "Add a programme",
    tags: ["Organisations"],
    params: IdParams,
    body: AcademyProgramInput,
    handler: async ({ params, user, body }) => {
      await requireOwner(ctx.pool, "public.academies", params.id, "ownerId", user!, "Academy");
      const { fee, ...rest } = body;
      return insert(ctx.pool, "public.academy_programs", { academyId: params.id, ...rest, feeMinor: fee?.amountMinor ?? null });
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/academies/programs/:id/enrol",
    summary: "Request enrolment in a programme",
    tags: ["Organisations"],
    params: IdParams,
    status: 200,
    handler: async ({ params, user }) => {
      const p = await one<{ academyId: string; name: string; isActive: boolean; ownerId: string }>(ctx.pool, "select p.*, a.owner_id from public.academy_programs p join public.academies a on a.id = p.academy_id where p.id = $1", [params.id]);
      if (!p || !p.isActive) throw notFound("Programme");
      const row = await one(ctx.pool, "insert into public.academy_enrolments (program_id, student_id) values ($1, $2) on conflict (program_id, student_id) do update set status = case when public.academy_enrolments.status in ('withdrawn','rejected') then 'requested' else public.academy_enrolments.status end returning *", [params.id, user!.id]);
      await notify(ctx.pool, { userId: p.ownerId, type: "system", title: `${user!.fullName} requested to join ${p.name}`, link: `/academies/${p.academyId}` });
      return row;
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/academies/programs/:id/enrolments/:studentId",
    summary: "Decide an enrolment / add a progress note (academy owner)",
    tags: ["Organisations"],
    params: z.object({ id: Uuid, studentId: Uuid }),
    body: EnrolmentDecisionInput,
    status: 200,
    handler: async ({ params, user, body }) => {
      const p = await one<{ academyId: string; name: string; ownerId: string }>(ctx.pool, "select p.*, a.owner_id from public.academy_programs p join public.academies a on a.id = p.academy_id where p.id = $1", [params.id]);
      if (!p) throw notFound("Programme");
      if (p.ownerId !== user!.id && !isAdmin(user)) throw forbidden();
      const row = await one(
        ctx.pool,
        `update public.academy_enrolments set status = $3, progress_notes = case when $4::text is null then progress_notes else progress_notes || jsonb_build_object('at', now(), 'by', $5::text, 'note', $4::text) end
          where program_id = $1 and student_id = $2 returning *`,
        [params.id, params.studentId, body.status, body.progressNote ?? null, user!.fullName],
      );
      if (!row) throw notFound("Enrolment");
      await notify(ctx.pool, { userId: params.studentId, type: "system", title: `${p.name}: enrolment ${body.status}`, body: body.progressNote ?? "", link: `/academies/${p.academyId}` });
      return row;
    },
  });

  /* ───────── officials ───────── */
  route(r, ctx, {
    method: "get",
    path: "/officials/me/profile",
    summary: "My umpire/scorer profile (null until created)",
    tags: ["Officials"],
    status: 200,
    handler: async ({ user }) => ({ profile: await one(ctx.pool, "select * from public.official_profiles where user_id = $1", [user!.id]) }),
  });

  route(r, ctx, {
    method: "put",
    path: "/officials/me/profile",
    summary: "Create or update my umpire/scorer profile",
    tags: ["Officials"],
    roles: ["umpire_scorer"],
    status: 200,
    body: OfficialProfileInput,
    handler: async ({ user, body }) => {
      const { ratePerMatch, ...rest } = body;
      return insert(ctx.pool, "public.official_profiles", { userId: user!.id, ...rest, ratePerMatchMinor: ratePerMatch?.amountMinor ?? null, currency: ratePerMatch?.currency ?? "USD" }, {
        onConflict: "on conflict (user_id) do update set roles = excluded.roles, certification_level = excluded.certification_level, certification_body = excluded.certification_body, experience_years = excluded.experience_years, rate_per_match_minor = excluded.rate_per_match_minor, currency = excluded.currency, travel_radius_km = excluded.travel_radius_km, availability = excluded.availability, accepting_assignments = excluded.accepting_assignments",
      });
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/officials",
    summary: "Find umpires and scorers (organizers assign them to matches)",
    tags: ["Officials"],
    auth: "optional",
    query: OfficialListQuery,
    handler: async ({ query }) => {
      const w = new Where();
      w.add("o.accepting_assignments and u.status = 'active'");
      w.addIf(query.role, "? = any(o.roles::text[])", query.role);
      w.addIf(query.country, "u.country ilike ?", query.country);
      w.addIf(query.city, "u.city ilike ?", query.city);
      w.addIf(query.maxRateMinor !== undefined, "coalesce(o.rate_per_match_minor, 0) <= ?", query.maxRateMinor);
      return paginate(ctx.pool, query, `select o.*, u.full_name, u.avatar_url, u.city, u.country, u.is_demo, (select count(*) from public.match_officials mo where mo.user_id = o.user_id)::int as assignments from public.official_profiles o join public.users u on u.id = o.user_id ${w.sql} order by o.is_verified desc, o.rating_avg desc nulls last, o.matches_officiated desc`, `select count(*) from public.official_profiles o join public.users u on u.id = o.user_id ${w.sql}`, w.params);
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/officials/me/assignments",
    summary: "Matches I am assigned to as umpire/scorer",
    tags: ["Officials"],
    handler: async ({ user }) => many(ctx.pool, "select mo.role, mo.accepted, m.id as match_id, m.title, m.scheduled_at, m.status, m.ground_name, m.city, ta.name as team_a_name, tb.name as team_b_name from public.match_officials mo join public.matches m on m.id = mo.match_id join public.teams ta on ta.id = m.team_a_id join public.teams tb on tb.id = m.team_b_id where mo.user_id = $1 order by m.scheduled_at desc limit 200", [user!.id]),
  });

  route(r, ctx, {
    method: "post",
    path: "/officials/:id/ratings",
    summary: "Rate an official after a completed match (captains/organizers of that match)",
    tags: ["Officials"],
    params: IdParams,
    body: OfficialRatingInput,
    status: 200,
    handler: async ({ params, user, body }) => {
      const assigned = await one(ctx.pool, "select 1 from public.match_officials where match_id = $1 and user_id = $2", [body.matchId, params.id]);
      if (!assigned) throw conflict("That official was not assigned to this match");
      const participant = await one(ctx.pool, "select 1 from public.matches m where m.id = $1 and m.status = 'completed' and (m.created_by = $2 or public.is_team_manager(m.team_a_id, $2) or public.is_team_manager(m.team_b_id, $2))", [body.matchId, user!.id]);
      if (!participant && !isAdmin(user)) throw forbidden("Only captains/managers of a completed match can rate its officials");
      await ctx.pool.query("insert into public.official_ratings (match_id, official_id, rater_id, rating, comment) values ($1, $2, $3, $4, $5) on conflict (match_id, official_id, rater_id) do update set rating = excluded.rating, comment = excluded.comment", [body.matchId, params.id, user!.id, body.rating, body.comment ?? null]);
      await ctx.pool.query("update public.official_profiles o set rating_avg = s.a, rating_count = s.c, matches_officiated = (select count(distinct match_id) from public.match_officials where user_id = $1) from (select avg(rating)::numeric(3,2) as a, count(*) as c from public.official_ratings where official_id = $1) s where o.user_id = $1", [params.id]);
      return { rated: true };
    },
  });

  /* ───────── recruitment ───────── */
  route(r, ctx, {
    method: "get",
    path: "/recruitment",
    summary: "Teams recruiting players (trials, roles needed)",
    tags: ["Recruitment"],
    auth: "optional",
    query: RecruitmentQuery,
    handler: async ({ query, user }) => {
      const w = new Where();
      if (query.mine && user) w.add("p.author_id = ? or public.is_team_manager(p.team_id, ?)", user.id, user.id);
      else w.add("p.status = 'open'");
      w.addIf(query.country, "p.country ilike ?", query.country);
      w.addIf(query.city, "p.city ilike ?", query.city);
      w.addIf(query.role, "? = any(p.roles_needed::text[])", query.role);
      w.addIf(query.skillLevel, "p.skill_level = ?::skill_level", query.skillLevel);
      return paginate(ctx.pool, query, `select p.*, t.name as team_name, t.logo_url as team_logo, t.skill_level as team_skill_level, (select count(*) from public.recruitment_applications a where a.post_id = p.id)::int as applications from public.recruitment_posts p join public.teams t on t.id = p.team_id ${w.sql} order by p.created_at desc`, `select count(*) from public.recruitment_posts p ${w.sql}`, w.params);
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/recruitment",
    summary: "Publish a recruitment post for a team you manage",
    tags: ["Recruitment"],
    body: RecruitmentPostInput,
    handler: async ({ user, body }) => {
      await requireTeamManager(ctx.pool, body.teamId, user!);
      await ctx.pool.query("update public.teams set is_recruiting = true, recruiting_roles = $2 where id = $1", [body.teamId, body.rolesNeeded]);
      return insert(ctx.pool, "public.recruitment_posts", { authorId: user!.id, ...body });
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/recruitment/:id",
    summary: "Recruitment post (team managers also see applications)",
    tags: ["Recruitment"],
    auth: "optional",
    params: IdParams,
    handler: async ({ params, user }) => {
      const p = await one<{ teamId: string; authorId: string }>(ctx.pool, "select p.*, t.name as team_name, t.logo_url as team_logo, t.city as team_city, t.preferred_format from public.recruitment_posts p join public.teams t on t.id = p.team_id where p.id = $1", [params.id]);
      if (!p) throw notFound("Recruitment post");
      const manager = Boolean(user && (isAdmin(user) || user.id === p.authorId || (await one(ctx.pool, "select public.is_team_manager($1, $2) as ok", [p.teamId, user.id]))?.ok));
      const applications = manager
        ? await many(ctx.pool, "select a.*, u.full_name, u.avatar_url, pp.primary_role, pp.skill_level, (select sum(runs) from public.player_career_stats cs where cs.player_id = u.id)::int as career_runs, (select sum(wickets) from public.player_career_stats cs where cs.player_id = u.id)::int as career_wickets from public.recruitment_applications a join public.users u on u.id = a.applicant_id left join public.player_profiles pp on pp.user_id = u.id where a.post_id = $1 order by a.created_at", [params.id])
        : user
          ? await many(ctx.pool, "select * from public.recruitment_applications where post_id = $1 and applicant_id = $2", [params.id, user.id])
          : [];
      return { ...p, applications, canManage: manager };
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/recruitment/:id/apply",
    summary: "Apply to a recruitment post",
    tags: ["Recruitment"],
    params: IdParams,
    body: z.object({ message: z.string().trim().max(1000).optional() }),
    status: 200,
    handler: async ({ params, user, body }) => {
      const p = await one<{ status: string; teamId: string; title: string; authorId: string }>(ctx.pool, "select * from public.recruitment_posts where id = $1", [params.id]);
      if (!p || p.status !== "open") throw notFound("Open recruitment post");
      const row = await one(ctx.pool, "insert into public.recruitment_applications (post_id, applicant_id, message) values ($1, $2, $3) on conflict (post_id, applicant_id) do update set message = excluded.message returning *", [params.id, user!.id, body.message ?? null]);
      await notify(ctx.pool, { userId: p.authorId, type: "team_join_request", title: `${user!.fullName} applied: ${p.title}`, data: { postId: params.id }, link: `/recruitment/${params.id}` });
      return row;
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/recruitment/:id/applications/:applicantId/decision",
    summary: "Accept (invites the player to the team) or decline an application",
    tags: ["Recruitment"],
    params: z.object({ id: Uuid, applicantId: Uuid }),
    body: ApplicationDecisionInput,
    status: 200,
    handler: async ({ params, user, body }) => {
      const p = await one<{ teamId: string; title: string }>(ctx.pool, "select * from public.recruitment_posts where id = $1", [params.id]);
      if (!p) throw notFound("Recruitment post");
      await requireTeamManager(ctx.pool, p.teamId, user!);
      await ctx.pool.query("update public.recruitment_applications set status = $3 where post_id = $1 and applicant_id = $2", [params.id, params.applicantId, body.status]);
      if (body.status === "accepted") {
        await ctx.pool.query("insert into public.team_invitations (team_id, invited_user_id, invited_by, role, message) values ($1, $2, $3, 'player', $4)", [p.teamId, params.applicantId, user!.id, `Accepted application: ${p.title}`]);
        await notify(ctx.pool, { userId: params.applicantId, type: "team_invitation", title: `Your application "${p.title}" was accepted — a team invitation is waiting`, link: "/teams/invitations" });
      } else {
        await notify(ctx.pool, { userId: params.applicantId, type: "system", title: `Application "${p.title}" was declined`, link: `/recruitment/${params.id}` });
      }
      return { status: body.status };
    },
  });

  route(r, ctx, {
    method: "patch",
    path: "/recruitment/:id",
    summary: "Close or reopen a recruitment post",
    tags: ["Recruitment"],
    params: IdParams,
    body: z.object({ status: z.enum(["open", "closed"]) }),
    handler: async ({ params, user, body }) => {
      const p = await one<{ teamId: string }>(ctx.pool, "select * from public.recruitment_posts where id = $1", [params.id]);
      if (!p) throw notFound("Recruitment post");
      await requireTeamManager(ctx.pool, p.teamId, user!);
      return updateById(ctx.pool, "public.recruitment_posts", params.id, { status: body.status });
    },
  });

  return r;
}
