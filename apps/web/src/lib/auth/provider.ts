import type { RegisterInput, RegistrationMetadata } from "@smart-cricket/types";

/**
 * Authentication provider abstraction.
 *
 * - `supabase`: production provider. Supabase Auth owns sessions, e-mail verification and password resets;
 *   the API verifies the Supabase access token.
 * - `local`: development-only provider served by the API itself (`/auth/local/*`). It exists so the whole
 *   product can run offline without Supabase credentials. The API refuses to start with it in production.
 *
 * Only the anon/public key is ever used in the browser. Service-role credentials never reach the client.
 */
export type AuthProviderKind = "local" | "supabase";

export interface SignUpResult {
  /** True when the user must verify their e-mail before signing in. */
  emailVerificationRequired: boolean;
  /** Local provider only: no e-mail is delivered, so the verification link is shown in the UI. */
  devVerificationUrl?: string;
  /** True when a session was created immediately (local provider signs the user in on registration). */
  signedIn: boolean;
}

export interface ForgotPasswordResult {
  accepted: boolean;
  devResetUrl?: string;
  note?: string;
}

export interface AuthClient {
  readonly kind: AuthProviderKind;
  getToken(): Promise<string | null>;
  signIn(email: string, password: string): Promise<void>;
  signUp(input: RegisterInput): Promise<SignUpResult>;
  signOut(): Promise<void>;
  verifyEmail(token: string): Promise<void>;
  resendVerification(): Promise<{ alreadyVerified: boolean; devVerificationUrl?: string }>;
  forgotPassword(email: string): Promise<ForgotPasswordResult>;
  resetPassword(token: string, password: string): Promise<void>;
  changePassword(currentPassword: string, newPassword: string): Promise<void>;
  /** Called after sign-in so the API can create/refresh the application profile (Supabase only). */
  syncProfile(metadata?: Partial<RegistrationMetadata>): Promise<void>;
  onChange(listener: () => void): () => void;
}

export const AUTH_PROVIDER: AuthProviderKind = process.env.NEXT_PUBLIC_AUTH_PROVIDER === "supabase" || (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_AUTH_PROVIDER !== "local") ? "supabase" : "local";
