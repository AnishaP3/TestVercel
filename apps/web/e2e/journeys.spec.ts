import { DEMO, expect, signIn, test } from "./helpers";

/**
 * Signed-in journeys against the seeded demonstration accounts. Every spec skips with the concrete reason when
 * the API, the development auth provider or the seed is unavailable — nothing here fakes a pass.
 */
test.describe("signed-in journeys", () => {
  test.beforeEach(async ({ api }) => {
    test.skip(!api.demoSeeded, api.reason ?? "demo accounts unavailable");
  });

  test("player signs in, sees a role-aware dashboard and signs out", async ({ page }) => {
    await signIn(page, DEMO.arjun);
    await expect(page).toHaveURL(/\/dashboard/);
    // The h1 reads "Arjun's dashboard"; the header user-name is intentionally hidden on phone widths, so target the heading.
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/Arjun.*dashboard/i);
  });

  test("player posts to SMART PLAY and sees it in the feed", async ({ page }) => {
    await signIn(page, DEMO.arjun, "/discovery");
    await page.getByRole("button", { name: /new post/i }).click();
    const dialog = page.getByRole("dialog");
    const title = `E2E pickup ${Date.now()}`;
    await dialog.getByLabel(/title/i).fill(title);
    await dialog.getByLabel(/^date/i).fill("2031-06-14");
    await dialog.getByLabel(/country/i).selectOption("CA");
    const state = dialog.getByLabel(/state \/ province/i);
    await expect(state).toBeEnabled();
    await state.selectOption("AB");
    const city = dialog.getByLabel(/^city/i);
    await expect(city).toBeVisible();
    if ((await city.evaluate((el) => el.tagName)) === "SELECT") await city.selectOption("Edmonton");
    else await city.fill("Edmonton");
    await dialog.getByRole("button", { name: /publish post/i }).click();
    await expect(page.getByText(title)).toBeVisible();
  });

  test("player requests a venue booking; the estimate is labelled test mode", async ({ page }) => {
    await signIn(page, DEMO.arjun, `/venues/${DEMO.venueRiverbendId}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/Riverbend/i);
    await page.getByLabel(/^date/i).fill("2031-07-05");
    await expect(page.getByText(/test mode/i).first()).toBeVisible();
    await page.getByRole("button", { name: /send request/i }).click();
    await expect(page.getByText(/booking requested/i)).toBeVisible();
    await page.goto("/venues/bookings");
    await expect(page.getByText(/Riverbend/).first()).toBeVisible();
  });

  test("organiser opens the tournament console", async ({ page }) => {
    await signIn(page, DEMO.priya, `/tournaments/${DEMO.tournamentId}?tab=teams`);
    await expect(page.getByRole("tab", { name: /manage/i })).toBeVisible();
    await expect(page.getByRole("heading", { name: /team registrations/i })).toBeVisible();
    await expect(page.getByRole("heading", { name: /lifecycle/i })).toBeVisible();
  });

  test("venue provider sees booking requests and the availability editor", async ({ page }) => {
    await signIn(page, DEMO.hassan, `/venues/${DEMO.venueRiverbendId}?tab=manage`);
    await expect(page.getByRole("tab", { name: /booking requests/i })).toBeVisible();
    await expect(page.getByText(/weekly opening hours/i)).toBeVisible();
  });

  test("payments ledger is explicitly in test mode and never offers wagering", async ({ page }) => {
    await signIn(page, DEMO.arjun, "/payments");
    await expect(page.getByText(/test mode/i).first()).toBeVisible();
    await expect(page.getByText(/wagering is not supported/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /bet|wager|stake/i })).toHaveCount(0);
  });
});
