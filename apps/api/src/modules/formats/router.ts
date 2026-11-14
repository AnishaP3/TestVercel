import { Router } from "express";
import { z } from "zod";
import { FormatListQuery, GenerateFormatRequest, IdParams, RateFormatInput, SaveFormatInput, UpdateFormatInput, type GeneratedFormat } from "@smart-cricket/types";
import { FORMAT_RULES, PRESET_FORMATS, buildFormatFromRules, buildNamingPrompt, generateFormat, validateRuleSet } from "@smart-cricket/cricket-engine";
import type { AppContext } from "../../context";
import { insert, many, one, updateById, Where } from "../../db/sql";
import { audit } from "../../lib/audit";
import { forbidden, notFound, unprocessable } from "../../lib/errors";
import { paginate } from "../../lib/pagination";
import { route } from "../../lib/route";
import { requireOwner } from "../shared/access";

const FORMAT_SQL = `select f.*, u.full_name as creator_name, (select count(*)::int from public.matches m where m.custom_format_id = f.id) as matches_using from public.custom_formats f join public.users u on u.id = f.creator_id`;

/** Optional AI copywriting for a generated format. The AI never changes rules; failures fall back silently. */
async function aiCopy(ctx: AppContext, format: GeneratedFormat): Promise<GeneratedFormat> {
  if (!ctx.ai.enabled) return format;
  const text = await ctx.ai.complete(buildNamingPrompt(format), { maxTokens: 300, temperature: 0.9, system: "You write short, vivid copy for cricket formats. Respond with JSON only." });
  if (!text) return format;
  try {
    const json = JSON.parse(text.replace(/^```(?:json)?/m, "").replace(/```$/m, "").trim()) as { name?: string; tagline?: string; description?: string };
    if (!json.name) return format;
    return { ...format, name: json.name.slice(0, 60), tagline: (json.tagline ?? format.tagline).slice(0, 140), description: (json.description ?? format.description).slice(0, 1200), aiGenerated: true };
  } catch {
    return format;
  }
}

