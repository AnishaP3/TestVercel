# Contributing to SMART CRICKET

This repository is built for a 14-person team (PDF Part 26–27) working on one shared application. These rules exist to
let people work on different modules at the same time without stepping on each other.

## 1. Repository layout and ownership

```
smart-cricket/
├── apps/web                  Next.js (App Router) — UI
│   ├── app/                  routes only (thin pages that compose features)
│   ├── components/           shared design-system components (owned by WP1/WP13; changes need review)
│   ├── features/<module>/    module-owned UI, hooks, forms (one folder per work package)
│   ├── hooks/, lib/, styles/ shared utilities
├── apps/api                  Express + TypeScript — REST API
│   └── src/modules/<module>/ router.ts · service.ts · schemas.ts · (tests)
├── packages/types            shared enums + Zod schemas (API contracts). Owned jointly; PR required.
├── packages/cricket-engine   deterministic cricket logic (no I/O, no framework imports)
├── packages/config           shared ESLint/TS/Tailwind presets
├── database/migrations       SQL migrations (append-only)
├── database/seeds            demo data (clearly marked demo)
├── tests/                    cross-module integration & e2e
└── docs/                     living documentation
```

Ownership map (from `docs/PDF_REQUIREMENTS.md` §4): each work package owns **one** `apps/api/src/modules/<x>` folder and
**one** `apps/web/features/<x>` folder. Shared folders (`packages/*`, `components/`, `database/`) are changed only via a
reviewed PR that references the requirement ID (e.g. `M04-08`).

## 2. Branching and commits

- `main` is always deployable. Protect it; merge via PR only.
- Branch names: `wp<N>/<module>/<short-kebab-description>` e.g. `wp4/scoring/free-hit-handling`, `wp7/tournaments/double-elimination`.
- Hotfixes: `hotfix/<description>`. Docs-only: `docs/<description>`.
- Conventional commits: `feat(scoring): …`, `fix(teams): …`, `db: …`, `docs: …`, `test(engine): …`, `chore: …`.
- Reference requirement IDs in the body: `Implements M04-06`.

## 3. Pull request expectations

Every PR must include:

1. **What/why** with requirement IDs.
2. **Screenshots** for UI changes (desktop + mobile viewport).
3. **Tests**: new engine logic → unit tests; new endpoint → integration test (may be gated on `TEST_DATABASE_URL`); new page → Playwright smoke where feasible.
4. **Docs**: update `docs/FEATURE_CHECKLIST.md` status and, if applicable, `API_DOCUMENTATION.md` / `DATABASE_SCHEMA.md`.
5. Passing `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`.

Review guidance: one approval from the owning work package **and** one from WP1/WP14 for changes to shared folders. Review for
correctness against the PDF first, then security (authorization, validation), then UX, then style.

## 4. Database migration rules

- Migrations live in `database/migrations/NNNN_<description>.sql` and are **append-only**. Never edit a migration that has been merged; add a new one.
- Numbering: next 4-digit integer; coordinate in the team channel to avoid collisions (rebase and renumber if a collision happens before merge).
- Every table: `id uuid primary key default gen_random_uuid()`, `created_at timestamptz not null default now()`, `updated_at` with the `set_updated_at()` trigger where rows are mutable.
- Foreign keys always declared, with explicit `on delete` behaviour. Add indexes for every FK and every filter used by an endpoint.
- Enable RLS on every table in `public`. Client (anon/authenticated) policies are **read-only** and only for public data; all writes go through the API (service role) which enforces authorization.
- Scoring data is **event-sourced**: never update or delete rows in `match_events`; add `void`/`correct` events.
- Run `pnpm db:migrate` against your branch database; CI applies all migrations from scratch to catch ordering issues.

## 5. Shared type conventions

- All request/response shapes live in `packages/types` as Zod schemas; infer TS types from them (`z.infer`). Never duplicate shapes in `apps/*`.
- Enums are Zod enums mirrored by Postgres enums with identical lowercase snake_case values.
- IDs are UUID strings. Timestamps are ISO-8601 strings in JSON. Money is integer minor units + ISO currency code.
- Overs are represented internally as **balls** (integers). Only format for display (`formatOvers(balls, ballsPerOver)`).
- Cricket engine input/output types are the single source of truth for match state; UI never re-implements scoring maths.

## 6. API integration contracts

- Base path `/api/v1`. Resource-oriented routes documented in `docs/API_DOCUMENTATION.md` and served live at `/api/v1/openapi.json`.
- Success envelope: `{ "data": …, "meta"?: { pagination } }`. Error envelope: `{ "error": { "code", "message", "details"? } }`.
- Every endpoint is declared with `route(r, ctx, { method, path, summary, tags, auth, roles, params, query, body, status, handler })` (`apps/api/src/lib/route.ts`): Zod validation, auth/role gates, the envelope and the OpenAPI entry come from that one declaration. Never trust client input in handlers.
- Authorization: `auth: "required" | "optional" | "none"`, `roles: [...]`, then resource-level checks from `modules/shared/access.ts` (`requireOwner`, `requireTeamManager`, `requireTournamentOrganizer`, `requireScorer`). The administrator role is never self-assignable.
- After adding or changing endpoints, regenerate the reference: `curl -s localhost:4000/api/v1/openapi.json > /tmp/openapi.json && node scripts/api-docs.mjs /tmp/openapi.json`.
- Pagination: `?page=1&pageSize=20` → `meta.pagination = { page, pageSize, total, totalPages }`. Filters are explicit query params validated by Zod.
- Breaking changes require a new version prefix (`/api/v2`). Additive changes are fine.

## 7. Testing expectations

- `packages/cricket-engine`: ≥ 90% statement coverage target; every bug fix gets a regression test.
- `apps/api`: integration tests under `apps/api/tests` run on an embedded PostgreSQL (or `TEST_DATABASE_URL`, which must point at an empty database) and print a clear skip reason when neither is available. Do not silently skip.
- `apps/web`: Playwright under `apps/web/e2e`, desktop Chromium and Pixel 7 mobile projects. Requires `pnpm db:local` + `pnpm dev` running. Do **not** run `pnpm build` while `next dev` is serving — the production build overwrites `.next` and the dev server starts returning 404 for client chunks (restart `pnpm dev` if that happens).
- Never mark a test `.skip` to make CI green; fix it or open an issue and tag the test with the issue ID.

## 8. Conflict prevention strategies

- One module = one folder on each side. Cross-module needs go through `packages/types` + an API endpoint, not through importing another module's internals.
- Shared UI components: propose in a small PR before using widely.
- Keep PRs small (< 500 lines diff where possible) and short-lived (≤ 3 days); rebase daily on `main`.
- Generated artefacts (`openapi.json`, build outputs) are not committed.
- Database seeds are per-module files in `database/seeds/` prefixed with the module number, so multiple people can add demo data without conflicts.

## 9. Local setup

See `README.md` → "Quick start". `pnpm db:local` writes development defaults to `.env`; real secrets go in `.env` (root) and `apps/web/.env.local` and are never committed.

## 10. Remaining work

Open work for the team (Supabase launch, licensed DLS, live payments, Partial/Future Phase features, quality) is tracked in `docs/REMAINING_WORK.md`. Prefer those IDs (`RW-A01` …) in branch names and PR titles, and update `FEATURE_CHECKLIST.md` / `PDF_REQUIREMENTS.md` statuses in the same PR when a ticket closes.
