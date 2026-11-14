import type { RegisterInput } from "@smart-cricket/types";
import { api } from "../api";
import type { AuthClient, ForgotPasswordResult, SignUpResult } from "./provider";

const STORAGE_KEY = "sc.local.session";
const COOKIE = "sc_token";

interface StoredSession {
  token: string;
  expiresAt: string | null;
}

interface SessionPayload {
  user: { id: string; emailVerified: boolean };
  session: { token: string; expiresAt: string | null };
}

function readSession(): StoredSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSession;
    if (parsed.expiresAt && new Date(parsed.expiresAt).getTime() < Date.now()) {
      clearSession();
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeSession(session: StoredSession) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  const maxAge = session.expiresAt ? Math.max(0, Math.floor((new Date(session.expiresAt).getTime() - Date.now()) / 1000)) : 60 * 60 * 24 * 7;
  // A non-HttpOnly cookie mirrors the token so middleware can redirect unauthenticated users early.
  document.cookie = `${COOKIE}=${encodeURIComponent(session.token)}; Path=/; Max-Age=${maxAge}; SameSite=Lax`;
}

function clearSession() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(STORAGE_KEY);
  document.cookie = `${COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
}

/**
 * Development-only provider backed by the API's `/auth/local/*` routes. No e-mail is sent: verification
 * and reset links are returned by the API and surfaced in the UI, clearly labelled as development links.
 */
export function createLocalAuthClient(): AuthClient {
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());

  const adopt = (payload: SessionPayload) => {
    writeSession({ token: payload.session.token, expiresAt: payload.session.expiresAt });
    emit();
  };

  return {
    kind: "local",
    async getToken() {
      return readSession()?.token ?? null;
    },
    async signIn(email, password) {
      const res = await api.post<SessionPayload>("/auth/local/login", { email, password }, { token: null });
      adopt(res.data);
    },
    async signUp(input: RegisterInput): Promise<SignUpResult> {
      const res = await api.post<SessionPayload & { emailVerification: { required: boolean; delivered: boolean; devVerificationUrl?: string } }>("/auth/local/register", input, { token: null });
      adopt(res.data);
      return { emailVerificationRequired: res.data.emailVerification.required, devVerificationUrl: res.data.emailVerification.devVerificationUrl, signedIn: true };
    },
    async signOut() {
      clearSession();
      emit();
    },
    async verifyEmail(token) {
      const res = await api.post<SessionPayload>("/auth/local/verify-email", { token }, { token: null });
      adopt(res.data);
    },
    async resendVerification() {
      const res = await api.post<{ alreadyVerified: boolean; devVerificationUrl?: string }>("/auth/local/resend-verification", {});
      return res.data;
    },
    async forgotPassword(email): Promise<ForgotPasswordResult> {
      const res = await api.post<ForgotPasswordResult>("/auth/local/forgot-password", { email }, { token: null });
      return res.data;
    },
    async resetPassword(token, password) {
      const res = await api.post<SessionPayload>("/auth/local/reset-password", { token, password }, { token: null });
      adopt(res.data);
    },
    async changePassword(currentPassword, newPassword) {
      await api.post("/auth/local/change-password", { currentPassword, newPassword });
    },
    async syncProfile() {
      // The local provider creates the application profile during registration; nothing to sync.
    },
    onChange(listener) {
      listeners.add(listener);
      const storage = (e: StorageEvent) => {
        if (e.key === STORAGE_KEY) listener();
      };
      window.addEventListener("storage", storage);
      return () => {
        listeners.delete(listener);
        window.removeEventListener("storage", storage);
      };
    },
  };
}
