# Remaining work

What’s left after the localhost build. Pick a row, put your name in **Owner**, open a PR, check the box when it’s done.

**Already done:** scoring, teams, tournaments, community, marketplaces, admin, notifications, settings, tools (DLS/NRR), engine + API + e2e tests. See `README.md`.

**Rules:** don’t invent DLS numbers · don’t turn on live payments without a Stripe account · don’t mark Supabase/OpenAI as “working” until you’ve tried them on a real project · update `FEATURE_CHECKLIST.md` in the same PR when you finish a task.

**Order:** do **Now** first. **Blocked** needs an account/licence before code. **Later** can wait.

---

## Now — get staging live

| # | Task | Owner | Done |
|---|---|---|---|
| 1 | Create GitHub repo and push this code (`git remote` is empty today) | | ☐ |
| 2 | Create Supabase project → set `DATABASE_URL` → run `pnpm db:migrate` | done | ✅ |
| 3 | Turn on Supabase Auth (e-mail) → set web + API env vars → test register / login / reset | done (login verified; set Site URL redirects in dashboard) | ✅ |
| 4 | Create the 7 Storage buckets (see below) → test avatar + team-logo upload | done (buckets created; upload UI still to smoke-test) | ✅ |
| 5 | Deploy web (Vercel) + API (Railway) → `/api/v1/ready` green on staging | Anisha | ✅ |
| 6 | Add `/terms` and `/privacy` pages; link them from register |  | ☐ |
| 7 | Add rate limits on auth + scoring APIs; review security headers | | ☐ |
| 8 | Turn on backups; add error tracking (e.g. Sentry); alert on 5xx | | ☐ |

**Storage buckets to create in Supabase** (API does not create them):

| Bucket | Public? | Max | Types |
|---|---|---|---|
| `avatars` | yes | 5 MB | png, jpeg, webp |
| `team-logos` | yes | 5 MB | png, jpeg, webp, svg |
| `venue-photos` | yes | 10 MB | png, jpeg, webp |
| `media` | yes | 100 MB | image/*, video/* |
| `analysis-videos` | no | 2 GB | mp4, mov, webm |
| `analysis-reports` | no | 50 MB | pdf, png, jpeg |
| `verification-docs` | no | 20 MB | pdf, png, jpeg |

Env cheat-sheet: copy from `.env.example`. Web needs `NEXT_PUBLIC_AUTH_PROVIDER=supabase` + anon key. API needs `SUPABASE_URL` + service role key. Never put the service role key in the browser.

---

## Blocked — need an account or licence first

| # | Task | Waiting on | Owner | Done |
|---|---|---|---|---|
| 9 | Official DLS table → set `DLS_RESOURCE_TABLE_PATH` → targets show OFFICIAL | DLS licence | | ☐ |
| 10 | Stripe live payments (Checkout + webhooks) for bookings / fees / analysis | Stripe merchant account | | ☐ |
| 11 | Send real e-mails for notifications (Resend / SES / etc.) | E-mail provider | | ☐ |
| 12 | Optional: plug in `OPENAI_API_KEY` for Smart Formats AI copy | OpenAI key | | ☐ |

---

## Product — assign by area

| # | Area | Build this | Owner | Done |
|---|---|---|---|---|
| 13 | Tournaments | Certificates (PDF) + player eligibility rules | | ☐ |
| 14 | Achievements | Winning streak, most improved, timed challenges | | ☐ |
| 15 | Community | Real-time team / locker-room chat | | ☐ |
| 16 | Marketplace | Reviews on listings | | ☐ |
| 17 | Clubs | Attendance + club events | | ☐ |
| 18 | Academies | Attendance + progress reports | | ☐ |
| 19 | Governance | Transfers, NOCs, appeals | | ☐ |
| 20 | Teams | Trend charts + per-player breakdown on team page | | ☐ |
| 21 | i18n | Translate UI (settings already list 8 languages; English only today) | | ☐ |

---

## Later — future phase

| # | Area | Build this | Owner | Done |
|---|---|---|---|---|
| 22 | Community | Territory domination | | ☐ |
| 23 | Community | Rivalry pages (table `team_rivalries` already exists) | | ☐ |
| 24 | Media | Photo galleries, highlights, replay timeline | | ☐ |
| 25 | Venues | Maps + weather | | ☐ |
| 26 | Scoring | Offline / PWA scoring | | ☐ |
| 27 | Apps | iOS / Android clients | | ☐ |

---

## Quality — can run in parallel

| # | Task | Owner | Done |
|---|---|---|---|
| 28 | Accessibility pass (axe) on main pages | | ☐ |
| 29 | Lighthouse mobile on landing, dashboard, scoring, scorecard | | ☐ |
| 30 | Load-test live scoring with many viewers | | ☐ |
| 31 | More API tests (admin, notifications, verification) | | ☐ |
| 32 | Playwright: score a scratch match end-to-end (don’t touch demo matches) | | ☐ |
| 33 | Decide: keep SSE realtime, or switch to Supabase Realtime — write it down | | ☐ |

---

## Who does what (quick map)

| Person / skill | Start with |
|---|---|
| Platform / DevOps | #1–5, #7–8 |
| Product / legal | #6 |
| Cricket / engine | #9 |
| Payments | #10 |
| Notifications | #11 |
| Module owners | #13–21 matching your area |
| QA | #28–32 |

Branch tip: `wp<N>/<short-name>` e.g. `wp7/tournaments/certificates`. Details: `docs/CONTRIBUTING.md`.
