"use client";

import { MATCH_FORMAT_LABELS, MatchFormat } from "@smart-cricket/types";
import { Award, BadgeCheck, MapPin, Shield, Trophy } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip as ChartTooltip, XAxis, YAxis } from "recharts";
import { DemoBadge, EmptyState, ErrorState, ListSkeleton, PageHeader, Stat, VerificationBadge } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/input";
import { Avatar } from "@/components/ui/misc";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/lib/auth/context";
import { useApi } from "@/lib/hooks";
import { ballsToOvers, formatDate, humanize, pgArray } from "@/lib/utils";
import type { PlayerListItem } from "../page";

interface PlayerDetail extends PlayerListItem {
  dateOfBirth: string | null;
  teams: { id: string; name: string; shortName: string | null; logoUrl: string | null; role: string; playingRole: string | null; jerseyNumber: number | null }[];
  achievements: { id: string; code: string; title: string; description: string | null; tier: string | null; earnedAt: string; matchId: string | null }[];
  recentMatches: PerformanceRow[];
}

interface PerformanceRow {
  matchId: string;
  matchDate: string;
  format: string;
  verification: string;
  runs: number;
  ballsFaced: number;
  notOut: boolean;
  wickets: number;
  runsConceded: number;
  ballsBowled: number;
  totalPoints: number | string;
  isPlayerOfTheMatch: boolean;
  title: string | null;
  resultSummary: string | null;
  teamAName: string;
  teamBName: string;
  fours?: number;
  sixes?: number;
  catches?: number;
}

interface Stats {
  matches: number;
  batting: { innings: number; notOuts: number; runs: number; ballsFaced: number; highestScore: number; average: number | null; strikeRate: number | null; fours: number; sixes: number; fifties: number; hundreds: number; ducks: number };
  bowling: { innings: number; balls: number; runs: number; wickets: number; maidens: number; average: number | null; economy: number | null; strikeRate: number | null; bestFigures: string | null; threeFers: number; fiveFers: number; dots: number };
  fielding: { catches: number; runOuts: number; stumpings: number; dropped: number; points: number };
  performancePoints: number;
  playerOfTheMatch: number;
}

const fmt = (n: number | null | undefined, d = 2) => (n === null || n === undefined ? "—" : Number(n).toFixed(d));

