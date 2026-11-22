"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ArrowRight, Bell, BarChart3, Building2, CalendarClock, ClipboardList, Landmark, MapPin, Megaphone, Plus, Radio, Trophy, UserCircle2, Users, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge, DemoBadge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/misc";
import { MatchCard } from "@/components/cricket/match-card";
import { CareerStatTiles, PerformanceCharts, type PerformancePoint } from "@/components/cricket/stats";
import { EmptyState, ErrorState, ListSkeleton, Notice, SectionTitle } from "@/components/shared/states";
import { ROLE_LABELS } from "@/components/shell/nav";
import { useAuth } from "@/lib/auth/context";
import { useApi } from "@/lib/hooks";
import { api, errorMessage } from "@/lib/api";
import type { DashboardPayload } from "@/lib/types";
import { formatDate, formatDateTime, humanize, relativeTime } from "@/lib/utils";

type QuickAction = { href: string; label: string; icon: React.ComponentType<{ className?: string }>; roles?: string[] };
const QUICK_ACTIONS: QuickAction[] = [
  { href: "/matches/new", label: "Set up a match", icon: ClipboardList },
  { href: "/teams/new", label: "Create a team", icon: Users },
  { href: "/tournaments/new", label: "Create a tournament", icon: Trophy, roles: ["tournament_organizer", "club_association", "administrator"] },
  { href: "/discovery", label: "Find a game", icon: Zap },
  { href: "/formats", label: "Smart Formats", icon: Landmark },
  { href: "/venues", label: "My venues", icon: MapPin, roles: ["venue_provider", "administrator"] },
  { href: "/analysts", label: "Analyst marketplace", icon: BarChart3, roles: ["analyst"] },
  { href: "/sponsorship", label: "Sponsorship", icon: Megaphone, roles: ["sponsor"] },
  { href: "/organisations", label: "Clubs & academies", icon: Building2, roles: ["club_association", "coach_academy"] },
];

