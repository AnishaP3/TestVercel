import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { RegisterInput, RegistrationMetadata } from "@smart-cricket/types";
import { api } from "../api";
import { SITE_URL } from "../utils";
import type { AuthClient, ForgotPasswordResult, SignUpResult } from "./provider";

const COOKIE = "sc_token";

/**
 * Production provider: Supabase Auth owns credentials, e-mail verification and password resets.
 * Only the public anon key is used here — the service-role key never reaches the browser.
 */
export function createSupabaseAuthClient(): AuthClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) throw new Error("NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are required for the Supabase auth provider.");
  const supabase: SupabaseClient = createClient(url, anon, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  console.log("SUPABASE_URL = ", process.env.NEXT_PUBLIC_SUPABASE_URL);
  console.log("API_URL = ", process.env.NEXT_PUBLIC_API_URL);
  const listeners = new Set<() => void>();

  const mirrorCookie = (token: string | null, expiresAt?: number) => {
    if (typeof document === "undefined") return;
    if (!token) {
      document.cookie = `${COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
      return;
    }
    const maxAge = expiresAt ? Math.max(0, expiresAt - Math.floor(Date.now() / 1000)) : 3600;
    document.cookie = `${COOKIE}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAge}; SameSite=Lax`;
  };

  supabase.auth.onAuthStateChange((_event, session) => {
    mirrorCookie(session?.access_token ?? null, session?.expires_at);
    listeners.forEach((l) => l());
  });

  return {
    kind: "supabase",
    async getToken() {
      const { data } = await supabase.auth.getSession();
      return data.session?.access_token ?? null;
    },
    async signIn(email, password) {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw new Error(error.message);
      await api.post("/auth/sync", {});
    },
    async signUp(input: RegisterInput): Promise<SignUpResult> {
      const { email, password, acceptTerms: _accept, ...metadata } = input;
      const { data, error } = await supabase.auth.signUp({ email, password, options: { data: metadata, emailRedirectTo: `${SITE_URL}/auth/callback` } });
      if (error) throw new Error(error.message);
      const signedIn = Boolean(data.session);
      if (signedIn) await api.post("/auth/sync", { metadata });
      return { emailVerificationRequired: !signedIn, signedIn };
    },
    async signOut() {
      await supabase.auth.signOut();
      mirrorCookie(null);
    },
    async verifyEmail() {
      // Supabase verifies via the e-mail link (handled on /auth/callback); nothing to do client-side.
    },
    async resendVerification() {
      const { data } = await supabase.auth.getUser();
      if (data.user?.email_confirmed_at) return { alreadyVerified: true };
      if (data.user?.email) await supabase.auth.resend({ type: "signup", email: data.user.email });
      return { alreadyVerified: false };
    },
    async forgotPassword(email): Promise<ForgotPasswordResult> {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${SITE_URL}/auth/reset-password` });
      if (error) throw new Error(error.message);
      return { accepted: true };
    },
    async resetPassword(_token, password) {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw new Error(error.message);
    },
    async changePassword(_current, newPassword) {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw new Error(error.message);
    },
    async syncProfile(metadata?: Partial<RegistrationMetadata>) {
      await api.post("/auth/sync", { metadata });
    },
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
