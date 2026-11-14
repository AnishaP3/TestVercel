# SMART CRICKET — PDF Requirements Mapping

Source of truth: **"Project 5 - SMART CRICKET - Oct.pdf"** (48 pages, "Complete Project Outline and Student Development Guide").
Every requirement below cites the PDF page(s) where it appears. Status values mirror `docs/FEATURE_CHECKLIST.md`
(**Not Started / In Progress / Completed / Blocked / Future Phase**). "Completed" is only used for behaviour that exists in
code and has been verified (type-check, unit test, or manual run). See the verification notes in `README.md`.

Legend for the *Scope* column: **P** = initial prototype (required for the Part 29 demonstration), **C** = long-term
commercial feature explicitly described as "eventual/future" in the PDF.

---

## 0. Document structure of the PDF

| PDF Part | Pages | Content |
|---|---|---|
| Part 1 — Project Overview, 1.2 Executive Summary | 1 | 20 capability areas; responsive web app with architecture for future mobile apps |
| Part 2 — Objectives | 2 | Primary athlete journey; 9 technical objectives; 8 student deliverables; "one application, not 14 projects" |
| Parts 3–24 — Modules 1–22 | 3–33 | Functional modules (see §2) |
| Part 25 — Technical Architecture | 33–35 | Technology table, modular structure, integration principle |
| Part 26 — Allocation | 35–36 | 14 student work packages |
| Part 27 — Detailed Student Tasks | 36–42 | 6 tasks per work package |
| Part 28 — Development Phases | 42–43 | Six phases |
| Part 29 — Final Demonstration | 44–45 | 15-step acceptance scenario (840 hours) |
| Part 30 — Long-Term Startup Roadmap | 45–46 | Commercial phases 1–3 |
| Part 31 — Revenue Model | 46–47 | Revenue sources |
| Part 32 — Success Criteria | 47 | 15 criteria |
| Final Project Vision | 47–48 | Role value propositions; Discover → Play → Score → … → Grow |

---

## 1. Cross-cutting requirements

| ID | Requirement | Pages | Module | Dependencies | Scope | Status |
|---|---|---|---|---|---|---|
| X-01 | Responsive web application whose architecture supports future mobile apps | 1 | All | Next.js App Router, REST API usable by mobile clients | P | Completed |
| X-02 | Interconnected athlete journey: profile → team → tournament → match → statistics → points → leaderboards → discoverable by analysts/sponsors | 2 | 2,3,4,5,6,10,13,14,17 | Shared database + shared match models | P | Completed (walked end-to-end in the browser with the demo accounts; see README → Demonstration) |
| X-03 | Secure registration/login, multiple account types, centralized cricket database | 2 | 1 | Supabase Auth, PostgreSQL | P | Completed |
| X-04 | Live scoring, accurate statistics, DLS & NRR support | 2 | 4,5,6,7,8 | `packages/cricket-engine` | P | Completed (engine, scoring console `/matches/[id]/score`, `/tools/nrr`, `/tools/dls` workflow); DLS official results remain Blocked on a validated resource table |
| X-05 | Allow future expansion without rebuilding the application | 2 | All | Modular monorepo, versioned API | P | Completed |
| X-06 | Student deliverables: module, documented requirements, DB tables, UI, backend, integration, testing, documentation | 2 | All | `docs/*`, tests | P | Completed (`README.md`, `docs/SYSTEM_ARCHITECTURE.md`, `docs/DATABASE_SCHEMA.md`, `docs/API_DOCUMENTATION.md`, `docs/FEATURE_CHECKLIST.md`, tests in each package) |
| X-07 | All modules function as one application rather than 14 separate projects | 2, 35 | All | Shared DB, shared API, shared UI shell | P | Completed (architecture) |
| X-08 | Integration principle: a wicket recorded by scoring updates fielding stats, match calculations, tournament records, player profile and live display | 35 | 4,5,6,7,10,16 | Event-sourced match state, finalization pipeline | P | Completed |
| X-09 | Shared data models designed before independent module development | 35 | All | `packages/types`, `database/migrations`, `docs/DATABASE_SCHEMA.md` | P | Completed |

---

## 2. Functional modules

### MODULE 1 — User Registration and Account Management (pp. 3–5)