export function formatsRouter(ctx: AppContext): Router {
  const r = Router();

  route(r, ctx, {
    method: "get",
    path: "/formats/rules",
    summary: "Approved rule library for SMART FORMATS (with compatibility metadata) and presets",
    tags: ["Formats"],
    auth: "none",
    handler: async () => ({ rules: FORMAT_RULES, presets: PRESET_FORMATS }),
  });

  route(r, ctx, {
    method: "post",
    path: "/formats/generate",
    summary: "Generate a format from players, time, ground and skill level",
    description: "Deterministic rule-based generator (seeded; pass `previousSeed` to regenerate). Name/tagline copy may be AI-written when OPENAI_API_KEY is configured — `aiGenerated` says which.",
    tags: ["Formats", "AI"],
    auth: "optional",
    status: 200,
    body: GenerateFormatRequest,
    handler: async ({ body }) => {
      const seed = body.previousSeed !== undefined ? body.previousSeed + 1 : body.input.seed;
      const format = generateFormat(body.input, seed);
      return { ...(await aiCopy(ctx, format)), aiAvailable: ctx.ai.enabled };
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/formats/validate",
    summary: "Validate a hand-built rule set (conflicts, prerequisites, player/over limits)",
    tags: ["Formats"],
    auth: "none",
    status: 200,
    body: z.object({ ruleIds: z.array(z.string()).max(12), playersPerSide: z.number().int().min(2).max(15), oversPerInnings: z.number().int().min(1).max(50) }),
    handler: async ({ body }) => {
      const built = buildFormatFromRules({ name: "Custom", ruleIds: body.ruleIds, playersPerSide: body.playersPerSide, oversPerInnings: body.oversPerInnings });
      return { validation: built.validation, preview: { ...built, validation: undefined } };
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/formats",
    summary: "Browse saved community formats",
    tags: ["Formats"],
    auth: "optional",
    query: FormatListQuery,
    handler: async ({ query, user }) => {
      const w = new Where();
      if (query.mine) {
        if (!user) throw forbidden("Sign in to list your formats");
        w.add("f.creator_id = ?", user.id);
      } else w.add("f.is_public");
      w.addIf(query.q, "(f.name ilike ? or f.description ilike ?)", `%${query.q}%`, `%${query.q}%`);
      w.addIf(query.players, "f.players_per_side = ?", query.players);
      w.addIf(query.maxOvers, "f.overs_per_innings <= ?", query.maxOvers);
      const order = query.sort === "recent" ? "f.created_at desc" : query.sort === "rating" ? "f.rating_avg desc nulls last, f.rating_count desc" : "f.times_played desc, f.rating_count desc, f.created_at desc";
      return paginate(ctx.pool, query, `${FORMAT_SQL} ${w.sql} order by ${order}`, `select count(*) from public.custom_formats f ${w.sql}`, w.params);
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/formats",
    summary: "Save a format to the library",
    tags: ["Formats"],
    body: SaveFormatInput,
    handler: async ({ user, body, req }) => {
      const validation = validateRuleSet(body.ruleIds, { playersPerSide: body.playersPerSide, oversPerInnings: body.oversPerInnings });
      if (!validation.ok) throw unprocessable("Rule set is not valid", validation);
      const f = await insert(ctx.pool, "public.custom_formats", {
        creatorId: user!.id,
        name: body.name,
        tagline: body.tagline ?? null,
        description: body.description,
        playersPerSide: body.playersPerSide,
        oversPerInnings: body.oversPerInnings,
        ballsPerOver: body.ballsPerOver,
        maxOversPerBowler: body.maxOversPerBowler,
        ruleIds: body.ruleIds,
        modifiers: JSON.stringify(body.modifiers),
        generatorInput: body.generatorInput ? JSON.stringify(body.generatorInput) : null,
        generatorSeed: body.generatorInput?.seed ?? null,
        isPublic: body.isPublic,
      });
      await audit(ctx.pool, { actorId: user!.id, action: "format.create", entityType: "custom_format", entityId: (f as { id: string }).id, after: body, req });
      return f;
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/formats/:id",
    summary: "Saved format detail with resolved rules",
    tags: ["Formats"],
    auth: "optional",
    params: IdParams,
    handler: async ({ params, user }) => {
      const f = await one<{ id: string; isPublic: boolean; creatorId: string; ruleIds: string[]; playersPerSide: number; oversPerInnings: number; name: string; tagline: string | null }>(ctx.pool, `${FORMAT_SQL} where f.id = $1`, [params.id]);
      if (!f || (!f.isPublic && f.creatorId !== user?.id)) throw notFound("Format");
      const resolved = buildFormatFromRules({ name: f.name, tagline: f.tagline ?? undefined, ruleIds: f.ruleIds, playersPerSide: f.playersPerSide, oversPerInnings: f.oversPerInnings });
      const ratings = await many(ctx.pool, "select r.rating, r.comment, r.created_at, u.full_name from public.format_ratings r join public.users u on u.id = r.user_id where r.format_id = $1 order by r.created_at desc limit 20", [params.id]);
      return { ...f, rules: resolved.rules, explanation: resolved.explanation, ratings };
    },
  });

  route(r, ctx, {
    method: "patch",
    path: "/formats/:id",
    summary: "Update your saved format",
    tags: ["Formats"],
    params: IdParams,
    body: UpdateFormatInput,
    handler: async ({ params, user, body }) => {
      await requireOwner(ctx.pool, "public.custom_formats", params.id, "creator_id", user!, "Format");
      const { modifiers, generatorInput, ...rest } = body;
      return updateById(ctx.pool, "public.custom_formats", params.id, { ...rest, modifiers: modifiers ? JSON.stringify(modifiers) : undefined, generatorInput: generatorInput ? JSON.stringify(generatorInput) : undefined });
    },
  });

  route(r, ctx, {
    method: "delete",
    path: "/formats/:id",
    summary: "Delete your saved format",
    tags: ["Formats"],
    params: IdParams,
    handler: async ({ params, user }) => {
      await requireOwner(ctx.pool, "public.custom_formats", params.id, "creator_id", user!, "Format");
      await ctx.pool.query("delete from public.custom_formats where id = $1", [params.id]);
      return null;
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/formats/:id/rate",
    summary: "Rate a format you have played",
    tags: ["Formats"],
    status: 200,
    params: IdParams,
    body: RateFormatInput,
    handler: async ({ params, user, body }) => {
      await ctx.pool.query("insert into public.format_ratings (format_id, user_id, rating, comment) values ($1, $2, $3, $4) on conflict (format_id, user_id) do update set rating = excluded.rating, comment = excluded.comment, created_at = now()", [params.id, user!.id, body.rating, body.comment ?? null]);
      return one(ctx.pool, "select rating_avg, rating_count from public.custom_formats where id = $1", [params.id]);
    },
  });

  return r;
}
