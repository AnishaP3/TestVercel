import type { UserRole } from "@smart-cricket/types";
import { RegistrationMetadata } from "@smart-cricket/types";
import { adminEmails, type Env } from "../config/env";
import type { Db } from "../db/pool";
import { many, one } from "../db/sql";
import type { AccessClaims } from "./jwt";

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  roles: UserRole[];
  status: "active" | "deactivated" | "suspended" | "deleted";
  isMinor: boolean;
  onboardingCompleted: boolean;
  emailVerified: boolean;
}

interface UserRow {
  id: string;
  email: string;
  fullName: string;
  status: AuthUser["status"];
  isMinor: boolean;
  onboardingCompleted: boolean;
  emailVerified: boolean;
}

export async function loadUser(db: Db, id: string): Promise<AuthUser | null> {
  const row = await one<UserRow>(db, "select id, email, full_name, status, is_minor, onboarding_completed, email_verified from public.users where id = $1", [id]);
  if (!row) return null;
  const roles = await many<{ role: UserRole }>(db, "select role from public.user_roles where user_id = $1 order by role", [id]);
  return { ...row, roles: roles.map((r) => r.role) };
}

/**
 * Ensure a public.users row exists for the verified token subject. On Supabase the database trigger does this
 * at sign-up; this path covers plain PostgreSQL deployments and users created before the trigger existed.
 * Registration metadata is validated with the same schema the web app uses.
 */
export async function syncUserFromClaims(db: Db, env: Env, claims: AccessClaims): Promise<AuthUser> {
  const existing = await loadUser(db, claims.sub);
  const meta = RegistrationMetadata.partial().safeParse(claims.userMetadata);
  const m = meta.success ? meta.data : {};

  if (!existing) {
    if (!claims.email) throw new Error("Cannot create a user without an email claim");
    await db.query(
      `insert into public.users (id, email, full_name, phone, country, country_code, state, state_code, city, language, date_of_birth, email_verified)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       on conflict (id) do update set email = excluded.email, email_verified = public.users.email_verified or excluded.email_verified`,
      [
        claims.sub,
        claims.email,
        m.fullName ?? claims.email.split("@")[0],
        m.phone ?? null,
        m.country ?? null,
        m.countryCode ?? null,
        m.state ?? null,
        m.stateCode ?? null,
        m.city ?? null,
        m.language ?? "en",
        m.dateOfBirth ?? null,
        claims.emailVerified,
      ],
    );
    for (const role of m.roles ?? []) {
      await db.query("insert into public.user_roles (user_id, role) values ($1, $2) on conflict do nothing", [claims.sub, role]);
    }
  } else if (existing.email !== claims.email && claims.email) {
    await db.query("update public.users set email = $2 where id = $1", [claims.sub, claims.email]);
  }

  if (claims.email && adminEmails(env).has(claims.email)) {
    await db.query("insert into public.user_roles (user_id, role) values ($1, 'administrator') on conflict do nothing", [claims.sub]);
  }
  const user = await loadUser(db, claims.sub);
  if (!user) throw new Error("User sync failed");
  return user;
}

export function hasRole(user: AuthUser | null | undefined, ...roles: UserRole[]): boolean {
  if (!user) return false;
  if (user.roles.includes("administrator")) return true;
  return roles.some((r) => user.roles.includes(r));
}

export function isAdmin(user: AuthUser | null | undefined): boolean {
  return Boolean(user?.roles.includes("administrator"));
}
