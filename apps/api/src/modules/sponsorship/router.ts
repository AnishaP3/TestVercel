import { Router } from "express";
import { z } from "zod";
import { IdParams, MessageInput, OpportunityListQuery, ProposalDecisionInput, ProposalInput, SponsorProfileInput, SponsorshipOpportunityInput } from "@smart-cricket/types";
import { isAdmin } from "../../auth/users";
import type { AppContext } from "../../context";
import { withTransaction } from "../../db/pool";
import { insert, many, one, updateById, Where } from "../../db/sql";
import { audit } from "../../lib/audit";
import { conflict, forbidden, notFound } from "../../lib/errors";
import { notify } from "../../lib/notify";
import { paginate } from "../../lib/pagination";
import { route } from "../../lib/route";
import { requireOwner } from "../shared/access";

/** SMART SPONSORS (PDF Module 14): opportunities are created by athletes/teams/organizers; sponsors discover, save and propose. */
export function sponsorshipRouter(ctx: AppContext): Router {
  const r = Router();

  route(r, ctx, {
    method: "put",
    path: "/sponsors/me/profile",
    summary: "Create or update my sponsor profile",
    tags: ["Sponsorship"],
    roles: ["sponsor"],
    status: 200,
    body: SponsorProfileInput,
    handler: async ({ user, body, req }) => {
      const { annualBudget, ...rest } = body;
      const row = await insert(ctx.pool, "public.sponsor_profiles", { userId: user!.id, ...rest, annualBudgetMinor: annualBudget?.amountMinor ?? null, currency: annualBudget?.currency ?? "USD" }, {
        onConflict: "on conflict (user_id) do update set business_name = excluded.business_name, logo_url = excluded.logo_url, industry = excluded.industry, website = excluded.website, country = excluded.country, city = excluded.city, description = excluded.description, annual_budget_minor = excluded.annual_budget_minor, currency = excluded.currency, preferred_categories = excluded.preferred_categories, preferred_formats = excluded.preferred_formats, contact_email = excluded.contact_email",
      });
      await audit(ctx.pool, { actorId: user!.id, action: "sponsor.profile.upsert", entityType: "sponsor_profile", entityId: user!.id, after: row, req });
      return row;
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/sponsors/me/profile",
    summary: "My sponsor profile",
    tags: ["Sponsorship"],
    handler: async ({ user }) => one(ctx.pool, "select * from public.sponsor_profiles where user_id = $1", [user!.id]),
  });

  route(r, ctx, {
    method: "get",
    path: "/sponsorship/opportunities",
    summary: "Discover sponsorship opportunities with filters (category, location, format, level, audience, budget, athlete performance)",
    tags: ["Sponsorship"],
    auth: "optional",
    query: OpportunityListQuery,
    handler: async ({ query, user }) => {
      const w = new Where();
      if (query.mine && user) w.add("o.owner_id = ?", user.id);
      else w.add("o.is_open");
      w.addIf(query.saved && user, "exists (select 1 from public.sponsorship_saved s where s.opportunity_id = o.id and s.sponsor_user_id = ?)", user?.id);
      w.addIf(query.q, "o.title ilike '%' || ? || '%' or o.description ilike '%' || ? || '%'", query.q, query.q);
      w.addIf(query.category, "o.category = ?::sponsorship_category", query.category);
      w.addIf(query.country, "o.country ilike ?", query.country);
      w.addIf(query.city, "o.city ilike ?", query.city);
      w.addIf(query.format, "o.format = ?::match_format", query.format);
      w.addIf(query.competitionLevel, "o.competition_level = ?::competition_level", query.competitionLevel);
      w.addIf(query.maxBudgetMinor !== undefined, "coalesce(o.min_budget_minor, 0) <= ?", query.maxBudgetMinor);
      w.addIf(query.minAudience !== undefined, "coalesce(o.expected_audience, 0) >= ?", query.minAudience);
      w.addIf(query.maxDurationMonths !== undefined, "coalesce(o.duration_months, 1) <= ?", query.maxDurationMonths);
      w.addIf(query.minPerformancePoints !== undefined, "o.category = 'athlete' and coalesce((select sum(performance_points) from public.player_career_stats cs where cs.player_id = o.entity_id), 0) >= ?", query.minPerformancePoints);
      const select = `select o.*, u.full_name as owner_name, u.avatar_url as owner_avatar, u.is_demo,
          case when o.category = 'athlete' then (select json_build_object('matches', coalesce(sum(matches),0), 'runs', coalesce(sum(runs),0), 'wickets', coalesce(sum(wickets),0), 'performancePoints', coalesce(sum(performance_points),0)) from public.player_career_stats cs where cs.player_id = o.entity_id) end as athlete_stats,
          case when o.category = 'team' then (select json_build_object('name', t.name, 'logoUrl', t.logo_url) from public.teams t where t.id = o.entity_id) end as team,
          case when o.category = 'tournament' then (select json_build_object('name', tn.name, 'startDate', tn.start_date, 'maxTeams', tn.max_teams) from public.tournaments tn where tn.id = o.entity_id) end as tournament,
          (select count(*) from public.sponsorship_proposals p where p.opportunity_id = o.id)::int as proposal_count
        from public.sponsorship_opportunities o join public.users u on u.id = o.owner_id ${w.sql} order by o.created_at desc`;
      return paginate(ctx.pool, query, select, `select count(*) from public.sponsorship_opportunities o ${w.sql}`, w.params);
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/sponsorship/opportunities",
    summary: "Publish a sponsorship opportunity (athlete, team, tournament, academy, club or event)",
    tags: ["Sponsorship"],
    body: SponsorshipOpportunityInput,
    handler: async ({ user, body, req }) => {
      const { minBudget, maxBudget, packages, ...rest } = body;
      if (body.category === "athlete" && body.entityId && body.entityId !== user!.id && !isAdmin(user)) throw forbidden("Athlete opportunities can only be published for your own profile");
      const row = await insert(ctx.pool, "public.sponsorship_opportunities", { ownerId: user!.id, ...rest, entityId: body.category === "athlete" ? user!.id : (body.entityId ?? null), minBudgetMinor: minBudget?.amountMinor ?? null, maxBudgetMinor: maxBudget?.amountMinor ?? null, currency: minBudget?.currency ?? maxBudget?.currency ?? "USD", packages: JSON.stringify(packages) });
      await audit(ctx.pool, { actorId: user!.id, action: "sponsorship.opportunity.create", entityType: "sponsorship_opportunity", entityId: row.id as string, after: row, req });
      return row;
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/sponsorship/opportunities/:id",
    summary: "Opportunity detail (owners and admins also see proposals)",
    tags: ["Sponsorship"],
    auth: "optional",
    params: IdParams,
    handler: async ({ params, user }) => {
      const row = await one<{ ownerId: string; isOpen: boolean }>(ctx.pool, "select o.*, u.full_name as owner_name, u.avatar_url as owner_avatar, u.is_demo from public.sponsorship_opportunities o join public.users u on u.id = o.owner_id where o.id = $1", [params.id]);
      if (!row) throw notFound("Opportunity");
      const isOwner = Boolean(user && (user.id === row.ownerId || isAdmin(user)));
      const proposals = isOwner
        ? await many(ctx.pool, "select p.*, sp.business_name, sp.logo_url, u.full_name as sponsor_name from public.sponsorship_proposals p join public.users u on u.id = p.sponsor_user_id left join public.sponsor_profiles sp on sp.user_id = p.sponsor_user_id where p.opportunity_id = $1 order by p.created_at desc", [params.id])
        : user
          ? await many(ctx.pool, "select p.* from public.sponsorship_proposals p where p.opportunity_id = $1 and p.sponsor_user_id = $2", [params.id, user.id])
          : [];
      const saved = user ? Boolean(await one(ctx.pool, "select 1 from public.sponsorship_saved where sponsor_user_id = $1 and opportunity_id = $2", [user.id, params.id])) : false;
      return { ...row, proposals, saved, canManage: isOwner };
    },
  });

  route(r, ctx, {
    method: "patch",
    path: "/sponsorship/opportunities/:id",
    summary: "Update or close an opportunity",
    tags: ["Sponsorship"],
    params: IdParams,
    body: SponsorshipOpportunityInput.partial(),
    handler: async ({ params, user, body, req }) => {
      const before = await requireOwner(ctx.pool, "public.sponsorship_opportunities", params.id, "ownerId", user!, "Opportunity");
      const { minBudget, maxBudget, packages, entityId: _e, ...rest } = body;
      const after = await updateById(ctx.pool, "public.sponsorship_opportunities", params.id, { ...rest, minBudgetMinor: minBudget?.amountMinor, maxBudgetMinor: maxBudget?.amountMinor, packages: packages ? JSON.stringify(packages) : undefined });
      await audit(ctx.pool, { actorId: user!.id, action: "sponsorship.opportunity.update", entityType: "sponsorship_opportunity", entityId: params.id, before, after, req });
      return after;
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/sponsorship/opportunities/:id/save",
    summary: "Save / unsave an opportunity (sponsors)",
    tags: ["Sponsorship"],
    roles: ["sponsor"],
    params: IdParams,
    status: 200,
    handler: async ({ params, user }) => {
      const existing = await one(ctx.pool, "select 1 from public.sponsorship_saved where sponsor_user_id = $1 and opportunity_id = $2", [user!.id, params.id]);
      if (existing) {
        await ctx.pool.query("delete from public.sponsorship_saved where sponsor_user_id = $1 and opportunity_id = $2", [user!.id, params.id]);
        return { saved: false };
      }
      await ctx.pool.query("insert into public.sponsorship_saved (sponsor_user_id, opportunity_id) values ($1, $2)", [user!.id, params.id]);
      return { saved: true };
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/sponsorship/opportunities/:id/proposals",
    summary: "Submit a sponsorship proposal (sponsors)",
    tags: ["Sponsorship"],
    roles: ["sponsor"],
    params: IdParams,
    body: ProposalInput,
    handler: async ({ params, user, body, req }) => {
      const opp = await one<{ id: string; ownerId: string; title: string; isOpen: boolean; packages: unknown[] }>(ctx.pool, "select * from public.sponsorship_opportunities where id = $1", [params.id]);
      if (!opp) throw notFound("Opportunity");
      if (!opp.isOpen) throw conflict("This opportunity is closed");
      if (body.packageIndex !== null && body.packageIndex !== undefined && body.packageIndex >= (opp.packages?.length ?? 0)) throw conflict("packageIndex is out of range");
      const dup = await one(ctx.pool, "select 1 from public.sponsorship_proposals where opportunity_id = $1 and sponsor_user_id = $2 and status in ('submitted','under_review','negotiating')", [params.id, user!.id]);
      if (dup) throw conflict("You already have an open proposal for this opportunity");
      const row = await insert(ctx.pool, "public.sponsorship_proposals", { opportunityId: params.id, sponsorUserId: user!.id, packageIndex: body.packageIndex ?? null, amountMinor: body.amount.amountMinor, currency: body.amount.currency, durationMonths: body.durationMonths ?? null, message: body.message });
      await notify(ctx.pool, { userId: opp.ownerId, type: "sponsorship_update", title: `New sponsorship proposal for "${opp.title}"`, body: body.message.slice(0, 140), data: { opportunityId: opp.id, proposalId: row.id }, link: `/sponsorship/opportunities/${opp.id}` });
      await audit(ctx.pool, { actorId: user!.id, action: "sponsorship.proposal.create", entityType: "sponsorship_proposal", entityId: row.id as string, after: row, req });
      return row;
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/sponsorship/proposals",
    summary: "Proposals I sent (sponsor) or received (opportunity owner)",
    tags: ["Sponsorship"],
    handler: async ({ user }) =>
      many(ctx.pool, `select p.*, o.title as opportunity_title, o.category, o.owner_id, u.full_name as sponsor_name, sp.business_name, ou.full_name as owner_name,
          exists(select 1 from public.sponsorship_agreements a where a.proposal_id = p.id) as has_agreement
        from public.sponsorship_proposals p join public.sponsorship_opportunities o on o.id = p.opportunity_id join public.users u on u.id = p.sponsor_user_id join public.users ou on ou.id = o.owner_id left join public.sponsor_profiles sp on sp.user_id = p.sponsor_user_id
        where p.sponsor_user_id = $1 or o.owner_id = $1 order by p.updated_at desc limit 200`, [user!.id]),
  });

  route(r, ctx, {
    method: "get",
    path: "/sponsorship/proposals/:id",
    summary: "Proposal detail with messages and agreement",
    tags: ["Sponsorship"],
    params: IdParams,
    handler: async ({ params, user }) => {
      const p = await loadProposal(ctx, params.id, user!.id, isAdmin(user));
      const [messages, agreement] = await Promise.all([
        many(ctx.pool, "select m.*, u.full_name as sender_name from public.sponsorship_messages m join public.users u on u.id = m.sender_id where m.proposal_id = $1 order by m.created_at", [params.id]),
        one(ctx.pool, "select * from public.sponsorship_agreements where proposal_id = $1", [params.id]),
      ]);
      return { ...p, messages, agreement };
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/sponsorship/proposals/:id/decision",
    summary: "Progress a proposal: under review / negotiating / accepted / declined (owner) or withdrawn (sponsor). Acceptance creates the agreement record.",
    tags: ["Sponsorship"],
    params: IdParams,
    body: ProposalDecisionInput,
    status: 200,
    handler: async ({ params, user, body, req }) => {
      const p = await loadProposal(ctx, params.id, user!.id, isAdmin(user));
      const isOwner = p.ownerId === user!.id || isAdmin(user);
      const isSponsor = p.sponsorUserId === user!.id;
      if (body.status === "withdrawn" && !isSponsor) throw forbidden("Only the sponsor can withdraw");
      if (body.status !== "withdrawn" && !isOwner) throw forbidden("Only the opportunity owner can decide");
      if (["accepted", "declined", "withdrawn"].includes(p.status)) throw conflict(`Proposal is already ${p.status}`);
      return withTransaction(ctx.pool, async (tx) => {
        const after = await updateById(tx, "public.sponsorship_proposals", params.id, { status: body.status, decisionNote: body.note ?? null, decidedAt: ["accepted", "declined", "withdrawn"].includes(body.status) ? new Date().toISOString() : null });
        if (body.status === "accepted") {
          const months = p.durationMonths ?? 12;
          const start = new Date();
          const end = new Date(start);
          end.setMonth(end.getMonth() + months);
          await tx.query("insert into public.sponsorship_agreements (proposal_id, starts_on, ends_on, amount_minor, currency, deliverables) values ($1, $2, $3, $4, $5, $6) on conflict (proposal_id) do nothing", [params.id, start.toISOString().slice(0, 10), end.toISOString().slice(0, 10), p.amountMinor, p.currency, p.packageBenefits ?? []]);
        }
        await notify(tx, { userId: isOwner ? p.sponsorUserId : p.ownerId, type: "sponsorship_update", title: `Proposal for "${p.opportunityTitle}" is now ${body.status.replace(/_/g, " ")}`, body: body.note ?? "", data: { proposalId: params.id }, link: `/sponsorship/proposals/${params.id}` });
        await audit(tx, { actorId: user!.id, action: `sponsorship.proposal.${body.status}`, entityType: "sponsorship_proposal", entityId: params.id, before: p, after, req });
        return after;
      });
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/sponsorship/proposals/:id/messages",
    summary: "Negotiate: message the other party on a proposal",
    tags: ["Sponsorship"],
    params: IdParams,
    body: MessageInput,
    handler: async ({ params, user, body }) => {
      const p = await loadProposal(ctx, params.id, user!.id, isAdmin(user));
      const msg = await insert(ctx.pool, "public.sponsorship_messages", { proposalId: params.id, senderId: user!.id, body: body.body });
      await notify(ctx.pool, { userId: p.ownerId === user!.id ? p.sponsorUserId : p.ownerId, type: "sponsorship_update", title: `New message on proposal for "${p.opportunityTitle}"`, body: body.body.slice(0, 140), data: { proposalId: params.id }, link: `/sponsorship/proposals/${params.id}` });
      return msg;
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/sponsorship/athletes",
    summary: "Athlete discovery for sponsors — ranked by verified performance points with profile and sponsorship interests",
    tags: ["Sponsorship"],
    roles: ["sponsor"],
    query: z.object({ country: z.string().optional(), city: z.string().optional(), minMatches: z.coerce.number().int().min(0).default(1), limit: z.coerce.number().int().min(1).max(100).default(25) }),
    handler: async ({ query }) => {
      const w = new Where();
      w.add("p.is_searchable and u.status = 'active'");
      w.addIf(query.country, "u.country ilike ?", query.country);
      w.addIf(query.city, "u.city ilike ?", query.city);
      w.add("coalesce(s.matches, 0) >= ?", query.minMatches);
      w.add("true");
      return many(
        ctx.pool,
        `select u.id, u.full_name, u.avatar_url, u.city, u.country, u.is_demo, p.primary_role, p.skill_level, p.sponsorship_interests, p.highlight_video_urls, p.career_rating,
                coalesce(s.matches, 0) as matches, coalesce(s.runs, 0) as runs, coalesce(s.wickets, 0) as wickets, coalesce(s.points, 0) as performance_points, coalesce(s.verified_points, 0) as verified_points,
                (select count(*) from public.follows f where f.target_type = 'player' and f.target_id = u.id)::int as followers,
                exists(select 1 from public.sponsorship_opportunities o where o.category = 'athlete' and o.entity_id = u.id and o.is_open) as has_open_opportunity
           from public.player_profiles p join public.users u on u.id = p.user_id
           left join lateral (select sum(matches)::int as matches, sum(runs)::int as runs, sum(wickets)::int as wickets, sum(performance_points) as points, sum(performance_points) filter (where verification <> 'self_reported') as verified_points from public.player_career_stats cs where cs.player_id = p.user_id) s on true
          ${w.sql} order by verified_points desc nulls last, performance_points desc limit ${query.limit}`,
        w.params,
      );
    },
  });

  return r;
}

interface ProposalRow {
  id: string;
  opportunityId: string;
  sponsorUserId: string;
  ownerId: string;
  status: string;
  amountMinor: number;
  currency: string;
  durationMonths: number | null;
  opportunityTitle: string;
  packageBenefits: string[] | null;
}

async function loadProposal(ctx: AppContext, id: string, userId: string, admin: boolean): Promise<ProposalRow> {
  const p = await one<ProposalRow>(
    ctx.pool,
    `select p.*, o.owner_id, o.title as opportunity_title, o.category,
            case when p.package_index is not null then (select array(select jsonb_array_elements_text(coalesce((o.packages -> p.package_index) -> 'benefits', '[]'::jsonb)))) end as package_benefits,
            u.full_name as sponsor_name, sp.business_name, sp.logo_url as sponsor_logo
       from public.sponsorship_proposals p join public.sponsorship_opportunities o on o.id = p.opportunity_id join public.users u on u.id = p.sponsor_user_id left join public.sponsor_profiles sp on sp.user_id = p.sponsor_user_id
      where p.id = $1`,
    [id],
  );
  if (!p) throw notFound("Proposal");
  if (p.sponsorUserId !== userId && p.ownerId !== userId && !admin) throw forbidden();
  return p;
}
