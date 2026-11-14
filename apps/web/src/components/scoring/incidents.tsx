"use client";

import * as React from "react";
import { formatOvers, type InningsState, type MatchState, type ValidationIssue } from "@smart-cricket/cricket-engine";
import { FieldingEventKind, type ScoringEventPayload } from "@smart-cricket/types";
import { Ban, CloudRain, Flag, Hand, Megaphone, Repeat, RotateCcw, Shield, Siren, Sun, UserMinus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Switch } from "@/components/ui/misc";
import { humanize } from "@/lib/utils";
import type { ScoringController } from "./use-scoring";
import type { RawEvent } from "./event-log";
import { describeEvent } from "./event-log";

type Confirm = (w: ValidationIssue[]) => Promise<boolean>;
type ActionKey = "undo" | "retire" | "penalty" | "dead_ball" | "interruption" | "resume" | "innings_end" | "declaration" | "forfeit" | "substitute" | "fielding" | "abandon" | "match_end";

export function IncidentActions({ ctl, inn, events, confirmWarnings }: { ctl: ScoringController; inn: InningsState | null; events: RawEvent[]; confirmWarnings: Confirm }) {
  const state = ctl.state as MatchState;
  const [open, setOpen] = React.useState<ActionKey | null>(null);
  const disabled = !ctl.canRecord || ctl.busy;
  const lastEffective = React.useMemo(() => {
    const voided = new Set(state.voidedSequences);
    return [...events].reverse().find((e) => !voided.has(e.sequence) && e.eventType !== "void" && e.eventType !== "correct") ?? null;
  }, [events, state.voidedSequences]);

  const items: { key: ActionKey; label: string; icon: React.ComponentType<{ className?: string }>; show: boolean; tone?: "danger" }[] = [
    { key: "undo", label: "Undo last entry", icon: RotateCcw, show: Boolean(lastEffective) },
    { key: "retire", label: "Batter retires", icon: UserMinus, show: Boolean(inn && inn.status !== "completed" && (inn.strikerId || inn.nonStrikerId)) },
    { key: "penalty", label: "Penalty runs", icon: Siren, show: Boolean(inn && inn.status !== "completed") },
    { key: "dead_ball", label: "Dead ball", icon: Ban, show: Boolean(inn && inn.status === "in_progress") },
    { key: "interruption", label: "Stop play", icon: CloudRain, show: Boolean(inn && inn.status === "in_progress") },
    { key: "resume", label: "Resume play", icon: Sun, show: Boolean(inn && inn.status === "interrupted") },
    { key: "fielding", label: "Fielding event", icon: Hand, show: Boolean(inn) },
    { key: "substitute", label: "Substitute fielder", icon: Users, show: Boolean(inn && inn.status !== "completed") },
    { key: "declaration", label: "Declare", icon: Megaphone, show: Boolean(inn && inn.status !== "completed" && state.config.inningsPerSide === 2) },
    { key: "forfeit", label: "Forfeit innings", icon: Flag, show: Boolean(inn && inn.status !== "completed") },
    { key: "innings_end", label: "End innings", icon: Shield, show: Boolean(inn && inn.status !== "completed") },
    { key: "match_end", label: "End match", icon: Flag, show: state.status !== "scheduled" && state.status !== "toss" && !["completed", "abandoned", "no_result", "cancelled"].includes(state.status) },
    { key: "abandon", label: "Abandon match", icon: Repeat, show: !["completed", "abandoned", "no_result", "cancelled"].includes(state.status), tone: "danger" },
  ];

  const close = () => setOpen(null);
  const run = async (payload: ScoringEventPayload) => {
    const r = await ctl.append(payload, { confirmWarnings });
    if (r.ok) close();
  };

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">Incidents & controls</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
          {items
            .filter((i) => i.show)
            .map((i) => (
              <Button key={i.key} variant={i.tone === "danger" ? "destructive" : "outline"} size="sm" className="justify-start" disabled={disabled} onClick={() => setOpen(i.key)}>
                <i.icon className="size-3.5" /> {i.label}
              </Button>
            ))}
        </div>
        {!ctl.canRecord ? <p className="mt-2 text-xs text-muted-foreground">Controls are enabled for the active scorer only.</p> : null}
      </CardContent>

      {open === "undo" && lastEffective ? <UndoDialog ctl={ctl} event={lastEffective} onClose={close} onRun={run} /> : null}
      {open === "retire" && inn ? <RetireDialog ctl={ctl} inn={inn} onClose={close} onRun={run} /> : null}
      {open === "penalty" && inn ? <PenaltyDialog inn={inn} onClose={close} onRun={run} /> : null}
      {open === "dead_ball" && inn ? <NoteDialog title="Dead ball" description="Records a dead ball incident (no delivery is counted)." onClose={close} onRun={(note) => run({ type: "dead_ball", inningsNumber: inn.inningsNumber, note })} /> : null}
      {open === "interruption" && inn ? <InterruptionDialog inn={inn} onClose={close} onRun={run} /> : null}
      {open === "resume" && inn ? <ResumeDialog ctl={ctl} inn={inn} onClose={close} onRun={run} /> : null}
      {open === "fielding" && inn ? <FieldingDialog ctl={ctl} inn={inn} onClose={close} onRun={run} /> : null}
      {open === "substitute" && inn ? <SubstituteDialog ctl={ctl} inn={inn} onClose={close} onRun={run} /> : null}
      {open === "declaration" && inn ? <ConfirmDialog title="Declare the innings closed" description={`${ctl.teamName(inn.battingTeamId)} declare at ${inn.runs}/${inn.wickets}.`} onClose={close} onRun={() => run({ type: "declaration", inningsNumber: inn.inningsNumber })} /> : null}
      {open === "forfeit" && inn ? <ConfirmDialog title="Forfeit the innings" description={`${ctl.teamName(inn.battingTeamId)} forfeit innings ${inn.inningsNumber}. This closes the innings immediately.`} onClose={close} onRun={() => run({ type: "forfeit", inningsNumber: inn.inningsNumber, teamId: inn.battingTeamId })} /> : null}
      {open === "innings_end" && inn ? <InningsEndDialog inn={inn} onClose={close} onRun={run} /> : null}
      {open === "match_end" ? <NoteDialog title="End the match" description="Closes the match with the result derived from the scoring log (a draw or no result if an innings is incomplete)." onClose={close} onRun={(note) => run({ type: "match_end", note })} /> : null}
      {open === "abandon" ? <AbandonDialog onClose={close} onRun={run} /> : null}
    </Card>
  );
}