export default function DashboardPage() {
  const { user } = useAuth();
  const dash = useApi<DashboardPayload>(user ? "/dashboard" : null);
  const d = dash.data;
  const roles = d?.user.roles ?? user?.roles ?? [];
  const history = useApi<PerformancePoint[]>(user ? `/players/${user.id}/matches` : null, { query: { pageSize: 12 } });
  const actions = QUICK_ACTIONS.filter((a) => !a.roles || a.roles.some((r) => roles.includes(r)));

    const profileHref = !user
      ? "/players"
      : roles.includes("player")
        ? `/players/${user.id}`
        : roles.includes("sponsor")
          ? "/sponsorship/profile"
          : roles.includes("analyst")
            ? "/analysts/me"
            : roles.includes("umpire_scorer") || roles.includes("umpire") || roles.includes("scorer") || roles.includes("official")
              ? "/officials/me"
              : roles.includes("club_association") || roles.includes("coach_academy")
                ? "/organisations"
                : roles.includes("administrator")
                  ? "/admin"
                  : "/settings";

  const respondTeamInvite = async (id: string, accept: boolean) => {
    try {
      await api.post(`/invitations/${id}/respond`, { decision: accept ? "accepted" : "declined" });
      toast.success(accept ? "You joined the team" : "Invitation declined");
      void dash.refetch();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const firstName = (d?.user.fullName ?? user?.fullName ?? "").split(" ")[0];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const primaryStats = d?.careerStats ?? null;
  const liveCount = d?.matches.live.length ?? 0;

  return (
    <div className="flex flex-col gap-8">
        {/* Welcome header + profile summary */}
        <section className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex items-center gap-4">
            <Avatar name={d?.user.fullName ?? user?.fullName} src={d?.user.avatarUrl} size="lg" />
            <div>
              <p className="text-sm text-muted-foreground">
                {greeting}
                {liveCount ? ` — ${liveCount} of your matches ${liveCount === 1 ? "is" : "are"} live` : ""}
              </p>
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{firstName ? `${firstName}'s dashboard` : "Dashboard"}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                {roles.map((r) => (
                  <Badge key={r} variant={r === "administrator" ? "gold" : "secondary"}>
                    {ROLE_LABELS[r as keyof typeof ROLE_LABELS] ?? humanize(r)}
                  </Badge>
                ))}
                {d?.user.city || d?.user.country ? (
                  <span className="ml-1 inline-flex items-center gap-1 text-xs text-muted-foreground">
                    <MapPin className="size-3" /> {[d.user.city, d.user.country].filter(Boolean).join(", ")}
                  </span>
                ) : null}
                {d?.user.memberSince ? <span className="text-xs text-muted-foreground">· member since {formatDate(d.user.memberSince, { month: "short", year: "numeric" })}</span> : null}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              {/* <Link href={user ? `/players/${user.id}` : "/players"}> */}
                  {/* <UserCircle2 /> My profile
              </Link> */}
              <Link href={profileHref}>
                <UserCircle2 /> My profile
              </Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/matches/new">
                <Plus /> New match
              </Link>
            </Button>
          </div>
        </section>

        {d && !d.user.emailVerified ? (
          <Notice tone="warning" title="Verify your e-mail">
            Some actions are limited until your address is confirmed.{" "}
            <Link href="/auth/verify" className="underline">
              Resend verification
            </Link>
          </Notice>
        ) : null}
        {d && !d.user.onboardingCompleted ? (
          <Notice tone="info" title="Finish setting up">
            <Link href="/onboarding" className="underline">
              Complete onboarding
            </Link>{" "}
            to choose your roles and build your player profile.
          </Notice>
        ) : null}

        {dash.error ? <ErrorState message={dash.error} retry={dash.refetch} /> : null}
        {dash.loading && !d ? <ListSkeleton rows={4} /> : null}

        {d ? (
          <>
            {/* Quick actions */}
            <section>
              <SectionTitle title="Quick actions" />
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                {actions.slice(0, 10).map((a) => (
                  <Link key={a.href} href={a.href} className="group flex items-center gap-3 rounded-xl border border-border bg-card p-3 text-sm transition-colors hover:border-primary/40 hover:bg-accent/40">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <a.icon className="size-4" />
                    </span>
                    <span className="font-medium">{a.label}</span>
                  </Link>
                ))}
              </div>
            </section>

            {/* Invitations */}
            {d.invitations.team.length || d.invitations.match.length || d.invitations.officiating.length ? (
              <section>
                <SectionTitle title="Needs your response" />
                <div className="grid gap-3 md:grid-cols-2">
                  {d.invitations.team.map((inv) => (
                    <Card key={inv.id}>
                      <CardContent className="flex items-center justify-between gap-3 p-4">
                        <div className="flex items-center gap-3">
                          <Avatar name={inv.teamName} src={inv.teamLogo} />
                          <div>
                            <p className="text-sm font-medium">
                              Join <Link href={`/teams/${inv.teamId}`} className="hover:underline">{inv.teamName}</Link> as {humanize(inv.role)}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              From {inv.invitedByName} · expires {relativeTime(inv.expiresAt)}
                              {inv.message ? ` · “${inv.message}”` : ""}
                            </p>
                          </div>
                        </div>
                        <div className="flex gap-1.5">
                          <Button size="sm" onClick={() => respondTeamInvite(inv.id, true)}>
                            Accept
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => respondTeamInvite(inv.id, false)}>
                            Decline
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                  {d.invitations.match.map((inv) => (
                    <Card key={inv.id}>
                      <CardContent className="flex items-center justify-between gap-3 p-4">
                        <div>
                          <p className="text-sm font-medium">Play for {inv.teamName}</p>
                          <p className="text-xs text-muted-foreground">
                            {inv.title ?? "Match"} · {formatDateTime(inv.scheduledAt)}
                          </p>
                        </div>
                        <Button asChild size="sm" variant="secondary">
                          <Link href={`/matches/${inv.matchId}`}>Open match</Link>
                        </Button>
                      </CardContent>
                    </Card>
                  ))}
                  {d.invitations.officiating.map((inv) => (
                    <Card key={`${inv.matchId}-${inv.role}`}>
                      <CardContent className="flex items-center justify-between gap-3 p-4">
                        <div>
                          <p className="text-sm font-medium">Officiate as {humanize(inv.role)}</p>
                          <p className="text-xs text-muted-foreground">
                            {inv.title ?? "Match"} · {formatDateTime(inv.scheduledAt)}
                          </p>
                        </div>
                        <Button asChild size="sm" variant="secondary">
                          <Link href={`/matches/${inv.matchId}`}>Respond</Link>
                        </Button>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </section>
            ) : null}

            {/* Live matches */}
            {d.matches.live.length ? (
              <section>
                <SectionTitle title="Live now" icon={Radio} action={<Link href="/matches?status=live" className="text-sm text-primary hover:underline">All live</Link>} />
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {d.matches.live.map((m) => (
                    <MatchCard key={m.id} match={m} />
                  ))}
                </div>
              </section>
            ) : null}

            {/* Cricket statistics */}
            {roles.includes("player") ? (
              <section>
                <SectionTitle
                  title="Your cricket statistics"
                  action={
                    primaryStats && primaryStats.matches > 0 ? (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-muted-foreground">Includes all verification levels</span>
                        <Link href={`/players/${d.user.id}`} className="text-sm text-primary hover:underline">
                          Full analytics
                        </Link>
                      </div>
                    ) : null
                  }
                />
                {primaryStats && primaryStats.matches > 0 ? (
                  <CareerStatTiles stats={primaryStats} compact />
                ) : (
                  <EmptyState icon={BarChart3} title="No statistics yet" description="Statistics build automatically from matches scored on SMART CRICKET. Nothing is entered by hand." action={<Button asChild size="sm"><Link href="/matches/new">Score a match</Link></Button>} />
                )}
                {d.careerStatsByFormat.length > 1 ? (
                  <div className="mt-3 flex flex-wrap gap-2 text-xs text-muted-foreground">
                    {d.careerStatsByFormat
                      .filter((s) => s.matches > 0)
                      .map((s) => (
                        <span key={s.format} className="rounded-full border border-border px-2 py-0.5">
                          {s.format.toUpperCase()}: {s.matches} m · {s.batting.runs} runs · {s.bowling.wickets} wkts
                        </span>
                      ))}
                  </div>
                ) : null}
              </section>
            ) : null}

            {/* Performance charts */}
            {roles.includes("player") && history.data?.length ? (
              <section>
                <SectionTitle title="Recent form" hint={`Last ${history.data.length} matches`} />
                <PerformanceCharts points={history.data} />
              </section>
            ) : null}

            {/* Matches: upcoming + recent */}
            <div className="grid gap-8 xl:grid-cols-2">
              <section>
                <SectionTitle title="Upcoming matches" icon={CalendarClock} action={<Link href="/matches?status=scheduled" className="text-sm text-primary hover:underline">Fixtures</Link>} />
                {d.matches.upcoming.length ? (
                  <div className="grid gap-3">
                    {d.matches.upcoming.map((m) => (
                      <MatchCard key={m.id} match={m} compact />
                    ))}
                  </div>
                ) : (
                  <EmptyState title="Nothing scheduled" description="Create a match or accept a fixture invitation and it will appear here." action={<Button asChild size="sm" variant="secondary"><Link href="/matches/new">Set up a match</Link></Button>} />
                )}
              </section>
              <section>
                <SectionTitle title="Recent matches" action={<Link href="/matches?status=completed" className="text-sm text-primary hover:underline">Results</Link>} />
                {d.matches.recent.length ? (
                  <div className="grid gap-3">
                    {d.matches.recent.map((m) => (
                      <MatchCard key={m.id} match={m} compact />
                    ))}
                  </div>
                ) : (
                  <EmptyState title="No completed matches yet" description="Once a match you played or managed is completed it shows here with the result." />
                )}
              </section>
            </div>

            {/* Teams + tournaments */}
            <div className="grid gap-8 xl:grid-cols-2">
              <section>
                <SectionTitle title="Your teams" icon={Users} action={<Link href="/teams" className="text-sm text-primary hover:underline">Browse teams</Link>} />
                {d.teams.length ? (
                  <div className="grid gap-2">
                    {d.teams.map((t) => (
                      <Link key={t.id} href={`/teams/${t.id}`} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-3 transition-colors hover:border-primary/40">
                        <div className="flex items-center gap-3">
                          <Avatar name={t.name} src={t.logoUrl} />
                          <div>
                            <p className="flex items-center gap-2 text-sm font-medium">
                              {t.name}
                              {t.isDemo ? <DemoBadge /> : null}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {humanize(t.role)}
                              {t.playingRole ? ` · ${humanize(t.playingRole)}` : ""} · {t.memberCount} members · {t.preferredFormat.toUpperCase()}
                            </p>
                          </div>
                        </div>
                        <ArrowRight className="size-4 text-muted-foreground" />
                      </Link>
                    ))}
                  </div>
                ) : (
                  <EmptyState icon={Users} title="You are not in a team yet" description="Create your own or ask a captain to invite you." action={<Button asChild size="sm"><Link href="/teams/new">Create a team</Link></Button>} />
                )}
              </section>
              <section>
                <SectionTitle title="Tournament activity" icon={Trophy} action={<Link href="/tournaments" className="text-sm text-primary hover:underline">All tournaments</Link>} />
                {d.tournaments.length ? (
                  <div className="grid gap-2">
                    {d.tournaments.map((t) => (
                      <Link key={t.id} href={`/tournaments/${t.id}`} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-3 transition-colors hover:border-primary/40">
                        <div className="flex items-center gap-3">
                          <Avatar name={t.name} src={t.logoUrl} />
                          <div>
                            <p className="text-sm font-medium">{t.name}</p>
                            <p className="text-xs text-muted-foreground">
                              {t.format.toUpperCase()} · {formatDate(t.startDate)} – {formatDate(t.endDate)}
                              {t.city ? ` · ${t.city}` : ""}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {t.organising ? <Badge variant="gold">Organising</Badge> : null}
                          <Badge variant={t.status === "in_progress" ? "live" : "secondary"}>{humanize(t.status)}</Badge>
                        </div>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <EmptyState icon={Trophy} title="No tournament activity" description="Register one of your teams for a tournament, or organise your own." action={<Button asChild size="sm" variant="secondary"><Link href="/tournaments">Find tournaments</Link></Button>} />
                )}
              </section>
            </div>

            {/* Notifications */}
            <section>
              <SectionTitle title="Notifications" icon={Bell} hint={d.notifications.unread ? `${d.notifications.unread} unread` : undefined} action={<Link href="/notifications" className="text-sm text-primary hover:underline">View all</Link>} />
              {d.notifications.recent.length ? (
                <Card>
                  <ul className="divide-y divide-border">
                    {d.notifications.recent.map((n) => (
                      <li key={n.id} className="flex items-start justify-between gap-3 p-3 text-sm">
                        <div className="flex items-start gap-3">
                          <span className={`mt-1.5 size-2 shrink-0 rounded-full ${n.readAt ? "bg-transparent" : "bg-primary"}`} />
                          <div>
                            <p className={n.readAt ? "text-muted-foreground" : "font-medium"}>{n.link ? <Link href={n.link} className="hover:underline">{n.title}</Link> : n.title}</p>
                            {n.body ? <p className="text-xs text-muted-foreground">{n.body}</p> : null}
                          </div>
                        </div>
                        <span className="shrink-0 text-xs text-muted-foreground">{relativeTime(n.createdAt)}</span>
                      </li>
                    ))}
                  </ul>
                </Card>
              ) : (
                <EmptyState icon={Bell} title="You're up to date" description="Match, team and tournament updates will appear here." />
              )}
            </section>
          </>
        ) : null}
    </div>
  );
}
