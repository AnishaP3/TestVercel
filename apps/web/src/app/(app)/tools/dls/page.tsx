"use client";

import { standardEditionTarget } from "@smart-cricket/cricket-engine";
import { CloudRain, FlaskConical, Info, ShieldCheck, ShieldOff } from "lucide-react";
import Link from "next/link";
import { Suspense, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { DlsPanel } from "@/components/matches/dls-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { ErrorState, ListSkeleton, Notice, PageHeader } from "@/components/shared/states";
import { api, errorMessage } from "@/lib/api";
import { useApi } from "@/lib/hooks";

interface Readiness {
  integrations: { dlsResourceTable: { name: string; edition: string; validated: boolean } | null };
}
interface MatchListRow {
  id: string;
  title: string | null;
  status: string;
  format: string;
  oversPerInnings: number | null;
  teamAName: string;
  teamBName: string;
}
interface MatchDetail {
  id: string;
  status: string;
  oversPerInnings: number | null;
  ballsPerOver?: number;
  teamAName: string;
  teamBName: string;
  viewer: { canScore: boolean; canManage: boolean };
}
interface ScenarioResult {
  hypothetical: true;
  label: "OFFICIAL" | "PROVISIONAL" | "UNAVAILABLE";
  revisedTarget: number | null;
  parScoreNow: number | null;
  reason: string;
}

const LIVE_STATUSES = new Set(["toss", "live", "innings_break", "interrupted"]);

export default function DlsWorkflowPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={4} />}>
      <DlsWorkflowInner />
    </Suspense>
  );
}