/* ───────────────────────────── dialogs ───────────────────────────── */

function Shell({ title, description, children, onClose, footer }: { title: string; description?: string; children?: React.ReactNode; onClose: () => void; footer: React.ReactNode }) {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        {children}
        <DialogFooter>{footer}</DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ConfirmDialog({ title, description, onClose, onRun }: { title: string; description: string; onClose: () => void; onRun: () => Promise<void> }) {
  const [busy, setBusy] = React.useState(false);
  return (
    <Shell
      title={title}
      description={description}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={busy}
            onClick={async () => {
              setBusy(true);
              await onRun();
              setBusy(false);
            }}
          >
            Confirm
          </Button>
        </>
      }
    />
  );
}

function NoteDialog({ title, description, onClose, onRun }: { title: string; description: string; onClose: () => void; onRun: (note: string | undefined) => Promise<void> }) {
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  return (
    <Shell
      title={title}
      description={description}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={busy}
            onClick={async () => {
              setBusy(true);
              await onRun(note.trim() || undefined);
              setBusy(false);
            }}
          >
            Record
          </Button>
        </>
      }
    >
      <Field label="Note (optional)">
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} className="min-h-16" maxLength={500} />
      </Field>
    </Shell>
  );
}

function UndoDialog({ ctl, event, onClose, onRun }: { ctl: ScoringController; event: RawEvent; onClose: () => void; onRun: (p: ScoringEventPayload) => Promise<void> }) {
  const [reason, setReason] = React.useState("Scorer correction");
  return (
    <Shell
      title={`Undo entry #${event.sequence}`}
      description="The entry is voided (not deleted) and the score is re-derived. The audit log keeps both the original and this reversal."
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Keep it
          </Button>
          <Button variant="destructive" loading={ctl.busy} disabled={!reason.trim()} onClick={() => onRun({ type: "void", targetSequence: event.sequence, reason: reason.trim() })}>
            Void entry
          </Button>
        </>
      }
    >
      <div className="rounded-lg border border-border/60 bg-muted/30 px-3 py-2 text-sm">{describeEvent(event, ctl)}</div>
      <Field label="Reason" required>
        <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
      </Field>
    </Shell>
  );
}

