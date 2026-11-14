"use client";

import { MATCH_FORMAT_LABELS } from "@smart-cricket/types";
import { Award, CalendarRange, Calculator, Info, ListOrdered, MapPin, Settings2, Shuffle, Trophy, Users } from "lucide-react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import type { ScoreboardData } from "@/components/matches/scoreboard";
import { DemoBadge, EmptyState, ErrorState, ListSkeleton, PageHeader, Stat, StatusPill, VerificationBadge } from "@/components/shared";
import { ManagePanel } from "@/components/tournaments/manage-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth/context";
import { useApi } from "@/lib/hooks";
import { ballsToOvers, formatDate, formatDateTime, humanize } from "@/lib/utils";
import type { TournamentListItem } from "../page";

interface StandingRow {
  teamId: string;
  teamName: string;
  shortName: string | null;
  primaryColor: string | null;
  groupKey: string | null;
  played: number;
  won: number;
  lost: number;
  tied: number;
  noResult: number;
  points: number;
  bonusPoints: number;
  runsFor: number;
  ballsFaced: number;
  runsAgainst: number;
  ballsBowled: number;
  nrr: number | null;
  rank: number;
  form: string[];
}

interface Fixture {
  id: string;
  code: string;
  stage: string;
  round: number;
  matchNumber: number;
  groupKey: string | null;
  homeTeamId: string | null;
  awayTeamId: string | null;
  homeTeamName: string | null;
  awayTeamName: string | null;
  homeShort: string | null;
  awayShort: string | null;
  homeSlot: { kind: string; label?: string; teamId?: string };
  awaySlot: { kind: string; label?: string; teamId?: string };
  venueName: string | null;
  scheduledAt: string | null;
  matchId: string | null;
  matchStatus: string | null;
  scoreboard: ScoreboardData | null;
  resultSummary: string | null;
}

interface TournamentDetail extends TournamentListItem {
  organizerId: string;
  rules: string | null;
  prizeInfo: string | null;
  registrationFeeMinor: number;
  currency: string;
  standingsRules: { pointsForWin: number; pointsForTie: number; pointsForNoResult: number; tieBreakers: string[] };
  teams: { teamId: string; name: string; shortName: string | null; status: string; seed: number | null; groupKey: string | null; primaryColor: string | null; city: string | null; paymentId: string | null; paymentStatus: string | null; registeredByName: string | null; note: string | null }[];
  groupCount: number | null;
  isPublic: boolean;
  venues: { id: string; name: string; city: string | null }[];
  officials: { userId: string; role: string; fullName: string }[];
  fixtures: Fixture[];
  standings: StandingRow[];
  awards: { id: string; awardType: string; title: string; playerName?: string | null; teamName?: string | null }[];
  viewer: { canManage: boolean };
}

interface Leaders {
  runs: { playerId: string; fullName: string; teamName: string; runs: number; innings: number; best: number; balls: number }[];
  wickets: { playerId: string; fullName: string; teamName: string; wickets: number; runsConceded: number; balls: number }[];
  fielding: { playerId: string; fullName: string; teamName: string; fieldingPoints: number; catches: number; runOuts: number; stumpings: number }[];
  points: { playerId: string; fullName: string; teamName: string; points: number; matches: number }[];
  verification: { verification: string; n: number }[];
}

