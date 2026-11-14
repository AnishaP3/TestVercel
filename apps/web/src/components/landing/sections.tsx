"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { Activity, ArrowRight, BarChart3, Building2, CheckCircle2, Compass, Handshake, type LucideIcon, Radio, ShieldCheck, Sparkles, Trophy, Users, Video, Wand2 } from "lucide-react";
import { Badge, DemoBadge, LiveBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MatchCard } from "@/components/cricket/match-card";
import { DeliveryChip } from "@/components/cricket/scorecard";
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from "@/components/shell/nav";
import type { MatchCard as MatchCardData } from "@/lib/types";
import { cn } from "@/lib/utils";

const fade = { hidden: { opacity: 0, y: 18 }, show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.2, 0.7, 0.2, 1] as const } } };

export function Section({ id, eyebrow, title, description, children, className, align = "left" }: { id?: string; eyebrow?: string; title: React.ReactNode; description?: React.ReactNode; children?: React.ReactNode; className?: string; align?: "left" | "center" }) {
  return (
    <section id={id} className={cn("mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8", className)}>
      <motion.div variants={fade} initial="hidden" whileInView="show" viewport={{ once: true, margin: "-80px" }} className={cn("max-w-2xl", align === "center" && "mx-auto text-center")}>
        {eyebrow ? <div className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-primary">{eyebrow}</div> : null}
        <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">{title}</h2>
        {description ? <p className="mt-3 text-base text-muted-foreground sm:text-lg">{description}</p> : null}
      </motion.div>
      {children ? <div className="mt-10">{children}</div> : null}
    </section>
  );
}

/* 1–3. Hero with headline + CTAs + live preview */
export function Hero({ live, stats }: { live: MatchCardData | null; stats: { matches: number; demoMatches: number; scoringEvents: number; users: number; demoUsers: number } | null }) {
  const current = live?.scoreboard?.innings?.find((i) => i.status === "in_progress") ?? live?.scoreboard?.innings?.at(-1) ?? null;
  const battingName = live && current ? (current.battingTeamId === live.teamAId ? live.teamAName : live.teamBName) : null;
  return (
    <section className="relative overflow-hidden">
      <div className="grid-pattern absolute inset-0 -z-10 [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" />
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 pt-16 pb-20 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:px-8 lg:pt-24 lg:pb-28">
        <motion.div initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.08 } } }}>
          <motion.div variants={fade} className="mb-5 inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
            <Radio className="size-3.5" /> The Global Cricket Operating System
          </motion.div>
          <motion.h1 variants={fade} className="text-4xl font-black leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
            Every ball scored. <span className="text-gradient">Every stat verified.</span> Every cricketer connected.
          </motion.h1>
          <motion.p variants={fade} className="mt-6 max-w-xl text-lg text-muted-foreground">
            SMART CRICKET runs the whole game for clubs, leagues and weekend warriors: ball-by-ball live scoring, permanent player identities, tournaments with real NRR and DLS workflows, SMART PLAY discovery, SMART FORMATS and marketplaces for venues, analysts and sponsors.
          </motion.p>
          <motion.div variants={fade} className="mt-8 flex flex-wrap items-center gap-3">
            <Button asChild size="lg">
              <Link href="/auth/register">
                Create your cricket identity <ArrowRight />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/matches">Watch live scores</Link>
            </Button>
          </motion.div>
          <motion.ul variants={fade} className="mt-8 grid max-w-lg grid-cols-1 gap-2 text-sm text-muted-foreground sm:grid-cols-2">
            {["Event-sourced scoring with corrections", "Verification levels on every statistic", "Fielding and performance points built in", "Works for T20, ODI, multi-day and custom formats"].map((t) => (
              <li key={t} className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" /> {t}
              </li>
            ))}
          </motion.ul>
        </motion.div>

        <motion.div initial={{ opacity: 0, scale: 0.96, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.15 }} className="relative">
          <div className="absolute -inset-6 -z-10 rounded-[2rem] bg-gradient-to-br from-primary/25 via-transparent to-gold/20 blur-2xl" />
          <div className="glass rounded-2xl border border-border p-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                {live ? <LiveBadge /> : <Badge variant="muted">Scoreboard preview</Badge>}
                {live?.isDemo ? <DemoBadge /> : null}
              </div>
              <span className="text-xs text-muted-foreground">{live ? live.format.toUpperCase() : "No live match right now"}</span>
            </div>
            {live && current ? (
              <>
                <div className="flex items-end justify-between gap-4">
                  <div>
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">{battingName}</div>
                    <div className="text-5xl font-black tabular tracking-tight">
                      {current.runs}/{current.wickets}
                    </div>
                    <div className="text-sm text-muted-foreground">
                      {current.overs} overs · RR {current.runRate ?? "—"}
                    </div>
                  </div>
                  <div className="text-right text-sm">
                    {current.target ? (
                      <>
                        <div className="text-muted-foreground">Target {current.target}</div>
                        <div className="font-semibold">
                          Need {current.requiredRuns} off {current.ballsRemaining}
                        </div>
                        <div className="text-xs text-muted-foreground">RRR {current.requiredRunRate ?? "—"}</div>
                      </>
                    ) : (
                      <div className="text-muted-foreground">1st innings</div>
                    )}
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-lg bg-background/60 p-3">
                    <div className="mb-1 text-[11px] uppercase tracking-wide text-muted-foreground">Batting</div>
                    {current.batters.map((b) => (
                      <div key={b.playerId} className="flex justify-between tabular">
                        <span className="truncate">
                          {b.name}
                          {b.onStrike ? "*" : ""}
                        </span>
                        <span className="font-semibold">
                          {b.runs} <span className="text-muted-foreground">({b.balls})</span>
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="rounded-lg bg-background/60 p-3">
                    <div className="mb-1 text-[11px] uppercase tracking-wide text-muted-foreground">Bowling</div>
                    {current.bowler ? (
                      <div className="flex justify-between tabular">
                        <span className="truncate">{current.bowler.name}</span>
                        <span className="font-semibold">
                          {current.bowler.wickets}/{current.bowler.runs} <span className="text-muted-foreground">({current.bowler.overs})</span>
                        </span>
                      </div>
                    ) : (
                      <div className="text-muted-foreground">—</div>
                    )}
                  </div>
                </div>
                <div className="mt-4 flex items-center gap-2">
                  <span className="text-[11px] uppercase tracking-wide text-muted-foreground">This over</span>
                  <div className="flex flex-wrap gap-1">
                    {current.recentDeliveries.slice(-6).map((d, i) => (
                      <DeliveryChip key={i} value={d} />
                    ))}
                  </div>
                </div>
                <Link href={`/matches/${live.id}`} className="mt-4 flex items-center justify-between rounded-lg border border-border/70 px-3 py-2 text-sm hover:border-primary/40">
                  <span className="truncate">{live.title ?? `${live.teamAName} v ${live.teamBName}`}</span>
                  <ArrowRight className="size-4 shrink-0" />
                </Link>
              </>
            ) : (
              <div className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                When a match is being scored, its live scoreboard appears here. Nothing is simulated on this page — only labelled demonstration matches or real matches scored by users.
                <div className="mt-4">
                  <Button asChild size="sm" variant="secondary">
                    <Link href="/matches">Browse matches</Link>
                  </Button>
                </div>
              </div>
            )}
          </div>
          {stats ? (
            <div className="mt-4 grid grid-cols-3 gap-3 text-center text-xs text-muted-foreground">
              <div className="rounded-lg border border-border/60 bg-card/60 p-3">
                <div className="text-xl font-bold text-foreground tabular">{stats.scoringEvents.toLocaleString()}</div>
                deliveries recorded
              </div>
              <div className="rounded-lg border border-border/60 bg-card/60 p-3">
                <div className="text-xl font-bold text-foreground tabular">{(stats.matches + stats.demoMatches).toLocaleString()}</div>
                matches {stats.demoMatches ? <span className="block text-[10px]">incl. {stats.demoMatches} demo</span> : null}
              </div>
              <div className="rounded-lg border border-border/60 bg-card/60 p-3">
                <div className="text-xl font-bold text-foreground tabular">{(stats.users + stats.demoUsers).toLocaleString()}</div>
                cricketers {stats.demoUsers ? <span className="block text-[10px]">incl. {stats.demoUsers} demo</span> : null}
              </div>
            </div>
          ) : null}
        </motion.div>
      </div>
    </section>
  );
}

/* 4. Live scoring feature preview */
export function ScoringPreview({ matches }: { matches: MatchCardData[] }) {
  const features = [
    { icon: Activity, title: "Ball-by-ball, event-sourced", text: "Every delivery is an immutable event. Corrections and voids are events too, so the scoreboard can always be rebuilt and audited." },
    { icon: ShieldCheck, title: "Permissions and concurrency", text: "Only assigned scorers can score. Optimistic concurrency and idempotent retries keep two devices from double-recording a ball." },
    { icon: Radio, title: "Realtime everywhere", text: "Scoreboards, scorecards and commentary stream to every viewer via Postgres notifications and Server-Sent Events." },
  ];
  return (
    <Section id="scoring" eyebrow="Live cricket scoring" title="A scoring engine that understands cricket, not just numbers." description="Wides, no-balls with free hits, byes, overthrows, retired hurt, follow-ons, super overs, interruptions and revised targets — all validated against the match state before they are accepted.">
      <div className="grid gap-8 lg:grid-cols-[1fr_1.2fr]">
        <ul className="flex flex-col gap-5">
          {features.map((f) => (
            <li key={f.title} className="flex gap-4">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary">
                <f.icon className="size-5" />
              </div>
              <div>
                <h3 className="font-semibold">{f.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{f.text}</p>
              </div>
            </li>
          ))}
          <li>
            <Button asChild variant="outline">
              <Link href="/matches">
                See matches <ArrowRight />
              </Link>
            </Button>
          </li>
        </ul>
        <div className="grid gap-3 sm:grid-cols-2">
          {matches.length ? matches.slice(0, 4).map((m) => <MatchCard key={m.id} match={m} compact />) : <p className="text-sm text-muted-foreground">Match cards appear here once matches exist on this instance.</p>}
        </div>
      </div>
    </Section>
  );
}

/* 5. Player analytics showcase */
export function AnalyticsShowcase({ leaders }: { leaders: { rank: number; playerId: string; displayName?: string; fullName?: string; value: number | string; matches: number; isDemo?: boolean }[] }) {
  const metrics = ["Batting average & strike rate", "Bowling average, economy & best figures", "Catches, run-outs, stumpings, runs saved", "Performance points: batting + bowling + fielding", "Format splits and verification filters", "Milestones and achievements"];
  return (
    <Section id="analytics" eyebrow="Player performance analytics" title="A permanent cricket identity, built from verified performances." description="Career numbers are derived from recorded matches and grouped by format and verification level. Nothing is self-declared as verified — only scorers, organisers and officials can certify.">
      <div className="grid gap-8 lg:grid-cols-2">
        <div className="rounded-2xl border border-border bg-card p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="text-sm font-semibold">Run leaders · T20</div>
            <Badge variant="muted">from recorded matches</Badge>
          </div>
          {leaders.length ? (
            <ol className="flex flex-col divide-y divide-border/60">
              {leaders.slice(0, 6).map((l) => (
                <li key={l.playerId} className="flex items-center gap-3 py-2.5">
                  <span className="w-5 text-right text-sm text-muted-foreground tabular">{l.rank}</span>
                  <Link href={`/players/${l.playerId}`} className="flex-1 truncate text-sm font-medium hover:text-primary">
                    {l.displayName ?? l.fullName}
                  </Link>
                  {l.isDemo ? <DemoBadge /> : null}
                  <span className="text-sm font-bold tabular">{l.value}</span>
                  <span className="w-14 text-right text-xs text-muted-foreground tabular">{l.matches} inn</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted-foreground">Leaderboards populate as matches are scored.</p>
          )}
          <Button asChild variant="link" className="mt-2 px-0">
            <Link href="/leaderboards">
              All leaderboards <ArrowRight />
            </Link>
          </Button>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2">
          {metrics.map((m) => (
            <li key={m} className="flex items-center gap-3 rounded-xl border border-border/70 bg-card/50 p-4 text-sm">
              <BarChart3 className="size-4 shrink-0 text-primary" /> {m}
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}

/* 6. Team & tournament management */
export function TeamsTournamentsShowcase({ tournaments }: { tournaments: { id: string; name: string; status: string; format: string; city: string | null; country: string; approvedTeams?: number; matchCount?: number; completedMatches?: number; isDemo: boolean }[] }) {
  return (
    <Section id="teams" eyebrow="Teams & tournaments" title="Run your club and your competition from one place." description="Squads, invitations, availability and announcements for teams. Fixtures, groups, knockouts, standings with real net run rate and tie-breakers for organisers.">
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-border bg-card p-6 lg:col-span-1">
          <Users className="size-6 text-primary" />
          <h3 className="mt-3 text-lg font-semibold">Teams</h3>
          <ul className="mt-3 flex flex-col gap-2 text-sm text-muted-foreground">
            {["Invite by e-mail or user, accept in one tap", "Playing XI and reserves per match", "Captain, vice-captain, manager roles", "Team statistics and head-to-head rivalries"].map((t) => (
              <li key={t} className="flex gap-2">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" /> {t}
              </li>
            ))}
          </ul>
          <Button asChild className="mt-5" variant="secondary">
            <Link href="/teams">Browse teams</Link>
          </Button>
        </div>
        <div className="rounded-2xl border border-border bg-card p-6 lg:col-span-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Trophy className="size-6 text-gold" />
              <h3 className="text-lg font-semibold">Tournaments</h3>
            </div>
            <Button asChild variant="link" className="px-0">
              <Link href="/tournaments">
                All tournaments <ArrowRight />
              </Link>
            </Button>
          </div>
          {tournaments.length ? (
            <ul className="mt-4 divide-y divide-border/60">
              {tournaments.slice(0, 4).map((t) => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div className="min-w-0">
                    <Link href={`/tournaments/${t.id}`} className="font-medium hover:text-primary">
                      {t.name}
                    </Link>
                    <div className="text-xs text-muted-foreground">
                      {t.format.toUpperCase()} · {[t.city, t.country].filter(Boolean).join(", ")}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    {t.isDemo ? <DemoBadge /> : null}
                    <Badge variant="outline">{t.status.replace(/_/g, " ")}</Badge>
                    {t.approvedTeams != null ? <span>{t.approvedTeams} teams</span> : null}
                    {t.matchCount != null ? (
                      <span>
                        {t.completedMatches ?? 0}/{t.matchCount} played
                      </span>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-muted-foreground">Tournaments created on this instance will be listed here.</p>
          )}
        </div>
      </div>
    </Section>
  );
}

/* 7. SMART PLAY */
export function SmartPlayShowcase() {
  const items = [
    { title: "Find a game", text: "Filter public matches and posts by city, distance, date, format, skill level and the positions still open." },
    { title: "Find opponents", text: "Challenge teams of a similar level nearby and turn an accepted challenge into a scheduled match." },
    { title: "Find substitutes", text: "Captains post the positions they need; available players respond with one tap." },
    { title: "Explainable matchmaking", text: "Recommendations rank skill compatibility, location, availability, role fit and reliability — and show the reasons." },
  ];
  return (
    <Section id="smart-play" eyebrow="SMART PLAY" title="Never be a player short again." description="Discovery that works like a cricketer thinks: who is free this weekend, close by, at my level, in the role I need.">
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {items.map((it, i) => (
          <motion.div key={it.title} variants={fade} initial="hidden" whileInView="show" viewport={{ once: true }} transition={{ delay: i * 0.05 }} className="rounded-2xl border border-border bg-card p-5">
            <Compass className="size-5 text-primary" />
            <h3 className="mt-3 font-semibold">{it.title}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{it.text}</p>
          </motion.div>
        ))}
      </div>
      <Button asChild className="mt-6" variant="outline">
        <Link href="/discovery">
          Open SMART PLAY <ArrowRight />
        </Link>
      </Button>
    </Section>
  );
}

/* 8. SMART FORMATS */
export function SmartFormatsShowcase({ formats }: { formats: { id: string; name: string; tagline: string | null; playersPerSide: number; oversPerInnings: number; ballsPerOver: number; ruleIds?: string[] | string; isDemo?: boolean }[] }) {
  return (
    <Section id="formats" eyebrow="SMART FORMATS" title="Invent a format in seconds — and know it is playable." description="Tell the generator how many players, how much time and what kind of ground you have. It assembles compatible, pre-validated rules; AI only writes the name and description, never the rules.">
      <div className="grid gap-6 lg:grid-cols-[1fr_1.3fr]">
        <div className="rounded-2xl border border-primary/30 bg-gradient-to-br from-primary/10 to-transparent p-6">
          <Wand2 className="size-6 text-primary" />
          <h3 className="mt-3 text-lg font-semibold">How it works</h3>
          <ol className="mt-3 flex flex-col gap-2 text-sm text-muted-foreground">
            <li>1. Players, time, ground type, skill and how wild you want it.</li>
            <li>2. Rules are chosen from a compatibility-checked library (power overs, retire at 30, last man stands, pairs cricket…).</li>
            <li>3. The result is validated, explained and saved as a format you can pick when scheduling a match.</li>
          </ol>
          <Button asChild className="mt-5">
            <Link href="/formats?generate=1">
              Generate a format <Sparkles />
            </Link>
          </Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {formats.length ? (
            formats.slice(0, 4).map((f) => (
              <Link key={f.id} href={`/formats/${f.id}`} className="rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold">{f.name}</h3>
                  {f.isDemo ? <DemoBadge /> : null}
                </div>
                {f.tagline ? <p className="mt-1 text-sm text-muted-foreground">{f.tagline}</p> : null}
                <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
                  <Badge variant="muted">{f.playersPerSide}-a-side</Badge>
                  <Badge variant="muted">{f.oversPerInnings} overs</Badge>
                  <Badge variant="muted">{f.ballsPerOver}-ball overs</Badge>
                </div>
              </Link>
            ))
          ) : (
            <p className="text-sm text-muted-foreground">Community formats appear here once saved.</p>
          )}
        </div>
      </div>
    </Section>
  );
}

/* 9. Marketplaces */
export function MarketplacesShowcase() {
  const items: { icon: LucideIcon; title: string; text: string; href: string }[] = [
    { icon: Building2, title: "Venues", text: "Grounds and nets with availability calendars, booking requests and reviews.", href: "/venues" },
    { icon: Video, title: "Analysts", text: "Send match video, receive timestamped technical reports and coaching notes.", href: "/analysts" },
    { icon: Handshake, title: "Sponsors", text: "Teams and tournaments publish opportunities; sponsors propose and agree terms.", href: "/sponsorship" },
  ];
  return (
    <Section id="marketplaces" eyebrow="Marketplaces" title="The business side of cricket, finally organised." description="Payments run in test mode until a provider is configured and verified — the platform never moves real money without that, and never offers cash wagering.">
      <div className="grid gap-4 md:grid-cols-3">
        {items.map((it) => (
          <Link key={it.title} href={it.href} className="group rounded-2xl border border-border bg-card p-6 transition-colors hover:border-primary/40">
            <it.icon className="size-6 text-primary" />
            <h3 className="mt-3 text-lg font-semibold">{it.title}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{it.text}</p>
            <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-primary">
              Explore <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
            </span>
          </Link>
        ))}
      </div>
    </Section>
  );
}

/* 10. Roles */
export function RolesShowcase() {
  const roles = Object.entries(ROLE_DESCRIPTIONS) as [keyof typeof ROLE_DESCRIPTIONS, string][];
  return (
    <Section id="roles" eyebrow="For every role in the game" title="One account. As many roles as you play." description="A captain who also scores, organises a league and runs an academy needs one identity — not four logins.">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {roles.map(([role, text]) => (
          <div key={role} className="rounded-xl border border-border/70 bg-card/60 p-4">
            <div className="text-sm font-semibold">{ROLE_LABELS[role]}</div>
            <p className="mt-1 text-sm text-muted-foreground">{text}</p>
          </div>
        ))}
      </div>
      <div className="mt-8 flex flex-wrap items-center gap-3 rounded-2xl border border-primary/30 bg-primary/10 p-6">
        <div className="flex-1">
          <h3 className="text-lg font-semibold">Ready to start?</h3>
          <p className="text-sm text-muted-foreground">Register, pick your roles, build your profile — then create a team or score your first match.</p>
        </div>
        <Button asChild size="lg">
          <Link href="/auth/register">
            Get started free <ArrowRight />
          </Link>
        </Button>
      </div>
    </Section>
  );
}