function RetireDialog({ ctl, inn, onClose, onRun }: { ctl: ScoringController; inn: InningsState; onClose: () => void; onRun: (p: ScoringEventPayload) => Promise<void> }) {
  const atCrease = [inn.strikerId, inn.nonStrikerId].filter((x): x is string => Boolean(x));
  const [batterId, setBatterId] = React.useState(atCrease[0] ?? "");
  const [kind, setKind] = React.useState<"hurt" | "out" | "not_out">("hurt");
  const [note, setNote] = React.useState("");
  return (
    <Shell
      title="Batter retires"
      description="Retired hurt / not out batters may resume later; retired out counts as a dismissal."
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={ctl.busy} disabled={!batterId} onClick={() => onRun({ type: "retired", inningsNumber: inn.inningsNumber, batterId, kind, note: note.trim() || undefined })}>
            Record
          </Button>
        </>
      }
    >
      <Field label="Batter">
        <NativeSelect value={batterId} onChange={(e) => setBatterId(e.target.value)}>
          {atCrease.map((id) => (
            <option key={id} value={id}>
              {ctl.playerName(id)}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Kind">
        <NativeSelect value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
          <option value="hurt">Retired hurt (may resume)</option>
          <option value="not_out">Retired not out (may resume)</option>
          <option value="out">Retired out (dismissal)</option>
        </NativeSelect>
      </Field>
      <Field label="Note">
        <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
      </Field>
    </Shell>
  );
}

function PenaltyDialog({ inn, onClose, onRun }: { inn: InningsState; onClose: () => void; onRun: (p: ScoringEventPayload) => Promise<void> }) {
  const [runs, setRuns] = React.useState(5);
  const [awardedTo, setAwardedTo] = React.useState<"batting" | "bowling">("batting");
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  return (
    <Shell
      title="Penalty runs"
      description="Five penalty runs are the standard award (Law 41). Runs awarded to the bowling side are credited to their own innings."
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={busy}
            disabled={!reason.trim()}
            onClick={async () => {
              setBusy(true);
              await onRun({ type: "penalty_runs", inningsNumber: inn.inningsNumber, runs, awardedTo, reason: reason.trim() });
              setBusy(false);
            }}
          >
            Award
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Runs">
          <Input type="number" min={1} max={50} value={runs} onChange={(e) => setRuns(Math.max(1, Math.min(50, Number(e.target.value) || 1)))} />
        </Field>
        <Field label="Awarded to">
          <NativeSelect value={awardedTo} onChange={(e) => setAwardedTo(e.target.value as typeof awardedTo)}>
            <option value="batting">Batting side</option>
            <option value="bowling">Bowling side</option>
          </NativeSelect>
        </Field>
      </div>
      <Field label="Reason" required>
        <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. ball tampering, fielder's helmet struck" maxLength={300} />
      </Field>
    </Shell>
  );
}

function InterruptionDialog({ inn, onClose, onRun }: { inn: InningsState; onClose: () => void; onRun: (p: ScoringEventPayload) => Promise<void> }) {
  const [reason, setReason] = React.useState<"rain" | "bad_light" | "wet_outfield" | "injury" | "crowd" | "other">("rain");
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  return (
    <Shell
      title="Stop play"
      description="Play is marked interrupted. Deliveries cannot be recorded until play resumes. Revised overs and any officially adopted target are entered on resumption or in the DLS tab."
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={busy}
            onClick={async () => {
              setBusy(true);
              await onRun({ type: "interruption", inningsNumber: inn.inningsNumber, reason, note: note.trim() || undefined });
              setBusy(false);
            }}
          >
            Stop play
          </Button>
        </>
      }
    >
      <Field label="Reason">
        <NativeSelect value={reason} onChange={(e) => setReason(e.target.value as typeof reason)}>
          {["rain", "bad_light", "wet_outfield", "injury", "crowd", "other"].map((r) => (
            <option key={r} value={r}>
              {humanize(r)}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Note">
        <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
      </Field>
    </Shell>
  );
}

function ResumeDialog({ ctl, inn, onClose, onRun }: { ctl: ScoringController; inn: InningsState; onClose: () => void; onRun: (p: ScoringEventPayload) => Promise<void> }) {
  const cfg = ctl.state!.config;
  const [revised, setRevised] = React.useState("");
  const [revisedSecond, setRevisedSecond] = React.useState("");
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const bowled = formatOvers(inn.legalBalls, cfg.ballsPerOver);
  return (
    <Shell
      title="Resume play"
      description={`${bowled} overs bowled so far${inn.oversLimitBalls !== null ? ` of ${formatOvers(inn.oversLimitBalls, cfg.ballsPerOver)}` : ""}. Enter the revised allocation announced by the umpires, if any.`}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={busy}
            onClick={async () => {
              setBusy(true);
              await onRun({
                type: "resume",
                inningsNumber: inn.inningsNumber,
                revisedOversBalls: revised ? Number(revised) * cfg.ballsPerOver : null,
                revisedSecondInningsBalls: revisedSecond ? Number(revisedSecond) * cfg.ballsPerOver : null,
                note: note.trim() || undefined,
              });
              setBusy(false);
            }}
          >
            Resume
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Revised overs — this innings" hint="Blank = unchanged">
          <Input type="number" min={1} value={revised} onChange={(e) => setRevised(e.target.value)} />
        </Field>
        {inn.inningsNumber === 1 ? (
          <Field label="Revised overs — 2nd innings" hint="If already announced">
            <Input type="number" min={1} value={revisedSecond} onChange={(e) => setRevisedSecond(e.target.value)} />
          </Field>
        ) : null}
      </div>
      <Field label="Note">
        <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
      </Field>
      {inn.target !== null ? <p className="text-xs text-muted-foreground">A revised target is never calculated automatically unless a validated DLS resource table is configured. Record the officially adopted target in the DLS tab.</p> : null}
    </Shell>
  );
}

const FIELDING_KINDS = FieldingEventKind.options.filter((k) => !["catch", "stumping", "direct_hit_run_out", "assisted_run_out"].includes(k));

function FieldingDialog({ ctl, inn, onClose, onRun }: { ctl: ScoringController; inn: InningsState; onClose: () => void; onRun: (p: ScoringEventPayload) => Promise<void> }) {
  const m = ctl.match!;
  const xi = m.players.filter((p) => p.teamId === inn.bowlingTeamId && p.isPlayingXi).map((p) => p.playerId);
  const ids = xi.length ? xi : (ctl.roster.find((r) => r.teamId === inn.bowlingTeamId)?.playerIds ?? []);
  const [fielderId, setFielderId] = React.useState(ids[0] ?? "");
  const [kind, setKind] = React.useState<(typeof FIELDING_KINDS)[number]>("dropped_catch");
  const [runs, setRuns] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const needsRuns = kind === "runs_saved" || kind === "boundary_save" || kind === "misfield";
  return (
    <Shell
      title="Fielding event"
      description="Catches, stumpings and run-outs are derived from wickets automatically — use this for everything else that should count towards fielding performance."
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={busy}
            disabled={!fielderId || (needsRuns && !runs)}
            onClick={async () => {
              setBusy(true);
              await onRun({ type: "fielding", inningsNumber: inn.inningsNumber, fielderId, kind, runs: runs ? Number(runs) : undefined, relatedSequence: inn.deliveries.length ? inn.deliveries[inn.deliveries.length - 1]!.sequence : undefined });
              setBusy(false);
            }}
          >
            Record
          </Button>
        </>
      }
    >
      <Field label="Fielder">
        <NativeSelect value={fielderId} onChange={(e) => setFielderId(e.target.value)}>
          {ids.map((id) => (
            <option key={id} value={id}>
              {ctl.playerName(id)}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Event">
          <NativeSelect value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
            {FIELDING_KINDS.map((k) => (
              <option key={k} value={k}>
                {humanize(k)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        {needsRuns ? (
          <Field label={kind === "misfield" ? "Runs conceded" : "Runs saved"}>
            <Input type="number" min={0} max={10} value={runs} onChange={(e) => setRuns(e.target.value)} />
          </Field>
        ) : null}
      </div>
    </Shell>
  );
}

function SubstituteDialog({ ctl, inn, onClose, onRun }: { ctl: ScoringController; inn: InningsState; onClose: () => void; onRun: (p: ScoringEventPayload) => Promise<void> }) {
  const m = ctl.match!;
  const [teamId, setTeamId] = React.useState(inn.bowlingTeamId);
  const squad = m.players.filter((p) => p.teamId === teamId);
  const bench = squad.filter((p) => !p.isPlayingXi);
  const xi = squad.filter((p) => p.isPlayingXi);
  const [playerInId, setPlayerInId] = React.useState(bench[0]?.playerId ?? "");
  const [playerOutId, setPlayerOutId] = React.useState<string>("");
  const [reason, setReason] = React.useState<"injury" | "illness" | "impact_player" | "other">("injury");
  const [canBatOrBowl, setCanBatOrBowl] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    setPlayerInId(bench[0]?.playerId ?? "");
    setPlayerOutId("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamId]);
  return (
    <Shell
      title="Substitute fielder"
      description="A substitute may field; they can bat or bowl only when the format allows it (impact player / concussion replacement)."
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={busy}
            disabled={!playerInId}
            onClick={async () => {
              setBusy(true);
              await onRun({ type: "substitute_fielder", inningsNumber: inn.inningsNumber, teamId, playerInId, playerOutId: playerOutId || null, reason, canBatOrBowl });
              setBusy(false);
            }}
          >
            Record
          </Button>
        </>
      }
    >
      <Field label="Team">
        <NativeSelect value={teamId} onChange={(e) => setTeamId(e.target.value)}>
          <option value={m.teamAId}>{m.teamAName}</option>
          <option value={m.teamBId}>{m.teamBName}</option>
        </NativeSelect>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Coming on" hint={bench.length ? undefined : "No bench players saved for this team"}>
          <NativeSelect value={playerInId} onChange={(e) => setPlayerInId(e.target.value)}>
            {bench.map((p) => (
              <option key={p.playerId} value={p.playerId}>
                {p.fullName}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Replacing (optional)">
          <NativeSelect value={playerOutId} onChange={(e) => setPlayerOutId(e.target.value)}>
            <option value="">—</option>
            {xi.map((p) => (
              <option key={p.playerId} value={p.playerId}>
                {p.fullName}
              </option>
            ))}
          </NativeSelect>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Reason">
          <NativeSelect value={reason} onChange={(e) => setReason(e.target.value as typeof reason)}>
            {["injury", "illness", "impact_player", "other"].map((r) => (
              <option key={r} value={r}>
                {humanize(r)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <label className="flex items-center gap-2 self-end pb-2 text-sm">
          <Switch checked={canBatOrBowl} onCheckedChange={setCanBatOrBowl} /> May bat or bowl
        </label>
      </div>
    </Shell>
  );
}

function InningsEndDialog({ inn, onClose, onRun }: { inn: InningsState; onClose: () => void; onRun: (p: ScoringEventPayload) => Promise<void> }) {
  const [reason, setReason] = React.useState<"time" | "manual" | "all_out" | "overs_completed" | "declared">("time");
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  return (
    <Shell
      title={`End innings ${inn.inningsNumber}`}
      description="All-out, overs-complete and target-reached closures happen automatically. Use this for time-limited closures or when the umpires end the innings for another reason."
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={busy}
            onClick={async () => {
              setBusy(true);
              await onRun({ type: "innings_end", inningsNumber: inn.inningsNumber, reason, note: note.trim() || undefined });
              setBusy(false);
            }}
          >
            End innings
          </Button>
        </>
      }
    >
      <Field label="Reason">
        <NativeSelect value={reason} onChange={(e) => setReason(e.target.value as typeof reason)}>
          <option value="time">Time / cut-off reached</option>
          <option value="manual">Umpires&apos; decision (other)</option>
          <option value="all_out">All out (manual)</option>
          <option value="overs_completed">Overs completed (manual)</option>
          <option value="declared">Declared</option>
        </NativeSelect>
      </Field>
      <Field label="Note">
        <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
      </Field>
    </Shell>
  );
}

function AbandonDialog({ onClose, onRun }: { onClose: () => void; onRun: (p: ScoringEventPayload) => Promise<void> }) {
  const [resultType, setResultType] = React.useState<"abandoned" | "no_result">("abandoned");
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  return (
    <Shell
      title="Abandon the match"
      description="Ends the match immediately. Statistics already recorded are kept but the match has no winner."
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            loading={busy}
            disabled={!reason.trim()}
            onClick={async () => {
              setBusy(true);
              await onRun({ type: "abandon", reason: reason.trim(), resultType });
              setBusy(false);
            }}
          >
            Abandon match
          </Button>
        </>
      }
    >
      <Field label="Outcome">
        <NativeSelect value={resultType} onChange={(e) => setResultType(e.target.value as typeof resultType)}>
          <option value="abandoned">Abandoned</option>
          <option value="no_result">No result</option>
        </NativeSelect>
      </Field>
      <Field label="Reason" required>
        <Textarea value={reason} onChange={(e) => setReason(e.target.value)} className="min-h-16" maxLength={500} placeholder="e.g. Persistent rain, ground unfit at 16:30" />
      </Field>
    </Shell>
  );
}