export default function TournamentPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const t = useApi<TournamentDetail>(`/tournaments/${id}`, { deps: [user?.id] });
  const requestedTab = useSearchParams().get("tab");

  if (t.loading && !t.data) return <ListSkeleton rows={4} />;
  if (t.error || !t.data) return <ErrorState error={t.error ?? "Tournament not found"} onRetry={t.refetch} />;
  const d = t.data;
  const approved = d.teams.filter((x) => x.status === "approved");

  return (
    <>
      <PageHeader
        back={{ href: "/tournaments", label: "All tournaments" }}
        eyebrow={`${humanize(d.type)} · ${MATCH_FORMAT_LABELS[d.format] ?? d.format}${d.oversPerInnings ? ` · ${d.oversPerInnings} overs` : ""} · ${humanize(d.competitionLevel)}`}
        title={
          <span className="flex flex-wrap items-center gap-2">
            {d.name} <DemoBadge isDemo={d.isDemo} />
          </span>
        }
        description={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <StatusPill status={d.status} />
            <span className="inline-flex items-center gap-1">
              <CalendarRange className="size-3.5" /> {formatDate(d.startDate)} – {formatDate(d.endDate)}
            </span>
            <span className="inline-flex items-center gap-1">
              <MapPin className="size-3.5" /> {[d.city, d.country].filter(Boolean).join(", ")}
            </span>
            <span>Organiser: {d.organizerName}</span>
          </span>
        }
        actions={
          <>
            {user && d.registrationOpen && !d.viewer.canManage ? <RegisterTeamButton tournamentId={d.id} onDone={t.refetch} /> : null}
            {d.viewer.canManage ? <GenerateFixturesButton tournament={d} onDone={t.refetch} /> : null}
          </>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Teams" value={`${approved.length}${d.maxTeams ? ` / ${d.maxTeams}` : ""}`} hint={d.teams.length - approved.length ? `${d.teams.length - approved.length} pending` : "all approved"} />
        <Stat label="Fixtures" value={d.fixtures.length} hint={`${d.fixtures.filter((f) => f.matchStatus === "completed").length} completed`} />
        <Stat label="Points system" value={`${d.standingsRules.pointsForWin} / ${d.standingsRules.pointsForTie} / ${d.standingsRules.pointsForNoResult}`} hint="win / tie / no result" />
        <Stat label="Entry fee" value={d.registrationFeeMinor ? `${(d.registrationFeeMinor / 100).toFixed(2)} ${d.currency}` : "Free"} hint={d.registrationFeeMinor ? "payments in test mode" : undefined} />
      </div>

      <Tabs defaultValue={requestedTab === "teams" ? (d.viewer.canManage ? "manage" : "about") : (requestedTab ?? "standings")}>
        <TabsList>
          <TabsTrigger value="standings">
            <ListOrdered /> Standings
          </TabsTrigger>
          <TabsTrigger value="fixtures">
            <CalendarRange /> Fixtures
          </TabsTrigger>
          <TabsTrigger value="leaders">
            <Trophy /> Leaders
          </TabsTrigger>
          <TabsTrigger value="nrr">
            <Calculator /> NRR what-if
          </TabsTrigger>
          <TabsTrigger value="awards">
            <Award /> Awards
          </TabsTrigger>
          <TabsTrigger value="about">
            <Info /> About
          </TabsTrigger>
          {d.viewer.canManage ? (
            <TabsTrigger value="manage">
              <Settings2 /> Manage{d.teams.some((x) => x.status === "pending") ? ` (${d.teams.filter((x) => x.status === "pending").length})` : ""}
            </TabsTrigger>
          ) : null}
        </TabsList>

        <TabsContent value="standings">
          <StandingsTable rows={d.standings} tieBreakers={d.standingsRules.tieBreakers} />
        </TabsContent>
        <TabsContent value="fixtures">
          <Fixtures fixtures={d.fixtures} canManage={d.viewer.canManage} tournamentId={d.id} onChange={t.refetch} />
        </TabsContent>
        <TabsContent value="leaders">
          <LeadersTab id={d.id} />
        </TabsContent>
        <TabsContent value="nrr">
          <NrrCalculator tournamentId={d.id} standings={d.standings} />
        </TabsContent>
        <TabsContent value="awards">
          <AwardsTab tournament={d} onChange={t.refetch} />
        </TabsContent>
        {d.viewer.canManage ? (
          <TabsContent value="manage">
            <ManagePanel tournament={d} onChange={t.refetch} />
          </TabsContent>
        ) : null}
        <TabsContent value="about">
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Rules & prizes</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <p className="whitespace-pre-wrap text-foreground/90">{d.rules ?? "No written rules yet."}</p>
                {d.prizeInfo ? <p className="text-muted-foreground">Prizes: {d.prizeInfo}</p> : null}
                <p className="text-xs text-muted-foreground">Tie-breakers: {d.standingsRules.tieBreakers.map(humanize).join(" → ")}</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Users className="size-4 text-primary" /> Teams, venues & officials
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <ul className="space-y-1">
                  {d.teams.map((x) => (
                    <li key={x.teamId} className="flex items-center justify-between gap-2">
                      <Link href={`/teams/${x.teamId}`} className="hover:text-primary">
                        {x.name}
                      </Link>
                      <span className="flex items-center gap-2">
                        {d.registrationFeeMinor > 0 && x.paymentId ? x.paymentStatus === "succeeded" ? <Badge variant="success">Fee paid (test)</Badge> : <Link href="/payments" className="text-xs text-amber-300 underline-offset-2 hover:underline">Fee {humanize(x.paymentStatus ?? "requested")} · pay in test mode</Link> : null}
                        <StatusPill status={x.status} />
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="text-muted-foreground">Venues: {d.venues.map((v) => v.name).join(", ") || "—"}</div>
                <div className="text-muted-foreground">
                  Officials: {d.officials.map((o) => `${o.fullName} (${o.role})`).join(", ") || "—"}
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </>
  );
}

function StandingsTable({ rows, tieBreakers }: { rows: StandingRow[]; tieBreakers: string[] }) {
  if (!rows.length) return <EmptyState icon={ListOrdered} title="Standings appear after the first completed match" />;
  const groups = Array.from(new Set(rows.map((r) => r.groupKey ?? "")));
  return (
    <div className="flex flex-col gap-4">
      {groups.map((g) => (
        <Card key={g || "all"}>
          {g ? <div className="border-b border-border/60 px-4 py-2 text-sm font-semibold">Group {g}</div> : null}
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>#</TableHead>
                <TableHead>Team</TableHead>
                <TableHead className="text-right">P</TableHead>
                <TableHead className="text-right">W</TableHead>
                <TableHead className="text-right">L</TableHead>
                <TableHead className="text-right">T</TableHead>
                <TableHead className="text-right">NR</TableHead>
                <TableHead className="text-right">Pts</TableHead>
                <TableHead className="text-right">NRR</TableHead>
                <TableHead className="text-right">For</TableHead>
                <TableHead className="text-right">Against</TableHead>
                <TableHead>Form</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows
                .filter((r) => (r.groupKey ?? "") === g)
                .map((r) => (
                  <TableRow key={r.teamId}>
                    <TableCell className="font-mono text-muted-foreground">{r.rank}</TableCell>
                    <TableCell className="font-medium">
                      <Link href={`/teams/${r.teamId}`} className="inline-flex items-center gap-2 hover:text-primary">
                        <span className="size-2.5 rounded-full" style={{ background: r.primaryColor ?? "#64748b" }} /> {r.teamName}
                      </Link>
                    </TableCell>
                    <TableCell className="text-right font-mono tabular">{r.played}</TableCell>
                    <TableCell className="text-right font-mono tabular">{r.won}</TableCell>
                    <TableCell className="text-right font-mono tabular">{r.lost}</TableCell>
                    <TableCell className="text-right font-mono tabular">{r.tied}</TableCell>
                    <TableCell className="text-right font-mono tabular">{r.noResult}</TableCell>
                    <TableCell className="text-right font-mono font-semibold tabular">{r.points + r.bonusPoints}</TableCell>
                    <TableCell className={`text-right font-mono tabular ${(r.nrr ?? 0) >= 0 ? "text-primary" : "text-[oklch(0.8_0.15_25)]"}`}>{r.nrr == null ? "—" : (r.nrr > 0 ? "+" : "") + r.nrr.toFixed(3)}</TableCell>
                    <TableCell className="text-right font-mono text-xs tabular text-muted-foreground">
                      {r.runsFor}/{ballsToOvers(r.ballsFaced)}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs tabular text-muted-foreground">
                      {r.runsAgainst}/{ballsToOvers(r.ballsBowled)}
                    </TableCell>
                    <TableCell>
                      <span className="flex gap-0.5">
                        {(r.form ?? []).slice(-5).map((f, i) => (
                          <span key={i} className={`inline-flex size-5 items-center justify-center rounded text-[10px] font-bold ${f === "W" ? "bg-primary/20 text-primary" : f === "L" ? "bg-destructive/20 text-[oklch(0.8_0.15_25)]" : "bg-muted text-muted-foreground"}`}>
                            {f}
                          </span>
                        ))}
                      </span>
                    </TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        </Card>
      ))}
      <p className="text-xs text-muted-foreground">
        NRR uses the full quota of overs when a side is bowled out (ICC playing conditions). Tie-breakers: {tieBreakers.map(humanize).join(" → ")}.
      </p>
    </div>
  );
}

function Fixtures({ fixtures, canManage, tournamentId, onChange }: { fixtures: Fixture[]; canManage: boolean; tournamentId: string; onChange: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  if (!fixtures.length) return <EmptyState icon={CalendarRange} title="No fixtures yet" description={canManage ? "Generate fixtures once teams are approved." : "The organiser has not published fixtures."} />;
  const rounds = Array.from(new Set(fixtures.map((f) => `${f.stage}:${f.round}`)));
  const slotLabel = (f: Fixture, side: "home" | "away") => (side === "home" ? f.homeTeamName ?? f.homeSlot.label ?? humanize(f.homeSlot.kind) : f.awayTeamName ?? f.awaySlot.label ?? humanize(f.awaySlot.kind));
  const score = (f: Fixture, teamId: string | null) => {
    const inn = f.scoreboard?.innings?.filter((i) => i.battingTeamId === teamId && !i.isSuperOver) ?? [];
    return inn.length ? inn.map((i) => `${i.runs}/${i.wickets} (${i.overs})`).join(" & ") : "";
  };
  return (
    <div className="flex flex-col gap-4">
      {rounds.map((key) => {
        const [stage, round] = key.split(":");
        const list = fixtures.filter((f) => `${f.stage}:${f.round}` === key);
        return (
          <Card key={key}>
            <div className="border-b border-border/60 px-4 py-2 text-sm font-semibold">
              {humanize(stage)} {stage === "league" || stage === "group" ? `· Round ${round}` : ""}
            </div>
            <ul className="divide-y divide-border/60">
              {list.map((f) => (
                <li key={f.id} className="grid gap-2 px-4 py-3 text-sm sm:grid-cols-[80px_1fr_auto] sm:items-center">
                  <div className="font-mono text-xs text-muted-foreground">{f.code}</div>
                  <div className="grid gap-1">
                    {(["home", "away"] as const).map((side) => {
                      const teamId = side === "home" ? f.homeTeamId : f.awayTeamId;
                      return (
                        <div key={side} className="flex items-center justify-between gap-3">
                          <span className={teamId && teamId === (f as unknown as { matchWinnerTeamId?: string }).matchWinnerTeamId ? "font-semibold" : ""}>{slotLabel(f, side)}</span>
                          <span className="font-mono tabular text-foreground/80">{score(f, teamId)}</span>
                        </div>
                      );
                    })}
                    <div className="text-xs text-muted-foreground">
                      {formatDateTime(f.scheduledAt)} · {f.venueName ?? "Venue TBC"}
                      {f.resultSummary ? <span className="ml-2 text-primary">{f.resultSummary}</span> : null}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {f.matchStatus ? <StatusPill status={f.matchStatus} /> : null}
                    {f.matchId ? (
                      <Button size="sm" variant="outline" asChild>
                        <Link href={`/matches/${f.matchId}`}>Open</Link>
                      </Button>
                    ) : canManage && f.homeTeamId && f.awayTeamId ? (
                      <Button
                        size="sm"
                        loading={busy === f.id}
                        onClick={async () => {
                          setBusy(f.id);
                          try {
                            await api.post(`/tournaments/${tournamentId}/fixtures/${f.id}/match`, {});
                            toast.success("Match created from fixture");
                            onChange();
                          } catch (err) {
                            toast.error(errorMessage(err));
                          } finally {
                            setBusy(null);
                          }
                        }}
                      >
                        Create match
                      </Button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        );
      })}
    </div>
  );
}

function LeadersTab({ id }: { id: string }) {
  const { data, error, loading, refetch } = useApi<Leaders>(`/tournaments/${id}/leaders`);
  if (loading && !data) return <ListSkeleton rows={2} />;
  if (error || !data) return <ErrorState error={error} onRetry={refetch} />;
  const verifiedCount = data.verification.filter((v) => v.verification !== "self_reported").reduce((a, b) => a + b.n, 0);
  const total = data.verification.reduce((a, b) => a + b.n, 0);
  const Board = ({ title, rows, render }: { title: string; rows: { playerId: string; fullName: string; teamName: string }[]; render: (r: never) => string }) => (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {rows.length ? (
          <ol className="space-y-1.5 text-sm">
            {rows.map((r, i) => (
              <li key={r.playerId} className="flex items-center gap-2">
                <span className="w-5 font-mono text-xs text-muted-foreground">{i + 1}</span>
                <Link href={`/players/${r.playerId}`} className="min-w-0 flex-1 truncate hover:text-primary">
                  {r.fullName} <span className="text-xs text-muted-foreground">· {r.teamName}</span>
                </Link>
                <span className="font-mono font-semibold tabular">{render(r as never)}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted-foreground">No completed matches yet.</p>
        )}
      </CardContent>
    </Card>
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="text-xs text-muted-foreground">
        Based on {total} completed {total === 1 ? "match" : "matches"}; {verifiedCount} scorer/organiser-verified. <VerificationBadge level={verifiedCount === total && total > 0 ? "scorer_verified" : "self_reported"} />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Board title="Most runs" rows={data.runs} render={(r: Leaders["runs"][number]) => `${r.runs} (${r.innings} inns, HS ${r.best})`} />
        <Board title="Most wickets" rows={data.wickets} render={(r: Leaders["wickets"][number]) => `${r.wickets} for ${r.runsConceded}`} />
        <Board title="Fielding points" rows={data.fielding} render={(r: Leaders["fielding"][number]) => `${Number(r.fieldingPoints).toFixed(0)} (${r.catches}ct ${r.runOuts}ro ${r.stumpings}st)`} />
        <Board title="Performance points" rows={data.points} render={(r: Leaders["points"][number]) => `${Number(r.points).toFixed(0)} in ${r.matches}`} />
      </div>
    </div>
  );
}

function NrrCalculator({ tournamentId, standings }: { tournamentId: string; standings: StandingRow[] }) {
  const [teamId, setTeamId] = useState(standings[0]?.teamId ?? "");
  const [kind, setKind] = useState<"projected" | "batting_first_restriction" | "chase_pace" | "victory_margin">("projected");
  const [form, setForm] = useState<Record<string, string>>({ runsFor: "160", ballsFaced: "120", runsAgainst: "140", ballsBowled: "120", opponentBalls: "120", targetNrr: "0.5", opponentRuns: "150", target: "151", maxBalls: "120", quotaBalls: "120", ourRuns: "170" });
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false);
  const n = (k: string) => Number(form[k] ?? 0);
  const fields: Record<typeof kind, [string, string][]> = {
    projected: [
      ["runsFor", "Runs we score"],
      ["ballsFaced", "Balls we face"],
      ["runsAgainst", "Runs we concede"],
      ["ballsBowled", "Balls we bowl"],
    ],
    batting_first_restriction: [
      ["runsFor", "Our total"],
      ["ballsFaced", "Balls we face"],
      ["opponentBalls", "Opponent's full quota (balls)"],
      ["targetNrr", "Target NRR"],
    ],
    chase_pace: [
      ["opponentRuns", "Opponent's total"],
      ["opponentBalls", "Balls they faced"],
      ["target", "Target"],
      ["maxBalls", "Our quota (balls)"],
      ["targetNrr", "Target NRR"],
    ],
    victory_margin: [
      ["quotaBalls", "Quota (balls)"],
      ["ourRuns", "Our total"],
      ["targetNrr", "Target NRR"],
    ],
  };
  if (!standings.length) return <EmptyState icon={Calculator} title="The NRR calculator needs at least one standings row" />;
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Scenario</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          <Field label="Team">
            <NativeSelect value={teamId} onChange={(e) => setTeamId(e.target.value)}>
              {standings.map((s) => (
                <option key={s.teamId} value={s.teamId}>
                  {s.teamName} (NRR {s.nrr ?? "—"})
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Question">
            <NativeSelect value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
              <option value="projected">What will our NRR be after this result?</option>
              <option value="batting_first_restriction">Batting first: what must we restrict them to?</option>
              <option value="chase_pace">Chasing: how fast must we reach the target?</option>
              <option value="victory_margin">Batting first: how many runs must we win by?</option>
            </NativeSelect>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            {fields[kind].map(([k, label]) => (
              <Field key={k} label={label}>
                <Input type="number" step={k === "targetNrr" ? "0.001" : "1"} value={form[k] ?? ""} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
              </Field>
            ))}
          </div>
          <Button
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const scenario =
                  kind === "projected"
                    ? { kind, runsFor: n("runsFor"), ballsFaced: n("ballsFaced"), runsAgainst: n("runsAgainst"), ballsBowled: n("ballsBowled") }
                    : kind === "batting_first_restriction"
                      ? { kind, runsFor: n("runsFor"), ballsFaced: n("ballsFaced"), opponentBalls: n("opponentBalls"), targetNrr: n("targetNrr") }
                      : kind === "chase_pace"
                        ? { kind, opponentRuns: n("opponentRuns"), opponentBalls: n("opponentBalls"), target: n("target"), maxBalls: n("maxBalls"), targetNrr: n("targetNrr") }
                        : { kind, quotaBalls: n("quotaBalls"), ourRuns: n("ourRuns"), targetNrr: n("targetNrr") };
                const res = await api.post<Record<string, unknown>>(`/tournaments/${tournamentId}/nrr-scenarios`, { teamId, scenario });
                setResult(res.data);
              } catch (err) {
                toast.error(errorMessage(err));
              } finally {
                setBusy(false);
              }
            }}
          >
            <Calculator /> Calculate
          </Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Result</CardTitle>
        </CardHeader>
        <CardContent>
          {result ? (
            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
              {Object.entries(result)
                .filter(([k]) => k !== "current")
                .map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-muted-foreground">{humanize(k.replace(/([A-Z])/g, "_$1").toLowerCase())}</dt>
                    <dd className="font-mono tabular">{typeof v === "number" ? (Number.isInteger(v) ? v : v.toFixed(3)) : v == null ? "not achievable" : typeof v === "object" ? JSON.stringify(v) : String(v)}</dd>
                  </div>
                ))}
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">Choose a scenario and calculate. Results use the team&apos;s current runs/balls for and against from the standings table.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function AwardsTab({ tournament: d, onChange }: { tournament: TournamentDetail; onChange: () => void }) {
  const { data, loading } = useApi<Record<string, { playerId: string; fullName: string } & Record<string, unknown>>>(`/tournaments/${d.id}/awards/suggestions`);
  const [busy, setBusy] = useState<string | null>(null);
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Awarded</CardTitle>
        </CardHeader>
        <CardContent>
          {d.awards.length ? (
            <ul className="space-y-1.5 text-sm">
              {d.awards.map((a) => (
                <li key={a.id} className="flex items-center justify-between">
                  <span>{a.title}</span>
                  <span className="text-muted-foreground">{a.playerName ?? a.teamName}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No awards given yet.</p>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Suggestions from the statistics</CardTitle>
        </CardHeader>
        <CardContent>
          {loading && !data ? (
            <ListSkeleton rows={2} />
          ) : data && Object.keys(data).length ? (
            <ul className="space-y-2 text-sm">
              {Object.entries(data)
                .filter(([, v]) => v)
                .map(([type, v]) => (
                  <li key={type} className="flex items-center justify-between gap-2">
                    <span>
                      <span className="text-muted-foreground">{humanize(type)}:</span> {v.fullName}
                    </span>
                    {d.viewer.canManage ? (
                      <Button
                        size="sm"
                        variant="outline"
                        loading={busy === type}
                        onClick={async () => {
                          setBusy(type);
                          try {
                            await api.post(`/tournaments/${d.id}/awards`, { awardType: type, title: humanize(type), playerId: v.playerId });
                            toast.success("Award recorded");
                            onChange();
                          } catch (err) {
                            toast.error(errorMessage(err));
                          } finally {
                            setBusy(null);
                          }
                        }}
                      >
                        Give award
                      </Button>
                    ) : null}
                  </li>
                ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Suggestions appear once matches are completed.</p>
          )}
          <p className="mt-3 text-xs text-muted-foreground">Suggestions are computed from verified match performances; the organiser decides.</p>
        </CardContent>
      </Card>
    </div>
  );
}

function RegisterTeamButton({ tournamentId, onDone }: { tournamentId: string; onDone: () => void }) {
  const { data: teams } = useApi<{ id: string; name: string }[]>("/teams", { query: { mine: true, pageSize: 50 } });
  const [teamId, setTeamId] = useState("");
  const [busy, setBusy] = useState(false);
  if (!teams?.length) return null;
  return (
    <div className="flex items-center gap-2">
      <NativeSelect value={teamId} onChange={(e) => setTeamId(e.target.value)} className="h-9 w-48">
        <option value="">Register a team…</option>
        {teams.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </NativeSelect>
      <Button
        size="sm"
        disabled={!teamId}
        loading={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await api.post(`/tournaments/${tournamentId}/register`, { teamId });
            toast.success("Registration submitted — the organiser will approve it");
            onDone();
          } catch (err) {
            toast.error(errorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        Register
      </Button>
    </div>
  );
}

function GenerateFixturesButton({ tournament: d, onDone }: { tournament: TournamentDetail; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [startAt, setStartAt] = useState(() => new Date(Date.now() + 86_400_000).toISOString().slice(0, 16));
  const [legs, setLegs] = useState<1 | 2>(1);
  const approved = d.teams.filter((x) => x.status === "approved").length;
  return (
    <div className="flex flex-col items-end gap-2">
      <Button variant={d.fixtures.length ? "outline" : "default"} onClick={() => setOpen((o) => !o)} disabled={approved < 2}>
        <Shuffle /> {d.fixtures.length ? "Regenerate fixtures" : "Generate fixtures"}
      </Button>
      {open ? (
        <Card className="w-72 p-3">
          <div className="grid gap-2">
            <Field label="First match">
              <Input type="datetime-local" value={startAt} onChange={(e) => setStartAt(e.target.value)} />
            </Field>
            {d.type === "round_robin" || d.type === "league_playoffs" ? (
              <Field label="Legs">
                <NativeSelect value={legs} onChange={(e) => setLegs(Number(e.target.value) as 1 | 2)}>
                  <option value={1}>Single round robin</option>
                  <option value={2}>Home & away</option>
                </NativeSelect>
              </Field>
            ) : null}
            <Badge variant="warning" className="w-fit">
              {approved} approved teams
            </Badge>
            <Button
              size="sm"
              loading={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await api.post(`/tournaments/${d.id}/fixtures/generate`, { startAt: new Date(startAt).toISOString(), legs, venueIds: d.venues.map((v) => v.id), replaceExisting: d.fixtures.length > 0 });
                  toast.success("Fixtures generated");
                  setOpen(false);
                  onDone();
                } catch (err) {
                  toast.error(errorMessage(err));
                } finally {
                  setBusy(false);
                }
              }}
            >
              Generate
            </Button>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