| ID | Requirement | Pages | Dependencies | Scope | Status |
|---|---|---|---|---|---|
| M01-01 | Users register and select the cricket activities (roles) they participate in; one individual may hold multiple roles | 3 | Supabase Auth, `user_roles` | P | Completed |
| M01-02 | Ten account types: Player, Team Captain/Owner, Tournament Organizer, Venue Provider, Analyst, Sponsor, Coach/Academy, Umpire/Scorer, Club/Association, Administrator | 3–4 | `user_role` enum | P | Completed |
| M01-03 | Registration fields: full name, email, mobile number, password, country, state/province, city, preferred language, account role(s) | 4 | Locations API | P | Completed |
| M01-04 | Location selection with searchable dropdowns; countries/states/cities loaded dynamically | 4 | `/locations/*` endpoints (country-state-city dataset) | P | Completed |
| M01-05 | Secure login | 4 | Supabase Auth | P | Completed |
| M01-06 | Password reset | 4 | Supabase Auth recovery flow | P | Completed |
| M01-07 | Email verification | 4 | Supabase Auth confirm email + `/auth/callback` | P | Completed |
| M01-08 | Role-based access | 4 | API `authorize()` middleware; role-aware navigation | P | Completed |
| M01-09 | Profile editing | 4 | `PATCH /users/me` | P | Completed |
| M01-10 | Account deactivation | 4 | `POST /users/me/deactivate` | P | Completed |
| M01-11 | Session management | 4 | Supabase SSR cookies, middleware refresh, sign-out | P | Completed |
| M01-12 | Example workflow: register → select Player + Team Captain → Canada → Alberta → Edmonton → account created → create profile/manage team | 5 | M01-01..04, M02, M03 | P | Completed |
| M01-13 | Administrator role cannot be self-assigned; privileged assignment only via admin workflow | 4, 32 | Admin API | P | Completed |

### MODULE 2 — Digital Cricket Player Profile (pp. 5–7)

| ID | Requirement | Pages | Dependencies | Scope | Status |
|---|---|---|---|---|---|
| M02-01 | Permanent digital cricket identity containing history, statistics, achievements, rankings, opportunities | 5 | `player_profiles`, `player_match_performances` | P | Completed |
| M02-02 | Personal info: name, photo, country & city, age category, preferred formats, playing availability | 5 | Supabase Storage (photo) | P | Completed |
| M02-03 | Cricket info: batting style, bowling style, primary/secondary role, wicketkeeping ability, current team, previous teams, club affiliations | 5–6 | Teams module | P | Completed |
| M02-04 | Career statistics: matches, innings, runs, batting average, strike rate, wickets, bowling average, economy, catches, run-outs, stumpings, fielding points, overall performance points | 6 | Scoring engine finalization | P | Completed |
| M02-05 | Achievements: centuries, half-centuries, five-wicket hauls, hat-tricks, tournament awards, player-of-the-match, best fielder awards | 6 | Statistics + tournament awards | P | Completed (derived milestones; organiser awards tab with statistics-based suggestions that are never auto-assigned) |
| M02-06 | Cricket CV generation — auto-updating résumé with verified stats, history, achievements, shared analyst reports | 6 | M02-04, M13 | P | Completed (JSON/HTML CV) |
| M02-07 | Verification classification: self-reported, scorer verified, organizer verified, officially certified; never auto-verify | 6–7 | `verification_level` on performances | P | Completed |
| M02-08 | Searchable player directory | 7 | `GET /players` | P | Completed |

### MODULE 3 — Team Creation and Management (pp. 7–8)

| ID | Requirement | Pages | Dependencies | Scope | Status |
|---|---|---|---|---|---|
| M03-01 | Team creation: name, logo, country, city, home ground, captain, vice-captain, preferred format, description | 7 | Venues (home ground) | P | Completed |
| M03-02 | Roster: invite players, accept membership requests, remove players, assign playing roles, select playing XI, nominate substitutes, track availability, announcements | 7–8 | Invitations, `match_players` | P | Completed |
| M03-03 | Team statistics: matches, wins, losses, ties, no-results, total runs, wickets, fielding performance, team rankings, recent results | 8 | Finalized matches | P | Completed |
| M03-04 | Example: Edmonton Strikers invites 15 players, 11 selected, rest reserves, stats update automatically | 8 | M03-02, M04 | P | Completed |
| M03-05 | Match invitation link sent to players, scorers, umpires, volunteers; they accept and the match is auto-filled | 8 | `match_invitations` tokens | P | Completed |
| M03-06 | Team dashboard connected to player profiles and matches | 8 | M02, M04 | P | Completed |

