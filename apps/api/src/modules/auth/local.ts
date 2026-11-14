import { Router } from "express";
import { z } from "zod";
import { LoginInput, PasswordSchema, RegisterInput } from "@smart-cricket/types";
import { signLocalToken } from "../../auth/jwt";
import { loadUser } from "../../auth/users";
import { adminEmails } from "../../config/env";
import type { AppContext } from "../../context";
import { withTransaction } from "../../db/pool";
import { one, scalar } from "../../db/sql";
import { audit } from "../../lib/audit";
import { badRequest, conflict, unauthorized } from "../../lib/errors";
import { route } from "../../lib/route";

/**
 * DEVELOPMENT-ONLY authentication provider (AUTH_PROVIDER=local).
 *
 * Mirrors the Supabase Auth flows the web app uses in production — registration with role selection,
 * e-mail verification, login, password reset — so the product can be exercised end-to-end on a laptop
 * without external services. Because no e-mail is sent in this mode, verification and reset links are
 * returned in the API response (and clearly labelled as development links by the UI).
 * getEnv() refuses this provider when NODE_ENV=production.
 */
export function localAuthRouter(ctx: AppContext): Router {
  const r = Router();
  const base = ctx.env.WEB_BASE_URL.replace(/\/$/, "");

  route(r, ctx, {
    method: "post",
    path: "/auth/local/register",
    summary: "[local provider] Register with e-mail, password, roles and location",
    tags: ["Auth (local provider)"],
    auth: "none",
    status: 201,
    body: RegisterInput,
    handler: async ({ body, req }) => {
      const existing = await scalar<string | null>(ctx.pool, "select id from public.users where email = $1", [body.email]);
      if (existing) throw conflict("An account with this e-mail already exists. Sign in instead.");
      const result = await withTransaction(ctx.pool, async (tx) => {
        const user = await one<{ id: string }>(
          tx,
          `insert into public.users (email, full_name, phone, country, country_code, state, state_code, city, language, date_of_birth, email_verified)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, false) returning id`,
          [body.email, body.fullName, body.phone, body.country, body.countryCode, body.state ?? null, body.stateCode ?? null, body.city ?? null, body.language, body.dateOfBirth ?? null],
        );
        const id = user!.id;
        for (const role of body.roles) await tx.query("insert into public.user_roles (user_id, role) values ($1, $2) on conflict do nothing", [id, role]);
        if (adminEmails(ctx.env).has(body.email)) await tx.query("insert into public.user_roles (user_id, role) values ($1, 'administrator') on conflict do nothing", [id]);
        await tx.query("insert into public.local_auth_credentials (user_id, email, password_hash) values ($1, $2, public.local_auth_hash_password($3))", [id, body.email, body.password]);
        const token = await scalar<string>(tx, "insert into public.local_auth_tokens (user_id, purpose, expires_at) values ($1, 'verify_email', now() + interval '24 hours') returning token", [id]);
        await audit(tx, { actorId: id, action: "auth.local.register", entityType: "user", entityId: id, after: { roles: body.roles }, req });
        return { id, token };
      });
      const user = await loadUser(ctx.pool, result.id);
      const session = await signLocalToken(ctx.env, { sub: result.id, email: body.email, emailVerified: false });
      return {
        user,
        session,
        emailVerification: {
          required: true,
          delivered: false,
          note: "Local development provider: no e-mail is sent. Use the link below to verify this account.",
          devVerificationUrl: `${base}/auth/verify?token=${result.token}`,
        },
      };
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/auth/local/login",
    summary: "[local provider] Sign in with e-mail and password",
    tags: ["Auth (local provider)"],
    auth: "none",
    status: 200,
    body: LoginInput,
    handler: async ({ body, req }) => {
      const userId = await scalar<string | null>(ctx.pool, "select public.local_auth_verify_password($1, $2)", [body.email, body.password]);
      if (!userId) throw unauthorized("Incorrect e-mail or password");
      const user = await loadUser(ctx.pool, userId);
      if (!user) throw unauthorized("Incorrect e-mail or password");
      if (user.status === "suspended" || user.status === "deleted") throw unauthorized(`This account is ${user.status}`);
      if (user.status === "deactivated") await ctx.pool.query("update public.users set status = 'active' where id = $1", [userId]);
      await ctx.pool.query("update public.users set last_seen_at = now() where id = $1", [userId]);
      await audit(ctx.pool, { actorId: userId, action: "auth.local.login", entityType: "user", entityId: userId, req });
      const session = await signLocalToken(ctx.env, { sub: userId, email: user.email, emailVerified: user.emailVerified });
      return { user: { ...user, status: "active" }, session };
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/auth/local/verify-email",
    summary: "[local provider] Confirm an e-mail address with a verification token",
    tags: ["Auth (local provider)"],
    auth: "none",
    status: 200,
    body: z.object({ token: z.string().min(10) }),
    handler: async ({ body }) => {
      const row = await one<{ userId: string }>(ctx.pool, "update public.local_auth_tokens set used_at = now() where token = $1 and purpose = 'verify_email' and used_at is null and expires_at > now() returning user_id", [body.token]);
      if (!row) throw badRequest("This verification link is invalid or has expired. Request a new one from the sign-in page.");
      await ctx.pool.query("update public.users set email_verified = true where id = $1", [row.userId]);
      const user = await loadUser(ctx.pool, row.userId);
      const session = await signLocalToken(ctx.env, { sub: row.userId, email: user!.email, emailVerified: true });
      return { user, session };
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/auth/local/resend-verification",
    summary: "[local provider] Issue a fresh e-mail verification link for the signed-in user",
    tags: ["Auth (local provider)"],
    status: 200,
    handler: async ({ user }) => {
      if (user!.emailVerified) return { alreadyVerified: true };
      const token = await scalar<string>(ctx.pool, "insert into public.local_auth_tokens (user_id, purpose, expires_at) values ($1, 'verify_email', now() + interval '24 hours') returning token", [user!.id]);
      return { alreadyVerified: false, delivered: false, devVerificationUrl: `${base}/auth/verify?token=${token}` };
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/auth/local/forgot-password",
    summary: "[local provider] Request a password reset link",
    description: "Always returns 200 so e-mail addresses cannot be enumerated. In local mode the reset link is included when the account exists.",
    tags: ["Auth (local provider)"],
    auth: "none",
    status: 200,
    body: z.object({ email: z.string().trim().email().toLowerCase() }),
    handler: async ({ body }) => {
      const userId = await scalar<string | null>(ctx.pool, "select user_id from public.local_auth_credentials where email = $1", [body.email]);
      if (!userId) return { accepted: true, delivered: false };
      const token = await scalar<string>(ctx.pool, "insert into public.local_auth_tokens (user_id, purpose, expires_at) values ($1, 'reset_password', now() + interval '1 hour') returning token", [userId]);
      return { accepted: true, delivered: false, note: "Local development provider: no e-mail is sent.", devResetUrl: `${base}/auth/reset-password?token=${token}` };
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/auth/local/reset-password",
    summary: "[local provider] Set a new password with a reset token",
    tags: ["Auth (local provider)"],
    auth: "none",
    status: 200,
    body: z.object({ token: z.string().min(10), password: PasswordSchema }),
    handler: async ({ body, req }) => {
      const row = await one<{ userId: string }>(ctx.pool, "update public.local_auth_tokens set used_at = now() where token = $1 and purpose = 'reset_password' and used_at is null and expires_at > now() returning user_id", [body.token]);
      if (!row) throw badRequest("This reset link is invalid or has expired. Request a new one.");
      await ctx.pool.query("update public.local_auth_credentials set password_hash = public.local_auth_hash_password($2) where user_id = $1", [row.userId, body.password]);
      await audit(ctx.pool, { actorId: row.userId, action: "auth.local.password_reset", entityType: "user", entityId: row.userId, req });
      const user = await loadUser(ctx.pool, row.userId);
      const session = await signLocalToken(ctx.env, { sub: row.userId, email: user!.email, emailVerified: user!.emailVerified });
      return { user, session };
    },
  });

  route(r, ctx, {
    method: "post",
    path: "/auth/local/change-password",
    summary: "[local provider] Change the password of the signed-in user",
    tags: ["Auth (local provider)"],
    status: 200,
    body: z.object({ currentPassword: z.string().min(1), newPassword: PasswordSchema }),
    handler: async ({ user, body, req }) => {
      const ok = await scalar<string | null>(ctx.pool, "select public.local_auth_verify_password($1, $2)", [user!.email, body.currentPassword]);
      if (!ok) throw unauthorized("Current password is incorrect");
      await ctx.pool.query("update public.local_auth_credentials set password_hash = public.local_auth_hash_password($2) where user_id = $1", [user!.id, body.newPassword]);
      await audit(ctx.pool, { actorId: user!.id, action: "auth.local.password_change", entityType: "user", entityId: user!.id, req });
      return { changed: true };
    },
  });

  return r;
}
