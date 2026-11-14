import { createRemoteJWKSet, jwtVerify, SignJWT, type JWTPayload } from "jose";
import type { Env } from "../config/env";
import { unauthorized } from "../lib/errors";

export interface AccessClaims {
  sub: string;
  email: string | null;
  role: string | null;
  userMetadata: Record<string, unknown>;
  emailVerified: boolean;
}

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;
let jwksUrl: string | null = null;

/**
 * Verify a Supabase access token. Supports the HS256 project secret (SUPABASE_JWT_SECRET) and the
 * asymmetric JWKS endpoint of newer projects (derived from SUPABASE_URL). Tokens are never trusted unverified.
 */
export async function verifyAccessToken(env: Env, token: string): Promise<AccessClaims> {
  let payload: JWTPayload;
  try {
    if (env.AUTH_PROVIDER === "local") {
      const secret = new TextEncoder().encode(env.LOCAL_AUTH_JWT_SECRET);
      ({ payload } = await jwtVerify(token, secret, { algorithms: ["HS256"], issuer: LOCAL_ISSUER }));
    } else if (env.SUPABASE_JWT_SECRET) {
      const secret = new TextEncoder().encode(env.SUPABASE_JWT_SECRET);
      ({ payload } = await jwtVerify(token, secret, { algorithms: ["HS256"] }));
    } else if (env.SUPABASE_URL) {
      const url = `${env.SUPABASE_URL.replace(/\/$/, "")}/auth/v1/.well-known/jwks.json`;
      if (!jwks || jwksUrl !== url) {
        jwks = createRemoteJWKSet(new URL(url));
        jwksUrl = url;
      }
      ({ payload } = await jwtVerify(token, jwks));
    } else {
      throw unauthorized("Authentication is not configured on the server (set SUPABASE_JWT_SECRET or SUPABASE_URL)");
    }
  } catch (err) {
    if (err instanceof Error && err.name === "HttpError") throw err;
    throw unauthorized("Invalid or expired session token");
  }
  if (!payload.sub) throw unauthorized("Token has no subject");
  const meta = (payload.user_metadata as Record<string, unknown> | undefined) ?? {};
  return {
    sub: payload.sub,
    email: typeof payload.email === "string" ? payload.email.toLowerCase() : null,
    role: typeof payload.role === "string" ? payload.role : null,
    userMetadata: meta,
    emailVerified: Boolean((meta as { email_verified?: boolean }).email_verified) || typeof payload.email === "string",
  };
}

/** Used by integration tests (and local tooling) to mint HS256 tokens compatible with verifyAccessToken. */
export async function signTestToken(secret: string, claims: { sub: string; email: string; user_metadata?: Record<string, unknown>; expiresIn?: string }): Promise<string> {
  return new SignJWT({ email: claims.email, role: "authenticated", user_metadata: claims.user_metadata ?? {}, aud: "authenticated" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setExpirationTime(claims.expiresIn ?? "1h")
    .sign(new TextEncoder().encode(secret));
}

export const LOCAL_ISSUER = "smart-cricket-local-auth";

/** Session token for the development-only local auth provider (see modules/auth/local.ts). */
export async function signLocalToken(env: Env, claims: { sub: string; email: string; emailVerified: boolean; expiresIn?: string }): Promise<{ token: string; expiresAt: string }> {
  const expiresIn = claims.expiresIn ?? "7d";
  const token = await new SignJWT({ email: claims.email, role: "authenticated", aud: "authenticated", user_metadata: { email_verified: claims.emailVerified } })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(LOCAL_ISSUER)
    .setSubject(claims.sub)
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(new TextEncoder().encode(env.LOCAL_AUTH_JWT_SECRET));
  const seconds = expiresIn.endsWith("d") ? Number(expiresIn.slice(0, -1)) * 86_400 : expiresIn.endsWith("h") ? Number(expiresIn.slice(0, -1)) * 3600 : 3600;
  return { token, expiresAt: new Date(Date.now() + seconds * 1000).toISOString() };
}
