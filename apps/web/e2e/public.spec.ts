import { DEMO, expect, test } from "./helpers";

/**
 * Public, unauthenticated surface. These run against whatever is listening on E2E_BASE_URL; the ones that
 * need seeded demo data skip (with the reason) when the API is down or unseeded.
 */

test.describe("landing page", () => {
  test("renders the eleven required sections and primary calls to action", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/");
    await expect(page).toHaveTitle(/SMART CRICKET/);
    // 1–3: hero, headline, CTAs
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("link", { name: /get started|create (a free )?account|start/i }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: /sign in/i }).first()).toBeVisible();
    // 4–10: feature showcases
    for (const id of ["scoring", "analytics", "teams", "smart-play", "formats", "marketplaces", "roles"]) {
      await expect(page.locator(`#${id}`), `section #${id}`).toHaveCount(1);
    }
    // 11: footer navigation
    await expect(page.getByRole("contentinfo")).toBeVisible();
    await expect(page.getByRole("contentinfo").getByRole("link", { name: /tournaments/i })).toBeVisible();
    expect(errors, "no uncaught browser errors").toEqual([]);
  });

  test("never presents demonstration matches as real events", async ({ page, api }) => {
    test.skip(!api.demoSeeded, api.reason ?? "demo data unavailable");
    await page.goto("/matches");
    await expect(page.getByText(/demo/i).first()).toBeVisible();
  });
});

test.describe("public directories", () => {
  for (const path of ["/matches", "/tournaments", "/players", "/leaderboards", "/venues", "/formats", "/discovery", "/analysts", "/sponsorship", "/marketplace", "/community", "/organisations"]) {
    test(`${path} loads without client errors`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const res = await page.goto(path);
      expect(res?.status(), `HTTP status for ${path}`).toBeLessThan(400);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(errors).toEqual([]);
    });
  }

  test("tournament detail shows standings, fixtures and the NRR what-if tool", async ({ page, api }) => {
    test.skip(!api.demoSeeded, api.reason ?? "demo data unavailable");
    await page.goto(`/tournaments/${DEMO.tournamentId}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/cup|league|trophy|series|t20|tournament/i);
    await expect(page.getByRole("tab", { name: /standings/i })).toBeVisible();
    await page.getByRole("tab", { name: /fixtures/i }).click();
    await expect(page.getByRole("tabpanel")).toBeVisible();
    await page.getByRole("tab", { name: /nrr/i }).click();
    await expect(page.getByRole("tabpanel")).toContainText(/net run rate|nrr/i);
  });

  test("match scorecard renders innings and a verification label", async ({ page, api }) => {
    test.skip(!api.demoSeeded, api.reason ?? "demo data unavailable");
    await page.goto(`/matches/${DEMO.completedMatchId}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText(/scorecard|innings/i).first()).toBeVisible();
    await expect(page.getByText(/verified|self-reported|provisional/i).first()).toBeVisible();
  });

  test("Smart Formats generator produces a deterministic, non-AI-labelled format", async ({ page, api }) => {
    test.skip(!api.reachable, api.reason ?? "API unavailable");
    await page.goto("/formats");
    await page.getByRole("button", { name: /generate/i }).first().click();
    await expect(page.getByText(/overs|balls per over/i).first()).toBeVisible();
    // When no OpenAI key is configured the copy must not pretend to be AI-generated.
    await expect(page.getByText(/rule-based|deterministic|not ai|without ai|ai unavailable|AI-assisted copy is off/i).first()).toBeVisible();
  });

  test("protected routes redirect anonymous visitors to sign in", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/auth\/login\?next=/);
    await page.goto("/tournaments/new");
    await expect(page).toHaveURL(/\/auth\/login\?next=/);
  });
});
