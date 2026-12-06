"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import { MATCH_FORMAT_LABELS, PlayingRole, type MatchFormat, type TeamStats } from "@smart-cricket/types";
import { BarChart3, CalendarClock, MapPin, Megaphone, Settings2, Shield, Trophy, UserPlus, Users } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip as ChartTooltip, XAxis, YAxis } from "recharts";
import { Badge, DemoBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea, NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Avatar } from "@/components/ui/misc";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState, ErrorState, ListSkeleton, StatTile } from "@/components/shared/states";
import { MatchCard } from "@/components/cricket/match-card";
import { useAuth } from "@/lib/auth/context";
import { useApi } from "@/lib/hooks";
import { api, errorMessage } from "@/lib/api";
import type { MatchCard as MatchCardData, TeamCard } from "@/lib/types";
import { formatDate, formatDateTime, humanize, relativeTime } from "@/lib/utils";

export interface TeamMember {
  teamId: string;
  userId: string;
  role: string;
  playingRole: string | null;
  jerseyNumber: number | null;
  availability: string;
  isAvailableNextMatch: boolean | null;
  status: string;
  joinedAt: string;
  fullName: string;
  avatarUrl: string | null;
  city: string | null;
  displayName: string | null;
  primaryRole: string | null;
  battingStyle: string | null;
  bowlingStyle: string | null;
  skillLevel: string | null;
  careerRating: number | string | null;
}

export interface TeamDetail extends TeamCard {
  members: TeamMember[];
  upcomingMatches: MatchCardData[];
  recentMatches: MatchCardData[];
  stats: TeamStats;
  viewerMembership: { role: string; status: string } | null;
  viceCaptainUserId?: string | null;
  /** Opposition-submitted sportsmanship ratings from completed matches (null until at least one is recorded). */
  sportsmanship?: { average: number | null; count: number };
}

interface Announcement {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  authorName: string;
  createdAt: string;
}

interface TeamTrendRow {
  matchId: string;
  matchDate: string;
  opponentName: string;
  result: "win" | "loss" | "tie" | "no_result";
  battingRuns: number;
  wicketsTaken: number;
}

interface TeamPlayerStat {
  userId: string;
  fullName: string;
  playingRole: string | null;
  matchesPlayed: number;
  runs: number;
  wickets: number;
  catches: number;
}

interface TeamAnalytics {
  trend: TeamTrendRow[];
  players: TeamPlayerStat[];
}

export const MANAGER_ROLES = ["owner", "captain", "vice_captain", "manager"];

function FormDots({ form }: { form: TeamStats["recentForm"] }) {
  if (!form.length) return <span className="text-xs text-muted-foreground">No results yet</span>;
  return (
    <span className="flex gap-1" aria-label={`Recent form ${form.join(" ")}`}>
      {form.map((r, i) => (
        <span key={i} className={`flex size-6 items-center justify-center rounded-md text-[11px] font-bold ${r === "W" ? "bg-primary/20 text-primary" : r === "L" ? "bg-red-500/15 text-red-300" : "bg-muted text-muted-foreground"}`}>
          {r}
        </span>
      ))}
    </span>
  );
}

