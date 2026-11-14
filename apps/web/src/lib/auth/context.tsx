"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import type { UserRole } from "@smart-cricket/types";
import { api, ApiError, setTokenResolver } from "../api";
import { createLocalAuthClient } from "./local";
import { AUTH_PROVIDER, type AuthClient } from "./provider";

export interface CurrentUser {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  avatarUrl: string | null;
  country: string | null;
  countryCode: string | null;
  state: string | null;
  stateCode: string | null;
  city: string | null;
  language: string;
  dateOfBirth: string | null;
  isMinor: boolean;
  status: string;
  roles: UserRole[];
  emailVerified: boolean;
  onboardingCompleted: boolean;
  createdAt: string;
  playerProfile: Record<string, unknown> | null;
  teams: { id: string; name: string; shortName: string | null; logoUrl: string | null; role: string }[];
  unreadNotifications: number;
}

interface AuthContextValue {
  client: AuthClient;
  user: CurrentUser | null;
  /** True until the first session check has finished. */
  loading: boolean;
  refresh(): Promise<CurrentUser | null>;
  signOut(): Promise<void>;
  hasRole(...roles: UserRole[]): boolean;
  isAdmin: boolean;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

let singleton: AuthClient | null = null;
function getClient(): AuthClient {
  if (singleton) return singleton;
  if (AUTH_PROVIDER === "supabase") {
    // Loaded lazily so the local provider never bundles Supabase credentials checks.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { createSupabaseAuthClient } = require("./supabase") as typeof import("./supabase");
    singleton = createSupabaseAuthClient();
  } else {
    singleton = createLocalAuthClient();
  }
  // Install the resolver as soon as the client exists (synchronously, during render) so that data hooks in
  // child components — whose effects run *before* this provider's effects — already send the bearer token.
  setTokenResolver(() => singleton!.getToken());
  return singleton;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const client = React.useMemo(getClient, []);
  const [user, setUser] = React.useState<CurrentUser | null>(null);
  const [loading, setLoading] = React.useState(true);
  const router = useRouter();

  const refresh = React.useCallback(async () => {
    const token = await client.getToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return null;
    }
    try {
      const res = await api.get<CurrentUser>("/auth/me");
      setUser(res.data);
      return res.data;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        await client.signOut().catch(() => {});
        setUser(null);
      }
      return null;
    } finally {
      setLoading(false);
    }
  }, [client]);

  React.useEffect(() => {
    void refresh();
    return client.onChange(() => {
      void refresh();
    });
  }, [client, refresh]);

  const signOut = React.useCallback(async () => {
    await client.signOut();
    setUser(null);
    router.push("/");
    router.refresh();
  }, [client, router]);

  const value = React.useMemo<AuthContextValue>(
    () => ({
      client,
      user,
      loading,
      refresh,
      signOut,
      hasRole: (...roles) => Boolean(user && (user.roles.includes("administrator") || roles.some((r) => user.roles.includes(r)))),
      isAdmin: Boolean(user?.roles.includes("administrator")),
    }),
    [client, user, loading, refresh, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within <AuthProvider>");
  return ctx;
}

/** Identity of the signed-in user ("" while anonymous or still loading); safe outside the provider. */
export function useAuthUserId(): string {
  const ctx = React.useContext(AuthContext);
  return ctx?.user?.id ?? "";
}
