import { Router } from "express";
import { z } from "zod";
import { IdParams, PaymentRequestInput } from "@smart-cricket/types";
import { isAdmin } from "../../auth/users";
import type { AppContext } from "../../context";
import { withTransaction } from "../../db/pool";
import { insert, many, one } from "../../db/sql";
import { audit } from "../../lib/audit";
import { conflict, forbidden, notFound, serviceUnavailable } from "../../lib/errors";
import { notify } from "../../lib/notify";
import { route } from "../../lib/route";

/**
 * Payments — TEST MODE ONLY until a provider is configured and verified (PDF guardrail). No cash wagering.
 * Every record carries mode='test' and the UI labels it as such. The Stripe branch only verifies webhook
 * signatures when STRIPE_WEBHOOK_SECRET is set; nothing here charges a real card.
 */
export function paymentsRouter(ctx: AppContext): Router {
  const r = Router();
  const mode = () => (ctx.env.PAYMENTS_PROVIDER === "stripe" && ctx.env.STRIPE_SECRET_KEY ? "test" : "test");

  route(r, ctx, {
    method: "get",
    path: "/payments/config",
    summary: "Payment configuration (provider and mode) — the UI shows the test-mode banner from this",
    tags: ["Payments"],
    auth: "none",
    handler: async () => ({ provider: ctx.env.PAYMENTS_PROVIDER, mode: mode(), liveChargesEnabled: false, cashWagering: false, note: "Payments run in test mode. No real money moves until a provider is configured and verified by the platform team." }),
  });

  route(r, ctx, {
    method: "post",
    path: "/payments",
    summary: "Create a payment request (test mode) for a tournament fee, booking, analyst service, etc.",
    tags: ["Payments"],
    body: PaymentRequestInput,
    handler: async ({ user, body, req }) => {
      if (body.category === "sponsorship" && body.payeeUserId === user!.id) throw conflict("A payer cannot be its own payee");
      const row = await withTransaction(ctx.pool, async (tx) => {
        const p = await insert<{ id: string }>(tx, "public.payments", { payerId: user!.id, payeeId: body.payeeUserId ?? null, category: body.category, referenceType: body.referenceType, referenceId: body.referenceId, amountMinor: body.amount.amountMinor, currency: body.amount.currency, description: body.description ?? null, provider: ctx.env.PAYMENTS_PROVIDER, mode: "test", status: "requested" });
        await tx.query("insert into public.payment_events (payment_id, from_status, to_status, actor_id) values ($1, null, 'requested', $2)", [p.id, user!.id]);
        await audit(tx, { actorId: user!.id, action: "payment.request", entityType: "payment", entityId: p.id, after: p, req });
        return p;
      });
      return { ...row, mode: "test", nextStep: ctx.env.PAYMENTS_PROVIDER === "stripe" && ctx.env.STRIPE_SECRET_KEY ? "Create a Stripe test checkout session from the client (not yet enabled)." : "Test mode: use POST /payments/{id}/test-complete to simulate a successful test payment. No real charge occurs." };
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/payments",
    summary: "My payments (as payer or payee)",
    tags: ["Payments"],
    handler: async ({ user }) => many(ctx.pool, "select p.*, u.full_name as payer_name, pe.full_name as payee_name from public.payments p join public.users u on u.id = p.payer_id left join public.users pe on pe.id = p.payee_id where p.payer_id = $1 or p.payee_id = $1 order by p.created_at desc limit 200", [user!.id]),
  });

  route(r, ctx, {
    method: "get",
    path: "/payments/:id",
    summary: "Payment detail with its status history",
    tags: ["Payments"],
    params: IdParams,
    handler: async ({ user, params }) => {
      const p = await one<{ payerId: string; payeeId: string | null }>(ctx.pool, "select * from public.payments where id = $1", [params.id]);
      if (!p) throw notFound("Payment");
      if (p.payerId !== user!.id && p.payeeId !== user!.id && !isAdmin(user)) throw forbidden();
      const events = await many(ctx.pool, "select * from public.payment_events where payment_id = $1 order by created_at", [params.id]);
      return { ...p, events };
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/payments/:id/test-complete",
    summary: "TEST MODE: mark a requested payment as succeeded (simulation — no money moves)",
    tags: ["Payments"],
    params: IdParams,
    status: 200,
    handler: async ({ user, params, req }) => {
      const p = await one<{ id: string; payerId: string; payeeId: string | null; status: string; mode: string; referenceType: string | null; referenceId: string | null; category: string; amountMinor: number; currency: string }>(ctx.pool, "select * from public.payments where id = $1", [params.id]);
      if (!p) throw notFound("Payment");
      if (p.payerId !== user!.id && !isAdmin(user)) throw forbidden();
      if (p.mode !== "test") throw conflict("Only test-mode payments can be simulated");
      if (p.status !== "requested" && p.status !== "pending") throw conflict(`Payment is already ${p.status}`);
      return withTransaction(ctx.pool, async (tx) => {
        await tx.query("update public.payments set status = 'succeeded', provider_reference = $2 where id = $1", [params.id, `test_${Date.now().toString(36)}`]);
        await tx.query("insert into public.payment_events (payment_id, from_status, to_status, actor_id, provider_payload) values ($1, $2, 'succeeded', $3, $4)", [params.id, p.status, user!.id, JSON.stringify({ simulated: true })]);
        if (p.referenceType === "tournament_team" && p.referenceId) await tx.query("update public.tournament_teams set payment_id = $1 where tournament_id = $2 and team_id in (select team_id from public.team_members where user_id = $3)", [params.id, p.referenceId, user!.id]);
        if (p.referenceType === "analysis_request" && p.referenceId) await tx.query("update public.analysis_requests set payment_id = $1 where id = $2", [params.id, p.referenceId]);
        if (p.payeeId) await notify(tx, { userId: p.payeeId, type: "system", title: `Test payment received: ${(p.amountMinor / 100).toFixed(2)} ${p.currency}`, body: "Test mode — no real funds were transferred.", link: "/payments" });
        await audit(tx, { actorId: user!.id, action: "payment.test_complete", entityType: "payment", entityId: params.id, before: p, after: { status: "succeeded" }, req });
        return { id: params.id, status: "succeeded", mode: "test", simulated: true };
      });
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/payments/:id/refund-request",
    summary: "Request a refund (payer); administrators resolve it",
    tags: ["Payments"],
    params: IdParams,
    body: z.object({ reason: z.string().trim().min(3).max(500) }),
    status: 200,
    handler: async ({ user, params, body, req }) => {
      const p = await one<{ payerId: string; status: string }>(ctx.pool, "select * from public.payments where id = $1", [params.id]);
      if (!p) throw notFound("Payment");
      if (p.payerId !== user!.id && !isAdmin(user)) throw forbidden();
      if (p.status !== "succeeded") throw conflict("Only successful payments can be refunded");
      await ctx.pool.query("update public.payments set status = 'refund_requested', refund_reason = $2 where id = $1", [params.id, body.reason]);
      await ctx.pool.query("insert into public.payment_events (payment_id, from_status, to_status, actor_id) values ($1, 'succeeded', 'refund_requested', $2)", [params.id, user!.id]);
      await audit(ctx.pool, { actorId: user!.id, action: "payment.refund_request", entityType: "payment", entityId: params.id, after: { reason: body.reason }, req });
      return { status: "refund_requested" };
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/payments/:id/resolve-refund",
    summary: "Approve (refund) or reject a refund request (administrators)",
    tags: ["Payments", "Admin"],
    roles: ["administrator"],
    params: IdParams,
    body: z.object({ decision: z.enum(["refunded", "rejected"]), note: z.string().max(500).optional() }),
    status: 200,
    handler: async ({ user, params, body, req }) => {
      const p = await one<{ payerId: string; status: string }>(ctx.pool, "select * from public.payments where id = $1", [params.id]);
      if (!p) throw notFound("Payment");
      if (p.status !== "refund_requested") throw conflict("No refund is pending for this payment");
      const to = body.decision === "refunded" ? "refunded" : "succeeded";
      await ctx.pool.query("update public.payments set status = $2 where id = $1", [params.id, to]);
      await ctx.pool.query("insert into public.payment_events (payment_id, from_status, to_status, actor_id, provider_payload) values ($1, 'refund_requested', $2, $3, $4)", [params.id, to, user!.id, JSON.stringify({ note: body.note ?? null, simulated: true })]);
      await notify(ctx.pool, { userId: p.payerId, type: "system", title: body.decision === "refunded" ? "Your refund was approved (test mode)" : "Your refund request was declined", body: body.note ?? "", link: "/payments" });
      await audit(ctx.pool, { actorId: user!.id, action: `payment.refund.${body.decision}`, entityType: "payment", entityId: params.id, after: { note: body.note }, req });
      return { status: to };
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/payments/webhooks/stripe",
    summary: "Stripe webhook endpoint (inactive until STRIPE_WEBHOOK_SECRET is configured)",
    tags: ["Payments"],
    auth: "none",
    status: 200,
    handler: async () => {
      if (!ctx.env.STRIPE_WEBHOOK_SECRET || !ctx.env.STRIPE_SECRET_KEY) throw serviceUnavailable("Stripe is not configured on this deployment. Payments are in test mode.");
      // Signature verification and event handling are implemented when the provider is enabled and verified.
      throw serviceUnavailable("Stripe webhooks are not yet enabled for this deployment.");
    },
  });

  return r;
}
