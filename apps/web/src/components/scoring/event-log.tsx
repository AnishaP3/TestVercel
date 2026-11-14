"use client";

import * as React from "react";
import type { MatchState, ValidationIssue } from "@smart-cricket/cricket-engine";
import { DISMISSAL_LABELS, type DeliveryPayload, type ExtraType, type ScoringEventPayload } from "@smart-cricket/types";
import { Pencil, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Switch } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ListSkeleton } from "@/components/shared/states";
import { cn, humanize, relativeTime } from "@/lib/utils";
import type { ScoringController } from "./use-scoring";

export interface RawEvent {
  sequence: number;
  eventType: ScoringEventPayload["type"];
  inningsNumber: number | null;
  payload: ScoringEventPayload;
  clientEventId: string | null;
  recordedAt: string;
  recordedBy: string | null;
  recordedByName: string | null;
}

export function describeEvent(e: RawEvent, ctl: ScoringController): string {
  const p = e.payload;
  switch (p.type) {
    case "toss":
      return `Toss: ${ctl.teamName(p.wonByTeamId)} won and chose to ${p.decision}`;
    case "innings_start":
      return `Innings ${p.inningsNumber} started — ${ctl.teamName(p.battingTeamId)} batting${p.isSuperOver ? " (super over)" : ""}${p.isFollowOn ? " (follow-on)" : ""}`;
    case "batter_in":
      return `${ctl.playerName(p.batterId)} comes in${p.end ? ` at the ${p.end.replace("_", "-")} end` : ""}`;
    case "bowler_change":
      return `${ctl.playerName(p.bowlerId)} to bowl${p.midOver ? " (mid-over replacement)" : ""}`;
    case "delivery": {
      const parts: string[] = [];
      if (p.extraType !== "none") parts.push(humanize(p.extraType));
      if (p.batRuns) parts.push(`${p.batRuns} off the bat`);
      if (p.extraRuns) parts.push(`${p.extraRuns} extra`);
      if (p.isFour) parts.push("FOUR");
      if (p.isSix) parts.push("SIX");
      if (!parts.length) parts.push("dot ball");
      const w = p.wicket ? ` · WICKET ${DISMISSAL_LABELS[p.wicket.type]} — ${ctl.playerName(p.wicket.batterOutId)}${p.wicket.fielderIds.length ? ` (${p.wicket.fielderIds.map((f) => ctl.playerName(f)).join(", ")})` : ""}` : "";
      return `${ctl.playerName(p.bowlerId)} to ${ctl.playerName(p.strikerId)}: ${parts.join(", ")}${w}`;
    }
    case "retired":
      return `${ctl.playerName(p.batterId)} retired ${p.kind.replace("_", " ")}${p.note ? ` — ${p.note}` : ""}`;
    case "penalty_runs":
      return `${p.runs} penalty runs to the ${p.awardedTo} side — ${p.reason}`;
    case "dead_ball":
      return `Dead ball${p.note ? ` — ${p.note}` : ""}`;
    case "interruption":
      return `Play stopped: ${humanize(p.reason)}${p.note ? ` — ${p.note}` : ""}`;
    case "resume":
      return `Play resumed${p.revisedOversBalls ? ` · revised to ${Math.floor(p.revisedOversBalls / (ctl.state?.config.ballsPerOver ?? 6))} overs` : ""}${p.note ? ` — ${p.note}` : ""}`;
    case "target_set":
      return `Target set to ${p.target} (${humanize(p.method)})${p.note ? ` — ${p.note}` : ""}`;
    case "declaration":
      return `Innings ${p.inningsNumber} declared`;
    case "forfeit":
      return `${ctl.teamName(p.teamId)} forfeited innings ${p.inningsNumber}`;
    case "follow_on":
      return "Follow-on enforced";
    case "innings_end":
      return `Innings ${p.inningsNumber} ended (${humanize(p.reason)})${p.note ? ` — ${p.note}` : ""}`;
    case "substitute_fielder":
      return `Substitute ${ctl.playerName(p.playerInId)} on for ${ctl.teamName(p.teamId)}${p.playerOutId ? ` (replacing ${ctl.playerName(p.playerOutId)})` : ""} — ${humanize(p.reason)}`;
    case "fielding":
      return `${ctl.playerName(p.fielderId)}: ${humanize(p.kind)}${p.runs ? ` (${p.runs})` : ""}`;
    case "abandon":
      return `Match ${p.resultType.replace("_", " ")} — ${p.reason}`;
    case "match_end":
      return `Match ended${p.note ? ` — ${p.note}` : ""}`;
    case "void":
      return `Voided entry #${p.targetSequence} — ${p.reason}`;
    case "correct":
      return `Corrected entry #${p.targetSequence} — ${p.reason}`;
    default:
      return humanize((p as { type: string }).type);
  }
}

