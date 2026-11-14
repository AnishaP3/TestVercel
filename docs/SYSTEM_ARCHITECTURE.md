# SMART CRICKET — System Architecture

One application, not fourteen: every module shares the same PostgreSQL schema, the same typed contracts
(`packages/types`), the same cricket engine and the same REST API. A wicket recorded in the scoring console updates
the batter's and bowler's performances, fielding points, the live scoreboard, tournament standings/NRR, player career
statistics and leaderboards — because all of those are *derived* from one append-only event log.

```
┌──────────────────────────────┐      HTTPS / SSE       ┌──────────────────────────────┐
│ apps/web  (Next.js 15, React │ ─────────────────────▶ │ apps/api  (Express 5 + Zod)  │
│ 19, Tailwind 4, shadcn/ui,   │ ◀───────────────────── │  /api/v1/*  · OpenAPI 3      │
│ Recharts, RHF)               │                        │  auth · RBAC · audit · SSE   │
└──────────────┬───────────────┘                        └──────┬───────────────┬───────┘
               │ anon key only                                 │ service role   │ pg LISTEN/NOTIFY
               ▼                                               ▼               │
      Supabase Auth / Realtime / Storage              PostgreSQL 17 (Supabase) ◀┘
      (or AUTH_PROVIDER=local in development)         10 migrations · 83 tables · RLS
                                                               ▲
                     ┌─────────────────────────┐               │ replay / derive
                     │ packages/cricket-engine │───────────────┘
                     │ reducer · scorecard ·   │   pure TypeScript, no I/O, 64 unit tests
                     │ stats · NRR · DLS ·     │
                     │ formats · fixtures      │
                     └─────────────────────────┘
```

## Monorepo layout

| Path | What lives there |
|---|---|
| `apps/web` | Next.js App Router. Public landing page, auth screens, onboarding and the signed-in app under `src/app/(app)/*` (dashboard, teams, matches + scoring console, tournaments, players, leaderboards, Smart Formats, SMART PLAY, venues, analysts, sponsorship, marketplace, community, organisations, payments, notifications, settings, admin). Design system in `src/components/ui`, domain components in `src/components/*`, typed API client in `src/lib/api.ts`, auth providers in `src/lib/auth/*`. |
| `apps/api` | Express + TypeScript. One router per module in `src/modules/*` built with the `route()` helper (`src/lib/route.ts`) that wires Zod validation, auth/role gates, the response envelope and the OpenAPI document in one place. Cross-cutting: `auth/` (Supabase JWT or local HS256), `db/` (pg pool, SQL helpers, transactions), `lib/` (audit, notifications, pagination, errors, logger), `services/` (realtime fan-out, storage, AI adapter). |
| `packages/cricket-engine` | Pure domain logic: event reducer and match state machine, scorecards, commentary, player performances and fielding points, performance-point rule sets, NRR, DLS workflow (Standard Edition arithmetic behind a pluggable `ResourceTableProvider` — **no table is bundled**), Smart Formats generator/validator, fixture generation and standings, matchmaking/team balancing, deterministic simulation for tests. |
| `packages/types` | Zod schemas + inferred TypeScript types for every enum, entity and request body. Shared by web, API and engine so a payload is validated identically on both sides. |
| `packages/config` | Shared tsconfig / Prettier / ESLint presets. |
| `database` | SQL migrations, demonstration seeds, `scripts/` (`migrate`, `seed`, `reset`, `local` = embedded PostgreSQL 17 runner), schema tests. |
| `docs` | Requirements mapping, implementation plan, feature checklist, this document, schema and API references, contributing guide. |

## Request lifecycle

1. The browser calls `api.<verb>(path, body, { query })` (`apps/web/src/lib/api.ts`). The current access token comes from the auth provider (`supabase` or `local`) and is attached as a Bearer header; the Supabase **anon** key is the only credential that ever reaches the browser.
2. Express middleware: helmet, CORS allow-list (`CORS_ORIGINS`), JSON body limit, pino request logging, then `authenticate` which verifies the JWT (Supabase JWKS/secret, or the local signer) and loads `users` + `user_roles`.
3. `route()` validates `params`, `query` and `body` with the shared Zod schemas (400 `VALIDATION_ERROR` with field errors), applies `auth: "required" | "optional" | "none"` and optional `roles: [...]` (`administrator` always passes), and calls the handler with a typed context.
4. Handlers use small SQL helpers (`one`, `many`, `insert`, `updateById`, `paginate`, `withTransaction`) against the pg pool. Rows come back camelCased; `DATE` columns stay `YYYY-MM-DD` strings so calendars never shift by a timezone.
5. Privileged mutations write `audit_logs` and `notifications` inside the same transaction; realtime fan-out publishes to in-process subscribers and to PostgreSQL `NOTIFY`, which SSE streams (`GET /matches/:id/stream`) forward to browsers.
6. Responses use the `{ data, meta }` envelope; errors map to a fixed code set (see `docs/API_DOCUMENTATION.md`).

## Scoring pipeline (the integration backbone)

