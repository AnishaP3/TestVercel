# SMART CRICKET — Feature Checklist

Status vocabulary: **Completed** = exists in code and was verified (automated test and/or manual run on the local stack
on 3 Nov 2026) · **Partial** = the listed sub-items are done, the rest are named · **Blocked** = waits on an external
service/licence that is not available here · **Future Phase** = explicitly long-term in the outline; not built and not
faked. Requirement-level detail with PDF page citations: `docs/PDF_REQUIREMENTS.md`.

## 1. Modules (PDF Parts 3–24)

| # | Module | Status | Evidence / notes |
|---|---|---|---|
| 1 | User registration & account management | Completed | `/auth/register` (roles, country→state→city, phone, language, terms), login, e-mail verification, password recovery, `/settings` (profile, roles, security, verification, account deactivation). Supabase provider wired; local provider verified end-to-end. API tests: auth flow, forged-token rejection, `ADMIN_EMAILS`. |
| 2 | Digital cricket player profile | Completed | `/players`, `/players/[id]`, profile editor; career stats derived per format with verification labels; achievements; Cricket CV (JSON/HTML). API test: performances stay self-reported until an official verifies. |
| 3 | Team creation & management | Completed | `/teams`, `/teams/new`, `/teams/[id]`, `/teams/[id]/manage`: roster roles, invitations (token links `/invitations/[token]`), join requests, availability, announcements, team record + sportsmanship aggregate. |
| 4 | Live cricket scoring engine | Completed | `packages/cricket-engine` reducer + validation (28 scoring tests); `/matches/[id]/setup` and `/matches/[id]/score` console; append-only `match_events`, one active session, `clientEventId` idempotency, `expectedSequence` concurrency; SSE live updates. API test scores a full simulated T20. |
| 5 | Fielding performance system | Completed | Catches, run-outs, stumpings, drops, misfields, direct hits as events; configurable fielding points in rule sets; fielding leaderboard metrics. |
| 6 | Cricket performance rating | Completed | Batting/bowling/fielding points per match, career rating, rule sets (`performance_rule_sets`), shown on profiles/leaderboards with verification mix. |
| 7 | Duckworth–Lewis–Stern | Partial / Blocked | Interruption workflow, overs-lost tracking, provisional labelling and authorised manual target are Completed (`/matches/[id]` DLS tab, `/tools/dls`, API test). Official calculations are **Blocked** on a validated resource table (`DLS_RESOURCE_TABLE_PATH`) — nothing is invented. |
| 8 | Net run rate & qualification | Completed | Balls-based NRR with all-out rule, standings tie-breakers, projections/required-NRR scenarios (`/tools/nrr`, tournament standings). Engine + API tests. |
| 9 | SMART FORMATS | Completed | Deterministic rule-based generator with seed/regenerate, validator, save/share/rate/popular (`/formats`, `/formats/[id]`), create match or tournament from a format (fixture matches inherit rules). AI copy only when a key is configured and flagged `aiGenerated`. |
| 10 | Tournament & league system | Partial | Completed: creation, registration + fee (test mode), approval/seeding/groups, lifecycle, officials, venues, fixtures (round robin, knockout, groups, league+playoffs, double elimination), standings/NRR, awards with statistics-based suggestions, public pages. Not started: certificates, automated player-eligibility rules. |
| 11 | SMART PLAY | Completed | `/discovery`: find game / opponents / substitutes / practice partners with location & date filters, responses and decisions, recommendations (explainable, deterministic), challenges, balanced-teams tool. API test covers posts and the public feed. |
| 12 | SMART VENUES | Partial | Completed: listings (`/venues/new`), availability & blackouts, search by location/type/facilities, booking request lifecycle with quotes, provider console, reviews, test-mode payment. Future Phase: live map and weather (lat/lng stored). |
| 13 | SMART ANALYSIS | Completed | Human analysts: `/analysts`, `/analysts/[id]`, `/analysts/me`; requests with video link (uploads when Storage is configured), status history, timestamped comments, report, messages, ratings, test-mode payment. Copy states reports are human-written. |
| 14 | SMART SPONSORS | Partial | Completed: sponsor profile (`/sponsorship/profile`), opportunities with packages, save, proposals, negotiation messages, decisions, agreements, athlete discovery on verified points. Future Phase: campaign-performance analytics. |
| 15 | SMART CONNECT | Partial | Completed: follows, groups, posts/comments/likes, report/block (`/community`), challenges & rematches, sportsmanship ratings. Future Phase: real-time team/locker-room chat, territory domination, rivalry pages (schema exists). |
| 16 | SMART MEDIA | Partial | Completed: live scoreboard, ball-by-ball commentary, match summary, public match page with Share button (native share sheet / copy link), notifications. Future Phase: galleries, automated highlights, interactive replay timeline (events are replayable). |
| 17 | Rankings & achievements | Partial | Completed: leaderboards by metric × format × scope (city/country/global) at `/leaderboards`; century/fifty/five-for/hat-trick milestones; organiser awards (MVP, best fielder). Not started: winning streak, most improved, time-boxed challenge events. |
| 18 | Player recruitment & opportunities | Completed | Player directory filters, vacancies/opportunities (`/organisations?tab=recruitment`, `/recruitment/[id]`), apply + decisions, CV sharing. Future Phase: transfers/NOC workflow. |
| 19 | Equipment & services marketplace | Partial | Completed: categories, listings, search, pricing, rental/service requests, provider decisions (`/marketplace`, `/marketplace/[id]`, `/marketplace/requests`). Not started: reviews. |
| 20 | Cricket organisation management | Partial | Completed: clubs (members, teams) `/clubs/[id]`; academies (programmes, enrolments, fees in test mode) `/academies/[id]`; officials directory + profile `/officials/me`, assignments, ratings; disputes raised by participants and resolved by admins. Future Phase: attendance, events, progress reports, transfers, NOCs, appeals. |
| 21 | Payment management | Partial / Blocked | Completed in **test mode**: payment requests from bookings, analysis and tournament fees, ledger, simulated completion, refund requests, status history; no wagering. Blocked: live provider (needs merchant account + verification). Not started: invoices, financial reporting. |
| 22 | Admin dashboard & security | Completed | `/admin`: overview, users & roles, verification queue, reports, disputes, audit log. Security: JWT verification, RBAC, Zod validation, RLS (80 policies), audit logs, upload limits, soft deletion, minors flag, secrets via env only. |

