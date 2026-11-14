import { test as base, expect, type Page } from "@playwright/test";

export const API_URL = process.env.E2E_API_URL ?? "http://localhost:4000/api/v1";
export const DEMO_PASSWORD = "DemoPass123!";
export const DEMO = {
  tournamentId: "00000000-0000-4000-8000-000000000401",
  liveMatchId: "00000000-0000-4000-8000-000000000503",
  completedMatchId: "00000000-0000-4000-8000-000000000501",
  teamEaglesId: "00000000-0000-4000-8000-000000000201",
  venueRiverbendId: "00000000-0000-4000-8000-000000000301",
  arjun: "demo.arjun@smartcricket.demo", // player + team captain
  priya: "demo.priya@smartcricket.demo", // tournament organiser
  hassan: "demo.hassan@smartcricket.demo", // venue provider
} as const;

interface ApiState {
  reachable: boolean;
  localAuth: boolean;
  demoSeeded: boolean;
  reason: string | null;
}

let cached: ApiState | null = null;

/** Probe the API once per worker so dependent specs can skip with an honest reason instead of failing. */
export async function apiState(): Promise<ApiState> {
  if (cached) return cached;
  const state: ApiState = { reachable: false, localAuth: false, demoSeeded: false, reason: null };
  try {
    const health = await fetch(`${API_URL}/health`);
    state.reachable = health.ok;
    if (!health.ok) state.reason = `API responded ${health.status} at ${API_URL}`;
  } catch (err) {
    state.reason = `API unreachable at ${API_URL} (${(err as Error).message}). Start it with \`pnpm db:local\` + \`pnpm dev\`.`;
  }
  if (state.reachable) {
    try {
      const login = await fetch(`${API_URL}/auth/local/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: DEMO.arjun, password: DEMO_PASSWORD }) });
      state.localAuth = login.status !== 404;
      state.demoSeeded = login.ok;
      if (!state.localAuth) state.reason = "AUTH_PROVIDER is not `local` — signed-in journeys need the development auth provider or Supabase test credentials.";
      else if (!state.demoSeeded) state.reason = "Demo accounts are not seeded (run `pnpm db:seed`).";
    } catch (err) {
      state.reason = `Login probe failed: ${(err as Error).message}`;
    }
  }
  cached = state;
  return state;
}

/** Sign in through the real login form. */
export async function signIn(page: Page, email: string, next = "/dashboard") {
  await page.goto(`/auth/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel(/e-mail/i).fill(email);
  await page.getByLabel(/password/i).fill(DEMO_PASSWORD);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/auth/login"), { timeout: 20_000 });
}

export const test = base.extend<{ api: ApiState }>({
  // Playwright fixture (the callback is named `provide` so the React rules-of-hooks heuristic does not misfire).
  api: async ({}, provide) => provide(await apiState()),
});

export { expect };
