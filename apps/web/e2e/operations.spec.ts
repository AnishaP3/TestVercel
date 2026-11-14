import { DEMO, expect, signIn, test } from "./helpers";

const ADMIN = "demo.admin@smartcricket.demo";

/**
 * Scoring console, Smart tools, notifications, settings and the admin console. Signed-in specs skip with the
 * concrete reason when the API / development auth / seed is unavailable. Nothing here writes a delivery to the
 * seeded live match — the scoring journey itself is covered end-to-end by the API integration test
 * (`apps/api/tests/api.test.ts` scores a full simulated T20 through the real endpoints).
 */
test.describe("smart tools (no sign-in required)", () => {
  test("NRR calculator computes from the engine and explains the restriction scenario", async ({ page }) => {
    await page.goto("/tools/nrr");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/net run rate/i);
    await page.getByLabel(/^runs scored/i).fill("160");
    await page.getByLabel(/^overs faced/i).fill("20");
    await page.getByLabel(/^runs conceded/i).fill("140");
    await page.getByLabel(/^overs bowled/i).fill("20");
    // (160 / 20) − (140 / 20) = +1.000 — balls-based, so a hand check is possible.
    await expect(page.getByText("NRR +1.000")).toBeVisible();
    await page.getByRole("tab", { name: /batting first/i }).click();
    await page.getByLabel(/^we scored/i).fill("180");
    await page.getByLabel(/^in overs/i).fill("20");
    await page.getByLabel(/opponent's overs/i).fill("20");
    await page.getByLabel(/^target nrr/i).fill("1.5");
    // After the match: 340 runs / 40 ov = 8.500 for; need (140 + x) / 40 ≤ 7.000 → x ≤ 140.
    await expect(page.getByText(/restrict opponent to/i)).toBeVisible();
    await expect(page.getByText("≤ 140")).toBeVisible();
  });

  test("DLS workflow states the engine status truthfully and never shows an invented target", async ({ page, api }) => {
    await page.goto("/tools/dls");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/dls workflow/i);
    test.skip(!api.reachable, api.reason ?? "API unreachable — engine status cannot be read");
    // Either a validated table is configured (OFFICIAL) or the page must say so plainly (UNAVAILABLE). Nothing in between.
    const unavailable = page.getByText(/no validated dls resource table is configured/i);
    const official = page.getByText(/validated resource table/i).and(page.getByText(/official/i));
    await expect(unavailable.or(official).first()).toBeVisible();
    await expect(page.getByText(/provisional/i).first()).toBeVisible();
  });
});

test.describe("scoring, notifications, settings and administration", () => {
  test.beforeEach(async ({ api }) => {
    test.skip(!api.demoSeeded, api.reason ?? "demo accounts unavailable");
  });

  test("captain opens the live scoring console with the scorecard, event log and DLS tabs", async ({ page }) => {
    await signIn(page, DEMO.arjun, `/matches/${DEMO.liveMatchId}/score`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/scoring console/i);
    await expect(page.getByText(/demo/i).first()).toBeVisible(); // seeded matches are labelled as demonstration data
    await expect(page.getByRole("tab", { name: /scorecard/i })).toBeVisible();
    await expect(page.getByRole("tab", { name: /events/i })).toBeVisible();
    await expect(page.getByRole("tab", { name: /dls/i })).toBeVisible();
    await page.getByRole("tab", { name: /events/i }).click();
    await expect(page.getByText(/#\d+/).first()).toBeVisible(); // sequence numbers from the append-only event log
  });

  test("notifications centre lists messages, exposes preferences and reports the live stream state", async ({ page }) => {
    await signIn(page, DEMO.arjun, "/notifications");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/notifications/i);
    await expect(page.getByRole("button", { name: /unread only/i })).toBeVisible();
    await page.getByRole("button", { name: /preferences/i }).click();
    await expect(page.getByRole("switch", { name: /in-app notifications/i })).toBeVisible();
    await expect(page.getByRole("switch", { name: /match results/i })).toBeVisible();
    await expect(page.getByText(/^(live|offline|connecting…?)$/i).first()).toBeVisible();
  });

  test("settings shows the profile with location, roles, security, verification and account tabs", async ({ page }) => {
    await signIn(page, DEMO.arjun, "/settings");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/settings/i);
    await expect(page.getByLabel(/full name/i)).toHaveValue(/Arjun/);
    await expect(page.getByLabel(/e-mail/i)).toBeDisabled(); // e-mail changes go through the auth provider, not this form
    await expect(page.getByLabel(/country/i)).toHaveValue(/CA|Canada/);
    for (const tab of [/roles/i, /security/i, /verification/i, /account/i]) {
      await page.getByRole("tab", { name: tab }).click();
    }
    await expect(page).toHaveURL(/tab=account/);
    await expect(page.getByRole("button", { name: /deactivate/i })).toBeVisible();
  });

  test("verification requests are explicitly a human decision", async ({ page }) => {
    await signIn(page, DEMO.arjun, "/settings?tab=verification");
    await expect(page.getByText(/statistics are never marked verified automatically/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /submit request/i })).toBeVisible();
  });

  test("admin console is refused to a non-administrator", async ({ page }) => {
    await signIn(page, DEMO.arjun, "/admin");
    await expect(page.getByText(/administrators only/i)).toBeVisible();
    await expect(page.getByRole("tab", { name: /audit log/i })).toHaveCount(0);
  });

  test("administrator sees truthful integration status, user roles and the audit trail", async ({ page }) => {
    await signIn(page, ADMIN, "/admin");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/admin console/i);
    await expect(page.getByText(/what is actually configured/i)).toBeVisible();
    await expect(page.getByText(/payments/i).first()).toBeVisible();
    await expect(page.getByText(/test mode/i).first()).toBeVisible();
    await page.getByRole("tab", { name: /users & roles/i }).click();
    await expect(page.getByRole("columnheader", { name: /roles/i })).toBeVisible();
    await expect(page.getByText(ADMIN)).toBeVisible();
    await page.getByRole("tab", { name: /audit log/i }).click();
    await expect(page.getByText(/auth\.local\.login/).first()).toBeVisible();
  });
});
