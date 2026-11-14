import { Router } from "express";
import { z } from "zod";
import { AnalysisReportInput, AnalysisRequestInput, AnalysisStatusInput, AnalystListQuery, AnalystProfileInput, IdParams, MessageInput, ReviewInput, TimestampedCommentInput } from "@smart-cricket/types";
import { isAdmin } from "../../auth/users";
import type { AppContext } from "../../context";
import { withTransaction } from "../../db/pool";
import { insert, many, one, updateById, Where } from "../../db/sql";
import { audit } from "../../lib/audit";
import { conflict, forbidden, notFound } from "../../lib/errors";
import { notify } from "../../lib/notify";
import { paginate } from "../../lib/pagination";
import { route } from "../../lib/route";

interface RequestRow {
  id: string;
  requesterId: string;
  analystUserId: string;
  status: string;
  title: string;
  videoPaths: string[];
}

const TRANSITIONS: Record<string, string[]> = {
  submitted: ["accepted", "declined", "cancelled"],
  accepted: ["in_review", "cancelled"],
  in_review: ["report_delivered", "cancelled"],
  report_delivered: ["completed"],
  completed: [],
  declined: [],
  cancelled: [],
};

/**
 * SMART ANALYSIS — a marketplace for HUMAN analysts (PDF Module 13). Reports are written by analysts;
 * any AI-assisted draft is disclosed on the report and never presented as automated coaching.
 */
