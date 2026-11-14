"use client";

import * as React from "react";
import { canDismissNonStriker, isDismissalAllowed, requiresFielder, type InningsState, type ValidationIssue } from "@smart-cricket/cricket-engine";
import { DISMISSAL_LABELS, DismissalType, type DeliveryPayload, type ExtraType } from "@smart-cricket/types";
import { ArrowLeftRight, Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Checkbox, Switch } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { ScoringController } from "./use-scoring";

const EXTRAS: { value: ExtraType; label: string; hint: string }[] = [
  { value: "none", label: "Legal", hint: "Runs off the bat (or a dot)" },
  { value: "wide", label: "Wide", hint: "Buttons = extra wides run; 4 = wide to the boundary" },
  { value: "no_ball", label: "No ball", hint: "Buttons = runs off the bat (toggle for byes)" },
  { value: "bye", label: "Bye", hint: "Buttons = byes run" },
  { value: "leg_bye", label: "Leg bye", hint: "Buttons = leg byes run" },
];

export function buildDelivery(args: { inningsNumber: number; strikerId: string; nonStrikerId: string; bowlerId: string; runs: number; extra: ExtraType; boundary: boolean; nbRunsAreByes: boolean; wicket?: DeliveryPayload["wicket"]; commentary?: string }): DeliveryPayload {
  const { runs, extra, boundary } = args;
  let batRuns = 0;
  let extraRuns = 0;
  if (extra === "none") batRuns = runs;
  else if (extra === "wide" || extra === "bye" || extra === "leg_bye") extraRuns = runs;
  else if (extra === "no_ball") {
    if (args.nbRunsAreByes) extraRuns = runs;
    else batRuns = runs;
  }
  const boundaryRuns = extra === "none" || (extra === "no_ball" && !args.nbRunsAreByes) ? batRuns : extraRuns;
  const isSix = boundary && batRuns === 6;
  const isFour = boundary && !isSix && boundaryRuns === 4;
  return {
    type: "delivery",
    inningsNumber: args.inningsNumber,
    strikerId: args.strikerId,
    nonStrikerId: args.nonStrikerId,
    bowlerId: args.bowlerId,
    batRuns,
    extraType: extra,
    extraRuns,
    isFour,
    isSix,
    wicket: args.wicket ?? null,
    commentary: args.commentary || undefined,
    recordedAt: new Date().toISOString(),
  };
}