### MODULE 4 — Live Cricket Scoring Engine (pp. 8–11)

| ID | Requirement | Pages | Dependencies | Scope | Status |
|---|---|---|---|---|---|
| M04-01 | Ball-by-ball scoring for conventional and configurable recreational formats | 9 | Engine `MatchConfig` + Smart Formats modifiers | P | Completed |
| M04-02 | Match creation: Team A, Team B, format, overs, players, ground, date, officials, playing conditions | 9 | Teams, venues | P | Completed |
| M04-03 | Toss: winner, bat/bowl decision, opening batters, opening bowler | 9 | Engine `toss` + `batter_in`/`bowler_change` events | P | Completed |
| M04-04 | Runs 0–6 or additional runs where applicable | 9 | Engine | P | Completed |
| M04-05 | Extras: wide, no-ball, bye, leg-bye, penalty runs | 9 | Engine | P | Completed |
| M04-06 | Dismissals: bowled, caught, LBW, run-out, stumped, hit wicket, caught & bowled, obstructing the field, hit the ball twice, timed out, retired out — correct rules per dismissal | 9–10 | Engine `rules.ts` | P | Completed |
| M04-07 | Special events: free hits, overthrows, short runs, dead balls, penalty runs, retired hurt, substitute fielders, injuries, rain interruptions, super overs, declarations, follow-ons, innings forfeitures, match abandonment, score corrections | 10 | Engine event types | P | Completed |
| M04-08 | Each delivery stored as an individual event (match, innings, over, delivery, batter, bowler, runs, extras, wicket) | 10–11 | `match_events` table | P | Completed |
| M04-09 | Scoreboard calculated from recorded events; recalculation after corrections | 11 | Engine reducer; correction/void events | P | Completed |
| M04-10 | Scoring interface updates scoreboard, scorecards, player statistics | 11 | API + Realtime + UI | P | Completed |
| M04-11 | Transactions, concurrency control and scoring permissions (prompt §6) | — | `expected_sequence` optimistic concurrency, `SELECT … FOR UPDATE` | P | Completed |

### MODULE 5 — Complete Fielding Performance System (pp. 11–12)

| ID | Requirement | Pages | Dependencies | Scope | Status |
|---|---|---|---|---|---|
| M05-01 | Record catches, dropped catches, direct-hit run-outs, assisted run-outs, stumpings, misfields, runs saved, boundary saves, successful throws, wicketkeeping contributions | 11–12 | Engine `fielding` events + wicket payloads | P | Completed |
| M05-02 | Fielding dashboard (catches, run-outs, stumpings, runs saved, fielding points) | 12 | Statistics API | P | Completed |
| M05-03 | Configurable fielding points stored in a configuration table (sample defaults: catch 8, direct-hit 12, assisted 6, stumping 10, dropped −5 — illustrative only) | 12 | `performance_rule_sets` | P | Completed |
| M05-04 | Organizer chooses whether fielding points affect awards or only appear in statistics | 12 | Tournament settings | P | Completed |

### MODULE 6 — Complete Cricket Performance Rating (pp. 13–14)

| ID | Requirement | Pages | Dependencies | Scope | Status |
|---|---|---|---|---|---|
| M06-01 | Performance = batting + bowling + fielding; match-specific points and long-term ratings | 13 | Engine `performance.ts` | P | Completed |
| M06-02 | Match points for runs, boundaries, strike rate, wickets, economy, maidens, catches, run-outs, stumpings, runs saved | 13 | Configurable rule set | P | Completed |
| M06-03 | Career rating factors: format, competition level, opposition strength, recent performance, number of verified matches, player role | 13 | Engine `careerRating()` | P | Completed |
| M06-04 | Identify Best Batter, Best Bowler, Best Fielder, Best All-Rounder, Smart Impact Player | 14 | Engine `matchAwards()` | P | Completed |
| M06-05 | Engine connected to scoring, statistics and leaderboards | 14 | Finalization pipeline | P | Completed |

