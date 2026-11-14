import type { Request } from "express";
import type { AppContext } from "../context";
import { unauthorized } from "../lib/errors";
import { verifyAccessToken } from "./jwt";
import { loadUser, syncUserFromClaims, type AuthUser } from "./users";

/** Per-request cache so a token is verified once even when several helpers ask for the user. */
const resolved = new WeakMap<Request, AuthUser | null>();

/** Resolve the current user from the Bearer token. "optional" tolerates a missing header but never a bad token. */
export async function authenticate(ctx: AppContext, req: Request, mode: "none" | "optional" | "required"): Promise<AuthUser | null> {
  if (mode === "none") return null;
  if (resolved.has(req)) return resolved.get(req) ?? null;
  // EventSource cannot set headers, so SSE endpoints may receive the token as ?access_token=.
  const header = req.headers.authorization ?? (typeof req.query.access_token === "string" && req.path.endsWith("/stream") ? `Bearer ${req.query.access_token}` : undefined);
  if (!header) {
    if (mode === "optional") {
      resolved.set(req, null);
      return null;
    }
    throw unauthorized();
  }
  const [scheme, token] = header.split(" ");
  if (scheme?.toLowerCase() !== "bearer" || !token) throw unauthorized("Malformed Authorization header");
  const claims = await verifyAccessToken(ctx.env, token);
  let user = await loadUser(ctx.pool, claims.sub);
  if (!user) user = await syncUserFromClaims(ctx.pool, ctx.env, claims);
  if (user.status === "suspended" || user.status === "deleted") throw unauthorized(`This account is ${user.status}`);
  resolved.set(req, user);
  return user;
}
