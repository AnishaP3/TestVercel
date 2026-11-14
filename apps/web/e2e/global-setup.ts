/**
 * Warm the Next.js dev server before the specs run. In development every route is compiled on its first request
 * (several seconds each); the specs' 10 s expectations are meant to catch broken pages, not cold compiles. This
 * only issues GETs — nothing here can make a failing page pass. Skipped automatically against a production build.
 */
const ROUTES = [
  "/",
  "/auth/login",
  "/dashboard",
  "/matches",
  "/matches/00000000-0000-4000-8000-000000000501",
  "/matches/00000000-0000-4000-8000-000000000503/score",
  "/teams",
  "/players",
  "/tournaments",
  "/tournaments/00000000-0000-4000-8000-000000000401",
  "/leaderboards",
  "/formats",
  "/discovery",
  "/venues",
  "/venues/00000000-0000-4000-8000-000000000301",
  "/venues/bookings",
  "/analysts",
  "/sponsorship",
  "/marketplace",
  "/community",
  "/organisations",
  "/payments",
  "/tools/nrr",
  "/tools/dls",
  "/notifications",
  "/settings",
  "/admin",
];

export default async function globalSetup() {
  const base = process.env.E2E_BASE_URL ?? "http://localhost:3000";
  let reachable = true;
  try {
    const res = await fetch(base, { redirect: "manual" });
    // Production builds advertise no dev indicators; warming them is pointless but harmless, so just skip quickly.
    if (res.headers.get("x-powered-by") === null && res.headers.get("x-nextjs-cache")) return;
  } catch {
    reachable = false;
  }
  if (!reachable) return; // specs report the unreachable server themselves
  const started = Date.now();
  await Promise.all(
    ROUTES.map(async (path) => {
      try {
        await fetch(`${base}${path}`, { redirect: "manual", signal: AbortSignal.timeout(60_000) });
      } catch {
        /* a failing route is the specs' job to report */
      }
    }),
  );
  // eslint-disable-next-line no-console
  console.log(`[e2e] warmed ${ROUTES.length} routes on ${base} in ${((Date.now() - started) / 1000).toFixed(1)}s`);
}
