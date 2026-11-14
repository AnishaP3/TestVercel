"use client";

import { computeNrr, projectedNrr, requiredChaseBalls, requiredRestriction, requiredVictoryMargin, type NrrTotals } from "@smart-cricket/cricket-engine";
import { Calculator, Download, Info } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Notice, PageHeader } from "@/components/shared/states";
import { useApi } from "@/lib/hooks";
import { ballsToOvers } from "@/lib/utils";

/* ───────────────────────────── helpers ───────────────────────────── */

/** Parse "19.3" (overs.balls) or "19" into legal balls. Returns null when malformed. */
function parseOvers(text: string, bpo: number): number | null {
  const t = text.trim();
  if (!t) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const [o, b = "0"] = t.split(".");
  const balls = Number(b);
  if (balls >= bpo) return null;
  return Number(o) * bpo + balls;
}

function parseInt0(text: string): number | null {
  if (text.trim() === "") return null;
  const n = Number(text);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

function fmtNrr(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return `${n > 0 ? "+" : ""}${n.toFixed(3)}`;
}

interface TournamentRow {
  id: string;
  name: string;
  oversPerInnings: number | null;
}
interface StandingRow {
  teamId: string;
  teamName: string;
  runsFor: number;
  ballsFaced: number;
  runsAgainst: number;
  ballsBowled: number;
  nrr: number | null;
  played: number;
}

/* ───────────────────────────── page ───────────────────────────── */

export default function NrrCalculatorPage() {
  const [bpo, setBpo] = useState(6);
  const [runsFor, setRunsFor] = useState("0");
  const [oversFaced, setOversFaced] = useState("0");
  const [runsAgainst, setRunsAgainst] = useState("0");
  const [oversBowled, setOversBowled] = useState("0");
  const [loadedFrom, setLoadedFrom] = useState<string | null>(null);

  const current = useMemo<{ totals: NrrTotals | null; errors: string[] }>(() => {
    const errors: string[] = [];
    const rf = parseInt0(runsFor);
    const bf = parseOvers(oversFaced, bpo);
    const ra = parseInt0(runsAgainst);
    const bb = parseOvers(oversBowled, bpo);
    if (rf === null) errors.push("Runs scored must be a whole number.");
    if (bf === null) errors.push(`Overs faced must look like 19.3 (ball part below ${bpo}).`);
    if (ra === null) errors.push("Runs conceded must be a whole number.");
    if (bb === null) errors.push(`Overs bowled must look like 19.3 (ball part below ${bpo}).`);
    if (errors.length) return { totals: null, errors };
    return { totals: { runsFor: rf!, ballsFaced: bf!, runsAgainst: ra!, ballsBowled: bb! }, errors };
  }, [runsFor, oversFaced, runsAgainst, oversBowled, bpo]);

  const currentNrr = current.totals ? computeNrr(current.totals, bpo) : null;

  function applyStanding(s: StandingRow, label: string) {
    setRunsFor(String(s.runsFor));
    setOversFaced(ballsToOvers(s.ballsFaced, bpo));
    setRunsAgainst(String(s.runsAgainst));
    setOversBowled(ballsToOvers(s.ballsBowled, bpo));
    setLoadedFrom(label);
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <PageHeader
        eyebrow="Smart tools"
        title="Net Run Rate calculator"
        description="Transparent NRR arithmetic in balls, never decimal overs. A side bowled out is credited with its full quota of overs, per ICC playing conditions. Scenario answers tell a captain exactly what is needed — nothing here is stored or treated as an official standing."
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2">
                  <Calculator className="size-4 text-primary" /> Current totals
                </span>
                <Badge variant="secondary" className="font-mono text-sm">
                  NRR {fmtNrr(currentNrr)}
                </Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Runs scored">
                  <Input inputMode="numeric" value={runsFor} onChange={(e) => setRunsFor(e.target.value)} />
                </Field>
                <Field label="Overs faced" hint="overs.balls, e.g. 38.4">
                  <Input inputMode="decimal" value={oversFaced} onChange={(e) => setOversFaced(e.target.value)} />
                </Field>
                <Field label="Runs conceded">
                  <Input inputMode="numeric" value={runsAgainst} onChange={(e) => setRunsAgainst(e.target.value)} />
                </Field>
                <Field label="Overs bowled" hint="overs.balls">
                  <Input inputMode="decimal" value={oversBowled} onChange={(e) => setOversBowled(e.target.value)} />
                </Field>
              </div>
              <Field label="Balls per over">
                <NativeSelect value={String(bpo)} onChange={(e) => setBpo(Number(e.target.value))}>
                  {[4, 5, 6, 8].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              {current.errors.length ? (
                <ul className="list-disc space-y-0.5 pl-5 text-xs text-destructive">
                  {current.errors.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              ) : current.totals ? (
                <p className="text-xs text-muted-foreground">
                  {current.totals.runsFor} runs in {current.totals.ballsFaced} balls ({ballsToOvers(current.totals.ballsFaced, bpo)} ov) · conceded {current.totals.runsAgainst} in {current.totals.ballsBowled} balls (
                  {ballsToOvers(current.totals.ballsBowled, bpo)} ov)
                </p>
              ) : null}
              {loadedFrom ? (
                <p className="text-xs text-muted-foreground">
                  Loaded from <span className="font-medium text-foreground">{loadedFrom}</span>. Edit freely — changes here never write back to the table.
                </p>
              ) : null}
            </CardContent>
          </Card>

          <LoadFromTournament onPick={applyStanding} />

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <Info className="size-4 text-muted-foreground" /> How it is calculated
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs text-muted-foreground">
              <p>
                NRR = (runs scored ÷ overs faced) − (runs conceded ÷ overs bowled), with overs expressed as balls ÷ balls-per-over so that 19.3 overs is 117 balls, not 19.3.
              </p>
              <p>When a side is bowled out, the full quota of overs (or the revised quota in a reduced match) is used instead of the balls actually faced. No-result and abandoned matches are excluded.</p>
              <p>
                Tournament tables on this platform apply the same rules automatically — see any tournament&apos;s{" "}
                <Link href="/tournaments" className="underline underline-offset-2">
                  standings
                </Link>
                .
              </p>
            </CardContent>
          </Card>
        </div>

        <Scenarios current={current.totals} bpo={bpo} />
      </div>
    </div>
  );
}

/* ───────────────────────────── load from tournament ───────────────────────────── */

function LoadFromTournament({ onPick }: { onPick: (s: StandingRow, label: string) => void }) {
  const [tournamentId, setTournamentId] = useState("");
  const tournaments = useApi<TournamentRow[]>("/tournaments", { query: { pageSize: 50 } });
  const standings = useApi<{ rows: StandingRow[] }>(tournamentId ? `/tournaments/${tournamentId}/standings` : null, { deps: [tournamentId] });
  const tName = tournaments.data?.find((t) => t.id === tournamentId)?.name ?? "";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <Download className="size-4 text-muted-foreground" /> Load a team&apos;s tournament totals
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3">
        <Field label="Tournament">
          <NativeSelect value={tournamentId} onChange={(e) => setTournamentId(e.target.value)}>
            <option value="">{tournaments.loading ? "Loading…" : tournaments.error ? "Could not load tournaments" : "Choose a tournament"}</option>
            {(tournaments.data ?? []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        {tournamentId ? (
          standings.loading ? (
            <p className="text-xs text-muted-foreground">Loading standings…</p>
          ) : standings.error ? (
            <p className="text-xs text-destructive">Standings could not be loaded.</p>
          ) : standings.data?.rows.length ? (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {standings.data.rows.map((s) => (
                <li key={s.teamId} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <div className="truncate font-medium">{s.teamName}</div>
                    <div className="text-xs text-muted-foreground">
                      P{s.played} · {s.runsFor}/{ballsToOvers(s.ballsFaced)} for · {s.runsAgainst}/{ballsToOvers(s.ballsBowled)} against · NRR {fmtNrr(s.nrr)}
                    </div>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => onPick(s, `${s.teamName} — ${tName}`)}>
                    Use
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground">No standings yet for this tournament.</p>
          )
        ) : null}
      </CardContent>
    </Card>
  );
}

/* ───────────────────────────── scenarios ───────────────────────────── */

function Scenarios({ current, bpo }: { current: NrrTotals | null; bpo: number }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">What-if scenarios</CardTitle>
      </CardHeader>
      <CardContent>
        {!current ? (
          <Notice tone="warning" title="Fix the current totals first">
            Scenario answers are computed on top of the current totals on the left.
          </Notice>
        ) : (
          <Tabs defaultValue="projected">
            <TabsList className="flex-wrap">
              <TabsTrigger value="projected">Projected result</TabsTrigger>
              <TabsTrigger value="restrict">Batting first</TabsTrigger>
              <TabsTrigger value="chase">Chasing</TabsTrigger>
              <TabsTrigger value="margin">Victory margin</TabsTrigger>
            </TabsList>
            <TabsContent value="projected">
              <Projected current={current} bpo={bpo} />
            </TabsContent>
            <TabsContent value="restrict">
              <Restrict current={current} bpo={bpo} />
            </TabsContent>
            <TabsContent value="chase">
              <Chase current={current} bpo={bpo} />
            </TabsContent>
            <TabsContent value="margin">
              <Margin current={current} bpo={bpo} />
            </TabsContent>
          </Tabs>
        )}
      </CardContent>
    </Card>
  );
}

function Result({ title, value, explanation, ok = true }: { title: string; value: string; explanation?: string; ok?: boolean }) {
  return (
    <div className={`mt-4 rounded-xl border px-4 py-3 ${ok ? "border-primary/40 bg-primary/5" : "border-destructive/40 bg-destructive/5"}`}>
      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{title}</div>
      <div className="font-mono text-2xl font-semibold">{value}</div>
      {explanation ? <p className="mt-1 text-xs text-muted-foreground">{explanation}</p> : null}
    </div>
  );
}

function Projected({ current, bpo }: { current: NrrTotals; bpo: number }) {
  const [f, setF] = useState({ runsFor: "", oversFaced: "", runsAgainst: "", oversBowled: "" });
  const rf = parseInt0(f.runsFor);
  const bf = parseOvers(f.oversFaced, bpo);
  const ra = parseInt0(f.runsAgainst);
  const bb = parseOvers(f.oversBowled, bpo);
  const ready = rf !== null && bf !== null && ra !== null && bb !== null;
  const value = ready ? projectedNrr({ current, scenario: { runsFor: rf, ballsFaced: bf, runsAgainst: ra, ballsBowled: bb }, ballsPerOver: bpo }) : null;
  return (
    <div className="pt-3">
      <p className="mb-3 text-xs text-muted-foreground">Add one hypothetical match result to the current totals. If a side is bowled out, enter its full quota of overs, not the balls it faced.</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="We score">
          <Input inputMode="numeric" value={f.runsFor} onChange={(e) => setF({ ...f, runsFor: e.target.value })} placeholder="e.g. 180" />
        </Field>
        <Field label="in overs">
          <Input inputMode="decimal" value={f.oversFaced} onChange={(e) => setF({ ...f, oversFaced: e.target.value })} placeholder="20" />
        </Field>
        <Field label="They score">
          <Input inputMode="numeric" value={f.runsAgainst} onChange={(e) => setF({ ...f, runsAgainst: e.target.value })} placeholder="e.g. 150" />
        </Field>
        <Field label="in overs">
          <Input inputMode="decimal" value={f.oversBowled} onChange={(e) => setF({ ...f, oversBowled: e.target.value })} placeholder="20" />
        </Field>
      </div>
      {ready ? <Result title="Projected NRR" value={fmtNrr(value)} explanation={`Current ${fmtNrr(computeNrr(current, bpo))} → ${fmtNrr(value)} after this result.`} /> : null}
    </div>
  );
}

function Restrict({ current, bpo }: { current: NrrTotals; bpo: number }) {
  const [f, setF] = useState({ runsFor: "", oversFaced: "", opponentOvers: "", targetNrr: "" });
  const rf = parseInt0(f.runsFor);
  const bf = parseOvers(f.oversFaced, bpo);
  const ob = parseOvers(f.opponentOvers, bpo);
  const t = f.targetNrr.trim() === "" ? null : Number(f.targetNrr);
  const ready = rf !== null && bf !== null && bf > 0 && ob !== null && ob > 0 && t !== null && Number.isFinite(t);
  const r = ready ? requiredRestriction(current, rf, bf, ob, t, bpo) : null;
  return (
    <div className="pt-3">
      <p className="mb-3 text-xs text-muted-foreground">We batted first. How few runs must the opponent be held to (using their full quota) for our NRR to reach the target?</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="We scored">
          <Input inputMode="numeric" value={f.runsFor} onChange={(e) => setF({ ...f, runsFor: e.target.value })} />
        </Field>
        <Field label="in overs" hint="full quota if all out">
          <Input inputMode="decimal" value={f.oversFaced} onChange={(e) => setF({ ...f, oversFaced: e.target.value })} />
        </Field>
        <Field label="Opponent's overs (quota)">
          <Input inputMode="decimal" value={f.opponentOvers} onChange={(e) => setF({ ...f, opponentOvers: e.target.value })} />
        </Field>
        <Field label="Target NRR">
          <Input inputMode="decimal" value={f.targetNrr} onChange={(e) => setF({ ...f, targetNrr: e.target.value })} placeholder="e.g. 0.250" />
        </Field>
      </div>
      {r ? <Result title="Restrict opponent to" value={r.achievable && r.maxOpponentRuns !== null ? `≤ ${r.maxOpponentRuns}` : "Not achievable"} explanation={r.explanation} ok={r.achievable} /> : null}
    </div>
  );
}

function Chase({ current, bpo }: { current: NrrTotals; bpo: number }) {
  const [f, setF] = useState({ opponentRuns: "", opponentOvers: "", target: "", maxOvers: "", targetNrr: "" });
  const or = parseInt0(f.opponentRuns);
  const ob = parseOvers(f.opponentOvers, bpo);
  const target = parseInt0(f.target);
  const mb = parseOvers(f.maxOvers, bpo);
  const t = f.targetNrr.trim() === "" ? null : Number(f.targetNrr);
  const ready = or !== null && ob !== null && ob > 0 && target !== null && target > 0 && mb !== null && mb > 0 && t !== null && Number.isFinite(t);
  const r = ready ? requiredChaseBalls(current, or, ob, target, mb, t, bpo) : null;
  return (
    <div className="pt-3">
      <p className="mb-3 text-xs text-muted-foreground">We are chasing. By which ball must the target be reached for our NRR to hit the target? (Finishing with a boundary only helps.)</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Opponent scored">
          <Input inputMode="numeric" value={f.opponentRuns} onChange={(e) => setF({ ...f, opponentRuns: e.target.value })} />
        </Field>
        <Field label="in overs" hint="full quota if all out">
          <Input inputMode="decimal" value={f.opponentOvers} onChange={(e) => setF({ ...f, opponentOvers: e.target.value })} />
        </Field>
        <Field label="Our target">
          <Input inputMode="numeric" value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })} />
        </Field>
        <Field label="Our overs available">
          <Input inputMode="decimal" value={f.maxOvers} onChange={(e) => setF({ ...f, maxOvers: e.target.value })} />
        </Field>
        <Field label="Target NRR">
          <Input inputMode="decimal" value={f.targetNrr} onChange={(e) => setF({ ...f, targetNrr: e.target.value })} placeholder="e.g. 0.250" />
        </Field>
      </div>
      {r ? <Result title="Finish the chase within" value={r.achievable && r.maxBalls !== null ? `${ballsToOvers(r.maxBalls, bpo)} ov` : "Not achievable"} explanation={r.explanation} ok={r.achievable} /> : null}
    </div>
  );
}

function Margin({ current, bpo }: { current: NrrTotals; bpo: number }) {
  const [f, setF] = useState({ quotaOvers: "", ourRuns: "", targetNrr: "" });
  const qb = parseOvers(f.quotaOvers, bpo);
  const ours = parseInt0(f.ourRuns);
  const t = f.targetNrr.trim() === "" ? null : Number(f.targetNrr);
  const ready = qb !== null && qb > 0 && ours !== null && t !== null && Number.isFinite(t);
  const r = ready ? requiredVictoryMargin(current, qb, ours, t, bpo) : null;
  return (
    <div className="pt-3">
      <p className="mb-3 text-xs text-muted-foreground">Both sides use their full quota. By how many runs must we win for our NRR to reach the target?</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Overs per side">
          <Input inputMode="decimal" value={f.quotaOvers} onChange={(e) => setF({ ...f, quotaOvers: e.target.value })} placeholder="20" />
        </Field>
        <Field label="We score">
          <Input inputMode="numeric" value={f.ourRuns} onChange={(e) => setF({ ...f, ourRuns: e.target.value })} />
        </Field>
        <Field label="Target NRR">
          <Input inputMode="decimal" value={f.targetNrr} onChange={(e) => setF({ ...f, targetNrr: e.target.value })} placeholder="e.g. 0.250" />
        </Field>
      </div>
      {r ? <Result title="Win by at least" value={r.minMargin !== null ? `${r.minMargin} run${r.minMargin === 1 ? "" : "s"}` : "Not achievable"} explanation={r.explanation} ok={r.minMargin !== null} /> : null}
    </div>
  );
}
