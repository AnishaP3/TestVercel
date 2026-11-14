import { Router } from "express";
import { z } from "zod";
import { AddRoleInput, RegistrationMetadata, UpdateUserInput } from "@smart-cricket/types";
import { verifyAccessToken } from "../../auth/jwt";
import { loadUser, syncUserFromClaims } from "../../auth/users";
import type { AppContext } from "../../context";
import { one, updateById } from "../../db/sql";
import { audit } from "../../lib/audit";
import { badRequest, notFound, unauthorized } from "../../lib/errors";
import { route } from "../../lib/route";
import { localAuthRouter } from "./local";

const SyncInput = z.object({ metadata: RegistrationMetadata.partial().optional() });

/**
 * Authentication is performed by Supabase Auth in the browser (email verification, password reset, sessions).
 * The API verifies access tokens and owns the application profile (`public.users` + roles).
 */
export function authRouter(ctx: AppContext): Router {
  const r = Router();

  route(r, ctx, {
    method: "get",
    path: "/auth/provider",
    summary: "Which authentication provider this deployment uses",
    description: "`supabase` in production. `local` is a development-only provider that runs without external services.",
    tags: ["Auth"],
    auth: "none",
    handler: async () => ({
      provider: ctx.env.AUTH_PROVIDER,
      developmentOnly: ctx.env.AUTH_PROVIDER === "local",
      emailDelivery: ctx.env.AUTH_PROVIDER === "supabase",
      supabaseUrl: ctx.env.AUTH_PROVIDER === "supabase" ? (ctx.env.SUPABASE_URL ?? null) : null,
    }),
  });

  if (ctx.env.AUTH_PROVIDER === "local") r.use(localAuthRouter(ctx));

  route(r, ctx, {
    method: "post",
    path: "/auth/sync",
    summary: "Create or refresh the application profile for the signed-in Supabase user",
    description: "Idempotent. Call after sign-up/sign-in. Registration metadata (roles, phone, location) is validated with the shared schema.",
    tags: ["Auth"],
    auth: "none",
    status: 200,
    body: SyncInput,
    handler: async ({ req, body }) => {
      const header = req.headers.authorization;
      if (!header?.startsWith("Bearer ")) throw unauthorized();
      const claims = await verifyAccessToken(ctx.env, header.slice(7));
      const merged = { ...claims, userMetadata: { ...claims.userMetadata, ...(body.metadata ?? {}) } };
      const user = await syncUserFromClaims(ctx.pool, ctx.env, merged);
      if (body.metadata) {
        const m = body.metadata;
        await updateById(ctx.pool, "public.users", user.id, {
          fullName: m.fullName,
          phone: m.phone,
          country: m.country,
          countryCode: m.countryCode,
          state: m.state,
          stateCode: m.stateCode,
          city: m.city,
          language: m.language,
          dateOfBirth: m.dateOfBirth,
        });
        for (const role of m.roles ?? []) await ctx.pool.query("insert into public.user_roles (user_id, role) values ($1, $2) on conflict do nothing", [user.id, role]);
      }
      await audit(ctx.pool, { actorId: user.id, action: "auth.sync", entityType: "user", entityId: user.id, req });
      return loadUser(ctx.pool, user.id);
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/auth/me",
    summary: "Current user profile, roles and onboarding state",
    tags: ["Auth"],
    handler: async ({ user }) => {
      const profile = await one(ctx.pool, "select * from public.users where id = $1", [user!.id]);
      const player = await one(ctx.pool, "select * from public.player_profiles where user_id = $1", [user!.id]);
      const teams = await ctx.pool.query(
        `select t.id, t.name, t.short_name, t.logo_url, tm.role from public.team_members tm join public.teams t on t.id = tm.team_id where tm.user_id = $1 and tm.status = 'active' order by t.name`,
        [user!.id],
      );
      const unread = await ctx.pool.query<{ n: number }>("select count(*)::int as n from public.notifications where user_id = $1 and read_at is null", [user!.id]);
      return { ...profile, roles: user!.roles, playerProfile: player, teams: teams.rows, unreadNotifications: unread.rows[0]?.n ?? 0 };
    },
  });

  route(r, ctx, {
    method: "patch",
    path: "/auth/me",
    summary: "Update own account details",
    tags: ["Auth"],
    body: UpdateUserInput,
    handler: async ({ user, body, req }) => {
      const before = await one(ctx.pool, "select * from public.users where id = $1", [user!.id]);
      const after = await updateById(ctx.pool, "public.users", user!.id, body);
      await audit(ctx.pool, { actorId: user!.id, action: "user.update", entityType: "user", entityId: user!.id, before, after, req });
      return after;
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/auth/roles",
    summary: "Add a self-assignable role to the current account",
    tags: ["Auth"],
    status: 200,
    body: AddRoleInput,
    handler: async ({ user, body, req }) => {
      await ctx.pool.query("insert into public.user_roles (user_id, role) values ($1, $2) on conflict do nothing", [user!.id, body.role]);
      await audit(ctx.pool, { actorId: user!.id, action: "user.role.add", entityType: "user", entityId: user!.id, after: { role: body.role }, req });
      return loadUser(ctx.pool, user!.id);
    },
  });

  route(r, ctx, {
    method: "delete",
    path: "/auth/roles/:role",
    summary: "Remove a role from the current account (at least one role must remain)",
    tags: ["Auth"],
    params: z.object({ role: AddRoleInput.shape.role }),
    handler: async ({ user, params, req }) => {
      if (user!.roles.length <= 1) throw badRequest("You must keep at least one role");
      await ctx.pool.query("delete from public.user_roles where user_id = $1 and role = $2", [user!.id, params.role]);
      await audit(ctx.pool, { actorId: user!.id, action: "user.role.remove", entityType: "user", entityId: user!.id, before: { role: params.role }, req });
      return loadUser(ctx.pool, user!.id);
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/auth/onboarding/complete",
    summary: "Mark onboarding as completed",
    tags: ["Auth"],
    status: 200,
    handler: async ({ user }) => updateById(ctx.pool, "public.users", user!.id, { onboardingCompleted: true }),
  });

  route(r, ctx, {
    method: "delete",
    path: "/auth/account",
    summary: "Deactivate own account (soft delete; data retained for match integrity)",
    tags: ["Auth"],
    handler: async ({ user, req }) => {
      const row = await updateById(ctx.pool, "public.users", user!.id, { status: "deactivated" });
      if (!row) throw notFound("User");
      await audit(ctx.pool, { actorId: user!.id, action: "user.deactivate", entityType: "user", entityId: user!.id, req });
      return null;
    },
  });

  return r;
}