### MODULE 7 — Duckworth–Lewis–Stern (pp. 14–15)

| ID | Requirement | Pages | Dependencies | Scope | Status |
|---|---|---|---|---|---|
| M07-01 | DLS button during live match uses live match state (no re-entry) | 14 | Scoring state | P | Completed |
| M07-02 | Inputs: original overs, first-innings score, current score, wickets lost, overs completed, interruptions, revised overs, DLS edition | 14 | Interruption events | P | Completed (all values are taken from the live match state and the interruption/resume events; the edition is a property of the configured resource table, not a per-match input) |
| M07-03 | Dashboard: par score, revised target, runs required, overs remaining, minimum overs, calculation history | 15 | Engine `dls.ts` | P | Completed (interruption history, overs remaining, officially adopted target, `target_set` audit trail) / **Blocked** (computed par score and revised target are shown as UNAVAILABLE until a validated resource table is configured via `DLS_RESOURCE_TABLE_PATH`; the Standard Edition worksheet on `/tools/dls` is labelled PROVISIONAL) |
| M07-04 | Workflow: interruption recorded → organizer enters revised overs → DLS shown → scorer confirms officially adopted target → live scoreboard updates | 15 | `target_set` event | P | Completed |
| M07-05 | Scenario calculator for hypothetical reductions, clearly separated from official decisions | 15 | Engine | P | Completed |
| M07-06 | Production calculator must use an authorized/validated implementation; otherwise results are **provisional** or **authorized manual entry** — never invent official results | 15 | Pluggable `ResourceTableProvider`; no table bundled | P | Completed (framework + manual entry); validated table = Blocked (requires licensed source) |

### MODULE 8 — Net Run Rate and Qualification (p. 16)

| ID | Requirement | Pages | Dependencies | Scope | Status |
|---|---|---|---|---|---|
| M08-01 | Automatic NRR for tournament standings | 16 | Standings engine | P | Completed |
| M08-02 | Current NRR, updated NRR after each match, projected NRR, required NRR, chase-time calculations, victory-margin calculations, qualification scenarios | 16 | Engine `nrr.ts` | P | Completed |
| M08-03 | Example: compute required result from opponent score, target NRR, remaining overs, tournament stats | 16 | Engine | P | Completed |
| M08-04 | Overs handled as balls; all-out counts full quota; revised-overs rules | — (prompt §6) | Engine | P | Completed |

### MODULE 9 — SMART FORMATS (pp. 17–18)

| ID | Requirement | Pages | Dependencies | Scope | Status |
|---|---|---|---|---|---|
| M09-01 | "SURPRISE ME — GENERATE A CRICKET GAME" main button | 17 | UI | P | Completed |
| M09-02 | Inputs: players, available time, ground type, skill level, overs, intensity, rule variation level | 17 | Engine `formats/generator.ts` | P | Completed |
| M09-03 | Example outputs POWER SIX CRICKET and FIELDING CHALLENGE CRICKET reproducible from the rule library | 17 | Rule library | P | Completed |
| M09-04 | Library of approved rules; generator selects compatible rules; AI generates name/description; scoring logic deterministic | 17–18 | OpenAI optional | P | Completed |
| M09-05 | Generate, regenerate, edit rules, save, share, create match, create tournament, rate, view popular | 18 | `custom_formats` | P | Completed (`/formats`, `/formats/[id]` → Use in a match / Create tournament; fixture matches inherit the format) |

### MODULE 10 — Tournament and League System (pp. 18–19)

| ID | Requirement | Pages | Dependencies | Scope | Status |
|---|---|---|---|---|---|
| M10-01 | Creation: name, location, format, dates, number of teams, registration fee, rules, grounds, sponsors, prize info | 18–19 | Venues, sponsors | P | Completed |
| M10-02 | Types: round robin, knockout, group stages, league + playoffs, double elimination, custom | 19 | Engine `fixtures.ts` | P | Completed |
| M10-03 | Team registration, player registration, eligibility verification | 19 | `tournament_teams` | P | Completed (team registration/approval/seeding) / Not Started (automated player eligibility rules — organisers review squads manually; eligibility disputes can be raised) |
| M10-04 | Fixture generation, ground allocation, umpire & scorer assignments | 19 | Matches, officials | P | Completed |
| M10-05 | Points tables, NRR, playoffs, results, awards, certificates | 19 | Standings engine | P | Completed (standings/results) / Not Started (certificates) |
| M10-06 | Public tournament page: fixtures, results, live scores, standings, statistics, sponsors, announcements | 19 | Public API | P | Completed |