```
scorer → POST /matches/:id/events {event, expectedSequence, clientEventId}
       → API: active scoring session? scorer role? replay current state → engine.validate(event, state)
       → append to match_events (sequence guard trigger) in a transaction
       → engine.reduce(all events) → scoreboard + scorecard + innings summaries
       → on completion: derive player_match_performances (self_reported), match_summaries,
         tournament_fixtures result → standings + NRR refresh, career-stat cache, achievements
       → notify participants · publish realtime (snapshot/event_appended) · audit
```

Rules that follow from this design:

- **Corrections are events.** Nothing in the log is edited; an `undo`/`correction` event supersedes earlier ones and the reducer applies them in order. Disputes reference sequences.
- **One console per match.** `match_scoring_sessions` holds the active scorer; takeover requires a manager/organiser and is audited. `expectedSequence` prevents two devices from both appending ball 6.3.
- **Verification is explicit.** Derived performances are `self_reported` until a scorer official, organiser or administrator verifies them; leaderboards expose the verification mix instead of hiding it.
- **DLS is a workflow, not a guess.** Without a validated resource table the engine reports `available: false`, records interruptions and overs lost, and lets an *authorised official* enter a manual target that is labelled provisional. No invented formula is ever presented as an official result.

## Authentication & authorisation

- **Production:** Supabase Auth (email/password, verification, recovery). `/auth/sync` creates the application profile and roles after sign-up. The API verifies JWTs server-side; RLS policies (80, in migration 0007) are the second line of defence for any direct Supabase access.
- **Development:** `AUTH_PROVIDER=local` stores salted `pgcrypto` password hashes in PostgreSQL and the API signs HS256 session tokens. It refuses to start with `NODE_ENV=production`. Demo accounts (`demo.*@smartcricket.demo` / `DemoPass123!`) exist only in the seed.
- **Roles:** ten account types in the `user_role` enum, many per user. Ownership checks (`requireOwner`, `requireTeamManager`, `requireTournamentOrganizer`, `requireScorer`) live next to the modules that need them. The web app mirrors them for UX only (`useAuth().hasRole`); the API is authoritative.
- **Minors:** `is_minor` is derived from date of birth; discoverability, messaging and sponsorship contact are restricted in API checks and RLS.

## Realtime

- Browser → `GET /matches/:id/stream` (SSE): `snapshot` on connect, then `event_appended`/`status_changed`, heartbeat every 25 s. Reconnect logic compares the snapshot's `lastSequence` with local state and catches up via `GET /matches/:id/events?after=`.
- Writes from other API instances or SQL are surfaced through `pg_notify('smart_cricket', …)` (migration 0009) → `services/realtime.ts` → SSE.
- When Supabase is configured, `match_events`, `matches`, `tournament_standings` and `notifications` are in the `supabase_realtime` publication for clients that prefer Supabase channels.

## External integrations (all optional, all degrade honestly)

| Integration | Env | Behaviour when absent |
|---|---|---|
| Supabase Auth | `SUPABASE_URL`, `SUPABASE_JWT_SECRET`/JWKS, `NEXT_PUBLIC_SUPABASE_*` | Development falls back to the local provider (never in production). |
| Supabase Storage | `SUPABASE_SERVICE_ROLE_KEY` + bucket config | `GET /media/config` reports `enabled: false`; analysis requests accept an external video link instead of uploads. |
| OpenAI | `OPENAI_API_KEY` | Smart Formats copy and analysis-report drafts use deterministic templates and are labelled "rule-based"; nothing claims to be AI-generated. |
| Payments (Stripe) | `PAYMENTS_PROVIDER`, `STRIPE_*` | Everything stays `mode: "test"`; `POST /payments/:id/test-complete` simulates success and the UI says so. No live charge path exists yet. |
| DLS resource table | `ResourceTableProvider` implementation | Interruption workflow + authorised manual target, labelled provisional. |
| Maps / weather | — | Not integrated (lat/lng stored for radius search). |

## Deployment

- **Web:** Vercel (`vercel.json`) — `pnpm --filter @smart-cricket/web build`; only `NEXT_PUBLIC_*` variables plus `NEXT_PUBLIC_API_URL`.
- **API:** Railway or any container host (`railway.json`, `apps/api/Dockerfile`, build context = repo root). Health check `/api/v1/health`, readiness `/api/v1/ready`. Secrets come from the platform environment.
- **Database:** Supabase project; run `pnpm db:migrate` with `DATABASE_URL` pointing at it. Local development uses the embedded PostgreSQL runner (`pnpm db:local`).
- **CI:** `.github/workflows/ci.yml` runs typecheck, lint, unit/integration tests (API tests boot an embedded PostgreSQL), build, then Playwright against the local stack.

## Testing strategy

| Layer | Tool | Where | Count (verified locally) |
|---|---|---|---|
| Cricket engine | Vitest | `packages/cricket-engine/tests` | 64 |
| Schema | Vitest + embedded PostgreSQL | `database/tests` | 7 |
| API | Vitest + supertest + embedded PostgreSQL | `apps/api/tests` | 19 |
| Browser | Playwright (desktop Chromium + Pixel 7 mobile) | `apps/web/e2e` | 32 specs × 2 projects = 64 (skip with a stated reason when API/seed are unavailable) |

Tests that need an external service that is not configured (Supabase Auth e-mail flows, Stripe webhooks, OpenAI,
Storage uploads) are not pretended: they either skip with the reason printed or assert the honest fallback.