export function DeliveryPad({ ctl, inn, confirmWarnings, onChangeBowler }: { ctl: ScoringController; inn: InningsState; confirmWarnings: (w: ValidationIssue[]) => Promise<boolean>; onChangeBowler: () => void }) {
  const [extra, setExtra] = React.useState<ExtraType>("none");
  const [boundary, setBoundary] = React.useState(true);
  const [nbRunsAreByes, setNbRunsAreByes] = React.useState(false);
  const [swapped, setSwapped] = React.useState(false);
  const [note, setNote] = React.useState("");
  const [wicketOpen, setWicketOpen] = React.useState(false);

  const derivedStriker = inn.strikerId!;
  const derivedNonStriker = inn.nonStrikerId!;
  const strikerId = swapped ? derivedNonStriker : derivedStriker;
  const nonStrikerId = swapped ? derivedStriker : derivedNonStriker;
  const bowlerId = inn.currentBowlerId!;

  React.useEffect(() => {
    // Reset per-ball modifiers after each recorded ball.
    setSwapped(false);
    setExtra("none");
    setBoundary(true);
    setNbRunsAreByes(false);
    setNote("");
  }, [inn.legalBalls, inn.deliveries.length]);

  async function record(runs: number, wicket?: DeliveryPayload["wicket"]) {
    const payload = buildDelivery({ inningsNumber: inn.inningsNumber, strikerId, nonStrikerId, bowlerId, runs, extra, boundary, nbRunsAreByes, wicket, commentary: note });
    const r = await ctl.append(payload, { confirmWarnings });
    return r.ok;
  }

  const runButtons = extra === "bye" || extra === "leg_bye" ? [1, 2, 3, 4] : extra === "wide" ? [0, 1, 2, 3, 4] : [0, 1, 2, 3, 4, 5, 6];
  const disabled = !ctl.canRecord || ctl.busy;

  return (
    <Card className="border-primary/20">
      <CardHeader className="pb-3">
        <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
          <span className="flex items-center gap-2">
            <Target className="size-4 text-primary" /> Record delivery
          </span>
          <span className="flex items-center gap-2 text-xs font-normal text-muted-foreground">
            Over {inn.overs.length + 1}, ball {(inn.currentOver?.legalBalls ?? 0) + 1}
            {inn.freeHitPending ? <Badge variant="gold">FREE HIT</Badge> : null}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {/* Who's involved */}
        <div className="grid gap-2 sm:grid-cols-[1fr_auto_1fr]">
          <div className="rounded-lg border border-border/60 bg-background/40 px-3 py-2 text-sm">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">On strike</div>
            <div className="truncate font-medium">{ctl.playerName(strikerId)}</div>
            <div className="text-xs text-muted-foreground">
              {inn.batters[strikerId]?.runs ?? 0} ({inn.batters[strikerId]?.balls ?? 0})
            </div>
          </div>
          <div className="flex items-center justify-center">
            <Button variant="outline" size="sm" onClick={() => setSwapped((s) => !s)} disabled={disabled} title="Swap which batter faces this ball">
              <ArrowLeftRight /> Swap
            </Button>
          </div>
          <div className="rounded-lg border border-border/60 bg-background/40 px-3 py-2 text-sm">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Non-striker</div>
            <div className="truncate font-medium">{ctl.playerName(nonStrikerId)}</div>
            <div className="text-xs text-muted-foreground">
              {inn.batters[nonStrikerId]?.runs ?? 0} ({inn.batters[nonStrikerId]?.balls ?? 0})
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="text-muted-foreground">
            Bowler: <b className="text-foreground">{ctl.playerName(bowlerId)}</b>
          </span>
          <Button variant="ghost" size="sm" onClick={onChangeBowler} disabled={disabled}>
            Replace bowler (injury)
          </Button>
        </div>

        {/* Extras */}
        <div>
          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Delivery type</div>
          <div className="flex flex-wrap gap-1.5">
            {EXTRAS.map((e) => (
              <button key={e.value} type="button" onClick={() => setExtra(e.value)} title={e.hint} className={cn("rounded-md border px-3 py-1.5 text-sm transition-colors", extra === e.value ? (e.value === "none" ? "border-primary bg-primary/10 text-primary" : "border-gold bg-gold/15 text-gold") : "border-border/70 text-muted-foreground hover:bg-accent/40")}>
                {e.label}
              </button>
            ))}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{EXTRAS.find((e) => e.value === extra)?.hint}</p>
        </div>

        {/* Runs */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{extra === "none" ? "Runs off the bat" : extra === "wide" ? "Extra wides run (1 wide is automatic)" : extra === "no_ball" ? (nbRunsAreByes ? "Byes run (1 no-ball is automatic)" : "Runs off the bat (1 no-ball is automatic)") : "Runs"}</span>
            <div className="flex items-center gap-3 text-xs">
              {extra === "no_ball" ? (
                <label className="flex items-center gap-1.5">
                  <Switch checked={nbRunsAreByes} onCheckedChange={setNbRunsAreByes} /> runs not off bat
                </label>
              ) : null}
              <label className="flex items-center gap-1.5">
                <Switch checked={boundary} onCheckedChange={setBoundary} /> 4/6 hit the boundary
              </label>
            </div>
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {runButtons.map((r) => (
              <button
                key={r}
                type="button"
                disabled={disabled}
                onClick={() => record(r)}
                className={cn(
                  "h-14 rounded-xl border text-xl font-semibold tabular transition-all active:scale-95 disabled:opacity-50",
                  r === 4 && boundary && extra !== "no_ball" ? "border-primary/60 bg-primary/15 text-primary hover:bg-primary/25" : r === 6 && boundary && extra === "none" ? "border-primary/60 bg-primary/15 text-primary hover:bg-primary/25" : r === 0 ? "border-border bg-muted/40 hover:bg-muted" : "border-border/70 bg-background/50 hover:bg-accent/50",
                )}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="destructive" className="h-12 flex-1 text-base" disabled={disabled} onClick={() => setWicketOpen(true)}>
            Wicket
          </Button>
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional commentary for this ball…" className="h-12 flex-[2]" maxLength={500} />
        </div>
      </CardContent>

      <WicketDialog
        open={wicketOpen}
        onOpenChange={setWicketOpen}
        ctl={ctl}
        inn={inn}
        strikerId={strikerId}
        nonStrikerId={nonStrikerId}
        extra={extra}
        onConfirm={async (wicket, runs) => {
          const ok = await record(runs, wicket);
          if (ok) setWicketOpen(false);
        }}
      />
    </Card>
  );
}

/* ───────────────────────────── wicket dialog ───────────────────────────── */

const DELIVERY_DISMISSALS = DismissalType.options.filter((t) => t !== "timed_out" && t !== "retired_out");

function WicketDialog({ open, onOpenChange, ctl, inn, strikerId, nonStrikerId, extra, onConfirm }: { open: boolean; onOpenChange: (o: boolean) => void; ctl: ScoringController; inn: InningsState; strikerId: string; nonStrikerId: string; extra: ExtraType; onConfirm: (wicket: NonNullable<DeliveryPayload["wicket"]>, runs: number) => Promise<void> }) {
  const [type, setType] = React.useState<DismissalType>("bowled");
  const [batterOutId, setBatterOutId] = React.useState(strikerId);
  const [fielders, setFielders] = React.useState<string[]>([]);
  const [directHit, setDirectHit] = React.useState(false);
  const [crossed, setCrossed] = React.useState(false);
  const [runs, setRuns] = React.useState(0);

  React.useEffect(() => {
    if (open) {
      setType("bowled");
      setBatterOutId(strikerId);
      setFielders([]);
      setDirectHit(false);
      setCrossed(false);
      setRuns(0);
    }
  }, [open, strikerId]);

  const m = ctl.match!;
  const fieldingXi = m.players.filter((p) => p.teamId === inn.bowlingTeamId && p.isPlayingXi).map((p) => p.playerId);
  const fieldingIds = fieldingXi.length ? fieldingXi : (ctl.roster.find((r) => r.teamId === inn.bowlingTeamId)?.playerIds ?? []);
  const substitutes = ctl.state!.substitutes.filter((s) => s.teamId === inn.bowlingTeamId).map((s) => s.playerInId);
  const allowed = isDismissalAllowed(type, extra, inn.freeHitPending);
  const needsFielder = requiresFielder(type);
  const canPickNonStriker = canDismissNonStriker(type);
  const runsAllowed = type === "run_out" || type === "obstructing_the_field" || type === "caught";
  const bySubstitute = fielders.some((f) => substitutes.includes(f));

  function toggleFielder(id: string) {
    setFielders((prev) => (prev.includes(id) ? prev.filter((f) => f !== id) : type === "caught" || type === "stumped" ? [id] : [...prev, id].slice(0, 2)));
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Wicket</DialogTitle>
          <DialogDescription>
            {ctl.playerName(strikerId)} facing · {ctl.playerName(inn.currentBowlerId)} bowling · {extra === "none" ? "legal delivery" : extra.replace("_", " ")}
            {inn.freeHitPending ? " · free hit" : ""}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="How out">
            <NativeSelect value={type} onChange={(e) => setType(e.target.value as DismissalType)}>
              {DELIVERY_DISMISSALS.map((t) => (
                <option key={t} value={t} disabled={!isDismissalAllowed(t, extra, inn.freeHitPending).allowed}>
                  {DISMISSAL_LABELS[t]}
                  {!isDismissalAllowed(t, extra, inn.freeHitPending).allowed ? " (not possible on this ball)" : ""}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Batter dismissed">
            <NativeSelect value={batterOutId} onChange={(e) => setBatterOutId(e.target.value)}>
              <option value={strikerId}>{ctl.playerName(strikerId)} (striker)</option>
              <option value={nonStrikerId} disabled={!canPickNonStriker}>
                {ctl.playerName(nonStrikerId)} (non-striker{canPickNonStriker ? "" : " — not possible"})
              </option>
            </NativeSelect>
          </Field>
        </div>

        {!allowed.allowed ? <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{allowed.reason}</p> : null}

        {needsFielder || type === "caught_and_bowled" ? (
          <div>
            <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              {type === "caught" ? "Catcher" : type === "stumped" ? "Wicketkeeper" : type === "run_out" ? "Fielder(s) involved (up to two, thrower first)" : "Fielder"}
              {type === "caught_and_bowled" ? " — credited to the bowler automatically" : ""}
            </div>
            {type !== "caught_and_bowled" ? (
              <ul className="grid max-h-48 gap-1 overflow-y-auto sm:grid-cols-2">
                {[...fieldingIds, ...substitutes.filter((s) => !fieldingIds.includes(s))].map((id) => (
                  <li key={id}>
                    <label className={cn("flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm", fielders.includes(id) ? "border-primary bg-primary/10" : "border-border/60 hover:bg-accent/40")}>
                      <Checkbox checked={fielders.includes(id)} onCheckedChange={() => toggleFielder(id)} />
                      <span className="min-w-0 flex-1 truncate">{ctl.playerName(id)}</span>
                      {id === inn.currentBowlerId ? <span className="text-[10px] uppercase text-muted-foreground">bowler</span> : null}
                      {substitutes.includes(id) ? <span className="text-[10px] uppercase text-muted-foreground">sub</span> : null}
                    </label>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-3">
          {type === "run_out" ? (
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={directHit} onCheckedChange={setDirectHit} /> Direct hit
            </label>
          ) : null}
          {type === "caught" || type === "run_out" ? (
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={crossed} onCheckedChange={setCrossed} /> Batters crossed
            </label>
          ) : null}
          {runsAllowed ? (
            <Field label={extra === "none" ? "Runs completed off the bat" : "Runs completed"} className="sm:col-span-1">
              <Input type="number" min={0} max={6} value={runs} onChange={(e) => setRuns(Math.max(0, Math.min(6, Number(e.target.value) || 0)))} />
            </Field>
          ) : null}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            loading={ctl.busy}
            disabled={!allowed.allowed || (needsFielder && fielders.length === 0)}
            onClick={() => onConfirm({ type, batterOutId, fielderIds: type === "caught_and_bowled" ? [] : fielders, isDirectHit: type === "run_out" ? directHit : undefined, bySubstitute: bySubstitute || undefined, batsmenCrossed: crossed || undefined }, runsAllowed ? runs : 0)}
          >
            Record wicket
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
