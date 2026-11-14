# SMART CRICKET — API Documentation

Base URL: `/api/v1`. Interactive docs: `GET /api/v1/docs` (Swagger UI) · machine-readable: `GET /api/v1/openapi.json`.

This reference is generated from the running API's OpenAPI document (199 paths, 239 operations; an operation listed under two tags appears in both sections). Regenerate with `pnpm --filter @smart-cricket/api openapi > /tmp/openapi.json` followed by `node scripts/api-docs.mjs` (see `docs/CONTRIBUTING.md`).

## Conventions

- **Envelope.** Success: `{ "data": …, "meta"?: { "pagination"?: { page, pageSize, total, totalPages }, … } }`. Errors: `{ "error": { "code", "message", "details"? } }`. Codes: `BAD_REQUEST` (400), `VALIDATION_ERROR` (400, `details` is the Zod `flatten()` output with `fieldErrors`), `INVALID_JSON` (400), `INVALID_REFERENCE` (400, FK violation), `CONSTRAINT_VIOLATION` (400, check constraint), `UNAUTHORIZED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `CONFLICT` (409), `ALREADY_EXISTS` (409, unique violation), `SERVICE_UNAVAILABLE` (503, e.g. storage/AI/payments not configured), `INTERNAL_ERROR` (500).
- **Auth.** `Authorization: Bearer <access token>`. In production the token is a Supabase Auth JWT (verified with `SUPABASE_JWT_SECRET` or the project JWKS). With `AUTH_PROVIDER=local` — development only, refused when `NODE_ENV=production` — the API issues its own HS256 session tokens via `/auth/local/*`. Role gates read `user_roles`; `administrator` passes every gate. "optional" below means the endpoint is public but returns richer data when signed in.
- **Pagination.** `?page=1&pageSize=20` (`pageSize` ≤ 100) on list endpoints; `meta.pagination` is always present on paginated responses.
- **Scoring integrity.** `POST /matches/{id}/events` validates each event against the derived match state before appending. Send `clientEventId` for idempotent retries (the same id is never applied twice) and `expectedSequence` for optimistic concurrency (409 `CONFLICT` when another scorer appended first). Only the active scoring session may append; corrections are new events, never edits.
- **Realtime.** `GET /matches/{id}/stream` is a Server-Sent Events feed: it first sends a `snapshot` event (`status`, `lastSequence`, `scoreboard`) and then `event_appended` / status messages, with a `: ping` heartbeat every 25 s. After a reconnect, clients compare the snapshot's `lastSequence` with what they hold and catch up with `GET /matches/{id}/events?after=<sequence>` — a realtime message is never treated as proof that the write succeeded. Supabase Realtime channels are used in addition when configured.
- **Demonstration data.** Seed rows carry `isDemo: true` and the web app labels them; they are never presented as real matches.
- **Guardrails enforced server-side.** DLS endpoints return `available: false` plus the interruption workflow and authorised manual-target entry unless a validated resource table is configured; statistics are derived from scored events and the submitter can never mark them verified; payments are `mode: "test"` until a provider is configured and verified; there are no wagering endpoints; OpenAI-backed endpoints answer with `aiAvailable: false` and deterministic fallbacks when no key is configured.

## Endpoints by module


### System (2)

| Method | Path | Summary | Access | Notes |
|---|---|---|---|---|
| `GET` | `/health` | Liveness probe | public |  |
| `GET` | `/ready` | Readiness probe (database connectivity and integration status) | public |  |

### Auth (8)

| Method | Path | Summary | Access | Notes |
|---|---|---|---|---|
| `DELETE` | `/auth/account` | Deactivate own account (soft delete; data retained for match integrity) | bearer |  |
| `GET` | `/auth/me` | Current user profile, roles and onboarding state | bearer |  |
| `PATCH` | `/auth/me` | Update own account details | bearer |  |
| `POST` | `/auth/onboarding/complete` | Mark onboarding as completed | bearer |  |
| `GET` | `/auth/provider` | Which authentication provider this deployment uses | public | `supabase` in production. `local` is a development-only provider that runs without external services. Public. |
| `POST` | `/auth/roles` | Add a self-assignable role to the current account | bearer |  |
| `DELETE` | `/auth/roles/{role}` | Remove a role from the current account (at least one role must remain) | bearer |  |
| `POST` | `/auth/sync` | Create or refresh the application profile for the signed-in Supabase user | public | Idempotent. Call after sign-up/sign-in. Registration metadata (roles, phone, location) is validated with the shared schema. Public. |

### Auth (local provider) (7)

| Method | Path | Summary | Access | Notes |
|---|---|---|---|---|
| `POST` | `/auth/local/change-password` | [local provider] Change the password of the signed-in user | bearer |  |
| `POST` | `/auth/local/forgot-password` | [local provider] Request a password reset link | public | Always returns 200 so e-mail addresses cannot be enumerated. In local mode the reset link is included when the account exists. Public. |
| `POST` | `/auth/local/login` | [local provider] Sign in with e-mail and password | public |  |
| `POST` | `/auth/local/register` | [local provider] Register with e-mail, password, roles and location | public |  |
| `POST` | `/auth/local/resend-verification` | [local provider] Issue a fresh e-mail verification link for the signed-in user | bearer |  |
| `POST` | `/auth/local/reset-password` | [local provider] Set a new password with a reset token | public |  |
| `POST` | `/auth/local/verify-email` | [local provider] Confirm an e-mail address with a verification token | public |  |

### Locations (4)

| Method | Path | Summary | Access | Notes |
|---|---|---|---|---|
| `GET` | `/locations/countries` | List countries (optionally filtered by search text) | public |  |
| `GET` | `/locations/countries/{countryCode}/states` | States / provinces of a country | public |  |
| `GET` | `/locations/countries/{countryCode}/states/{stateCode}/cities` | Cities of a state | public |  |
| `GET` | `/locations/search` | Search cities worldwide by name (returns country and state context) | public |  |

### Media (4)

| Method | Path | Summary | Access | Notes |
|---|---|---|---|---|
| `GET` | `/media/config` | Upload capability and per-bucket limits | public |  |
| `GET` | `/media/download-url` | Signed download URL for a private object you may access | bearer |  |
| `GET` | `/media/mine` | Assets I uploaded | bearer |  |
| `POST` | `/media/signed-upload` | Create a signed upload URL (validates bucket, content type and size) | bearer |  |

### Players (8)

| Method | Path | Summary | Access | Notes |
|---|---|---|---|---|
| `GET` | `/players` | Searchable player directory | optional |  |
| `GET` | `/players/{id}` | Public player profile with career summary, teams and achievements | optional |  |
| `GET` | `/players/{id}/achievements` | Achievement badges with first-achieved dates and verification | public |  |
| `GET` | `/players/{id}/matches` | Match-by-match performance history | public |  |
| `POST` | `/players/{id}/recompute-stats` | Recompute cached career aggregates from match performances (administrators) | bearer — administrator |  |
| `GET` | `/players/{id}/stats` | Career statistics filtered by format and verification level | public |  |
| `GET` | `/players/me/profile` | Own player profile (null when not yet created) | bearer |  |
| `PUT` | `/players/me/profile` | Create or replace own player profile | bearer | Statistics are never entered here — they are derived from scored matches. Identity verification is a separate administrator workflow. Requires authentication. |

### Teams (27)

| Method | Path | Summary | Access | Notes |
|---|---|---|---|---|
| `GET` | `/challenges` | Challenges involving my teams | bearer |  |
| `POST` | `/challenges` | Challenge another team (or request a rematch) | bearer |  |
| `POST` | `/challenges/{id}/decision` | Accept (creates a scheduled match), decline or cancel a challenge | bearer |  |
| `POST` | `/invitations/{id}/respond` | Accept or decline a team invitation | bearer |  |
| `GET` | `/invitations/{token}` | Preview an invitation by token (for shared links) | public |  |
| `GET` | `/invitations/mine` | Pending team and match invitations for the current user | bearer |  |
| `GET` | `/teams` | Browse teams | optional |  |
| `POST` | `/teams` | Create a team (creator becomes owner and captain) | bearer |  |
| `DELETE` | `/teams/{id}` | Deactivate a team (owner) | bearer |  |
| `GET` | `/teams/{id}` | Team profile with members, upcoming fixtures and record | optional |  |
| `PATCH` | `/teams/{id}` | Update team details (managers) | bearer |  |
| `GET` | `/teams/{id}/announcements` | Team announcements (members) | bearer |  |
| `POST` | `/teams/{id}/announcements` | Post an announcement to all members (managers) | bearer |  |
| `DELETE` | `/teams/{id}/announcements/{announcementId}` | Delete an announcement (managers) | bearer |  |
| `GET` | `/teams/{id}/availability` | Member availability for the next match (members) | bearer |  |
| `GET` | `/teams/{id}/invitations` | List invitations for a team (managers) | bearer |  |
| `POST` | `/teams/{id}/invitations` | Invite a player by user id or email (managers) | bearer |  |
| `DELETE` | `/teams/{id}/invitations/{invitationId}` | Revoke a pending invitation (managers) | bearer |  |
| `GET` | `/teams/{id}/join-requests` | Pending join requests (managers) | bearer |  |
| `POST` | `/teams/{id}/join-requests` | Ask to join a team | bearer |  |
| `POST` | `/teams/{id}/join-requests/{requestId}/decide` | Approve or decline a join request (managers) | bearer |  |
| `GET` | `/teams/{id}/matches` | All matches for a team | public |  |
| `DELETE` | `/teams/{id}/members/{userId}` | Remove a member (managers) or leave the team (self) | bearer |  |
| `PATCH` | `/teams/{id}/members/{userId}` | Update a member's role, playing role, jersey or availability | bearer | Members may update their own availability; roles require a manager. Requires authentication. |
| `GET` | `/teams/{id}/rivalries` | Head-to-head records against other teams | public |  |
| `GET` | `/teams/{id}/stats` | Team statistics (record, runs, wickets, fielding, recent form) | public |  |
| `POST` | `/teams/{id}/transfer-ownership` | Transfer team ownership to another active member (owner only) | bearer |  |

### Matches (20)

| Method | Path | Summary | Access | Notes |
|---|---|---|---|---|
| `POST` | `/ai/matches/{id}/summary` | Rewrite the engine's factual match summary in a narrative style (labelled AI-generated when the model is used) | bearer |  |
| `GET` | `/invitations/mine` | Pending team and match invitations for the current user | bearer |  |
| `GET` | `/matches` | List matches (live, upcoming, results) with filters | optional |  |
| `POST` | `/matches` | Create a match | bearer | The creator must manage one of the teams, organise the tournament, or be an administrator. Player lists can be set afterwards. Requires authentication. |
| `GET` | `/matches/{id}` | Match detail: teams, players, officials, scoreboard and viewer permissions | optional |  |
| `PATCH` | `/matches/{id}` | Update match logistics or cancel it (managers) | bearer |  |
| `GET` | `/matches/{id}/commentary` | Ball-by-ball commentary generated from the event log | optional |  |
| `POST` | `/matches/{id}/invitations` | Invite a player, scorer, umpire or volunteer to the match | bearer |  |
| `POST` | `/matches/{id}/invitations/{invitationId}/respond` | Accept or decline a match invitation | bearer |  |
| `POST` | `/matches/{id}/officials` | Assign a scorer, umpire, referee or volunteer | bearer |  |
| `DELETE` | `/matches/{id}/officials/{userId}/{role}` | Remove an official | bearer |  |
| `POST` | `/matches/{id}/officials/accept` | Accept an official assignment (the assigned user) | bearer |  |
| `GET` | `/matches/{id}/performances` | Per-player performance rows, points and awards | optional |  |
| `PUT` | `/matches/{id}/players` | Set a team's playing list for the match (team managers) | bearer |  |
| `GET` | `/matches/{id}/scorecard` | Full scorecard (batting, bowling, fall of wickets, partnerships) | optional |  |
| `GET` | `/matches/{id}/summary` | Factual match summary (optionally rephrased by AI, always labelled) | optional |  |
| `POST` | `/matches/{id}/verify` | Set the verification level of a match's statistics | bearer | Scorer officials may set scorer_verified, tournament organisers organizer_verified, administrators officially_certified. Never applied automatically. Requires a |
| `GET` | `/matches/live` | Matches currently in progress (public) | public |  |
| `GET` | `/teams/{id}/matches` | All matches for a team | public |  |
| `POST` | `/tournaments/{id}/fixtures/{fixtureId}/match` | Create the match for a fixture (both teams must be resolved) | bearer |  |

### Scoring (11)

| Method | Path | Summary | Access | Notes |
|---|---|---|---|---|
| `GET` | `/matches/{id}/commentary` | Ball-by-ball commentary generated from the event log | optional |  |
| `GET` | `/matches/{id}/dls` | DLS panel: interruptions, resources, revised target — labelled OFFICIAL / PROVISIONAL / UNAVAILABLE | optional |  |
| `POST` | `/matches/{id}/dls/scenario` | Hypothetical DLS scenario (what if the chase is reduced to N overs now?) | bearer |  |
| `GET` | `/matches/{id}/events` | Raw event log (append-only, with corrections) | optional |  |
| `POST` | `/matches/{id}/events` | Append a scoring event (ball, wicket, toss, innings change, interruption, correction…) | bearer | Validated against the derived state. Send `expectedSequence` for optimistic concurrency (409 when stale) and `clientEventId` for safe retries. Returns the updat |
| `POST` | `/matches/{id}/events/validate` | Dry-run validation of an event (no write) | bearer |  |
| `GET` | `/matches/{id}/scorecard` | Full scorecard (batting, bowling, fall of wickets, partnerships) | optional |  |
| `DELETE` | `/matches/{id}/scoring-session` | Release the scoring console | bearer |  |
| `POST` | `/matches/{id}/scoring-session` | Claim the scoring console for this match (one active scorer; others see read-only) | bearer |  |
| `GET` | `/matches/{id}/state` | Full derived match state (for the scoring console) | optional |  |
| `GET` | `/matches/{id}/stream` | Server-Sent Events stream of live updates (event appended, status changes) | optional |  |

### DLS (2)

| Method | Path | Summary | Access | Notes |
|---|---|---|---|---|
| `GET` | `/matches/{id}/dls` | DLS panel: interruptions, resources, revised target — labelled OFFICIAL / PROVISIONAL / UNAVAILABLE | optional |  |
| `POST` | `/matches/{id}/dls/scenario` | Hypothetical DLS scenario (what if the chase is reduced to N overs now?) | bearer |  |

### Statistics (12)

| Method | Path | Summary | Access | Notes |
|---|---|---|---|---|
| `GET` | `/leaderboards` | Player leaderboards by metric, format, scope (global/country/state/city), age category and verification | public |  |
| `GET` | `/matches/{id}/performances` | Per-player performance rows, points and awards | optional |  |
| `POST` | `/matches/{id}/verify` | Set the verification level of a match's statistics | bearer | Scorer officials may set scorer_verified, tournament organisers organizer_verified, administrators officially_certified. Never applied automatically. Requires a |
| `GET` | `/players/{id}/matches` | Match-by-match performance history | public |  |
| `GET` | `/players/{id}/stats` | Career statistics filtered by format and verification level | public |  |
| `GET` | `/statistics/compare` | Compare two players' career statistics (same filters) | public |  |
| `GET` | `/statistics/platform` | Platform-wide counters for the landing page and admin dashboard (real counts; demo rows labelled) | public |  |
| `GET` | `/teams/{id}/rivalries` | Head-to-head records against other teams | public |  |
| `GET` | `/teams/{id}/stats` | Team statistics (record, runs, wickets, fielding, recent form) | public |  |
| `GET` | `/tournaments/{id}/leaders` | Tournament statistics leaders (runs, wickets, fielding points, performance points) | public |  |
| `POST` | `/tournaments/{id}/nrr-scenarios` | NRR what-if calculator for a team: projected NRR, required restriction / chase pace / victory margin | bearer |  |
| `GET` | `/tournaments/{id}/standings` | Points table with NRR (recomputed from event-derived match states) | public |  |

### Tournaments (18)

| Method | Path | Summary | Access | Notes |
|---|---|---|---|---|
| `GET` | `/tournaments` | Browse tournaments | optional |  |
| `POST` | `/tournaments` | Create a tournament (organizer) | bearer — tournament_organizer, club_association, administrator |  |
| `GET` | `/tournaments/{id}` | Tournament detail: teams, venues, officials, fixtures, standings, awards | optional |  |
| `PATCH` | `/tournaments/{id}` | Update tournament settings or status (organizer) | bearer |  |
| `POST` | `/tournaments/{id}/assign-officials` | Assign umpires/scorers/venue to a tournament match | bearer |  |
| `POST` | `/tournaments/{id}/awards` | Record a tournament award (organizer). Suggested winners are computed from statistics but never auto-assigned. | bearer |  |
| `GET` | `/tournaments/{id}/awards/suggestions` | Statistically suggested award winners (organizer confirms manually) | public |  |
| `GET` | `/tournaments/{id}/fixtures` | Fixture list with linked matches | public |  |
| `PATCH` | `/tournaments/{id}/fixtures/{fixtureId}` | Reschedule a fixture, set its venue, or resolve placeholder teams manually (organizer) | bearer |  |
| `POST` | `/tournaments/{id}/fixtures/{fixtureId}/match` | Create the match for a fixture (both teams must be resolved) | bearer |  |
| `POST` | `/tournaments/{id}/fixtures/generate` | Generate fixtures (round robin, knockout, groups + playoffs, IPL-style playoffs, double elimination) | bearer | Uses approved teams (ordered by seed). Placeholder slots (e.g. 'Winner of SF1') are resolved automatically when earlier matches complete. Requires authenticatio |
| `GET` | `/tournaments/{id}/leaders` | Tournament statistics leaders (runs, wickets, fielding points, performance points) | public |  |
| `POST` | `/tournaments/{id}/nrr-scenarios` | NRR what-if calculator for a team: projected NRR, required restriction / chase pace / victory margin | bearer |  |
| `POST` | `/tournaments/{id}/officials` | Add a tournament-level official (scorer, umpire, referee, volunteer) | bearer |  |
| `DELETE` | `/tournaments/{id}/officials/{userId}/{role}` | Remove a tournament official | bearer |  |
| `POST` | `/tournaments/{id}/register` | Register a team (team manager). Approval by the organizer is required. | bearer |  |
| `GET` | `/tournaments/{id}/standings` | Points table with NRR (recomputed from event-derived match states) | public |  |
| `POST` | `/tournaments/{id}/teams/{teamId}/decision` | Approve, reject or seed a registered team (organizer) | bearer |  |

### Formats (9)

| Method | Path | Summary | Access | Notes |
|---|---|---|---|---|
| `GET` | `/formats` | Browse saved community formats | optional |  |
| `POST` | `/formats` | Save a format to the library | bearer |  |
| `DELETE` | `/formats/{id}` | Delete your saved format | bearer |  |
| `GET` | `/formats/{id}` | Saved format detail with resolved rules | optional |  |
| `PATCH` | `/formats/{id}` | Update your saved format | bearer |  |
| `POST` | `/formats/{id}/rate` | Rate a format you have played | bearer |  |
| `POST` | `/formats/generate` | Generate a format from players, time, ground and skill level | bearer | Deterministic rule-based generator (seeded; pass `previousSeed` to regenerate). Name/tagline copy may be AI-written when OPENAI_API_KEY is configured — `aiGener |
| `GET` | `/formats/rules` | Approved rule library for SMART FORMATS (with compatibility metadata) and presets | public |  |
| `POST` | `/formats/validate` | Validate a hand-built rule set (conflicts, prerequisites, player/over limits) | public |  |

### Discovery (11)

| Method | Path | Summary | Access | Notes |
|---|---|---|---|---|
| `GET` | `/challenges` | Challenges involving my teams | bearer |  |
| `POST` | `/challenges` | Challenge another team (or request a rematch) | bearer |  |
| `POST` | `/challenges/{id}/decision` | Accept (creates a scheduled match), decline or cancel a challenge | bearer |  |
| `POST` | `/discovery/balance-teams` | Balanced team split for a pickup game (snake draft on ratings with role spreading) | bearer |  |
| `GET` | `/discovery/posts` | SMART PLAY feed: find a game, opponent, substitute or practice partner | optional |  |
| `POST` | `/discovery/posts` | Create a discovery post | bearer |  |
| `GET` | `/discovery/posts/{id}` | Discovery post detail (responses visible to the author) | optional |  |
| `PATCH` | `/discovery/posts/{id}` | Update or close your post | bearer |  |
| `POST` | `/discovery/posts/{id}/respond` | Respond to a post (I'm available / we'll play you) | bearer |  |
| `POST` | `/discovery/posts/{id}/responses/{responderId}/decision` | Accept or decline a response (post author) | bearer |  |
| `GET` | `/discovery/recommendations` | Explainable player recommendations for a seeker (skill, role, availability, distance, reliability, history) | bearer |  |

### Venues (12)

| Method | Path | Summary | Access | Notes |
|---|---|---|---|---|
| `POST` | `/bookings/{id}/cancel` | Cancel my booking request | bearer |  |
| `GET` | `/bookings/mine` | Bookings I requested | bearer |  |
| `GET` | `/venues` | Search venues by location, facilities, price, availability and radius | optional |  |
| `POST` | `/venues` | List a venue (venue providers) | bearer — venue_provider, club_association, tournament_organizer |  |
| `GET` | `/venues/{id}` | Venue details with availability, blackout dates, upcoming approved bookings and reviews | optional |  |
| `PATCH` | `/venues/{id}` | Update a venue | bearer |  |
| `PUT` | `/venues/{id}/availability` | Replace weekly availability slots and blackout dates | bearer |  |
| `GET` | `/venues/{id}/bookings` | Bookings for a venue (provider) — requested, approved and past | bearer |  |
| `POST` | `/venues/{id}/bookings` | Request a booking (approved bookings cannot overlap; the provider decides) | bearer |  |
| `POST` | `/venues/{id}/bookings/{bookingId}/decision` | Approve or reject a booking request (provider) | bearer |  |
| `GET` | `/venues/{id}/calendar` | Day-by-day availability for a month (slots, blackouts, approved bookings) | public |  |
| `POST` | `/venues/{id}/reviews` | Review a venue after a completed or approved booking | bearer |  |

### Analysis (12)

| Method | Path | Summary | Access | Notes |
|---|---|---|---|---|
| `POST` | `/ai/analysis/{id}/draft` | Draft report notes for an analyst from the linked match's verified facts (analyst only; disclosed as AI-assisted) | bearer |  |
| `GET` | `/analysis/requests` | My analysis requests (as requester and/or analyst) | bearer |  |
| `POST` | `/analysis/requests` | Submit a video analysis request to an analyst | bearer |  |
| `GET` | `/analysis/requests/{id}` | Request detail with status history, timestamped comments, report and messages | bearer |  |
| `POST` | `/analysis/requests/{id}/comments` | Add a timestamped video comment (analyst) | bearer |  |
| `POST` | `/analysis/requests/{id}/messages` | Message the other party on a request | bearer |  |
| `POST` | `/analysis/requests/{id}/rate` | Rate the analyst after the report is delivered (requester) | bearer |  |
| `PUT` | `/analysis/requests/{id}/report` | Deliver (or revise) the written report; moves the request to report_delivered | bearer |  |
| `POST` | `/analysis/requests/{id}/status` | Move a request through its workflow (accept, decline, in review, complete, cancel) | bearer |  |
| `GET` | `/analysts` | Browse analysts by specialization, price, language and rating | public |  |
| `GET` | `/analysts/{id}` | Analyst profile with public ratings | public |  |
| `PUT` | `/analysts/me/profile` | Create or update my analyst profile | bearer — analyst |  |

### Sponsorship (13)

| Method | Path | Summary | Access | Notes |
|---|---|---|---|---|
| `GET` | `/sponsors/me/profile` | My sponsor profile | bearer |  |
| `PUT` | `/sponsors/me/profile` | Create or update my sponsor profile | bearer — sponsor |  |
| `GET` | `/sponsorship/athletes` | Athlete discovery for sponsors — ranked by verified performance points with profile and sponsorship interests | bearer — sponsor |  |
| `GET` | `/sponsorship/opportunities` | Discover sponsorship opportunities with filters (category, location, format, level, audience, budget, athlete performance) | optional |  |
| `POST` | `/sponsorship/opportunities` | Publish a sponsorship opportunity (athlete, team, tournament, academy, club or event) | bearer |  |
| `GET` | `/sponsorship/opportunities/{id}` | Opportunity detail (owners and admins also see proposals) | optional |  |
| `PATCH` | `/sponsorship/opportunities/{id}` | Update or close an opportunity | bearer |  |
| `POST` | `/sponsorship/opportunities/{id}/proposals` | Submit a sponsorship proposal (sponsors) | bearer — sponsor |  |
| `POST` | `/sponsorship/opportunities/{id}/save` | Save / unsave an opportunity (sponsors) | bearer — sponsor |  |
| `GET` | `/sponsorship/proposals` | Proposals I sent (sponsor) or received (opportunity owner) | bearer |  |
| `GET` | `/sponsorship/proposals/{id}` | Proposal detail with messages and agreement | bearer |  |
| `POST` | `/sponsorship/proposals/{id}/decision` | Progress a proposal: under review / negotiating / accepted / declined (owner) or withdrawn (sponsor). Acceptance creates the agreement record. | bearer |  |
| `POST` | `/sponsorship/proposals/{id}/messages` | Negotiate: message the other party on a proposal | bearer |  |

### Community (14)

| Method | Path | Summary | Access | Notes |
|---|---|---|---|---|
| `GET` | `/feed` | Activity feed: posts from followed players/teams, my teams and groups, plus public highlights | optional |  |
| `POST` | `/follows` | Follow a player, team or tournament (toggles) | bearer |  |
| `GET` | `/follows/mine` | Everything I follow | bearer |  |
| `GET` | `/follows/status` | Follower count and whether I follow a target | optional |  |
| `GET` | `/groups` | Community groups (local cricket communities) | optional |  |
| `POST` | `/groups` | Create a group | bearer |  |
| `POST` | `/groups/{id}/join` | Join or leave a public group | bearer |  |
| `POST` | `/posts` | Create a post (optionally inside a group or team, optionally attached to a match) | bearer |  |
| `DELETE` | `/posts/{id}` | Delete my post (admins can delete any) | bearer |  |
| `GET` | `/posts/{id}` | Post with comments | optional |  |
| `POST` | `/posts/{id}/comments` | Comment on a post | bearer |  |
| `POST` | `/posts/{id}/like` | Like / unlike a post | bearer |  |
| `POST` | `/sportsmanship` | Rate the opposition's sportsmanship after a completed match (participants only) | bearer |  |
| `POST` | `/users/{id}/block` | Block / unblock a user (hides their posts and prevents contact) | bearer |  |

### Safety (2)

| Method | Path | Summary | Access | Notes |
|---|---|---|---|---|
| `POST` | `/reports` | Report content or a user to the moderation team | bearer |  |
| `POST` | `/users/{id}/block` | Block / unblock a user (hides their posts and prevents contact) | bearer |  |

### Marketplace (7)

| Method | Path | Summary | Access | Notes |
|---|---|---|---|---|
| `GET` | `/marketplace/listings` | Browse equipment rentals, used gear, nets, bowling machines and services | optional |  |
| `POST` | `/marketplace/listings` | Create a listing | bearer |  |
| `GET` | `/marketplace/listings/{id}` | Listing detail (owner also sees requests) | optional |  |
| `PATCH` | `/marketplace/listings/{id}` | Update or deactivate a listing | bearer |  |
| `POST` | `/marketplace/listings/{id}/requests` | Request to rent, borrow, buy, book or enquire | bearer |  |
| `POST` | `/marketplace/requests/{id}/decision` | Approve, reject or complete a request (listing owner); requesters may cancel | bearer |  |
| `GET` | `/marketplace/requests/mine` | Requests I made | bearer |  |

### Organisations (12)

| Method | Path | Summary | Access | Notes |
|---|---|---|---|---|
| `GET` | `/academies` | Academies and coaching programmes | optional |  |
| `POST` | `/academies` | Register an academy | bearer — coach_academy, club_association |  |
| `GET` | `/academies/{id}` | Academy detail with programmes (owners see enrolments) | optional |  |
| `POST` | `/academies/{id}/programs` | Add a programme | bearer |  |
| `POST` | `/academies/programs/{id}/enrol` | Request enrolment in a programme | bearer |  |
| `POST` | `/academies/programs/{id}/enrolments/{studentId}` | Decide an enrolment / add a progress note (academy owner) | bearer |  |
| `GET` | `/clubs` | Clubs and associations | optional |  |
| `POST` | `/clubs` | Register a club or association | bearer — club_association, tournament_organizer |  |
| `GET` | `/clubs/{id}` | Club detail with teams, members and upcoming matches | optional |  |
| `PATCH` | `/clubs/{id}` | Update a club | bearer |  |
| `POST` | `/clubs/{id}/members` | Add or update a club member (owner/committee) | bearer |  |
| `POST` | `/clubs/{id}/teams` | Attach a team you manage to the club | bearer |  |

### Officials (5)

| Method | Path | Summary | Access | Notes |
|---|---|---|---|---|
| `GET` | `/officials` | Find umpires and scorers (organizers assign them to matches) | optional |  |
| `POST` | `/officials/{id}/ratings` | Rate an official after a completed match (captains/organizers of that match) | bearer |  |
| `GET` | `/officials/me/assignments` | Matches I am assigned to as umpire/scorer | bearer |  |
| `GET` | `/officials/me/profile` | My umpire/scorer profile (null until created) | bearer |  |
| `PUT` | `/officials/me/profile` | Create or update my umpire/scorer profile | bearer — umpire_scorer |  |

### Recruitment (6)

| Method | Path | Summary | Access | Notes |
|---|---|---|---|---|
| `GET` | `/recruitment` | Teams recruiting players (trials, roles needed) | optional |  |
| `POST` | `/recruitment` | Publish a recruitment post for a team you manage | bearer |  |
| `GET` | `/recruitment/{id}` | Recruitment post (team managers also see applications) | optional |  |
| `PATCH` | `/recruitment/{id}` | Close or reopen a recruitment post | bearer |  |
| `POST` | `/recruitment/{id}/applications/{applicantId}/decision` | Accept (invites the player to the team) or decline an application | bearer |  |
| `POST` | `/recruitment/{id}/apply` | Apply to a recruitment post | bearer |  |

### Payments (8)

| Method | Path | Summary | Access | Notes |
|---|---|---|---|---|
| `GET` | `/payments` | My payments (as payer or payee) | bearer |  |
| `POST` | `/payments` | Create a payment request (test mode) for a tournament fee, booking, analyst service, etc. | bearer |  |
| `GET` | `/payments/{id}` | Payment detail with its status history | bearer |  |
| `POST` | `/payments/{id}/refund-request` | Request a refund (payer); administrators resolve it | bearer |  |
| `POST` | `/payments/{id}/resolve-refund` | Approve (refund) or reject a refund request (administrators) | bearer — administrator |  |
| `POST` | `/payments/{id}/test-complete` | TEST MODE: mark a requested payment as succeeded (simulation — no money moves) | bearer |  |
| `GET` | `/payments/config` | Payment configuration (provider and mode) — the UI shows the test-mode banner from this | public |  |
| `POST` | `/payments/webhooks/stripe` | Stripe webhook endpoint (inactive until STRIPE_WEBHOOK_SECRET is configured) | public |  |

### Notifications (7)

| Method | Path | Summary | Access | Notes |
|---|---|---|---|---|
| `GET` | `/dashboard` | Role-aware home: my teams, upcoming and live matches, recent results, pending invitations, stats and notifications | bearer | One request for the signed-in home screen. Sections are empty arrays (never fabricated) when the user has no data yet. Requires authentication. |
| `GET` | `/notifications` | My notifications (newest first) | bearer |  |
| `POST` | `/notifications/{id}/read` | Mark one notification as read | bearer |  |
| `GET` | `/notifications/preferences` | My notification preferences | bearer |  |
| `PUT` | `/notifications/preferences` | Update notification preferences (mute types, toggle channels) | bearer |  |
| `POST` | `/notifications/read-all` | Mark all my notifications as read | bearer |  |
| `GET` | `/notifications/stream` | Server-Sent Events stream of new notifications for the signed-in user | bearer |  |

### Dashboard (1)

| Method | Path | Summary | Access | Notes |
|---|---|---|---|---|
| `GET` | `/dashboard` | Role-aware home: my teams, upcoming and live matches, recent results, pending invitations, stats and notifications | bearer | One request for the signed-in home screen. Sections are empty arrays (never fabricated) when the user has no data yet. Requires authentication. |

### Realtime (3)

| Method | Path | Summary | Access | Notes |
|---|---|---|---|---|
| `GET` | `/matches/{id}/stream` | Server-Sent Events stream of live updates (event appended, status changes) | optional |  |
| `GET` | `/matches/live` | Matches currently in progress (public) | public |  |
| `GET` | `/notifications/stream` | Server-Sent Events stream of new notifications for the signed-in user | bearer |  |

### Verification (2)

| Method | Path | Summary | Access | Notes |
|---|---|---|---|---|
| `POST` | `/verification-requests` | Request verification of my identity, team, tournament, venue, analyst/sponsor profile, club, academy or official profile | bearer |  |
| `GET` | `/verification-requests/mine` | My verification requests | bearer |  |

### Disputes (2)

| Method | Path | Summary | Access | Notes |
|---|---|---|---|---|
| `POST` | `/disputes` | Raise a dispute about a match (scoring error, result, conduct, eligibility) | bearer |  |
| `GET` | `/disputes/mine` | Disputes I raised | bearer |  |

### Admin (15)

| Method | Path | Summary | Access | Notes |
|---|---|---|---|---|
| `GET` | `/admin/audit-logs` | Audit trail (append-only) | bearer — administrator |  |
| `GET` | `/admin/disputes` | Match disputes queue | bearer — administrator |  |
| `POST` | `/admin/disputes/{id}/resolve` | Resolve a dispute (scoring corrections themselves are made through the match event log) | bearer — administrator |  |
| `POST` | `/admin/matches/{id}/verification` | Set the verification level of a match's statistics (never automatic for user-entered data) | bearer — administrator |  |
| `GET` | `/admin/overview` | Platform health and moderation queues | bearer — administrator |  |
| `GET` | `/admin/reports` | Content/user reports queue | bearer — administrator |  |
| `POST` | `/admin/reports/{id}/resolve` | Progress or resolve a report | bearer — administrator |  |
| `PUT` | `/admin/settings/{key}` | Update a platform setting (feature flags, modes) | bearer — administrator |  |
| `GET` | `/admin/users` | Search users with roles and status | bearer — administrator |  |
| `PUT` | `/admin/users/{id}/roles` | Replace a user's roles (audited) | bearer — administrator |  |
| `PUT` | `/admin/users/{id}/status` | Activate, suspend or deactivate a user (audited) | bearer — administrator |  |
| `GET` | `/admin/verification-requests` | Verification queue | bearer — administrator |  |
| `POST` | `/admin/verification-requests/{id}/decide` | Approve or reject a verification request; approval sets the entity's is_verified flag | bearer — administrator |  |
| `POST` | `/payments/{id}/resolve-refund` | Approve (refund) or reject a refund request (administrators) | bearer — administrator |  |
| `POST` | `/players/{id}/recompute-stats` | Recompute cached career aggregates from match performances (administrators) | bearer — administrator |  |

### AI (5)

| Method | Path | Summary | Access | Notes |
|---|---|---|---|---|
| `POST` | `/ai/analysis/{id}/draft` | Draft report notes for an analyst from the linked match's verified facts (analyst only; disclosed as AI-assisted) | bearer |  |
| `POST` | `/ai/matches/{id}/summary` | Rewrite the engine's factual match summary in a narrative style (labelled AI-generated when the model is used) | bearer |  |
| `GET` | `/ai/status` | Which generative features are available on this deployment | public |  |
| `POST` | `/formats/generate` | Generate a format from players, time, ground and skill level | bearer | Deterministic rule-based generator (seeded; pass `previousSeed` to regenerate). Name/tagline copy may be AI-written when OPENAI_API_KEY is configured — `aiGener |
| `GET` | `/matches/{id}/summary` | Factual match summary (optionally rephrased by AI, always labelled) | optional |  |