## 2. Pages (PDF p. 36–41, the 40 required screens)

| # | Page | Route | Status |
|---|---|---|---|
| 1 | Landing | `/` | Completed — 11 sections (hero, headline, CTAs, scoring preview, analytics, teams/tournaments, SMART PLAY, SMART FORMATS, marketplaces, roles, footer); Playwright asserts all |
| 2 | Registration | `/auth/register` | Completed |
| 3 | Login | `/auth/login` | Completed |
| 4 | Password recovery | `/auth/forgot-password`, `/auth/reset-password` | Completed |
| 5 | Onboarding | `/onboarding` | Completed |
| 6 | Dashboard | `/dashboard` | Completed (role-aware, `GET /dashboard`) |
| 7 | Player profile | `/players/[id]`, editor in `/settings?tab=profile` | Completed |
| 8 | Player directory | `/players` | Completed |
| 9 | Team creation | `/teams/new` | Completed |
| 10 | Team management | `/teams/[id]/manage` | Completed |
| 11 | Team details | `/teams/[id]` | Completed |
| 12 | Match creation | `/matches/new`, `/matches/[id]/setup` | Completed |
| 13 | Live scoring | `/matches/[id]/score` | Completed (verified as the scorer on the live demo match) |
| 14 | Scorecard | `/matches/[id]` | Completed (scorecard, commentary, summary, DLS tab, squads, verification badge) |
| 15 | Player analytics | `/players/[id]` charts | Completed (career tiles, per-format charts, verification mix) |
| 16 | Team analytics | `/teams/[id]` (record, results, sportsmanship) + tournament standings/NRR | Partial — record tiles, results, sportsmanship and standings/NRR are Completed; team trend charts and per-player breakdowns are not built (see §5) |
| 17 | Fielding analytics | `/players/[id]` fielding section, `/leaderboards` fielding metrics | Completed |
| 18 | Leaderboards | `/leaderboards` | Completed |
| 19 | DLS calculator | `/tools/dls` | Completed as a workflow (provisional / manual target); official results Blocked on a validated table |
| 20 | NRR calculator | `/tools/nrr` | Completed |
| 21 | SMART FORMATS | `/formats`, `/formats/[id]` | Completed |
| 22 | Tournament creation | `/tournaments/new` | Completed |
| 23 | Tournament details | `/tournaments/[id]` | Completed (about, teams, fixtures, standings, awards, manage) |
| 24 | Standings | `/tournaments/[id]?tab=standings` | Completed |
| 25 | SMART PLAY | `/discovery`, `/discovery/[id]` | Completed |
| 26 | Venue discovery | `/venues` | Completed |
| 27 | Venue details | `/venues/[id]` | Completed (availability, reviews, booking, provider manage tab) |
| 28 | Booking requests | `/venues/bookings`, `/venues/[id]?tab=manage` | Completed |
| 29 | Analyst marketplace | `/analysts` | Completed |
| 30 | Analyst profiles | `/analysts/[id]`, `/analysts/me` | Completed |
| 31 | Analysis requests | `/analysis/requests`, `/analysis/requests/[id]` | Completed |
| 32 | Sponsor marketplace | `/sponsorship` | Completed |
| 33 | Sponsorship proposals | `/sponsorship/proposals`, `/sponsorship/proposals/[id]` | Completed |
| 34 | Community | `/community`, `/community/posts/[id]` | Completed |
| 35 | Recruitment | `/organisations?tab=recruitment`, `/recruitment/[id]` | Completed |
| 36 | Equipment marketplace | `/marketplace`, `/marketplace/[id]`, `/marketplace/requests` | Completed |
| 37 | Club / academy | `/organisations`, `/clubs/[id]`, `/academies/[id]` | Completed |
| 38 | Notifications | `/notifications` | Completed |
| 39 | Account settings | `/settings` | Completed |
| 40 | Admin dashboard | `/admin` | Completed |