export function EventLog({ ctl, events, loading, confirmWarnings }: { ctl: ScoringController; events: RawEvent[]; loading: boolean; confirmWarnings: (w: ValidationIssue[]) => Promise<boolean> }) {
  const state = ctl.state as MatchState;
  const voided = new Set(state.voidedSequences);
  const corrected = new Set(state.correctedSequences);
  const [voidTarget, setVoidTarget] = React.useState<RawEvent | null>(null);
  const [correctTarget, setCorrectTarget] = React.useState<RawEvent | null>(null);
  const canEdit = ctl.session.mode === "scorer";

  if (loading && !events.length) return <ListSkeleton rows={4} />;
  if (!events.length) return <EmptyState title="No events yet" description="Every toss, ball and incident will appear here in order, with who recorded it." />;

  return (
    <>
      <ol className="flex flex-col divide-y divide-border/60 rounded-2xl border border-border/70 bg-card/60 text-sm">
        {[...events].reverse().map((e) => {
          const isVoid = voided.has(e.sequence);
          return (
            <li key={e.sequence} className={cn("flex items-start gap-3 px-3 py-2", isVoid && "opacity-50")}>
              <span className="w-10 shrink-0 pt-0.5 font-mono text-xs text-muted-foreground">#{e.sequence}</span>
              <div className="min-w-0 flex-1">
                <div className={cn(isVoid && "line-through")}>{describeEvent(e, ctl)}</div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                  <Badge variant="muted" className="capitalize">
                    {e.eventType.replace(/_/g, " ")}
                  </Badge>
                  {e.inningsNumber ? <span>inn {e.inningsNumber}</span> : null}
                  <span>{e.recordedByName ?? "—"}</span>
                  <span title={e.recordedAt}>{relativeTime(e.recordedAt)}</span>
                  {isVoid ? <span className="text-amber-300">voided</span> : null}
                  {corrected.has(e.sequence) ? <span className="text-amber-300">corrected</span> : null}
                </div>
              </div>
              {canEdit && !isVoid && e.eventType !== "void" && e.eventType !== "correct" ? (
                <div className="flex shrink-0 gap-1">
                  {e.eventType === "delivery" ? (
                    <Button variant="ghost" size="icon-sm" title="Correct this delivery" onClick={() => setCorrectTarget(e)}>
                      <Pencil />
                    </Button>
                  ) : null}
                  <Button variant="ghost" size="icon-sm" title="Void this entry" onClick={() => setVoidTarget(e)}>
                    <Undo2 />
                  </Button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>

      {voidTarget ? (
        <VoidDialog
          event={voidTarget}
          ctl={ctl}
          onClose={() => setVoidTarget(null)}
          onRun={async (reason) => {
            const r = await ctl.append({ type: "void", targetSequence: voidTarget.sequence, reason }, { confirmWarnings });
            if (r.ok) setVoidTarget(null);
          }}
        />
      ) : null}
      {correctTarget && correctTarget.payload.type === "delivery" ? (
        <CorrectDialog
          event={correctTarget}
          original={correctTarget.payload}
          ctl={ctl}
          onClose={() => setCorrectTarget(null)}
          onRun={async (replacement, reason) => {
            const r = await ctl.append({ type: "correct", targetSequence: correctTarget.sequence, replacement, reason }, { confirmWarnings });
            if (r.ok) setCorrectTarget(null);
          }}
        />
      ) : null}
    </>
  );
}

function VoidDialog({ event, ctl, onClose, onRun }: { event: RawEvent; ctl: ScoringController; onClose: () => void; onRun: (reason: string) => Promise<void> }) {
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Void entry #{event.sequence}</DialogTitle>
          <DialogDescription>The entry stays in the audit log but no longer counts. Later entries are re-derived — check the score afterwards.</DialogDescription>
        </DialogHeader>
        <div className="rounded-lg border border-border/60 bg-muted/30 px-3 py-2 text-sm">{describeEvent(event, ctl)}</div>
        <Field label="Reason" required>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="e.g. Entered against the wrong batter" />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            loading={busy}
            disabled={!reason.trim()}
            onClick={async () => {
              setBusy(true);
              await onRun(reason.trim());
              setBusy(false);
            }}
          >
            Void
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CorrectDialog({ event, original, ctl, onClose, onRun }: { event: RawEvent; original: DeliveryPayload; ctl: ScoringController; onClose: () => void; onRun: (replacement: DeliveryPayload, reason: string) => Promise<void> }) {
  const [batRuns, setBatRuns] = React.useState(original.batRuns);
  const [extraType, setExtraType] = React.useState<ExtraType>(original.extraType);
  const [extraRuns, setExtraRuns] = React.useState(original.extraRuns);
  const [isFour, setIsFour] = React.useState(original.isFour);
  const [isSix, setIsSix] = React.useState(original.isSix);
  const [keepWicket, setKeepWicket] = React.useState(Boolean(original.wicket));
  const [swapBatters, setSwapBatters] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const replacement: DeliveryPayload = {
    ...original,
    strikerId: swapBatters ? original.nonStrikerId : original.strikerId,
    nonStrikerId: swapBatters ? original.strikerId : original.nonStrikerId,
    batRuns,
    extraType,
    extraRuns,
    isFour,
    isSix,
    wicket: keepWicket ? original.wicket : null,
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Correct delivery #{event.sequence}</DialogTitle>
          <DialogDescription>Replaces the recorded outcome of this ball. The original stays in the audit log; the score is re-derived from the corrected sequence.</DialogDescription>
        </DialogHeader>
        <div className="rounded-lg border border-border/60 bg-muted/30 px-3 py-2 text-sm">{describeEvent(event, ctl)}</div>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Bat runs">
            <Input type="number" min={0} max={7} value={batRuns} onChange={(e) => setBatRuns(Math.max(0, Math.min(7, Number(e.target.value) || 0)))} />
          </Field>
          <Field label="Extra">
            <NativeSelect value={extraType} onChange={(e) => setExtraType(e.target.value as ExtraType)}>
              {(["none", "wide", "no_ball", "bye", "leg_bye"] as ExtraType[]).map((x) => (
                <option key={x} value={x}>
                  {humanize(x)}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Extra runs">
            <Input type="number" min={0} max={7} value={extraRuns} onChange={(e) => setExtraRuns(Math.max(0, Math.min(7, Number(e.target.value) || 0)))} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <label className="flex items-center gap-2">
            <Switch checked={isFour} onCheckedChange={(v) => { setIsFour(v); if (v) setIsSix(false); }} /> Boundary four
          </label>
          <label className="flex items-center gap-2">
            <Switch checked={isSix} onCheckedChange={(v) => { setIsSix(v); if (v) { setIsFour(false); setBatRuns(6); } }} /> Six
          </label>
          {original.wicket ? (
            <label className="flex items-center gap-2">
              <Switch checked={keepWicket} onCheckedChange={setKeepWicket} /> Keep the wicket
            </label>
          ) : null}
          <label className="flex items-center gap-2">
            <Switch checked={swapBatters} onCheckedChange={setSwapBatters} /> Other batter faced
          </label>
        </div>
        <Field label="Reason" required>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="e.g. Umpire signalled leg byes, not runs" />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={busy}
            disabled={!reason.trim()}
            onClick={async () => {
              setBusy(true);
              await onRun(replacement, reason.trim());
              setBusy(false);
            }}
          >
            Apply correction
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
