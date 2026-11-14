import { Router } from "express";
import { z } from "zod";
import { AdminSetRolesInput, AdminUserQuery, AdminUserStatusInput, AuditLogQuery, DisputeInput, IdParams, ResolveDisputeInput, ResolveReportInput, VerificationDecisionInput, VerificationRequestInput } from "@smart-cricket/types";
import type { AppContext } from "../../context";
import { withTransaction } from "../../db/pool";
import { insert, many, one, updateById, Where } from "../../db/sql";
import { audit } from "../../lib/audit";
import { conflict, forbidden, notFound } from "../../lib/errors";
import { notify } from "../../lib/notify";
import { paginate } from "../../lib/pagination";
import { route } from "../../lib/route";
import { isMatchParticipant } from "../shared/access";

const VERIFIABLE: Record<string, { table: string; idColumn: string } | null> = {
  player_identity: { table: "public.player_profiles", idColumn: "user_id" },
  team: { table: "public.teams", idColumn: "id" },
  tournament: { table: "public.tournaments", idColumn: "id" },
  venue: { table: "public.venues", idColumn: "id" },
  analyst: { table: "public.analyst_profiles", idColumn: "user_id" },
  sponsor: { table: "public.sponsor_profiles", idColumn: "user_id" },
  club: { table: "public.clubs", idColumn: "id" },
  academy: { table: "public.academies", idColumn: "id" },
  official: { table: "public.official_profiles", idColumn: "user_id" },
};