Extra routes beyond the 40: `/payments`, `/sponsorship/profile`, `/sponsorship/opportunities/[id]`, `/officials/me`,
`/invitations/[token]`, `/auth/verify`, `/auth/callback`.

## 3. Technical objectives (PDF p. 2)

| Objective | Status |
|---|---|
| Interconnected athlete journey on one schema | Completed (walked end-to-end with demo accounts) |
| Event-sourced scoring with derived statistics | Completed |
| DLS & NRR support | NRR Completed; DLS workflow Completed, official table Blocked |
| REST API with OpenAPI | Completed — 239 operations, `/api/v1/openapi.json`, Swagger UI |
| Role-based security, RLS, validation, audit | Completed |
| Realtime | Completed (SSE + `pg_notify`; Supabase channels when configured) |
| Payments architecture | Completed in test mode; live provider Blocked |
| Testing | Completed — engine 64, schema 7, API 20, Playwright 64 (32 specs × desktop + mobile viewports) |
| Documentation | Completed — README, architecture, schema, API, requirements mapping, plan, this checklist, contributing |

## 4. Success criteria (PDF p. 47)

| Criterion | Status |
|---|---|
| Users register with roles and locations worldwide | Completed (bundled country/state/city dataset) |
| Teams, tournaments, matches created and linked | Completed |
| Ball-by-ball scoring with accurate scorecards | Completed (engine tests + simulated full match via API) |
| Automatic statistics and performance points | Completed |
| NRR and standings | Completed |
| DLS handled honestly | Completed (provisional/manual; no invented results) |
| Custom formats | Completed |
| Finding games, venues, analysts, sponsors | Completed |
| Payments without wagering | Completed (test mode) |
| Admin oversight & audit | Completed |
| Responsive, mobile-first UI | Completed (Tailwind; every Playwright spec also runs in the Pixel 7 mobile project) |
| Honest verification labelling | Completed |
| Deployable to Vercel/Railway/Supabase | Completed (configs); live deployment needs accounts |
| Tests and documentation | Completed |
| One application, not fourteen projects | Completed |

## 5. Known gaps (not hidden)

Assignable backlog (IDs `RW-A01` …, priorities, owners, done-when criteria): [`REMAINING_WORK.md`](REMAINING_WORK.md). Keep both docs in sync when a ticket closes.

- Against the Next.js dev server, routes compile on first request. `e2e/global-setup.ts` warms the main routes with plain GETs before the specs run (observed: 64/64 after warm-up, versus timeouts on a cold `.next`). It cannot make a broken page pass. A production build (`pnpm build` + `next start`) needs no warm-up — but do not run `pnpm build` while `next dev` is serving the same `apps/web/.next` (it overwrites the dev output; restart the dev server afterwards).
- Supabase (Auth e-mail/OAuth, Storage), OpenAI and Stripe code paths are implemented behind adapters but could not be exercised live here; DLS computed targets need a validated resource table. All four are surfaced as "not configured" in `/admin` → Overview → Integrations and in `GET /api/v1/ready`.
- Test-mode QA records created during verification remain in the local database (venue "QA Nets Hall North", tournaments "QA Browser Cup" / "QA Winter Cup", a few "E2E pickup" posts and booking requests; Arjun Mehta's player-identity verification request was approved by the demo administrator and Vikram Singh was granted the Umpire / Scorer role — both visible in `/admin?tab=audit`). For a clean demo: stop `pnpm db:local`, run `pnpm db:reset --yes`, then start `pnpm db:local` again (it re-applies migrations and the seed).
- Running the Vitest suites with `TEST_DATABASE_URL` pointed at a *populated* database (e.g. the local dev database) fails and writes fixtures into it — the tests migrate and seed `public`. Leave it unset (embedded PostgreSQL) or point it at an empty, disposable database.
- Team analytics (`/teams/[id]`) is the record (matches, won/lost, runs, wickets with ct/RO/st, form) plus results, sportsmanship and tournament standings; per-player trend charts for a team are not built.