### MODULE 11 — SMART PLAY (pp. 20–21)

| ID | Requirement | Pages | Dependencies | Scope | Status |
|---|---|---|---|---|---|
| M11-01 | Find a game by country, city, distance, date, time, format, skill level, available positions | 20 | `discovery_posts`, public matches | P | Completed |
| M11-02 | Find opponents (teams by skill, availability, location) | 20 | Teams | P | Completed |
| M11-03 | Find substitute players (captain requests) | 20 | Discovery posts | P | Completed |
| M11-04 | Find practice partners (batting/bowling/wk/fielding) | 20 | Discovery posts | P | Completed |
| M11-05 | AI matchmaking recommendations: skill compatibility, location, availability, role, reliability, match history (explainable scoring) | 20–21 | Engine `matchmaking.ts` | P | Completed (deterministic) |
| M11-06 | Automated team balancing with captain adjustment | 21 | Engine `balance.ts` | P | Completed |

### MODULE 12 — SMART VENUES (pp. 21–22)

| ID | Requirement | Pages | Dependencies | Scope | Status |
|---|---|---|---|---|---|
| M12-01 | Venue info: name, country & city, address, ground type, pitch type, photos, hourly price, availability, lighting, parking, changing rooms, equipment, reviews | 21 | Storage | P | Completed |
| M12-02 | Search, filter, view availability, request bookings, manage requests, cancel, booking history | 21–22 | `venue_bookings` | P | Completed |
| M12-03 | Live sports map of public matches, venues, tournaments, teams seeking players | 22 | Mapping provider | C | Future Phase (lat/lng stored; map foundation) |
| M12-04 | Weather-aware planning | 22 | Weather API | C | Future Phase |

### MODULE 13 — SMART ANALYSIS (pp. 22–23)

| ID | Requirement | Pages | Dependencies | Scope | Status |
|---|---|---|---|---|---|
| M13-01 | Human analysts — not AI coaching | 22 | — | P | Completed (copy + architecture) |
| M13-02 | Player: upload videos, select analysis type, search analysts, compare profiles, submit requests, track status, receive reports, review analysts | 22 | Supabase Storage | P | Completed (requests carry a video link; direct uploads use signed Storage URLs and are **Blocked** here until a Supabase project is configured — the UI says so) |
| M13-03 | Categories: batting, bowling, fielding, wicketkeeping, match performance, team strategy, opposition analysis | 23 | Enum | P | Completed |
| M13-04 | Analyst: profile, prices, specializations, receive requests, review videos, timestamped comments, upload reports, communicate, track completed | 23 | `analysis_*` tables | P | Completed |
| M13-05 | Workflow: upload → category → choose analyst → accept → review → report → player receives | 23 | M13-02..04 | P | Completed |

### MODULE 14 — SMART SPONSORS (pp. 23–25)

| ID | Requirement | Pages | Dependencies | Scope | Status |
|---|---|---|---|---|---|
| M14-01 | Sponsor account: business name, logo, industry, country, city, budget, preferred categories | 24 | `sponsor_profiles` | P | Completed |
| M14-02 | Categories: athletes, teams, tournaments, academies, clubs, events | 24 | Enum | P | Completed |
| M14-03 | Filters: location, budget, format, competition level, athlete performance, audience, duration | 24 | Opportunities API | P | Completed |
| M14-04 | Athlete sponsorship profiles with verified stats, achievements, videos, interests | 24 | Player profiles | P | Completed |
| M14-05 | Tournament packages: Title, Gold, Silver, Match, Award sponsor | 25 | Opportunities `packages` | P | Completed |
| M14-06 | Dashboard: browse, save, send proposals, track negotiations, manage sponsorships, campaign performance | 25 | Proposals | P | Completed (browse/save/propose/track) / Future Phase (campaign performance analytics) |