export default function TeamPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const team = useApi<TeamDetail>(`/teams/${id}`);
  const t = team.data;
  const isMember = Boolean(t?.viewerMembership && t.viewerMembership.status === "active");
  const isManager = Boolean(t?.viewerMembership && MANAGER_ROLES.includes(t.viewerMembership.role));
  const analytics = useApi<TeamAnalytics>(`/teams/${id}/analytics`);
  const announcements = useApi<Announcement[]>(isMember ? `/teams/${id}/announcements` : null);
  const [joinOpen, setJoinOpen] = React.useState(false);
  const [joinMsg, setJoinMsg] = React.useState("");
  const [joinRole, setJoinRole] = React.useState<string>("");
  const [busy, setBusy] = React.useState(false);

  const requestJoin = async () => {
    setBusy(true);
    try {
      await api.post(`/teams/${id}/join-requests`, { message: joinMsg || undefined, playingRole: joinRole || undefined });
      toast.success("Request sent to the team's managers");
      setJoinOpen(false);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const leave = async () => {
    if (!user || !confirm("Leave this team?")) return;
    try {
      await api.delete(`/teams/${id}/members/${user.id}`);
      toast.success("You left the team");
      void team.refetch();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  if (team.error) return <ErrorState message={team.error} retry={team.refetch} />;
  if (!t) return <ListSkeleton rows={5} />;

  const captain = t.members.find((m) => m.role === "captain" || m.userId === t.captainUserId);
  const vice = t.members.find((m) => m.role === "vice_captain");

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="relative overflow-hidden rounded-2xl border border-border bg-card">
        <div className="absolute inset-x-0 top-0 h-24 opacity-40" style={{ background: `linear-gradient(135deg, ${t.primaryColor ?? "var(--primary)"}, transparent 70%)` }} />
        <div className="relative flex flex-col gap-4 p-5 sm:flex-row sm:items-end sm:justify-between sm:p-6">
          <div className="flex items-end gap-4">
            <Avatar name={t.shortName ?? t.name} src={t.logoUrl} size="xl" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t.name}</h1>
                {t.shortName ? <Badge variant="outline">{t.shortName}</Badge> : null}
                {t.isDemo ? <DemoBadge /> : null}
                {t.isVerified ? <Badge variant="success">Verified</Badge> : null}
                {t.isRecruiting ? <Badge variant="gold">Recruiting</Badge> : null}
                {!t.isActive ? <Badge variant="destructive">Inactive</Badge> : null}
              </div>
              <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="size-3.5" /> {[t.city, t.state, t.country].filter(Boolean).join(", ")}
                </span>
                <span>{MATCH_FORMAT_LABELS[t.preferredFormat as MatchFormat] ?? t.preferredFormat}</span>
                <span>{humanize(t.skillLevel)}</span>
                {t.homeGroundName ? <span>Home: {t.homeGroundName}</span> : null}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {isManager ? (
              <Button asChild variant="secondary">
                <Link href={`/teams/${t.id}/manage`}>
                  <Settings2 /> Manage
                </Link>
              </Button>
            ) : null}
            {isManager ? (
              <Button asChild>
                <Link href={`/matches/new?teamA=${t.id}`}>
                  <CalendarClock /> Schedule match
                </Link>
              </Button>
            ) : null}
            {user && !isMember ? (
              <Button onClick={() => setJoinOpen(true)}>
                <UserPlus /> Ask to join
              </Button>
            ) : null}
            {!user ? (
              <Button asChild>
                <Link href={`/auth/login?next=/teams/${t.id}`}>Sign in to join</Link>
              </Button>
            ) : null}
            {isMember && t.viewerMembership?.role !== "owner" ? (
              <Button variant="ghost" onClick={leave}>
                Leave team
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      {t.description ? <p className="max-w-3xl text-sm text-muted-foreground">{t.description}</p> : null}

      {/* Record */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        <StatTile label="Matches" value={t.stats.matches} />
        <StatTile label="Won" value={t.stats.wins} accent="primary" hint={t.stats.winPercentage !== null ? `${t.stats.winPercentage.toFixed(0)}% win rate` : undefined} />
        <StatTile label="Lost" value={t.stats.losses} hint={t.stats.ties || t.stats.noResults ? `${t.stats.ties} tied · ${t.stats.noResults} N/R` : undefined} />
        <StatTile label="Runs scored" value={t.stats.totalRuns} />
        <StatTile label="Wickets taken" value={t.stats.totalWicketsTaken} hint={`${t.stats.totalCatches} ct · ${t.stats.totalRunOuts} RO · ${t.stats.totalStumpings} st`} />
        <StatTile label="Form" value={<FormDots form={t.stats.recentForm} />} />
        <StatTile
          label="Sportsmanship"
          value={t.sportsmanship?.average !== null && t.sportsmanship?.average !== undefined ? `${t.sportsmanship.average.toFixed(1)} / 5` : "—"}
          hint={t.sportsmanship?.count ? `${t.sportsmanship.count} opposition rating${t.sportsmanship.count === 1 ? "" : "s"}` : "No opposition ratings yet"}
        />
      </div>

      <Tabs defaultValue="squad">
        <TabsList>
          <TabsTrigger value="squad">
            <Users className="size-4" /> Squad ({t.members.length})
          </TabsTrigger>
          <TabsTrigger value="analytics">
            <BarChart3 className="size-4" /> Analytics
          </TabsTrigger>
          <TabsTrigger value="fixtures">
            <CalendarClock className="size-4" /> Fixtures ({t.upcomingMatches.length})
          </TabsTrigger>
          <TabsTrigger value="results">
            <Trophy className="size-4" /> Results ({t.recentMatches.length})
          </TabsTrigger>
          {isMember ? (
            <TabsTrigger value="announcements">
              <Megaphone className="size-4" /> Announcements
            </TabsTrigger>
          ) : null}
        </TabsList>

        <TabsContent value="squad" className="mt-4">
          <div className="mb-3 flex flex-wrap gap-2 text-sm text-muted-foreground">
            {captain ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1">
                <Shield className="size-3.5 text-primary" /> Captain: <span className="text-foreground">{captain.fullName}</span>
              </span>
            ) : null}
            {vice ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1">
                <Shield className="size-3.5" /> Vice-captain: <span className="text-foreground">{vice.fullName}</span>
              </span>
            ) : null}
            {t.ownerName ? <span className="inline-flex items-center rounded-full border border-border px-2.5 py-1">Owner: {t.ownerName}</span> : null}
          </div>
          <Card>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Player</TableHead>
                  <TableHead>Team role</TableHead>
                  <TableHead>Playing role</TableHead>
                  <TableHead className="hidden md:table-cell">Style</TableHead>
                  <TableHead className="hidden sm:table-cell">#</TableHead>
                  <TableHead className="hidden lg:table-cell">Availability</TableHead>
                  <TableHead className="text-right">Rating</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {t.members.map((m) => (
                  <TableRow key={m.userId}>
                    <TableCell>
                      <Link href={`/players/${m.userId}`} className="flex items-center gap-2 hover:underline">
                        <Avatar name={m.fullName} src={m.avatarUrl} size="sm" />
                        <span>
                          <span className="block font-medium">{m.displayName ?? m.fullName}</span>
                          {m.city ? <span className="block text-xs text-muted-foreground">{m.city}</span> : null}
                        </span>
                      </Link>
                    </TableCell>
                    <TableCell>
                      <Badge variant={MANAGER_ROLES.includes(m.role) ? "secondary" : "outline"}>{humanize(m.role)}</Badge>
                    </TableCell>
                    <TableCell className="text-sm">{m.playingRole ? humanize(m.playingRole) : m.primaryRole ? humanize(m.primaryRole) : "—"}</TableCell>
                    <TableCell className="hidden text-xs text-muted-foreground md:table-cell">
                      {m.battingStyle === "left_hand" ? "LHB" : m.battingStyle === "right_hand" ? "RHB" : ""}
                      {m.bowlingStyle && m.bowlingStyle !== "none" ? ` · ${humanize(m.bowlingStyle)}` : ""}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">{m.jerseyNumber ?? "—"}</TableCell>
                    <TableCell className="hidden text-sm lg:table-cell">
                      {humanize(m.availability)}
                      {m.isAvailableNextMatch === true ? <Badge variant="success" className="ml-2">Next match</Badge> : m.isAvailableNextMatch === false ? <Badge variant="muted" className="ml-2">Unavailable</Badge> : null}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{m.careerRating ? Number(m.careerRating).toFixed(0) : "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>

        <TabsContent value="analytics" className="mt-4">
          {analytics.loading && !analytics.data ? <ListSkeleton rows={3} /> : null}
          {analytics.error ? <ErrorState message={analytics.error} retry={analytics.refetch} /> : null}
          {analytics.data ? (
            analytics.data.trend.length || analytics.data.players.length ? (
              <div className="grid gap-4 lg:grid-cols-2">
                {analytics.data.trend.length ? (
                  <>
                    <Card>
                      <div className="p-5 pb-2">
                        <h2 className="font-semibold">Team runs in recent matches</h2>
                        <p className="mt-1 text-xs text-muted-foreground">Last {analytics.data.trend.length} completed matches</p>
                      </div>
                      <div className="h-64 px-2 pb-4">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={analytics.data.trend.map((row, index) => ({ ...row, index: index + 1, date: formatDate(row.matchDate) }))}
                            margin={{ top: 10, right: 16, left: 24, bottom: 24 }}
                            >
                            <CartesianGrid stroke="oklch(1 0 0 / 8%)" vertical={false} />
                            <XAxis dataKey="index" tick={{ fontSize: 11 }} label={{ value: "Number of Matches", position: "insideBottom", offset: -14 }} stroke="currentColor"/>
                            <YAxis tick={{ fontSize: 11 }} label={{ value: "Number of Runs", angle: -90, position: "left", offset: 4, style: { textAnchor: "middle" } }} stroke="currentColor" />
                            <ChartTooltip
                              contentStyle={{ background: "oklch(0.2 0.02 250)", border: "1px solid oklch(1 0 0 / 12%)", borderRadius: 8, fontSize: 12 }}
                              labelFormatter={(_, payload) => {
                                const row = payload?.[0]?.payload as TeamTrendRow & { date: string } | undefined;
                                return row ? `${row.opponentName} · ${row.date}` : "";
                              }}
                            />
                            <Bar dataKey="battingRuns" name="Runs" fill="var(--primary)" radius={[4, 4, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </Card>
                    <Card>
                      <div className="p-5 pb-2">
                        <h2 className="font-semibold">Wickets in recent matches</h2>
                        <p className="mt-1 text-xs text-muted-foreground">Team wickets taken, oldest to newest</p>
                      </div>
                      <div className="h-64 px-2 pb-4">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={analytics.data.trend.map((row, index) => ({ ...row, index: index + 1 }))}
                            margin={{ top: 10, right: 16, left: 24, bottom: 24 }}
                            >
                            <CartesianGrid stroke="oklch(1 0 0 / 8%)" vertical={false} />
                            <XAxis dataKey="index" tick={{ fontSize: 11 }} label={{ value: "Number of Matches", position: "insideBottom", offset: -14 }} stroke="currentColor" />
                            <YAxis tick={{ fontSize: 11 }} label={{ value: "Number of Wickets", angle: -90, position: "left", offset: 4, style: { textAnchor: "middle" } }} stroke="currentColor" />
                            <ChartTooltip
                              contentStyle={{ background: "oklch(0.2 0.02 250)", border: "1px solid oklch(1 0 0 / 12%)", borderRadius: 8, fontSize: 12 }}
                              labelFormatter={(_, payload) => {
                                const row = payload?.[0]?.payload as TeamTrendRow | undefined;
                                return row ? `${row.opponentName} · ${formatDate(row.matchDate)}` : "";
                              }}
                            />
                            <Line type="monotone" dataKey="wicketsTaken" name="Wickets" stroke="var(--gold)" strokeWidth={2} dot={{ r: 3, fill: "var(--gold)" }} />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    </Card>
                  </>
                ) : null}

                {analytics.data.players.length ? (
                  <Card className="lg:col-span-2">
                    <div className="p-5 pb-3">
                      <h2 className="font-semibold">Player totals</h2>
                      <p className="mt-1 text-xs text-muted-foreground">Completed-match performance totals for active squad members</p>
                    </div>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Player</TableHead>
                          <TableHead>Playing role</TableHead>
                          <TableHead className="text-right">Matches</TableHead>
                          <TableHead className="text-right">Runs</TableHead>
                          <TableHead className="text-right">Wickets</TableHead>
                          <TableHead className="text-right">Catches</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {[...analytics.data.players].sort((a, b) => (b.runs + b.wickets) - (a.runs + a.wickets)).map((player) => (
                          <TableRow key={player.userId}>
                            <TableCell>
                              <Link href={`/players/${player.userId}`} className="font-medium hover:underline">{player.fullName}</Link>
                            </TableCell>
                            <TableCell className="text-muted-foreground">{player.playingRole ? humanize(player.playingRole) : "—"}</TableCell>
                            <TableCell className="text-right tabular-nums">{player.matchesPlayed}</TableCell>
                            <TableCell className="text-right tabular-nums">{player.runs}</TableCell>
                            <TableCell className="text-right tabular-nums">{player.wickets}</TableCell>
                            <TableCell className="text-right tabular-nums">{player.catches}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </Card>
                ) : null}
              </div>
            ) : (
              <EmptyState icon={BarChart3} title="No team analytics yet" description="Trends and player totals appear after matches are completed and scored." />
            )
          ) : null}
        </TabsContent>

        <TabsContent value="fixtures" className="mt-4">
          {t.upcomingMatches.length ? (
            <div className="grid gap-3 md:grid-cols-2">
              {t.upcomingMatches.map((m) => (
                <MatchCard key={m.id} match={m} />
              ))}
            </div>
          ) : (
            <EmptyState icon={CalendarClock} title="No upcoming fixtures" description={isManager ? "Schedule a match against another team." : "Check back soon."} action={isManager ? <Button asChild size="sm"><Link href={`/matches/new?teamA=${t.id}`}>Schedule match</Link></Button> : undefined} />
          )}
        </TabsContent>

        <TabsContent value="results" className="mt-4">
          {t.recentMatches.length ? (
            <div className="grid gap-3 md:grid-cols-2">
              {t.recentMatches.map((m) => (
                <MatchCard key={m.id} match={m} />
              ))}
            </div>
          ) : (
            <EmptyState icon={Trophy} title="No completed matches" description="Results appear here once matches are scored to completion." />
          )}
          <div className="mt-3 text-right">
            <Link href={`/matches?teamId=${t.id}`} className="text-sm text-primary hover:underline">
              All matches for this team
            </Link>
          </div>
        </TabsContent>

        {isMember ? (
          <TabsContent value="announcements" className="mt-4">
            {announcements.loading && !announcements.data ? <ListSkeleton rows={2} /> : null}
            {announcements.data?.length ? (
              <div className="grid gap-3">
                {announcements.data.map((a) => (
                  <Card key={a.id}>
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between gap-3">
                        <p className="font-semibold">
                          {a.pinned ? <Badge variant="gold" className="mr-2">Pinned</Badge> : null}
                          {a.title}
                        </p>
                        <span className="text-xs text-muted-foreground">
                          {a.authorName} · {relativeTime(a.createdAt)}
                        </span>
                      </div>
                      <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{a.body}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : announcements.data ? (
              <EmptyState icon={Megaphone} title="No announcements yet" description={isManager ? "Post selection news, training times or match-day logistics from the management page." : "Your captain hasn't posted anything yet."} action={isManager ? <Button asChild size="sm" variant="secondary"><Link href={`/teams/${t.id}/manage#announcements`}>Post announcement</Link></Button> : undefined} />
            ) : null}
          </TabsContent>
        ) : null}
      </Tabs>

      <Dialog open={joinOpen} onOpenChange={setJoinOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ask to join {t.name}</DialogTitle>
            <DialogDescription>The team&apos;s captain and managers will be notified and can approve your request.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <Field label="Preferred playing role">
              <NativeSelect value={joinRole} onChange={(e) => setJoinRole(e.target.value)}>
                <option value="">Not specified</option>
                {PlayingRole.options.map((r) => (
                  <option key={r} value={r}>
                    {humanize(r)}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Message" hint="Optional — availability, experience, how you heard about the team">
              <Textarea rows={3} value={joinMsg} onChange={(e) => setJoinMsg(e.target.value)} maxLength={500} />
            </Field>
            <Button onClick={requestJoin} loading={busy}>
              Send request
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <p className="text-xs text-muted-foreground">
        Team created {formatDateTime(t.createdAt)}. Team statistics are derived from matches scored on the platform.{" "}
        {!isMember && !user ? (
          <>
            <Link href="/auth/register" className="underline">
              Create an account
            </Link>{" "}
            to request to join.
          </>
        ) : null}
      </p>
    </div>
  );
}