export function adminRouter(ctx: AppContext): Router {
  const r = Router();

  /* ───────── requests anyone can make (verification, disputes) ───────── */
  route(r, ctx, {
    method: "post",
    path: "/verification-requests",
    summary: "Request verification of my identity, team, tournament, venue, analyst/sponsor profile, club, academy or official profile",
    tags: ["Verification"],
    body: VerificationRequestInput,
    handler: async ({ user, body, req }) => {
      const entityId = body.type === "player_identity" || ["analyst", "sponsor", "official"].includes(body.type) ? user!.id : body.entityId;
      if (!entityId) throw conflict("entityId is required for this verification type");
      const open = await one(ctx.pool, "select 1 from public.verification_requests where requester_id = $1 and type = $2 and coalesce(entity_id::text, '') = $3 and status = 'pending'", [user!.id, body.type, entityId]);
      if (open) throw conflict("A verification request of this type is already pending");
      const row = await insert(ctx.pool, "public.verification_requests", { requesterId: user!.id, type: body.type, entityId, note: body.note ?? null, documentPaths: body.documentPaths });
      await audit(ctx.pool, { actorId: user!.id, action: "verification.request", entityType: body.type, entityId, after: row, req });
      return row;
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/verification-requests/mine",
    summary: "My verification requests",
    tags: ["Verification"],
    handler: async ({ user }) => many(ctx.pool, "select * from public.verification_requests where requester_id = $1 order by created_at desc", [user!.id]),
  });

  route(r, ctx, {
    method: "post",
    path: "/disputes",
    summary: "Raise a dispute about a match (scoring error, result, conduct, eligibility)",
    tags: ["Disputes"],
    body: DisputeInput,
    handler: async ({ user, body, req }) => {
      if (!(await isMatchParticipant(ctx.pool, body.matchId, user!.id))) throw forbidden("Only match participants can raise a dispute");
      const row = await insert(ctx.pool, "public.match_disputes", { matchId: body.matchId, raisedBy: user!.id, category: body.category, description: body.description });
      await audit(ctx.pool, { actorId: user!.id, action: "dispute.create", entityType: "match", entityId: body.matchId, after: row, req });
      const admins = await many<{ userId: string }>(ctx.pool, "select user_id from public.user_roles where role = 'administrator'");
      await notify(ctx.pool, admins.map((a) => ({ userId: a.userId, type: "system" as const, title: `New ${body.category.replace(/_/g, " ")} dispute raised`, link: "/admin/disputes" })));
      return row;
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/disputes/mine",
    summary: "Disputes I raised",
    tags: ["Disputes"],
    handler: async ({ user }) => many(ctx.pool, "select d.*, m.title as match_title from public.match_disputes d join public.matches m on m.id = d.match_id where d.raised_by = $1 order by d.created_at desc", [user!.id]),
  });

  /* ───────── administrator console ───────── */
  route(r, ctx, {
    method: "get",
    path: "/admin/overview",
    summary: "Platform health and moderation queues",
    tags: ["Admin"],
    roles: ["administrator"],
    handler: async () => {
      const counts = await one(
        ctx.pool,
        `select (select count(*) from public.users)::int as users,
                (select count(*) from public.users where created_at > now() - interval '7 days')::int as new_users_7d,
                (select count(*) from public.users where last_seen_at > now() - interval '1 day')::int as active_users_24h,
                (select count(*) from public.teams)::int as teams,
                (select count(*) from public.matches)::int as matches,
                (select count(*) from public.matches where status in ('live','innings_break','interrupted'))::int as live_matches,
                (select count(*) from public.match_events where recorded_at > now() - interval '1 day')::int as events_24h,
                (select count(*) from public.tournaments where status in ('registration_open','in_progress'))::int as active_tournaments,
                (select count(*) from public.verification_requests where status = 'pending')::int as pending_verifications,
                (select count(*) from public.reports where status in ('open','reviewing'))::int as open_reports,
                (select count(*) from public.match_disputes where status in ('open','under_review'))::int as open_disputes,
                (select count(*) from public.payments where status = 'refund_requested')::int as pending_refunds,
                (select json_agg(json_build_object('key', key, 'value', value, 'description', description)) from public.platform_settings) as settings`,
      );
      return {
        ...counts,
        /** Truthful status of every external integration so administrators can see what is and is not configured. */
        integrations: {
          authProvider: ctx.env.AUTH_PROVIDER,
          dlsEngine: ctx.dls ? { name: ctx.dls.name, edition: ctx.dls.edition, validated: ctx.dls.validated } : null,
          ai: { enabled: ctx.ai.enabled, model: ctx.ai.model },
          storage: { enabled: ctx.storage.enabled },
          realtime: { postgresListen: ctx.realtime.listening },
          payments: { provider: ctx.env.PAYMENTS_PROVIDER, mode: "test" },
        },
      };
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/admin/users",
    summary: "Search users with roles and status",
    tags: ["Admin"],
    roles: ["administrator"],
    query: AdminUserQuery,
    handler: async ({ query }) => {
      const w = new Where();
      w.addIf(query.q, "u.full_name ilike '%' || ? || '%' or u.email::text ilike '%' || ? || '%'", query.q, query.q);
      w.addIf(query.role, "exists (select 1 from public.user_roles r where r.user_id = u.id and r.role = ?::user_role)", query.role);
      w.addIf(query.status, "u.status = ?::user_status", query.status);
      return paginate(ctx.pool, query, `select u.id, u.email, u.full_name, u.avatar_url, u.country, u.city, u.status, u.email_verified, u.is_demo, u.created_at, u.last_seen_at, array(select role::text from public.user_roles r where r.user_id = u.id order by role)::text[] as roles from public.users u ${w.sql} order by u.created_at desc`, `select count(*) from public.users u ${w.sql}`, w.params);
    },
  });

  route(r, ctx, {
    method: "put",
    path: "/admin/users/:id/roles",
    summary: "Replace a user's roles (audited)",
    tags: ["Admin"],
    roles: ["administrator"],
    params: IdParams,
    body: AdminSetRolesInput,
    status: 200,
    handler: async ({ user, params, body, req }) => {
      const before = await many<{ role: string }>(ctx.pool, "select role from public.user_roles where user_id = $1", [params.id]);
      await withTransaction(ctx.pool, async (tx) => {
        await tx.query("delete from public.user_roles where user_id = $1", [params.id]);
        for (const role of body.roles) await tx.query("insert into public.user_roles (user_id, role, granted_by) values ($1, $2, $3)", [params.id, role, user!.id]);
        await audit(tx, { actorId: user!.id, action: "admin.user.roles", entityType: "user", entityId: params.id, before: before.map((b) => b.role), after: { roles: body.roles, reason: body.reason }, req });
      });
      return { roles: body.roles };
    },
  });

  route(r, ctx, {
    method: "put",
    path: "/admin/users/:id/status",
    summary: "Activate, suspend or deactivate a user (audited)",
    tags: ["Admin"],
    roles: ["administrator"],
    params: IdParams,
    body: AdminUserStatusInput,
    status: 200,
    handler: async ({ user, params, body, req }) => {
      if (params.id === user!.id) throw conflict("You cannot change your own status");
      const before = await one(ctx.pool, "select status from public.users where id = $1", [params.id]);
      if (!before) throw notFound("User");
      const after = await updateById(ctx.pool, "public.users", params.id, { status: body.status });
      await audit(ctx.pool, { actorId: user!.id, action: `admin.user.${body.status}`, entityType: "user", entityId: params.id, before, after: { status: body.status, reason: body.reason }, req });
      return after;
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/admin/verification-requests",
    summary: "Verification queue",
    tags: ["Admin"],
    roles: ["administrator"],
    query: z.object({ status: z.enum(["pending", "approved", "rejected"]).default("pending") }),
    handler: async ({ query }) => many(ctx.pool, "select v.*, u.full_name as requester_name, u.email as requester_email from public.verification_requests v join public.users u on u.id = v.requester_id where v.status = $1 order by v.created_at", [query.status]),
  });

  route(r, ctx, {
    method: "post",
    path: "/admin/verification-requests/:id/decide",
    summary: "Approve or reject a verification request; approval sets the entity's is_verified flag",
    tags: ["Admin"],
    roles: ["administrator"],
    params: IdParams,
    body: VerificationDecisionInput,
    status: 200,
    handler: async ({ user, params, body, req }) => {
      const v = await one<{ id: string; requesterId: string; type: string; entityId: string | null; status: string }>(ctx.pool, "select * from public.verification_requests where id = $1", [params.id]);
      if (!v) throw notFound("Verification request");
      if (v.status !== "pending") throw conflict(`Request already ${v.status}`);
      await withTransaction(ctx.pool, async (tx) => {
        await tx.query("update public.verification_requests set status = $2, decided_by = $3, decision_note = $4, decided_at = now() where id = $1", [params.id, body.decision, user!.id, body.note ?? null]);
        const target = VERIFIABLE[v.type];
        if (body.decision === "approved" && target && v.entityId) await tx.query(`update ${target.table} set is_verified = true where ${target.idColumn} = $1`, [v.entityId]);
        await notify(tx, { userId: v.requesterId, type: "system", title: `Verification ${body.decision}: ${v.type.replace(/_/g, " ")}`, body: body.note ?? "", link: "/settings/verification" });
        await audit(tx, { actorId: user!.id, action: `admin.verification.${body.decision}`, entityType: v.type, entityId: v.entityId, after: { note: body.note }, req });
      });
      return { status: body.decision };
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/admin/reports",
    summary: "Content/user reports queue",
    tags: ["Admin"],
    roles: ["administrator"],
    query: z.object({ status: z.enum(["open", "reviewing", "resolved", "dismissed"]).default("open") }),
    handler: async ({ query }) => many(ctx.pool, "select r.*, u.full_name as reporter_name from public.reports r join public.users u on u.id = r.reporter_id where r.status = $1 order by r.created_at", [query.status]),
  });

  route(r, ctx, {
    method: "post",
    path: "/admin/reports/:id/resolve",
    summary: "Progress or resolve a report",
    tags: ["Admin"],
    roles: ["administrator"],
    params: IdParams,
    body: ResolveReportInput,
    status: 200,
    handler: async ({ user, params, body, req }) => {
      const before = await one(ctx.pool, "select * from public.reports where id = $1", [params.id]);
      if (!before) throw notFound("Report");
      const after = await updateById(ctx.pool, "public.reports", params.id, { status: body.status, resolution: body.resolution ?? null, resolvedBy: body.status === "reviewing" ? null : user!.id, resolvedAt: body.status === "reviewing" ? null : new Date().toISOString() });
      await audit(ctx.pool, { actorId: user!.id, action: `admin.report.${body.status}`, entityType: "report", entityId: params.id, before, after, req });
      return after;
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/admin/disputes",
    summary: "Match disputes queue",
    tags: ["Admin"],
    roles: ["administrator"],
    query: z.object({ status: z.enum(["open", "under_review", "resolved", "rejected"]).default("open") }),
    handler: async ({ query }) => many(ctx.pool, "select d.*, u.full_name as raised_by_name, m.title as match_title, m.result_summary, m.status as match_status from public.match_disputes d join public.users u on u.id = d.raised_by join public.matches m on m.id = d.match_id where d.status = $1 order by d.created_at", [query.status]),
  });

  route(r, ctx, {
    method: "post",
    path: "/admin/disputes/:id/resolve",
    summary: "Resolve a dispute (scoring corrections themselves are made through the match event log)",
    tags: ["Admin"],
    roles: ["administrator"],
    params: IdParams,
    body: ResolveDisputeInput,
    status: 200,
    handler: async ({ user, params, body, req }) => {
      const before = await one<{ raisedBy: string; matchId: string }>(ctx.pool, "select * from public.match_disputes where id = $1", [params.id]);
      if (!before) throw notFound("Dispute");
      const after = await updateById(ctx.pool, "public.match_disputes", params.id, { status: body.status, resolution: body.resolution ?? null, resolvedBy: body.status === "under_review" ? null : user!.id, resolvedAt: body.status === "under_review" ? null : new Date().toISOString() });
      await notify(ctx.pool, { userId: before.raisedBy, type: "system", title: `Your dispute is ${body.status.replace(/_/g, " ")}`, body: body.resolution ?? "", link: `/matches/${before.matchId}` });
      await audit(ctx.pool, { actorId: user!.id, action: `admin.dispute.${body.status}`, entityType: "match", entityId: before.matchId, before, after, req });
      return after;
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/admin/audit-logs",
    summary: "Audit trail (append-only)",
    tags: ["Admin"],
    roles: ["administrator"],
    query: AuditLogQuery,
    handler: async ({ query }) => {
      const w = new Where();
      w.addIf(query.actorId, "a.actor_id = ?", query.actorId);
      w.addIf(query.entityType, "a.entity_type = ?", query.entityType);
      w.addIf(query.entityId, "a.entity_id = ?", query.entityId);
      w.addIf(query.action, "a.action ilike ? || '%'", query.action);
      w.addIf(query.from, "a.created_at >= ?", query.from);
      w.addIf(query.to, "a.created_at <= ?", query.to);
      return paginate(ctx.pool, query, `select a.*, u.full_name as actor_name from public.audit_logs a left join public.users u on u.id = a.actor_id ${w.sql} order by a.created_at desc`, `select count(*) from public.audit_logs a ${w.sql}`, w.params);
    },
  });

  route(r, ctx, {
    method: "put",
    path: "/admin/settings/:key",
    summary: "Update a platform setting (feature flags, modes)",
    tags: ["Admin"],
    roles: ["administrator"],
    params: z.object({ key: z.string().min(1).max(80) }),
    body: z.object({ value: z.unknown(), description: z.string().max(300).optional() }),
    status: 200,
    handler: async ({ user, params, body, req }) => {
      const before = await one(ctx.pool, "select * from public.platform_settings where key = $1", [params.key]);
      const after = await one(ctx.pool, "insert into public.platform_settings (key, value, description, updated_by) values ($1, $2, $3, $4) on conflict (key) do update set value = excluded.value, description = coalesce(excluded.description, public.platform_settings.description), updated_by = excluded.updated_by, updated_at = now() returning *", [params.key, JSON.stringify(body.value ?? null), body.description ?? null, user!.id]);
      await audit(ctx.pool, { actorId: user!.id, action: "admin.setting.update", entityType: "platform_setting", entityId: params.key, before, after, req });
      return after;
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/admin/matches/:id/verification",
    summary: "Set the verification level of a match's statistics (never automatic for user-entered data)",
    tags: ["Admin"],
    roles: ["administrator"],
    params: IdParams,
    body: z.object({ verification: z.enum(["self_reported", "scorer_verified", "organizer_verified", "officially_certified"]), note: z.string().max(500).optional() }),
    status: 200,
    handler: async ({ user, params, body, req }) => {
      const before = await one(ctx.pool, "select verification from public.matches where id = $1", [params.id]);
      if (!before) throw notFound("Match");
      await withTransaction(ctx.pool, async (tx) => {
        await tx.query("update public.matches set verification = $2, verified_by = $3, verified_at = now() where id = $1", [params.id, body.verification, user!.id]);
        await tx.query("update public.player_match_performances set verification = $2 where match_id = $1", [params.id, body.verification]);
        await tx.query("update public.player_achievements set verification = $2 where match_id = $1", [params.id, body.verification]);
        await audit(tx, { actorId: user!.id, action: "admin.match.verification", entityType: "match", entityId: params.id, before, after: { verification: body.verification, note: body.note }, req });
      });
      return { verification: body.verification };
    },
  });

  return r;
}