### MODULE 15 — SMART CONNECT (pp. 25–26)

| ID | Requirement | Pages | Dependencies | Scope | Status |
|---|---|---|---|---|---|
| M15-01 | Player/team/tournament follows | 25 | `follows` | P | Completed |
| M15-02 | Community groups, team chat, locker-room chat | 25 | `community_groups`, team announcements | P | Completed (groups, posts, comments, likes, follows at `/community`; team announcements on team pages) / Future Phase (real-time team & locker-room chat) |
| M15-03 | Match challenges and rematch scheduling | 25 | `match_challenges` | P | Completed (API) |
| M15-04 | Achievements, milestones, sportsmanship ratings | 26 | Statistics | P | Completed (milestones; participants rate opposition sportsmanship on completed matches, aggregated per team in `GET /teams/:id`) |
| M15-05 | Territory domination (champions, challenges, defences, history, local leaderboards) | 26 | Venues + results | C | Future Phase (schema foundation) |
| M15-06 | Cricket rivalries (historical results, upcoming matches) | 26 | Matches | C | Future Phase (schema foundation) |

### MODULE 16 — SMART MEDIA (pp. 26–27)

| ID | Requirement | Pages | Dependencies | Scope | Status |
|---|---|---|---|---|---|
| M16-01 | Live scorecards, ball-by-ball commentary, match summaries, player/team highlights, galleries, tournament media pages, notifications, social sharing | 26–27 | Engine commentary + public match page | P | Completed (scorecard/commentary/summary/sharing) / Future Phase (galleries) |
| M16-02 | AI-generated written summaries from verified scoring data only | 27 | Engine facts → OpenAI optional, deterministic fallback | P | Completed |
| M16-03 | Automated highlights linking video timestamps to events | 27 | Future | C | Future Phase (event timestamps retained) |
| M16-04 | Interactive ball-by-ball replay timeline | 27 | Events | C | Future Phase (events are replayable; UI not built) |

### MODULE 17 — Rankings and Achievements (pp. 27–28)

| ID | Requirement | Pages | Dependencies | Scope | Status |
|---|---|---|---|---|---|
| M17-01 | Rankings: local, city, regional, national, global, format, age category; batting, bowling, fielding, all-round | 27 | Leaderboards API | P | Completed (city/country/global × metric × format) |
| M17-02 | Achievements: first century, first five-for, hat-trick, winning streak, best fielder, tournament MVP, most improved | 28 | Statistics | P | Completed (century/fifty/five-for/hat-trick; tournament MVP & best fielder via organiser awards) / Not Started (winning streak, most improved) |
| M17-03 | Challenges: most sixes, best fielding, highest SR, most wickets, best all-round | 28 | Leaderboards | P | Completed (as leaderboard metrics × format × scope at `/leaderboards`) / Future Phase (time-boxed challenge events with entry & prizes) |
| M17-04 | Rankings based on verified performances | 27 | Verification level filter | P | Completed |

### MODULE 18 — Player Recruitment and Opportunities (pp. 28–29)

| ID | Requirement | Pages | Dependencies | Scope | Status |
|---|---|---|---|---|---|
| M18-01 | Search players; filter by role, location, statistics; view verified achievements and videos; invite to trials; post vacancies; publish opportunities | 28–29 | Player directory | P | Completed (directory/vacancies/opportunities) |
| M18-02 | Transfers, NOC requests, registration clearances, selection invitations, CV sharing | 29 | Workflow tables | C | Future Phase (schema foundation) / CV sharing Completed |

### MODULE 19 — Equipment and Services Marketplace (pp. 29–30)

| ID | Requirement | Pages | Dependencies | Scope | Status |
|---|---|---|---|---|---|
| M19-01 | Listings for rental, lending, used equipment, training equipment, nets, bowling machines, coaching, scoring, umpiring, photography, videography | 29 | `marketplace_listings` | C | Completed (`/marketplace` categories, create/search listings) |
| M19-02 | Create/search listings, pricing, contact provider, rental requests, manage orders, reviews | 29–30 | — | C | Completed (listings, pricing, requests, provider decisions at `/marketplace/requests`) / Not Started (reviews) |

