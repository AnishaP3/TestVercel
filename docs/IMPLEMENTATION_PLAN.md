# SMART CRICKET — Implementation Plan

Ordered development plan derived from PDF Part 28 (Development Phases, pp. 42–43), Part 27 (work packages, pp. 36–42) and
Part 29 (final demonstration, pp. 44–45). Items are ordered by dependency: shared models first, then the cricket engine,
then everything that consumes match data.

Status markers: ✅ done & verified · 🔶 partially done · ⬜ not started · 🔒 blocked (external service/licence) · 🔭 future phase.
The authoritative, requirement-level tracker is `docs/FEATURE_CHECKLIST.md`.

---

## Phase 0 — Analysis & shared contracts (prerequisite for all work packages)

| # | Deliverable | Depends on | Status |
|---|---|---|---|
| 0.1 | Read all 48 PDF pages; produce `docs/PDF_REQUIREMENTS.md` | — | ✅ |
| 0.2 | Monorepo skeleton (`apps/web`, `apps/api`, `packages/types`, `packages/cricket-engine`, `packages/config`, `database`, `tests`, `docs`) | — | ✅ |
| 0.3 | Shared enums + Zod schemas (`packages/types`) used by API and web | 0.2 | ✅ |
| 0.4 | Database schema & migrations for *all* core entities (prompt §7) with RLS | 0.3 | ✅ |
| 0.5 | API conventions: versioning, envelope, errors, pagination, auth, authorization (`docs/API_DOCUMENTATION.md`) | 0.3 | ✅ |
| 0.6 | Contribution rules (`docs/CONTRIBUTING.md`) | 0.2 | ✅ |

## Phase 1 — Foundation (PDF p. 42)

| # | Deliverable | Depends on | Status |
|---|---|---|---|
| 1.1 | Design system: brand tokens, typography, buttons, forms, cards, tables, badges, skeletons, empty/error states | 0.2 | ✅ |
| 1.2 | Public landing page (hero, scoring preview, analytics, teams/tournaments, SMART PLAY, SMART FORMATS, marketplaces, roles, footer) | 1.1 | ✅ |
| 1.3 | Supabase Auth: register (roles + dynamic locations), login, logout, email verification, password reset, session refresh | 0.4 | ✅ flows verified end-to-end with the development-only local provider (`AUTH_PROVIDER=local`); 🔒 the Supabase provider is wired but needs a project to exercise live |
| 1.4 | Global locations API (countries → states → cities, searchable) | 0.5 | ✅ |
| 1.5 | User provisioning (`public.users`, `user_roles`), account editing, deactivation, deletion | 1.3 | ✅ |
| 1.6 | Onboarding + role-aware app shell + dashboard | 1.3 | ✅ |
| 1.7 | Player profiles: create/edit, directory search, verification labels, Cricket CV | 1.5 | ✅ |
| 1.8 | Teams: create, roster, invitations (token links), join requests, roles, availability, announcements | 1.5 | ✅ |
| 1.9 | Shared match models: match creation, officials, playing XI, match invitation links | 1.8 | ✅ |

## Phase 2 — Cricket Engine (PDF p. 42)

| # | Deliverable | Depends on | Status |
|---|---|---|---|
| 2.1 | Event model + validation rules (deliveries, extras, dismissals, special events) | 0.3 | ✅ |
| 2.2 | Innings reducer: scoreboard, strike rotation, over progression, free hits, innings completion, super overs, declarations, forfeits, interruptions | 2.1 | ✅ |
| 2.3 | Corrections: void/correct events with audit trail; full recalculation | 2.2 | ✅ |
| 2.4 | Scorecards (batting, bowling, extras, FOW, partnerships) | 2.2 | ✅ |
| 2.5 | Fielding events + configurable fielding points | 2.2 | ✅ |
| 2.6 | Performance points (batting/bowling/fielding) + awards + career rating | 2.4, 2.5 | ✅ |
| 2.7 | NRR engine (balls-based, all-out rule, projections, required NRR, chase-time) | — | ✅ |
| 2.8 | DLS workflow: interruption model, pluggable validated resource table, provisional labelling, manual official target | 2.2 | ✅ framework / 🔒 validated table |
| 2.9 | Scoring API with transactions + optimistic concurrency + permissions; Realtime fan-out | 2.3, 1.9 | ✅ |
| 2.10 | Live scoring UI (mobile-first) + public scorecard + live scoreboard subscription | 2.9 | ✅ |
| 2.11 | Match finalization → player performances, career stats, team stats, standings | 2.6, 2.9 | ✅ |

## Phase 3 — Competition Platform (PDF p. 43)

