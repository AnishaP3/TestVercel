import { Router } from "express";
import { z } from "zod";
import { BookingDecisionInput, BookingRequestInput, IdParams, ReviewInput, SetAvailabilityInput, VenueInput, VenueListQuery } from "@smart-cricket/types";
import { isAdmin } from "../../auth/users";
import type { AppContext } from "../../context";
import { withTransaction } from "../../db/pool";
import { insert, many, one, updateById, Where } from "../../db/sql";
import { audit } from "../../lib/audit";
import { badRequest, conflict, forbidden, notFound } from "../../lib/errors";
import { notify } from "../../lib/notify";
import { paginate } from "../../lib/pagination";
import { route } from "../../lib/route";
import { requireOwner } from "../shared/access";

const BookingIdParams = z.object({ id: z.string().uuid(), bookingId: z.string().uuid() });

function venueColumns(body: Partial<VenueInput>) {
  const { hourlyPrice, ...rest } = body;
  return {
    ...rest,
    photoUrls: body.photoUrls,
    hourlyPriceMinor: hourlyPrice?.amountMinor,
    currency: hourlyPrice?.currency,
  };
}

export function venuesRouter(ctx: AppContext): Router {
  const r = Router();

  route(r, ctx, {
    method: "get",
    path: "/venues",
    summary: "Search venues by location, facilities, price, availability and radius",
    tags: ["Venues"],
    auth: "optional",
    query: VenueListQuery,
    handler: async ({ query, user }) => {
      const w = new Where();
      w.add("v.is_active or v.provider_id = ?", user?.id ?? null);
      w.addIf(query.q, "v.name ilike '%' || ? || '%' or v.city ilike '%' || ? || '%'", query.q, query.q);
      w.addIf(query.country, "v.country ilike ? or v.country_code = upper(?)", query.country, query.country);
      w.addIf(query.city, "v.city ilike ?", query.city);
      w.addIf(query.groundType, "v.ground_type = ?::ground_type", query.groundType);
      w.addIf(query.pitchType, "v.pitch_type = ?::pitch_type", query.pitchType);
      w.addIf(query.lighting, "v.has_lighting");
      w.addIf(query.parking, "v.has_parking");
      w.addIf(query.changingRooms, "v.has_changing_rooms");
      w.addIf(query.maxHourlyPriceMinor !== undefined, "v.hourly_price_minor <= ?", query.maxHourlyPriceMinor);
      w.addIf(query.mine && user, "v.provider_id = ?", user?.id);
      if (query.lat !== undefined && query.lng !== undefined) w.add("public.distance_km(?, ?, v.latitude, v.longitude) <= ?", query.lat, query.lng, query.radiusKm ?? 50);
      if (query.availableOn) {
        w.add(
          `not exists (select 1 from public.venue_blackouts b where b.venue_id = v.id and b.blackout_date = ?::date)
           and (not exists (select 1 from public.venue_availability a where a.venue_id = v.id) or exists (select 1 from public.venue_availability a where a.venue_id = v.id and a.day_of_week = extract(dow from ?::date)))`,
          query.availableOn,
          query.availableOn,
        );
      }
      const distance = query.lat !== undefined && query.lng !== undefined ? `, public.distance_km(${query.lat}, ${query.lng}, v.latitude, v.longitude) as distance_km` : "";
      const order = distance ? "distance_km asc nulls last" : "v.is_verified desc, v.rating_avg desc nulls last, v.name";
      return paginate(
        ctx.pool,
        query,
        `select v.*, u.full_name as provider_name ${distance} from public.venues v join public.users u on u.id = v.provider_id ${w.sql} order by ${order}`,
        `select count(*) from public.venues v ${w.sql}`,
        w.params,
      );
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/venues",
    summary: "List a venue (venue providers)",
    tags: ["Venues"],
    roles: ["venue_provider", "club_association", "tournament_organizer"],
    body: VenueInput,
    handler: async ({ user, body, req }) => {
      const slugBase = `${body.name}-${body.city}`;
      const venue = await insert(ctx.pool, "public.venues", { providerId: user!.id, slug: `${slugify(slugBase)}-${Date.now().toString(36)}`, ...venueColumns(body) });
      await audit(ctx.pool, { actorId: user!.id, action: "venue.create", entityType: "venue", entityId: venue.id as string, after: venue, req });
      return venue;
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/venues/:id",
    summary: "Venue details with availability, blackout dates, upcoming approved bookings and reviews",
    tags: ["Venues"],
    auth: "optional",
    params: IdParams,
    handler: async ({ params, user }) => {
      const venue = await one<{ providerId: string; isActive: boolean }>(ctx.pool, "select v.*, u.full_name as provider_name from public.venues v join public.users u on u.id = v.provider_id where v.id = $1", [params.id]);
      if (!venue || (!venue.isActive && venue.providerId !== user?.id && !isAdmin(user))) throw notFound("Venue");
      const [availability, blackouts, bookings, reviews, matches] = await Promise.all([
        many(ctx.pool, "select * from public.venue_availability where venue_id = $1 order by day_of_week, start_time", [params.id]),
        many(ctx.pool, "select blackout_date, reason from public.venue_blackouts where venue_id = $1 and blackout_date >= current_date order by blackout_date", [params.id]),
        many(ctx.pool, "select id, starts_at, ends_at, purpose, status from public.venue_bookings where venue_id = $1 and status = 'approved' and ends_at >= now() order by starts_at limit 100", [params.id]),
        many(ctx.pool, "select r.id, r.rating, r.comment, r.created_at, u.full_name as reviewer_name, u.avatar_url as reviewer_avatar from public.venue_reviews r join public.users u on u.id = r.reviewer_id where r.venue_id = $1 order by r.created_at desc limit 50", [params.id]),
        many(ctx.pool, "select m.id, m.title, m.scheduled_at, m.status, ta.name as team_a_name, tb.name as team_b_name from public.matches m join public.teams ta on ta.id = m.team_a_id join public.teams tb on tb.id = m.team_b_id where m.venue_id = $1 and m.is_public order by m.scheduled_at desc limit 20", [params.id]),
      ]);
      return { ...venue, availability, blackouts, upcomingBookings: bookings, reviews, matches, canManage: Boolean(user && (user.id === venue.providerId || isAdmin(user))) };
    },
  });

  route(r, ctx, {
    method: "patch",
    path: "/venues/:id",
    summary: "Update a venue",
    tags: ["Venues"],
    params: IdParams,
    body: VenueInput.partial(),
    handler: async ({ params, user, body, req }) => {
      const before = await requireOwner(ctx.pool, "public.venues", params.id, "providerId", user!, "Venue");
      const after = await updateById(ctx.pool, "public.venues", params.id, venueColumns(body));
      await audit(ctx.pool, { actorId: user!.id, action: "venue.update", entityType: "venue", entityId: params.id, before, after, req });
      return after;
    },
  });

  route(r, ctx, {
    method: "put",
    path: "/venues/:id/availability",
    summary: "Replace weekly availability slots and blackout dates",
    tags: ["Venues"],
    params: IdParams,
    body: SetAvailabilityInput,
    handler: async ({ params, user, body }) => {
      await requireOwner(ctx.pool, "public.venues", params.id, "providerId", user!, "Venue");
      for (const s of body.slots) if (s.endTime <= s.startTime) throw badRequest(`Slot ${s.startTime}–${s.endTime} ends before it starts`);
      await withTransaction(ctx.pool, async (tx) => {
        await tx.query("delete from public.venue_availability where venue_id = $1", [params.id]);
        await tx.query("delete from public.venue_blackouts where venue_id = $1", [params.id]);
        for (const s of body.slots) await tx.query("insert into public.venue_availability (venue_id, day_of_week, start_time, end_time, price_override_minor) values ($1, $2, $3, $4, $5)", [params.id, s.dayOfWeek, s.startTime, s.endTime, s.priceOverride?.amountMinor ?? null]);
        for (const d of body.blackoutDates) await tx.query("insert into public.venue_blackouts (venue_id, blackout_date) values ($1, $2) on conflict do nothing", [params.id, d]);
      });
      return { slots: body.slots.length, blackoutDates: body.blackoutDates.length };
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/venues/:id/bookings",
    summary: "Request a booking (approved bookings cannot overlap; the provider decides)",
    tags: ["Venues"],
    params: IdParams,
    body: BookingRequestInput,
    handler: async ({ params, user, body, req }) => {
      const venue = await one<{ id: string; providerId: string; name: string; hourlyPriceMinor: number; currency: string; isActive: boolean }>(ctx.pool, "select * from public.venues where id = $1", [params.id]);
      if (!venue || !venue.isActive) throw notFound("Venue");
      const clash = await one(ctx.pool, "select id from public.venue_bookings where venue_id = $1 and status = 'approved' and tstzrange(starts_at, ends_at, '[)') && tstzrange($2::timestamptz, $3::timestamptz, '[)')", [params.id, body.startsAt, body.endsAt]);
      if (clash) throw conflict("The venue already has an approved booking in that time range");
      const blackout = await one(ctx.pool, "select 1 from public.venue_blackouts where venue_id = $1 and blackout_date = ($2::timestamptz)::date", [params.id, body.startsAt]);
      if (blackout) throw conflict("The venue is unavailable on that date");
      const hours = Math.max(1, Math.ceil((new Date(body.endsAt).getTime() - new Date(body.startsAt).getTime()) / 3_600_000));
      const booking = await insert(ctx.pool, "public.venue_bookings", {
        venueId: params.id,
        requesterId: user!.id,
        teamId: body.teamId ?? null,
        matchId: body.matchId ?? null,
        startsAt: body.startsAt,
        endsAt: body.endsAt,
        purpose: body.purpose,
        participants: body.expectedAttendees ?? null,
        providerNote: body.note ? `Requester note: ${body.note}` : null,
        quotedPriceMinor: hours * venue.hourlyPriceMinor,
        currency: venue.currency,
      });
      await notify(ctx.pool, { userId: venue.providerId, type: "booking_update", title: `New booking request for ${venue.name}`, body: `${user!.fullName} requested ${hours}h on ${body.startsAt.slice(0, 10)}`, data: { bookingId: booking.id, venueId: params.id }, link: `/venues/${params.id}/bookings` });
      await audit(ctx.pool, { actorId: user!.id, action: "venue.booking.request", entityType: "venue_booking", entityId: booking.id as string, after: booking, req });
      return booking;
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/venues/:id/bookings",
    summary: "Bookings for a venue (provider) — requested, approved and past",
    tags: ["Venues"],
    params: IdParams,
    handler: async ({ params, user }) => {
      await requireOwner(ctx.pool, "public.venues", params.id, "providerId", user!, "Venue");
      return many(ctx.pool, "select b.*, u.full_name as requester_name, u.phone as requester_phone, t.name as team_name from public.venue_bookings b join public.users u on u.id = b.requester_id left join public.teams t on t.id = b.team_id where b.venue_id = $1 order by b.starts_at desc limit 500", [params.id]);
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/bookings/mine",
    summary: "Bookings I requested",
    tags: ["Venues"],
    handler: async ({ user }) => many(ctx.pool, "select b.*, v.name as venue_name, v.city as venue_city, v.address as venue_address, v.provider_id from public.venue_bookings b join public.venues v on v.id = b.venue_id where b.requester_id = $1 order by b.starts_at desc limit 200", [user!.id]),
  });

  route(r, ctx, {
    method: "post",
    path: "/venues/:id/bookings/:bookingId/decision",
    summary: "Approve or reject a booking request (provider)",
    tags: ["Venues"],
    params: BookingIdParams,
    body: BookingDecisionInput,
    status: 200,
    handler: async ({ params, user, body, req }) => {
      const venue = await requireOwner<{ name: string }>(ctx.pool, "public.venues", params.id, "providerId", user!, "Venue");
      const booking = await one<{ id: string; requesterId: string; status: string }>(ctx.pool, "select * from public.venue_bookings where id = $1 and venue_id = $2", [params.bookingId, params.id]);
      if (!booking) throw notFound("Booking");
      if (booking.status !== "requested") throw conflict(`Booking is already ${booking.status}`);
      const after = await updateById(ctx.pool, "public.venue_bookings", params.bookingId, { status: body.status, providerNote: body.providerNote, decidedAt: new Date().toISOString() });
      await notify(ctx.pool, { userId: booking.requesterId, type: "booking_update", title: `Booking ${body.status} — ${venue.name}`, body: body.providerNote ?? "", data: { bookingId: booking.id }, link: "/venues/bookings" });
      await audit(ctx.pool, { actorId: user!.id, action: `venue.booking.${body.status}`, entityType: "venue_booking", entityId: booking.id, before: booking, after, req });
      return after;
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/bookings/:id/cancel",
    summary: "Cancel my booking request",
    tags: ["Venues"],
    params: IdParams,
    status: 200,
    handler: async ({ params, user, req }) => {
      const booking = await one<{ id: string; requesterId: string; status: string; venueId: string }>(ctx.pool, "select * from public.venue_bookings where id = $1", [params.id]);
      if (!booking) throw notFound("Booking");
      if (booking.requesterId !== user!.id && !isAdmin(user)) throw forbidden();
      if (!["requested", "approved"].includes(booking.status)) throw conflict(`Booking is ${booking.status}`);
      const after = await updateById(ctx.pool, "public.venue_bookings", params.id, { status: "cancelled" });
      await audit(ctx.pool, { actorId: user!.id, action: "venue.booking.cancel", entityType: "venue_booking", entityId: params.id, before: booking, after, req });
      return after;
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/venues/:id/reviews",
    summary: "Review a venue after a completed or approved booking",
    tags: ["Venues"],
    params: IdParams,
    body: ReviewInput,
    handler: async ({ params, user, body }) => {
      const booking = await one<{ id: string }>(ctx.pool, "select id from public.venue_bookings where venue_id = $1 and requester_id = $2 and status in ('approved','completed') order by starts_at desc limit 1", [params.id, user!.id]);
      if (!booking) throw forbidden("Only users with an approved or completed booking can review this venue");
      return insert(ctx.pool, "public.venue_reviews", { venueId: params.id, bookingId: booking.id, reviewerId: user!.id, rating: body.rating, comment: body.comment ?? null }, { onConflict: "on conflict (venue_id, reviewer_id, booking_id) do update set rating = excluded.rating, comment = excluded.comment" });
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/venues/:id/calendar",
    summary: "Day-by-day availability for a month (slots, blackouts, approved bookings)",
    tags: ["Venues"],
    auth: "none",
    params: IdParams,
    query: z.object({ month: z.string().regex(/^\d{4}-\d{2}$/).optional() }),
    handler: async ({ params, query }) => {
      const month = query.month ?? new Date().toISOString().slice(0, 7);
      const start = `${month}-01`;
      const [slots, blackouts, bookings] = await Promise.all([
        many<{ dayOfWeek: number; startTime: string; endTime: string }>(ctx.pool, "select day_of_week, start_time, end_time from public.venue_availability where venue_id = $1", [params.id]),
        many<{ blackoutDate: string }>(ctx.pool, "select blackout_date::text from public.venue_blackouts where venue_id = $1 and blackout_date >= $2::date and blackout_date < ($2::date + interval '1 month')", [params.id, start]),
        many<{ startsAt: string; endsAt: string }>(ctx.pool, "select starts_at, ends_at from public.venue_bookings where venue_id = $1 and status = 'approved' and starts_at >= $2::date and starts_at < ($2::date + interval '1 month')", [params.id, start]),
      ]);
      const days: { date: string; open: boolean; slots: { start: string; end: string }[]; bookings: { startsAt: string; endsAt: string }[] }[] = [];
      const d = new Date(`${start}T00:00:00Z`);
      while (d.toISOString().slice(0, 7) === month) {
        const date = d.toISOString().slice(0, 10);
        const dow = d.getUTCDay();
        const daySlots = slots.filter((s) => s.dayOfWeek === dow).map((s) => ({ start: s.startTime, end: s.endTime }));
        const blackout = blackouts.some((b) => b.blackoutDate === date);
        days.push({ date, open: !blackout && (slots.length === 0 || daySlots.length > 0), slots: daySlots, bookings: bookings.filter((b) => b.startsAt.slice(0, 10) === date) });
        d.setUTCDate(d.getUTCDate() + 1);
      }
      return { month, days };
    },
  });

  return r;
}

function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