### MODULE 20 — Cricket Organization Management (pp. 30–31)

| ID | Requirement | Pages | Dependencies | Scope | Status |
|---|---|---|---|---|---|
| M20-01 | Clubs: membership, player registration, teams, attendance, events, announcements | 30 | `clubs` | C | Completed (clubs, members, linked teams at `/clubs/[id]`) / Future Phase (attendance, events) |
| M20-02 | Academies: student registration, schedules, coach assignments, attendance, progress reports, fees | 30 | `academies` | C | Completed (academies, programmes, enrolments at `/academies/[id]`; fees in test mode) / Future Phase (attendance, progress reports) |
| M20-03 | Umpire/scorer: profiles, availability, assignments, reports, qualifications, history | 30–31 | `official_profiles`, `match_officials` | P | Completed (profiles/assignments) |
| M20-04 | Governance: eligibility, transfers, NOCs, disciplinary reports, disputes, appeals | 31 | Admin | C | Completed (participants raise disputes from the match page; administrators resolve in `/admin?tab=disputes`) / Future Phase (transfers, NOCs, appeals) |

### MODULE 21 — Payment Management (pp. 31–32)

| ID | Requirement | Pages | Dependencies | Scope | Status |
|---|---|---|---|---|---|
| M21-01 | Payment categories: tournament registrations, venue bookings, analyst services, academy fees, memberships, rentals, sponsorships, premium subscriptions | 31 | `payments` | P | Completed (architecture, test mode) |
| M21-02 | Payment requests, transaction history, invoices, refund requests, status, financial reporting | 31–32 | — | P | Completed (requests, status, history, refund requests at `/payments` — test mode) / Not Started (invoices, financial reporting) |
| M21-03 | Country-appropriate payment methods; no cash wagering | 32 | Provider adapter | P | Completed (provider adapter in test mode; no wagering features) |

### MODULE 22 — Admin Dashboard and Security (pp. 32–33)

| ID | Requirement | Pages | Dependencies | Scope | Status |
|---|---|---|---|---|---|
| M22-01 | User management, role management, account verification, disputes, venue/analyst/sponsor verification, content moderation, suspicious activity reports, system analytics, audit logs | 32 | Admin API | P | Completed (users/roles/verification/audit/analytics) / In Progress (moderation queue UI) |
| M22-02 | Security: secure auth, RBAC, input validation, upload restrictions, DB access controls, backups, privacy, account deletion, protection of minors, secure payments | 32–33 | RLS, Zod, Storage policies | P | Completed (auth/RBAC/validation/RLS/deletion/minor flag) / Blocked (backups — Supabase project setting) |

---

## 3. Technical architecture requirements (pp. 33–35)

| ID | Requirement | Pages | Status |
|---|---|---|---|
| T-01 | Frontend React / Next.js | 33 | Completed |
| T-02 | Backend Node.js / Express / TypeScript | 33 | Completed |
| T-03 | Database PostgreSQL / Supabase | 33 | Completed |
| T-04 | Supabase Auth, Realtime, Storage | 33 | Completed in code (Auth provider, Realtime subscriptions, Storage signed uploads) / **Blocked for live verification** — no Supabase project is configured here, so only the development auth provider, SSE + `pg_notify` realtime and the "storage disabled" path were exercised |
| T-05 | Hosting Vercel (web) / Railway (API) | 33 | Completed (config files) — deployment itself requires accounts |
| T-06 | OpenAI APIs for AI features | 33 | Completed (optional, graceful fallback) |
| T-07 | Mapping provider | 33 | Future Phase |
| T-08 | Country-compatible payment provider | 33 | Blocked (test-mode adapter complete; a live provider needs merchant accounts and verification before `PAYMENTS_PROVIDER=stripe` is enabled) |
| T-09 | Vitest / Playwright | 33 | Completed (Vitest: engine 64, schema 7, API 20; Playwright: 32 specs × desktop + mobile = 64 runs) |
| T-10 | GitHub version control | 33 | Completed (git initialised; remote requires account) |
| T-11 | Modular structure with frontend/backend module folders listed on pp. 34–35 | 34–35 | Completed (`apps/web/src/app/(app)/<module>` + `apps/web/src/components/<module>`, `apps/api/src/modules/<module>`) |