| # | Deliverable | Depends on | Status |
|---|---|---|---|
| 3.1 | Tournament creation, team registration, approval | 1.8 | ✅ |
| 3.2 | Fixture generation (round robin, knockout, groups, league+playoffs, double elimination) | 3.1 | ✅ |
| 3.3 | Standings with NRR + tie-breakers; public tournament page | 2.7, 2.11 | ✅ |
| 3.4 | SMART FORMATS rule library, generator, validator, AI naming fallback, save/share/rate, create match from format | 2.1 | ✅ |
| 3.5 | SMART PLAY discovery (games, opponents, substitutes, practice partners), recommendations, team balancing | 1.7, 1.8 | ✅ |

## Phase 4 — Marketplaces (PDF p. 43)

| # | Deliverable | Depends on | Status |
|---|---|---|---|
| 4.1 | Venues: listings, availability, booking requests lifecycle, reviews | 1.5 | ✅ |
| 4.2 | Analysts: profiles, signed video uploads, requests lifecycle, timestamped comments, reports, messages, reviews | 1.5 | ✅ |
| 4.3 | Sponsors: profiles, opportunities (athlete/team/tournament/…); packages; proposals; saved opportunities | 1.7, 3.1 | ✅ |
| 4.4 | Recruitment: vacancies, opportunities, trial invitations, CV sharing | 1.7 | ✅ post / apply / decide (`/organisations?tab=recruitment`, `/recruitment/[id]`); CV at `/players/[id]` |
| 4.5 | Equipment & services marketplace | 1.5 | ✅ listings, search, rental/service requests, provider decisions (`/marketplace`, `/marketplace/[id]`, `/marketplace/requests`) · ⬜ reviews |
| 4.6 | Payments architecture (test-mode adapter, requests, statuses, history) | 4.1–4.3 | ✅ test mode only: pay buttons on approved bookings, analysis requests and tournament fees → ledger → simulated completion → refund request (`/payments`); 🔒 live charges need a configured, verified provider · ⬜ invoices/financial reporting |

## Phase 5 — Engagement (PDF p. 43)

| # | Deliverable | Depends on | Status |
|---|---|---|---|
| 5.1 | Live scoreboard + commentary (derived from events) + deterministic/AI match summary | 2.10 | ✅ |
| 5.2 | Achievements & milestones; leaderboards (metric × format × scope) | 2.11 | ✅ |
| 5.3 | Community: follows, groups, team chat, challenges/rematches | 1.8 | ✅ feed/following/public posts, comments, likes, groups, report/block (`/community`), challenges (`/discovery?tab=challenges`), sportsmanship ratings · 🔭 team / locker-room chat |
| 5.4 | Notifications (in-app, realtime) | 1.5 | ✅ |
| 5.5 | Social sharing of match pages | 5.1 | ✅ |
| 5.6 | Territory domination, rivalries | 5.3 | 🔭 |

## Phase 6 — Testing & Launch (PDF p. 43)

| # | Deliverable | Depends on | Status |
|---|---|---|---|
| 6.1 | Unit tests: engine (runs/extras/legal balls/overs/strike/wickets/innings end/corrections/stats/points/NRR/standings/formats) | Phase 2–3 | ✅ |
| 6.2 | API integration tests (auth, teams, invitations, matches, scoring with idempotency/concurrency, finalisation, DLS, tournaments, formats, Smart Play, profiles, payments, dashboard, SSE) | 0.4 | ✅ 20 tests on an embedded PostgreSQL (or `TEST_DATABASE_URL`); skip with a stated reason if neither is available |
| 6.3 | Playwright E2E for landing, public directories, sign-in, SMART PLAY, venue booking, organiser/provider consoles, payments, NRR/DLS tools, scoring console, notifications, settings, admin | Phase 1–2 | ✅ 32 specs × desktop + Pixel 7 mobile projects (`apps/web/e2e`) against the local stack; skip with reasons when API/seed unavailable |
| 6.4 | Security review (RLS, authorization matrix, upload restrictions, minors flag) | all | ✅ documented in `SYSTEM_ARCHITECTURE.md`; authorisation covered by API tests (403 paths) · ⬜ external penetration test |
| 6.5 | Deployment configuration (Vercel, Railway, Supabase) | all | ✅ config / 🔒 accounts |
| 6.6 | Final demonstration script (Part 29) | all | ✅ `README.md` → Demonstration walkthrough with demo accounts |

---

## Dependency order for a new contributor

1. `packages/types` → 2. `database/migrations` → 3. `packages/cricket-engine` → 4. `apps/api` module → 5. `apps/web` feature → 6. tests → 7. docs.
Never build a UI against data that is not yet modelled in `packages/types` and the database.
