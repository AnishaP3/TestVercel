"use client";

import { CloudRain, Info } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { ballsToOvers } from "@/lib/utils";
import { ErrorState, ListSkeleton } from "../shared";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Input, NativeSelect, Textarea } from "../ui/input";
import { Field } from "../ui/label";

interface DlsStatus {
  available: boolean;
  validated: boolean;
  label: "UNAVAILABLE" | "PROVISIONAL" | "OFFICIAL" | string;
  provider: string | null;
  reason: string | null;
  inputs: { originalOversBalls: number; firstInningsScore: number | null; currentScore: number; wicketsLost: number; ballsBowled: number; revisedOversBalls: number; interruptions: { sequence: number; reason: string; atOvers: string; score: number; wickets: number; resumed: boolean; revisedOvers: string | null }[] };
  team1Resources: number | null;
  team2Resources: number | null;
  parScore: number | null;
  revisedTarget: number | null;
  runsRequired: number | null;
  ballsRemaining: number | null;
  minimumOversForResult: number;
  minimumOversSatisfied: boolean;
  adoptedTarget: { target: number; method: string; sequence: number } | null;
  history: { sequence: number; type: string; note?: string }[];
}

/**
 * DLS / interruption workflow. The panel never invents a target: when no validated resource table is configured
 * the API reports UNAVAILABLE and the authorised scorer records the officially adopted target manually.
 */