---

## 4. Work packages (pp. 35–42) → repository ownership

| WP | Student responsibility (PDF) | Repository area |
|---|---|---|
| 1 | Architecture, authentication, global locations | `apps/api/src/modules/{auth,users,locations}`, `apps/web/app/(auth)`, `packages/config` |
| 2 | Player profiles, cricket CV, statistics | `modules/players`, `modules/statistics`, `apps/web/features/players` |
| 3 | Teams, clubs, match creation | `modules/teams`, `modules/matches`, `features/teams`, `features/matches` |
| 4 | Cricket scoring engine | `packages/cricket-engine/src/scoring`, `modules/scoring`, `features/scoring` |
| 5 | Fielding and performance points | `cricket-engine/src/{fielding,performance}.ts` |
| 6 | DLS, NRR, cricket calculations | `cricket-engine/src/{dls,nrr}.ts`, `features/calculators` |
| 7 | Tournaments and fixtures | `cricket-engine/src/tournaments`, `modules/tournaments`, `features/tournaments` |
| 8 | AI game generator | `cricket-engine/src/formats`, `modules/formats`, `features/formats` |
| 9 | Matchmaking and player discovery | `cricket-engine/src/matchmaking.ts`, `modules/discovery`, `features/play` |
| 10 | Venues and bookings | `modules/venues`, `features/venues` |
| 11 | Video analyst marketplace | `modules/analysis`, `features/analysis` |
| 12 | Sponsor marketplace | `modules/sponsorships`, `features/sponsors` |
| 13 | Live dashboard, community, media | `modules/{community,media,notifications}`, `features/{live,community}` |
| 14 | Testing, integration, security, deployment | `tests/`, `apps/*/tests`, `database/`, deployment configs |

---

## 5. Development phases (pp. 42–43)

See `docs/IMPLEMENTATION_PLAN.md`. Phase mapping: 1 Foundation → 2 Cricket Engine → 3 Competition Platform → 4 Marketplaces → 5 Engagement → 6 Testing and Launch.

## 6. Final demonstration (pp. 44–45)

| Step | Scenario | Modules | Status |
|---|---|---|---|
| 1 | Register players, captains, organizers, analysts, sponsors | 1 | Completed |
| 2 | Register two teams and assign players | 3 | Completed |
| 3 | Create tournament and generate fixtures | 10 | Completed |
| 4 | Smart Formats six-over game with approved rules | 9 | Completed |
| 5 | Score deliveries, runs, extras, dismissals, fielding events | 4, 5 | Completed |
| 6 | Live batting, bowling, fielding dashboards | 4, 5, 16 | Completed |
| 7 | Automatic performance points | 6 | Completed |
| 8 | Interruption → DLS panel (validated or labelled manual target); tournament NRR | 7, 8 | Completed (manual/provisional path) |
| 9 | Finalize match → standings update | 10 | Completed |
| 10 | Player career statistics reflect completed match | 2 | Completed |
| 11 | Upload video → analysis request | 13 | Completed |
| 12 | Sponsor searches opportunities → proposal | 14 | Completed |
| 13 | Location filters find an available match | 11 | Completed |
| 14 | Find venue → booking request | 12 | Completed |
| 15 | Public match page: result, scorecard, fielding stats, points, summary | 16 | Completed |

## 7. Long-term roadmap, revenue model, success criteria (pp. 45–48)

- Commercial Phase 1 (reliable scoring, offline scoring, authorized DLS, tournaments, profiles, teams, NRR) — *offline scoring* and *authorized DLS engine* are Future Phase / Blocked (licensing).
- Commercial Phase 2 (marketplaces, recruitment, payments, advanced fielding, rankings) — foundations exist, see module tables.
- Commercial Phase 3 (automated highlights, video sync, advanced analytics, global challenges, league auctions, association management, enterprise, API integrations) — Future Phase; versioned REST API is the integration surface.
- Revenue model (pp. 46–47) — informs the `payments` category enum and `premium_subscriptions` placeholder; no billing is live (test mode only).
- Success criteria (p. 47) — tracked one-to-one in `docs/FEATURE_CHECKLIST.md` §"Success criteria".
