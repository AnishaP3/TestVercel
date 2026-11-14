import { defineConfig, devices } from "@playwright/test";

/**
 * Browser end-to-end tests for the web app.
 *
 * Prerequisites (the suite does NOT start these for you so it never hides a broken local setup):
 *   1. `pnpm db:local`  — embedded PostgreSQL with migrations + demonstration seed
 *   2. `pnpm dev`       — API on :4000 and Next.js on :3000
 *
 * Override targets with E2E_BASE_URL / E2E_API_URL. Specs that need the API or the seeded demo accounts
 * skip with an explicit reason when those are unavailable, instead of failing or faking a pass.
 */
export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  // Desktop and mobile viewports (PDF: mobile-first; prompt §12 requires both). The mobile project runs the same specs
  // in a phone-sized Chromium so the responsive shell, forms and consoles are exercised, not just the desktop layout.
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile-chromium", use: { ...devices["Pixel 7"] } },
  ],
});