export default function PlayerProfilePage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const [format, setFormat] = useState("all");
  const [verification, setVerification] = useState("all");
  const player = useApi<PlayerDetail>(`/players/${id}`);
  const stats = useApi<Stats>(`/players/${id}/stats`, { query: { format: format === "all" ? undefined : format, verification: verification === "all" ? undefined : verification }, deps: [format, verification] });
  const history = useApi<PerformanceRow[]>(`/players/${id}/matches`, { query: { pageSize: 40, format: format === "all" ? undefined : format, verification: verification === "all" ? undefined : verification }, deps: [format, verification] });

  const series = useMemo(() => {
    const rows = [...(history.data ?? [])].reverse();
    let cumRuns = 0;
    let cumWkts = 0;
    return rows.map((r, i) => {
      cumRuns += r.runs;
      cumWkts += r.wickets;
      return { i: i + 1, date: formatDate(r.matchDate), runs: r.runs, wickets: r.wickets, points: Number(r.totalPoints), cumRuns, cumWkts, verified: r.verification !== "self_reported" };
    });
  }, [history.data]);

  if (player.loading && !player.data) return <ListSkeleton rows={6} />;
  if (player.error || !player.data) return <ErrorState error={player.error} onRetry={player.refetch} />;
  const p = player.data;
  const s = stats.data;
  const isMe = user?.id === p.userId;

  return (
    <>
      <PageHeader
        back={{ href: "/players", label: "Players" }}
        title={
          <span className="flex items-center gap-3">
            <Avatar name={p.displayName || p.fullName} src={p.photoUrl ?? p.avatarUrl} size="xl" />
            <span>
              <span className="flex items-center gap-2">
                {p.displayName || p.fullName}
                <DemoBadge isDemo={p.isDemo} />
                {p.isVerified ? <BadgeCheck className="size-5 text-primary" aria-label="Verified identity" /> : null}
              </span>
              <span className="block text-sm font-normal text-muted-foreground">
                {humanize(p.primaryRole)}
                {p.secondaryRole ? ` / ${humanize(p.secondaryRole)}` : ""} · {humanize(p.battingStyle)} bat · {humanize(p.bowlingStyle)} · {humanize(p.skillLevel)} · {humanize(p.ageCategory)}
              </span>
            </span>
          </span>
        }
        description={
          <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1">
              <MapPin className="size-3.5" /> {[p.city, p.state, p.country].filter(Boolean).join(", ") || "Location not set"}
            </span>
            {pgArray(p.preferredFormats).map((f) => (
              <Badge key={f} variant="muted">
                {MATCH_FORMAT_LABELS[f as keyof typeof MATCH_FORMAT_LABELS] ?? f}
              </Badge>
            ))}
            {p.isOpenToRecruitment ? <Badge variant="success">Open to recruitment</Badge> : null}
          </span>
        }
        actions={
          isMe ? (
            <Button asChild variant="outline">
              <Link href="/settings?tab=profile">Edit profile</Link>
            </Button>
          ) : null
        }
      />
      {p.bio ? <p className="mb-5 max-w-3xl text-sm text-muted-foreground">{p.bio}</p> : null}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <NativeSelect value={format} onChange={(e) => setFormat(e.target.value)} className="w-44">
          <option value="all">All formats</option>
          {MatchFormat.options.map((f) => (
            <option key={f} value={f}>
              {MATCH_FORMAT_LABELS[f]}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect value={verification} onChange={(e) => setVerification(e.target.value)} className="w-56">
          <option value="all">Verified + self-reported</option>
          <option value="verified">Verified only</option>
          <option value="self_reported">Self-reported only</option>
        </NativeSelect>
        <span className="text-xs text-muted-foreground">Career rating {Number(p.careerRating).toFixed(0)} · {s?.matches ?? p.matches} matches in view</span>
      </div>

      <div className="mb-6 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Runs" value={s?.batting.runs ?? "—"} hint={s ? `HS ${s.batting.highestScore}${s.batting.notOuts && s.batting.innings === s.batting.notOuts ? "*" : ""}` : undefined} accent="primary" />
        <Stat label="Bat avg / SR" value={s ? `${fmt(s.batting.average)} / ${fmt(s.batting.strikeRate, 1)}` : "—"} hint={s ? `${s.batting.fifties}×50 · ${s.batting.hundreds}×100` : undefined} />
        <Stat label="Wickets" value={s?.bowling.wickets ?? "—"} hint={s ? `Best ${s.bowling.bestFigures ?? "—"}` : undefined} accent="primary" />
        <Stat label="Bowl avg / Econ" value={s ? `${fmt(s.bowling.average)} / ${fmt(s.bowling.economy)}` : "—"} hint={s ? `${ballsToOvers(s.bowling.balls)} ov` : undefined} />
        <Stat label="Fielding" value={s ? s.fielding.catches + s.fielding.runOuts + s.fielding.stumpings : "—"} hint={s ? `${s.fielding.catches} ct · ${s.fielding.runOuts} ro · ${s.fielding.stumpings} st` : undefined} />
        <Stat label="Performance pts" value={s ? Math.round(Number(s.performancePoints)) : "—"} hint={s ? `${s.playerOfTheMatch} player-of-the-match` : undefined} accent="gold" />
      </div>

      <Tabs defaultValue="form">
        <TabsList>
          <TabsTrigger value="form">Form</TabsTrigger>
          <TabsTrigger value="matches">Match log</TabsTrigger>
          <TabsTrigger value="teams">Teams</TabsTrigger>
          <TabsTrigger value="achievements">Achievements</TabsTrigger>
        </TabsList>

        <TabsContent value="form">
          {!series.length ? (
            <EmptyState icon={Trophy} title="No scored matches yet" description="Charts appear once this player has performances recorded through live scoring." />
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Runs per match</CardTitle>
                </CardHeader>
                <CardContent className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={series}>
                      <CartesianGrid stroke="oklch(1 0 0 / 8%)" vertical={false} />
                      <XAxis dataKey="i" tick={{ fontSize: 11 }} stroke="currentColor" />
                      <YAxis tick={{ fontSize: 11 }} stroke="currentColor" width={32} />
                      <ChartTooltip contentStyle={{ background: "oklch(0.2 0.02 250)", border: "1px solid oklch(1 0 0 / 12%)", borderRadius: 8, fontSize: 12 }} labelFormatter={(_, pl) => (pl?.[0]?.payload as { date: string })?.date ?? ""} />
                      <Bar dataKey="runs" fill="var(--primary)" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>Cumulative runs &amp; wickets</CardTitle>
                </CardHeader>
                <CardContent className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={series}>
                      <CartesianGrid stroke="oklch(1 0 0 / 8%)" vertical={false} />
                      <XAxis dataKey="i" tick={{ fontSize: 11 }} stroke="currentColor" />
                      <YAxis yAxisId="l" tick={{ fontSize: 11 }} stroke="currentColor" width={36} />
                      <YAxis yAxisId="r" orientation="right" tick={{ fontSize: 11 }} stroke="currentColor" width={28} />
                      <ChartTooltip contentStyle={{ background: "oklch(0.2 0.02 250)", border: "1px solid oklch(1 0 0 / 12%)", borderRadius: 8, fontSize: 12 }} />
                      <Line yAxisId="l" type="monotone" dataKey="cumRuns" name="Runs" stroke="var(--primary)" strokeWidth={2} dot={false} />
                      <Line yAxisId="r" type="monotone" dataKey="cumWkts" name="Wickets" stroke="var(--gold)" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
              <Card className="lg:col-span-2">
                <CardHeader>
                  <CardTitle>Performance points per match</CardTitle>
                </CardHeader>
                <CardContent className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={series}>
                      <CartesianGrid stroke="oklch(1 0 0 / 8%)" vertical={false} />
                      <XAxis dataKey="i" tick={{ fontSize: 11 }} stroke="currentColor" />
                      <YAxis tick={{ fontSize: 11 }} stroke="currentColor" width={32} />
                      <ChartTooltip contentStyle={{ background: "oklch(0.2 0.02 250)", border: "1px solid oklch(1 0 0 / 12%)", borderRadius: 8, fontSize: 12 }} />
                      <Bar dataKey="points" fill="var(--gold)" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            </div>
          )}
        </TabsContent>

        <TabsContent value="matches">
          {!history.data?.length ? (
            <EmptyState icon={Trophy} title="No performances recorded" />
          ) : (
            <Card>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Match</TableHead>
                    <TableHead className="text-right">Batting</TableHead>
                    <TableHead className="text-right">Bowling</TableHead>
                    <TableHead className="text-right">Pts</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {history.data.map((r) => (
                    <TableRow key={r.matchId}>
                      <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(r.matchDate)}</TableCell>
                      <TableCell>
                        <Link href={`/matches/${r.matchId}`} className="hover:text-primary">
                          <span className="font-medium">{r.title ?? `${r.teamAName} v ${r.teamBName}`}</span>
                          <span className="block text-xs text-muted-foreground">{r.resultSummary ?? MATCH_FORMAT_LABELS[r.format as keyof typeof MATCH_FORMAT_LABELS]}</span>
                        </Link>
                      </TableCell>
                      <TableCell className="text-right font-mono tabular">
                        {r.ballsFaced || r.runs ? (
                          <>
                            {r.runs}
                            {r.notOut ? "*" : ""} <span className="text-xs text-muted-foreground">({r.ballsFaced})</span>
                          </>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular">
                        {r.ballsBowled ? (
                          <>
                            {r.wickets}/{r.runsConceded} <span className="text-xs text-muted-foreground">({ballsToOvers(r.ballsBowled)})</span>
                          </>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular">
                        {Math.round(Number(r.totalPoints))}
                        {r.isPlayerOfTheMatch ? <Award className="ml-1 inline size-3.5 text-gold" aria-label="Player of the match" /> : null}
                      </TableCell>
                      <TableCell>
                        <VerificationBadge level={r.verification} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="teams">
          {!p.teams.length ? (
            <EmptyState icon={Shield} title="Not in a team yet" />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {p.teams.map((t) => (
                <Link key={t.id} href={`/teams/${t.id}`}>
                  <Card className="flex items-center gap-3 p-4 hover:border-primary/40">
                    <Avatar name={t.shortName ?? t.name} src={t.logoUrl} />
                    <div>
                      <div className="font-semibold">{t.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {humanize(t.role)}
                        {t.playingRole ? ` · ${humanize(t.playingRole)}` : ""}
                        {t.jerseyNumber ? ` · #${t.jerseyNumber}` : ""}
                      </div>
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="achievements">
          {!p.achievements.length ? (
            <EmptyState icon={Award} title="No achievements yet" description="Milestones (first fifty, five-for, hat-trick, 1,000 runs…) are awarded automatically from scored matches." />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {p.achievements.map((a) => (
                <Card key={a.id} className="p-4">
                  <div className="flex items-center gap-2">
                    <Award className="size-5 text-gold" />
                    <div className="font-semibold">{a.title}</div>
                    {a.tier ? <Badge variant="gold">{humanize(a.tier)}</Badge> : null}
                  </div>
                  {a.description ? <p className="mt-1 text-sm text-muted-foreground">{a.description}</p> : null}
                  <div className="mt-2 text-xs text-muted-foreground">{formatDate(a.earnedAt)}</div>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </>
  );
}