function DlsWorkflowInner() {
  const router = useRouter();
  const params = useSearchParams();
  const matchId = params.get("match") ?? "";
  const ready = useApi<Readiness>("/ready");
  const engine = ready.data?.integrations.dlsResourceTable ?? null;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <PageHeader
        eyebrow="Smart tools"
        title="DLS workflow"
        description="Duckworth–Lewis–Stern handling for interrupted matches: record stoppages, resume with revised overs, and record the officially adopted target. Every figure is labelled OFFICIAL, PROVISIONAL or UNAVAILABLE — the platform never invents a DLS result."
      />

      <EngineStatus engine={engine} loading={ready.loading} error={ready.error ? errorMessage(ready.error, "The API is not reachable") : null} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="flex flex-col gap-4">
          <MatchPicker matchId={matchId} onChange={(id) => router.replace(id ? `/tools/dls?match=${id}` : "/tools/dls")} />
          {matchId ? <MatchDls matchId={matchId} /> : null}
        </div>
        <div className="flex flex-col gap-4">
          <WorkflowSteps />
          <StandardEditionWorksheet engineValidated={Boolean(engine?.validated)} />
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────────── engine status ───────────────────────────── */

function EngineStatus({ engine, loading, error }: { engine: { name: string; edition: string; validated: boolean } | null; loading: boolean; error: string | null }) {
  if (loading) return <ListSkeleton rows={1} />;
  if (error) return <ErrorState title="Engine status unknown" message={error} />;
  if (!engine) {
    return (
      <Notice tone="warning" title="No validated DLS resource table is configured — computed targets are UNAVAILABLE">
        Official DLS resource percentages are published and licensed by the ICC and are not bundled with this software. Until an operator installs a validated table (API setting{" "}
        <code className="rounded bg-muted px-1 py-0.5 text-[11px]">DLS_RESOURCE_TABLE_PATH</code>), the interruption workflow still runs in full and the authorised scorer records the target adopted by the match officials
        manually. Such targets are shown as <strong>manually adopted</strong>, never as computed DLS results.
      </Notice>
    );
  }
  return (
    <Notice tone={engine.validated ? "success" : "info"} title={engine.validated ? `Validated resource table in use: ${engine.name} (${engine.edition}) — figures are labelled OFFICIAL` : `Resource table loaded: ${engine.name} (${engine.edition}) — not marked validated, so figures are labelled PROVISIONAL`}>
      {engine.validated
        ? "Computed par scores and revised targets come from a table the operator has validated against an authorised source. The adopted target is still recorded by the scorer so the match record shows who applied it."
        : "Treat every computed figure as provisional until the match officials adopt a target. Operators mark a table validated only after checking it against the authorised source."}
    </Notice>
  );
}

/* ───────────────────────────── match picker ───────────────────────────── */

function MatchPicker({ matchId, onChange }: { matchId: string; onChange: (id: string) => void }) {
  const live = useApi<MatchListRow[]>("/matches", { query: { live: true, pageSize: 50 } });
  const [manual, setManual] = useState("");
  const options = live.data ?? [];
  const inList = options.some((m) => m.id === matchId);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <CloudRain className="size-4 text-primary" /> Match
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3">
        <Field label="In-progress matches" hint={live.loading ? "Loading…" : `${options.length} live / interrupted`}>
          <NativeSelect value={inList ? matchId : ""} onChange={(e) => onChange(e.target.value)}>
            <option value="">{live.error ? "Could not load matches" : options.length ? "Choose a match" : "No matches in progress right now"}</option>
            {options.map((m) => (
              <option key={m.id} value={m.id}>
                {m.teamAName} v {m.teamBName} · {m.format.toUpperCase()} · {m.status.replace(/_/g, " ")}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (manual.trim()) onChange(manual.trim());
          }}
        >
          <Field label="Or paste a match ID" className="flex-1">
            <Input value={manual} onChange={(e) => setManual(e.target.value)} placeholder="Match UUID (completed matches work too)" />
          </Field>
          <Button type="submit" variant="outline" disabled={!manual.trim()}>
            Open
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

/* ───────────────────────────── per-match DLS ───────────────────────────── */

function MatchDls({ matchId }: { matchId: string }) {
  const match = useApi<MatchDetail>(`/matches/${matchId}`, { deps: [matchId] });
  if (match.loading && !match.data) return <ListSkeleton rows={3} />;
  if (match.error || !match.data) return <ErrorState title="Match not available" message={errorMessage(match.error, "Could not load this match — check the ID and that the API is running")} retry={match.refetch} />;
  const m = match.data;
  const liveLike = LIVE_STATUSES.has(m.status);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <div>
          <span className="font-semibold">
            {m.teamAName} v {m.teamBName}
          </span>{" "}
          <span className="text-muted-foreground">
            · {m.oversPerInnings ? `${m.oversPerInnings} overs` : "unlimited overs"} · {m.status.replace(/_/g, " ")}
          </span>
        </div>
        <div className="flex gap-2">
          <Button asChild size="sm" variant="ghost">
            <Link href={`/matches/${m.id}`}>Match page</Link>
          </Button>
          {m.viewer.canScore ? (
            <Button asChild size="sm" variant="outline">
              <Link href={`/matches/${m.id}/score`}>Scoring console</Link>
            </Button>
          ) : null}
        </div>
      </div>
      {!m.viewer.canScore && liveLike ? (
        <p className="text-xs text-muted-foreground">You can view this match&apos;s DLS status. Only the match scorer, team managers, the tournament organiser or an administrator can record interruptions or targets.</p>
      ) : null}
      <DlsPanel matchId={m.id} canManage={m.viewer.canScore} status={m.status} />
      <ScenarioExplorer match={m} />
    </div>
  );
}

function ScenarioExplorer({ match }: { match: MatchDetail }) {
  const bpo = match.ballsPerOver || 6;
  const [revisedOvers, setRevisedOvers] = useState("");
  const [atOvers, setAtOvers] = useState("");
  const [wickets, setWickets] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ScenarioResult | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const revisedBalls = parseOvers(revisedOvers, bpo);
  const atBalls = atOvers.trim() ? parseOvers(atOvers, bpo) : undefined;
  const w = wickets.trim() ? Number(wickets) : undefined;
  const valid = revisedBalls !== null && revisedBalls > 0 && atBalls !== null && (w === undefined || (Number.isInteger(w) && w >= 0 && w <= 10));

  async function run() {
    if (!valid || revisedBalls === null) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await api.post<ScenarioResult>(`/matches/${match.id}/dls/scenario`, {
        revisedOversBalls: revisedBalls,
        ...(atBalls !== undefined && atBalls !== null ? { atBalls } : {}),
        ...(w !== undefined ? { wicketsLost: w } : {}),
      });
      setResult(res.data);
    } catch (e) {
      setErr(errorMessage(e, "Scenario could not be computed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <FlaskConical className="size-4 text-muted-foreground" /> Hypothetical scenario
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3">
        <p className="text-xs text-muted-foreground">&ldquo;What if the chase were cut to N overs now?&rdquo; Nothing is written to the match; the answer is always labelled hypothetical and carries the engine&apos;s OFFICIAL / PROVISIONAL / UNAVAILABLE status.</p>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Chase reduced to" hint="overs">
            <Input inputMode="decimal" value={revisedOvers} onChange={(e) => setRevisedOvers(e.target.value)} placeholder={match.oversPerInnings ? String(Math.max(1, match.oversPerInnings - 5)) : "e.g. 15"} />
          </Field>
          <Field label="Stopped at" hint="overs, blank = now">
            <Input inputMode="decimal" value={atOvers} onChange={(e) => setAtOvers(e.target.value)} placeholder="current" />
          </Field>
          <Field label="Wickets down" hint="blank = current">
            <Input inputMode="numeric" value={wickets} onChange={(e) => setWickets(e.target.value)} placeholder="current" />
          </Field>
        </div>
        <div>
          <Button size="sm" variant="outline" loading={busy} disabled={!valid} onClick={run}>
            Compute scenario
          </Button>
        </div>
        {err ? <p className="text-xs text-destructive">{err}</p> : null}
        {result ? (
          <div className="rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm">
            <div className="mb-1 flex items-center gap-2">
              <Badge variant={result.label === "OFFICIAL" ? "default" : result.label === "PROVISIONAL" ? "gold" : "muted"}>{result.label}</Badge>
              <Badge variant="secondary">HYPOTHETICAL</Badge>
            </div>
            {result.revisedTarget !== null ? (
              <div className="font-mono text-lg">
                Target {result.revisedTarget} · par now {result.parScoreNow ?? "—"}
              </div>
            ) : null}
            <p className="mt-1 text-xs text-muted-foreground">{result.reason}</p>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

/* ───────────────────────────── workflow + worksheet ───────────────────────────── */

function WorkflowSteps() {
  const steps = [
    ["Stop play", "The scorer records the interruption (rain, bad light, wet outfield…) from the console or the match DLS tab. Deliveries are blocked while play is stopped."],
    ["Resume with revised overs", "When the umpires announce the revised allocation, the scorer resumes play and enters the new overs for this innings (and the second innings if already announced)."],
    ["Officials adopt a target", "If a validated table is configured, the computed revised target is shown as OFFICIAL; otherwise anything shown is PROVISIONAL or UNAVAILABLE and the match officials decide the target from the authorised source."],
    ["Record the adopted target", "The authorised scorer records the target in force (method: DLS official / manual). Scoreboards, commentary and the result then use it — clearly attributed to the person who recorded it."],
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <Info className="size-4 text-muted-foreground" /> The workflow
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ol className="space-y-3 text-sm">
          {steps.map(([title, text], i) => (
            <li key={title} className="flex gap-3">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 font-mono text-xs font-semibold text-primary">{i + 1}</span>
              <div>
                <div className="font-medium">{title}</div>
                <p className="text-xs text-muted-foreground">{text}</p>
              </div>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

function StandardEditionWorksheet({ engineValidated }: { engineValidated: boolean }) {
  const [s1, setS1] = useState("");
  const [r1, setR1] = useState("");
  const [r2, setR2] = useState("");
  const [g50, setG50] = useState("245");
  const target = useMemo(() => {
    const S = Number(s1);
    const R1 = Number(r1);
    const R2 = Number(r2);
    const G = Number(g50);
    if (![S, R1, R2, G].every((n) => Number.isFinite(n)) || s1.trim() === "" || r1.trim() === "" || r2.trim() === "") return null;
    if (S < 0 || R1 <= 0 || R1 > 100 || R2 < 0 || R2 > 100 || G < 100) return null;
    return standardEditionTarget(Math.floor(S), R1, R2, G);
  }, [s1, r1, r2, g50]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between text-sm">
          <span className="flex items-center gap-2">
            {engineValidated ? <ShieldCheck className="size-4 text-primary" /> : <ShieldOff className="size-4 text-muted-foreground" />} Standard Edition worksheet
          </span>
          <Badge variant="gold">PROVISIONAL</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3">
        <p className="text-xs text-muted-foreground">
          For officials working from a printed, authorised resource table. Enter the resource percentages you read from that table; the worksheet applies the published Standard Edition arithmetic (T = S × R2 ⁄ R1 + 1 when R2 &lt; R1; T = S + G50 × (R2 − R1) ⁄ 100 + 1 when R2 &gt; R1).
          It does not supply resource values and its output is not an official decision.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Team 1 score (S)">
            <Input inputMode="numeric" value={s1} onChange={(e) => setS1(e.target.value)} />
          </Field>
          <Field label="G50" hint="competition average">
            <Input inputMode="numeric" value={g50} onChange={(e) => setG50(e.target.value)} />
          </Field>
          <Field label="Team 1 resources R1 %">
            <Input inputMode="decimal" value={r1} onChange={(e) => setR1(e.target.value)} placeholder="from table" />
          </Field>
          <Field label="Team 2 resources R2 %">
            <Input inputMode="decimal" value={r2} onChange={(e) => setR2(e.target.value)} placeholder="from table" />
          </Field>
        </div>
        {target !== null ? (
          <div className="rounded-xl border border-border bg-muted/30 px-4 py-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Provisional target (par {target - 1})</div>
            <div className="font-mono text-2xl font-semibold">{target}</div>
            <p className="mt-1 text-xs text-muted-foreground">Record the target the officials actually adopt via the match&apos;s DLS tab; this worksheet stores nothing.</p>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

/* ───────────────────────────── helpers ───────────────────────────── */

function parseOvers(text: string, bpo: number): number | null {
  const t = text.trim();
  if (!t || !/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const [o, b = "0"] = t.split(".");
  if (Number(b) >= bpo) return null;
  return Number(o) * bpo + Number(b);
}