export function DlsPanel({ matchId, canManage, status }: { matchId: string; canManage: boolean; status: string }) {
  const { data, error, loading, refetch: reload } = useApi<DlsStatus>(`/matches/${matchId}/dls`, { deps: [status] });
  const [busy, setBusy] = useState(false);
  const [interruption, setInterruption] = useState({ reason: "rain", note: "" });
  const [resume, setResume] = useState({ revisedOvers: "", note: "" });
  const [manual, setManual] = useState({ target: "", revisedOvers: "", note: "" });

  if (loading && !data) return <ListSkeleton rows={2} />;
  if (error || !data) return <ErrorState error={error} onRetry={reload} />;

  const labelVariant = data.label === "OFFICIAL" ? "default" : data.label === "PROVISIONAL" ? "gold" : "muted";
  const liveLike = ["live", "innings_break", "interrupted", "toss"].includes(status);

  async function append(event: Record<string, unknown>, ok: string) {
    setBusy(true);
    try {
      await api.post(`/matches/${matchId}/events`, { event, clientEventId: `web-${crypto.randomUUID()}` });
      toast.success(ok);
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const inningsNumber = Number((data as unknown as { inningsNumber?: number }).inningsNumber ?? (data.inputs.firstInningsScore != null ? 2 : 1));

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between text-sm">
            <span className="flex items-center gap-2">
              <CloudRain className="size-4 text-primary" /> Duckworth–Lewis–Stern status
            </span>
            <Badge variant={labelVariant}>{data.label}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm">
          <div className="flex items-start gap-2 rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            <Info className="mt-0.5 size-3.5 shrink-0" />
            <span>
              {data.available
                ? data.validated
                  ? `Targets are computed from the validated resource table "${data.provider}".`
                  : `Targets are computed from the resource table "${data.provider}", which is not marked validated — figures are provisional until an official adopts them.`
                : data.reason}
            </span>
          </div>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5">
            <dt className="text-muted-foreground">Scheduled overs</dt>
            <dd className="font-mono">{ballsToOvers(data.inputs.originalOversBalls)}</dd>
            <dt className="text-muted-foreground">Revised overs</dt>
            <dd className="font-mono">{ballsToOvers(data.inputs.revisedOversBalls)}</dd>
            <dt className="text-muted-foreground">First innings score</dt>
            <dd className="font-mono">{data.inputs.firstInningsScore ?? "—"}</dd>
            <dt className="text-muted-foreground">Current score</dt>
            <dd className="font-mono">
              {data.inputs.currentScore}/{data.inputs.wicketsLost} ({ballsToOvers(data.inputs.ballsBowled)} ov)
            </dd>
            <dt className="text-muted-foreground">Team 1 / Team 2 resources</dt>
            <dd className="font-mono">
              {data.team1Resources ?? "—"} / {data.team2Resources ?? "—"}
            </dd>
            <dt className="text-muted-foreground">Par score</dt>
            <dd className="font-mono">{data.parScore ?? "—"}</dd>
            <dt className="text-muted-foreground">Revised target</dt>
            <dd className="font-mono">{data.revisedTarget ?? "—"}</dd>
            <dt className="text-muted-foreground">Adopted target</dt>
            <dd className="font-mono">{data.adoptedTarget ? `${data.adoptedTarget.target} (${data.adoptedTarget.method.replace(/_/g, " ")})` : "none"}</dd>
            <dt className="text-muted-foreground">Minimum overs for a result</dt>
            <dd>
              {data.minimumOversForResult} — {data.minimumOversSatisfied ? "satisfied" : "not yet"}
            </dd>
          </dl>
          {data.inputs.interruptions.length ? (
            <div>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Interruptions</div>
              <ul className="space-y-1 text-xs">
                {data.inputs.interruptions.map((i) => (
                  <li key={i.sequence} className="rounded-md bg-muted/40 px-2 py-1">
                    #{i.sequence} · {i.reason.replace(/_/g, " ")} after {i.atOvers} ov at {i.score}/{i.wickets} · {i.resumed ? `resumed${i.revisedOvers ? `, revised to ${i.revisedOvers} ov` : ""}` : "play stopped"}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {canManage && liveLike ? (
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Record an interruption</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3">
              <Field label="Reason">
                <NativeSelect value={interruption.reason} onChange={(e) => setInterruption({ ...interruption, reason: e.target.value })}>
                  {["rain", "bad_light", "wet_outfield", "injury", "crowd", "other"].map((r) => (
                    <option key={r} value={r}>
                      {r.replace(/_/g, " ")}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Note">
                <Input value={interruption.note} onChange={(e) => setInterruption({ ...interruption, note: e.target.value })} placeholder="Optional" />
              </Field>
              <Button variant="outline" loading={busy} onClick={() => append({ type: "interruption", inningsNumber, reason: interruption.reason, note: interruption.note || undefined }, "Interruption recorded")}>
                Stop play
              </Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Resume with revised overs</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3">
              <Field label="Revised overs for this innings" hint="Leave blank to resume without a change.">
                <Input type="number" min={1} value={resume.revisedOvers} onChange={(e) => setResume({ ...resume, revisedOvers: e.target.value })} />
              </Field>
              <Button variant="outline" loading={busy} onClick={() => append({ type: "resume", inningsNumber, revisedOversBalls: resume.revisedOvers ? Number(resume.revisedOvers) * 6 : null, note: resume.note || undefined }, "Play resumed")}>
                Resume play
              </Button>
            </CardContent>
          </Card>
          <Card className="border-gold/30">
            <CardHeader>
              <CardTitle className="text-sm">Enter the officially adopted target</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3">
              <p className="text-xs text-muted-foreground">Use the target published by the match officials. It is recorded as a <b>manual official</b> target in the audit log, with your name and the time.</p>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Target">
                  <Input type="number" min={1} value={manual.target} onChange={(e) => setManual({ ...manual, target: e.target.value })} />
                </Field>
                <Field label="Revised overs">
                  <Input type="number" min={1} value={manual.revisedOvers} onChange={(e) => setManual({ ...manual, revisedOvers: e.target.value })} />
                </Field>
              </div>
              <Field label="Source / note">
                <Textarea value={manual.note} onChange={(e) => setManual({ ...manual, note: e.target.value })} placeholder="e.g. Target per umpires' DLS sheet, 14:35" className="min-h-16" />
              </Field>
              <Button
                variant="gold"
                loading={busy}
                disabled={!manual.target}
                onClick={() => append({ type: "target_set", inningsNumber: Math.max(2, inningsNumber), target: Number(manual.target), method: data.available && data.validated ? "dls_validated" : "manual_official", revisedOversBalls: manual.revisedOvers ? Number(manual.revisedOvers) * 6 : null, note: manual.note || undefined }, "Target recorded")}
              >
                Record target
              </Button>
            </CardContent>
          </Card>
        </div>
      ) : (
        <Card className="border-dashed">
          <CardContent className="p-5 text-sm text-muted-foreground">{liveLike ? "Only the match scorer or a manager can record interruptions and targets." : "Interruption controls are available while the match is in progress."}</CardContent>
        </Card>
      )}
    </div>
  );
}
