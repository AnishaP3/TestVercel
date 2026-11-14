import { Router } from "express";
import { z } from "zod";
import { IdParams, ListingInput, ListingQuery, ListingRequestInput } from "@smart-cricket/types";
import { isAdmin } from "../../auth/users";
import type { AppContext } from "../../context";
import { insert, many, one, updateById, Where } from "../../db/sql";
import { audit } from "../../lib/audit";
import { conflict, forbidden, notFound } from "../../lib/errors";
import { notify } from "../../lib/notify";
import { paginate } from "../../lib/pagination";
import { route } from "../../lib/route";
import { requireOwner } from "../shared/access";

/** Equipment & services marketplace (PDF Module 19). Listings only — payments stay in test mode (see payments router). */
export function marketplaceRouter(ctx: AppContext): Router {
  const r = Router();

  route(r, ctx, {
    method: "get",
    path: "/marketplace/listings",
    summary: "Browse equipment rentals, used gear, nets, bowling machines and services",
    tags: ["Marketplace"],
    auth: "optional",
    query: ListingQuery,
    handler: async ({ query, user }) => {
      const w = new Where();
      if (query.mine && user) w.add("l.owner_id = ?", user.id);
      else w.add("l.is_active");
      w.addIf(query.q, "l.title ilike '%' || ? || '%' or l.description ilike '%' || ? || '%'", query.q, query.q);
      w.addIf(query.category, "l.category = ?::marketplace_category", query.category);
      w.addIf(query.country, "l.country ilike ?", query.country);
      w.addIf(query.city, "l.city ilike ?", query.city);
      w.addIf(query.maxPriceMinor !== undefined, "l.price_minor <= ?", query.maxPriceMinor);
      return paginate(ctx.pool, query, `select l.*, u.full_name as owner_name, u.avatar_url as owner_avatar, u.is_demo from public.marketplace_listings l join public.users u on u.id = l.owner_id ${w.sql} order by l.created_at desc`, `select count(*) from public.marketplace_listings l ${w.sql}`, w.params);
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/marketplace/listings",
    summary: "Create a listing",
    tags: ["Marketplace"],
    body: ListingInput,
    handler: async ({ user, body, req }) => {
      const { price, ...rest } = body;
      const row = await insert(ctx.pool, "public.marketplace_listings", { ownerId: user!.id, ...rest, priceMinor: price.amountMinor, currency: price.currency });
      await audit(ctx.pool, { actorId: user!.id, action: "listing.create", entityType: "listing", entityId: row.id as string, after: row, req });
      return row;
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/marketplace/listings/:id",
    summary: "Listing detail (owner also sees requests)",
    tags: ["Marketplace"],
    auth: "optional",
    params: IdParams,
    handler: async ({ params, user }) => {
      const row = await one<{ ownerId: string; isActive: boolean }>(ctx.pool, "select l.*, u.full_name as owner_name, u.avatar_url as owner_avatar, u.city as owner_city, u.is_demo from public.marketplace_listings l join public.users u on u.id = l.owner_id where l.id = $1", [params.id]);
      if (!row || (!row.isActive && row.ownerId !== user?.id && !isAdmin(user))) throw notFound("Listing");
      const isOwner = Boolean(user && (user.id === row.ownerId || isAdmin(user)));
      const requests = isOwner
        ? await many(ctx.pool, "select q.*, u.full_name as requester_name, u.phone as requester_phone from public.marketplace_requests q join public.users u on u.id = q.requester_id where q.listing_id = $1 order by q.created_at desc", [params.id])
        : user
          ? await many(ctx.pool, "select * from public.marketplace_requests where listing_id = $1 and requester_id = $2 order by created_at desc", [params.id, user.id])
          : [];
      return { ...row, requests, canManage: isOwner };
    },
  });

  route(r, ctx, {
    method: "patch",
    path: "/marketplace/listings/:id",
    summary: "Update or deactivate a listing",
    tags: ["Marketplace"],
    params: IdParams,
    body: ListingInput.partial(),
    handler: async ({ params, user, body, req }) => {
      const before = await requireOwner(ctx.pool, "public.marketplace_listings", params.id, "ownerId", user!, "Listing");
      const { price, ...rest } = body;
      const after = await updateById(ctx.pool, "public.marketplace_listings", params.id, { ...rest, priceMinor: price?.amountMinor, currency: price?.currency });
      await audit(ctx.pool, { actorId: user!.id, action: "listing.update", entityType: "listing", entityId: params.id, before, after, req });
      return after;
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/marketplace/listings/:id/requests",
    summary: "Request to rent, borrow, buy, book or enquire",
    tags: ["Marketplace"],
    params: IdParams,
    body: ListingRequestInput,
    handler: async ({ params, user, body }) => {
      const listing = await one<{ ownerId: string; title: string; isActive: boolean }>(ctx.pool, "select * from public.marketplace_listings where id = $1", [params.id]);
      if (!listing || !listing.isActive) throw notFound("Listing");
      if (listing.ownerId === user!.id) throw conflict("You cannot request your own listing");
      const row = await insert(ctx.pool, "public.marketplace_requests", { listingId: params.id, requesterId: user!.id, type: body.type, message: body.message, startsAt: body.startsAt ?? null, endsAt: body.endsAt ?? null, quantity: body.quantity });
      await notify(ctx.pool, { userId: listing.ownerId, type: "system", title: `New ${body.type} request for "${listing.title}"`, body: body.message.slice(0, 140), data: { listingId: params.id, requestId: row.id }, link: `/marketplace/${params.id}` });
      return row;
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/marketplace/requests/:id/decision",
    summary: "Approve, reject or complete a request (listing owner); requesters may cancel",
    tags: ["Marketplace"],
    params: IdParams,
    body: z.object({ status: z.enum(["approved", "rejected", "cancelled", "completed"]) }),
    status: 200,
    handler: async ({ params, user, body, req }) => {
      const q = await one<{ id: string; listingId: string; requesterId: string; status: string; ownerId: string; title: string }>(ctx.pool, "select q.*, l.owner_id, l.title from public.marketplace_requests q join public.marketplace_listings l on l.id = q.listing_id where q.id = $1", [params.id]);
      if (!q) throw notFound("Request");
      const owner = q.ownerId === user!.id || isAdmin(user);
      if (body.status === "cancelled" ? q.requesterId !== user!.id && !owner : !owner) throw forbidden();
      if (["rejected", "cancelled", "completed"].includes(q.status)) throw conflict(`Request is already ${q.status}`);
      const after = await updateById(ctx.pool, "public.marketplace_requests", params.id, { status: body.status });
      await notify(ctx.pool, { userId: owner ? q.requesterId : q.ownerId, type: "system", title: `Request for "${q.title}" ${body.status}`, data: { listingId: q.listingId }, link: `/marketplace/${q.listingId}` });
      await audit(ctx.pool, { actorId: user!.id, action: `listing.request.${body.status}`, entityType: "marketplace_request", entityId: params.id, before: q, after, req });
      return after;
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/marketplace/requests/mine",
    summary: "Requests I made",
    tags: ["Marketplace"],
    handler: async ({ user }) => many(ctx.pool, "select q.*, l.title, l.category, l.city from public.marketplace_requests q join public.marketplace_listings l on l.id = q.listing_id where q.requester_id = $1 order by q.created_at desc limit 200", [user!.id]),
  });

  return r;
}