export function analysisRouter(ctx: AppContext): Router {
  const r = Router();

  async function loadRequest(id: string, user: { id: string; roles: string[] }): Promise<RequestRow> {
    const row = await one<RequestRow>(ctx.pool, "select * from public.analysis_requests where id = $1", [id]);
    if (!row) throw notFound("Analysis request");
    if (row.requesterId !== user.id && row.analystUserId !== user.id && !isAdmin(user as never)) throw forbidden();
    return row;
  }

  route(r, ctx, {
    method: "put",
    path: "/analysts/me/profile",
    summary: "Create or update my analyst profile",
    tags: ["Analysis"],
    roles: ["analyst"],
    status: 200,
    body: AnalystProfileInput,
    handler: async ({ user, body, req }) => {
      const { basePrice, ...rest } = body;
      const row = await insert(
        ctx.pool,
        "public.analyst_profiles",
        { userId: user!.id, ...rest, basePriceMinor: basePrice.amountMinor, currency: basePrice.currency },
        { onConflict: "on conflict (user_id) do update set headline = excluded.headline, bio = excluded.bio, specializations = excluded.specializations, experience_years = excluded.experience_years, qualifications = excluded.qualifications, languages = excluded.languages, base_price_minor = excluded.base_price_minor, currency = excluded.currency, turnaround_hours = excluded.turnaround_hours, accepting_requests = excluded.accepting_requests, sample_report_url = excluded.sample_report_url" },
      );
      await audit(ctx.pool, { actorId: user!.id, action: "analyst.profile.upsert", entityType: "analyst_profile", entityId: user!.id, after: row, req });
      return row;
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/analysts",
    summary: "Browse analysts by specialization, price, language and rating",
    tags: ["Analysis"],
    auth: "none",
    query: AnalystListQuery,
    handler: async ({ query }) => {
      const w = new Where();
      w.add("a.accepting_requests and u.status = 'active'");
      w.addIf(query.q, "u.full_name ilike '%' || ? || '%' or a.headline ilike '%' || ? || '%'", query.q, query.q);
      w.addIf(query.specialization, "? = any(a.specializations::text[])", query.specialization);
      w.addIf(query.maxPriceMinor !== undefined, "a.base_price_minor <= ?", query.maxPriceMinor);
      w.addIf(query.language, "? = any(a.languages)", query.language);
      w.addIf(query.country, "u.country ilike ?", query.country);
      const order = { rating: "a.rating_avg desc nulls last, a.completed_requests desc", price: "a.base_price_minor asc", turnaround: "a.turnaround_hours asc", recent: "a.created_at desc" }[query.sort];
      return paginate(
        ctx.pool,
        query,
        `select a.*, u.full_name, u.avatar_url, u.city, u.country, u.is_demo from public.analyst_profiles a join public.users u on u.id = a.user_id ${w.sql} order by a.is_verified desc, ${order}`,
        `select count(*) from public.analyst_profiles a join public.users u on u.id = a.user_id ${w.sql}`,
        w.params,
      );
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/analysts/:id",
    summary: "Analyst profile with public ratings",
    tags: ["Analysis"],
    auth: "none",
    params: IdParams,
    handler: async ({ params }) => {
      const profile = await one(ctx.pool, "select a.*, u.full_name, u.avatar_url, u.city, u.country, u.is_demo from public.analyst_profiles a join public.users u on u.id = a.user_id where a.user_id = $1", [params.id]);
      if (!profile) throw notFound("Analyst");
      const feedback = await many(ctx.pool, "select requester_rating as rating, requester_feedback as comment, category, updated_at from public.analysis_requests where analyst_user_id = $1 and requester_rating is not null order by updated_at desc limit 20", [params.id]);
      return { ...profile, feedback };
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/analysis/requests",
    summary: "Submit a video analysis request to an analyst",
    tags: ["Analysis"],
    body: AnalysisRequestInput,
    handler: async ({ user, body, req }) => {
      const analyst = await one<{ acceptingRequests: boolean; basePriceMinor: number; currency: string }>(ctx.pool, "select * from public.analyst_profiles where user_id = $1", [body.analystUserId]);
      if (!analyst) throw notFound("Analyst");
      if (!analyst.acceptingRequests) throw conflict("This analyst is not accepting requests right now");
      const row = await withTransaction(ctx.pool, async (tx) => {
        const created = await insert<RequestRow>(tx, "public.analysis_requests", { requesterId: user!.id, analystUserId: body.analystUserId, category: body.category, title: body.title, description: body.description ?? "", matchId: body.matchId ?? null, focusAreas: body.focusAreas, videoPaths: body.videoPaths, priceMinor: analyst.basePriceMinor, currency: analyst.currency });
        await tx.query("insert into public.analysis_status_history (request_id, status, changed_by) values ($1, 'submitted', $2)", [created.id, user!.id]);
        await notify(tx, { userId: body.analystUserId, type: "analysis_update", title: `New analysis request: ${body.title}`, body: `${user!.fullName} requested a ${body.category.replace(/_/g, " ")} review`, data: { requestId: created.id }, link: `/analysis/requests/${created.id}` });
        await audit(tx, { actorId: user!.id, action: "analysis.request.create", entityType: "analysis_request", entityId: created.id, after: created, req });
        return created;
      });
      return row;
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/analysis/requests",
    summary: "My analysis requests (as requester and/or analyst)",
    tags: ["Analysis"],
    query: z.object({ role: z.enum(["requester", "analyst", "all"]).default("all"), status: z.string().optional() }),
    handler: async ({ user, query }) => {
      const w = new Where();
      if (query.role === "requester") w.add("r.requester_id = ?", user!.id);
      else if (query.role === "analyst") w.add("r.analyst_user_id = ?", user!.id);
      else w.add("r.requester_id = ? or r.analyst_user_id = ?", user!.id, user!.id);
      w.addIf(query.status, "r.status = ?::analysis_request_status", query.status);
      return many(ctx.pool, `select r.*, ru.full_name as requester_name, au.full_name as analyst_name, (select count(*) from public.analysis_comments c where c.request_id = r.id)::int as comment_count, exists(select 1 from public.analysis_reports rep where rep.request_id = r.id) as has_report from public.analysis_requests r join public.users ru on ru.id = r.requester_id join public.users au on au.id = r.analyst_user_id ${w.sql} order by r.updated_at desc limit 200`, w.params);
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/analysis/requests/:id",
    summary: "Request detail with status history, timestamped comments, report and messages",
    tags: ["Analysis"],
    params: IdParams,
    handler: async ({ params, user }) => {
      const row = await loadRequest(params.id, user!);
      const [history, comments, report, messages, people] = await Promise.all([
        many(ctx.pool, "select h.*, u.full_name as changed_by_name from public.analysis_status_history h left join public.users u on u.id = h.changed_by where h.request_id = $1 order by h.created_at", [params.id]),
        many(ctx.pool, "select c.*, u.full_name as author_name from public.analysis_comments c join public.users u on u.id = c.author_id where c.request_id = $1 order by c.video_index, c.timestamp_seconds", [params.id]),
        one(ctx.pool, "select * from public.analysis_reports where request_id = $1", [params.id]),
        many(ctx.pool, "select m.*, u.full_name as sender_name from public.analysis_messages m join public.users u on u.id = m.sender_id where m.request_id = $1 order by m.created_at", [params.id]),
        many(ctx.pool, "select id, full_name, avatar_url from public.users where id in ($1, $2)", [row.requesterId, row.analystUserId]),
      ]);
      const videos = await Promise.all(row.videoPaths.map(async (p) => ({ path: p, url: ctx.storage.enabled ? await ctx.storage.createSignedDownloadUrl("analysis-videos", p).catch(() => null) : null })));
      return { ...row, history, comments, report, messages, people, videos, storageEnabled: ctx.storage.enabled, allowedTransitions: TRANSITIONS[row.status] ?? [] };
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/analysis/requests/:id/status",
    summary: "Move a request through its workflow (accept, decline, in review, complete, cancel)",
    tags: ["Analysis"],
    params: IdParams,
    body: AnalysisStatusInput,
    status: 200,
    handler: async ({ params, user, body, req }) => {
      const row = await loadRequest(params.id, user!);
      const byAnalyst = row.analystUserId === user!.id;
      const byRequester = row.requesterId === user!.id;
      if (["accepted", "declined", "in_review"].includes(body.status) && !byAnalyst && !isAdmin(user)) throw forbidden("Only the analyst can do that");
      if (body.status === "completed" && !byRequester && !isAdmin(user)) throw forbidden("Only the requester can mark a delivered report as completed");
      if (!(TRANSITIONS[row.status] ?? []).includes(body.status)) throw conflict(`Cannot move from ${row.status} to ${body.status}`);
      const after = await withTransaction(ctx.pool, async (tx) => {
        const updated = await updateById(tx, "public.analysis_requests", params.id, { status: body.status });
        await tx.query("insert into public.analysis_status_history (request_id, status, changed_by, note) values ($1, $2, $3, $4)", [params.id, body.status, user!.id, body.note ?? null]);
        if (body.status === "completed") await tx.query("update public.analyst_profiles set completed_requests = completed_requests + 1 where user_id = $1", [row.analystUserId]);
        await notify(tx, { userId: byAnalyst ? row.requesterId : row.analystUserId, type: "analysis_update", title: `Analysis "${row.title}" is now ${body.status.replace(/_/g, " ")}`, body: body.note ?? "", data: { requestId: params.id }, link: `/analysis/requests/${params.id}` });
        await audit(tx, { actorId: user!.id, action: `analysis.request.${body.status}`, entityType: "analysis_request", entityId: params.id, before: row, after: updated, req });
        return updated;
      });
      return after;
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/analysis/requests/:id/comments",
    summary: "Add a timestamped video comment (analyst)",
    tags: ["Analysis"],
    params: IdParams,
    body: TimestampedCommentInput,
    handler: async ({ params, user, body }) => {
      const row = await loadRequest(params.id, user!);
      if (row.analystUserId !== user!.id && !isAdmin(user)) throw forbidden("Only the analyst can annotate the video");
      if (body.videoIndex >= row.videoPaths.length) throw conflict("videoIndex is out of range");
      return insert(ctx.pool, "public.analysis_comments", { requestId: params.id, authorId: user!.id, ...body });
    },
  });

  route(r, ctx, {
    method: "put",
    path: "/analysis/requests/:id/report",
    summary: "Deliver (or revise) the written report; moves the request to report_delivered",
    tags: ["Analysis"],
    params: IdParams,
    body: AnalysisReportInput.extend({ aiAssistedDraft: z.boolean().default(false) }),
    status: 200,
    handler: async ({ params, user, body, req }) => {
      const row = await loadRequest(params.id, user!);
      if (row.analystUserId !== user!.id && !isAdmin(user)) throw forbidden("Only the analyst can deliver the report");
      if (!["accepted", "in_review", "report_delivered"].includes(row.status)) throw conflict(`Cannot deliver a report while the request is ${row.status}`);
      return withTransaction(ctx.pool, async (tx) => {
        const report = await insert(tx, "public.analysis_reports", { requestId: params.id, authorId: user!.id, summary: body.summary, strengths: body.strengths, improvements: body.improvements, drills: body.drills, reportFilePath: body.reportFilePath ?? null, shareWithSponsors: body.shareWithSponsors, aiAssistedDraft: body.aiAssistedDraft }, { onConflict: "on conflict (request_id) do update set summary = excluded.summary, strengths = excluded.strengths, improvements = excluded.improvements, drills = excluded.drills, report_file_path = excluded.report_file_path, share_with_sponsors = excluded.share_with_sponsors, ai_assisted_draft = excluded.ai_assisted_draft, delivered_at = now()" });
        if (row.status !== "report_delivered") {
          await tx.query("update public.analysis_requests set status = 'report_delivered' where id = $1", [params.id]);
          await tx.query("insert into public.analysis_status_history (request_id, status, changed_by) values ($1, 'report_delivered', $2)", [params.id, user!.id]);
        }
        await notify(tx, { userId: row.requesterId, type: "analysis_update", title: `Your analysis report for "${row.title}" is ready`, data: { requestId: params.id }, link: `/analysis/requests/${params.id}` });
        await audit(tx, { actorId: user!.id, action: "analysis.report.deliver", entityType: "analysis_request", entityId: params.id, after: report, req });
        return report;
      });
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/analysis/requests/:id/messages",
    summary: "Message the other party on a request",
    tags: ["Analysis"],
    params: IdParams,
    body: MessageInput,
    handler: async ({ params, user, body }) => {
      const row = await loadRequest(params.id, user!);
      const msg = await insert(ctx.pool, "public.analysis_messages", { requestId: params.id, senderId: user!.id, body: body.body });
      await notify(ctx.pool, { userId: row.requesterId === user!.id ? row.analystUserId : row.requesterId, type: "analysis_update", title: `New message on "${row.title}"`, body: body.body.slice(0, 140), data: { requestId: params.id }, link: `/analysis/requests/${params.id}` });
      return msg;
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/analysis/requests/:id/rate",
    summary: "Rate the analyst after the report is delivered (requester)",
    tags: ["Analysis"],
    params: IdParams,
    body: ReviewInput,
    status: 200,
    handler: async ({ params, user, body }) => {
      const row = await loadRequest(params.id, user!);
      if (row.requesterId !== user!.id) throw forbidden("Only the requester can rate the analyst");
      if (!["report_delivered", "completed"].includes(row.status)) throw conflict("You can rate once the report has been delivered");
      await updateById(ctx.pool, "public.analysis_requests", params.id, { requesterRating: body.rating, requesterFeedback: body.comment ?? null });
      await ctx.pool.query("update public.analyst_profiles a set rating_avg = s.avg_rating, rating_count = s.cnt from (select avg(requester_rating)::numeric(3,2) as avg_rating, count(*) as cnt from public.analysis_requests where analyst_user_id = $1 and requester_rating is not null) s where a.user_id = $1", [row.analystUserId]);
      return { rated: true };
    },
  });

  return r;
}
