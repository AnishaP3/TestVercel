"use client";

import * as React from "react";
import { currentInnings, formatOvers, type InningsState, type MatchState, type ValidationIssue } from "@smart-cricket/cricket-engine";
import { AlertTriangle, Coins, Play, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Switch } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { ScoringController } from "./use-scoring";

/* ───────────────────────────── warnings confirm ───────────────────────────── */

export interface WarningsPrompt {
  warnings: ValidationIssue[];
  resolve: (go: boolean) => void;
}

export function useWarningsConfirm() {
  const [prompt, setPrompt] = React.useState<WarningsPrompt | null>(null);
  const confirmWarnings = React.useCallback(
    (warnings: ValidationIssue[]) =>
      new Promise<boolean>((resolve) => {
        setPrompt({
          warnings,
          resolve: (go) => {
            setPrompt(null);
            resolve(go);
          },
        });
      }),
    [],
  );
  const dialog = (
    <Dialog open={Boolean(prompt)} onOpenChange={(o) => !o && prompt?.resolve(false)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="size-5 text-amber-300" /> Please confirm
          </DialogTitle>
          <DialogDescription>The scoring engine flagged this entry. It can still be recorded if the umpires confirm it.</DialogDescription>
        </DialogHeader>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {prompt?.warnings.map((w, i) => (
            <li key={`${w.code}-${i}`}>{w.message}</li>
          ))}
        </ul>
        <DialogFooter>
          <Button variant="outline" onClick={() => prompt?.resolve(false)}>
            Go back
          </Button>
          <Button onClick={() => prompt?.resolve(true)}>Record anyway</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
  return { confirmWarnings, dialog };
}

/* ───────────────────────────── toss ───────────────────────────── */

export function TossPanel({ ctl, confirmWarnings }: { ctl: ScoringController; confirmWarnings: (w: ValidationIssue[]) => Promise<boolean> }) {
  const m = ctl.match!;
  const [winner, setWinner] = React.useState(m.teamAId);
  const [decision, setDecision] = React.useState<"bat" | "bowl">("bat");
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Coins className="size-4 text-gold" /> Toss
        </CardTitle>
        <CardDescription>Record who won the toss and what they chose. The scoring log starts here.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid gap-2 sm:grid-cols-2">
          {[m.teamAId, m.teamBId].map((tid) => (
            <button key={tid} type="button" onClick={() => setWinner(tid)} className={cn("rounded-xl border px-4 py-3 text-left text-sm transition-colors", winner === tid ? "border-primary bg-primary/10" : "border-border/70 hover:bg-accent/40")}>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Won by</div>
              <div className="font-medium">{ctl.teamName(tid)}</div>
            </button>
          ))}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {(["bat", "bowl"] as const).map((d) => (
            <button key={d} type="button" onClick={() => setDecision(d)} className={cn("rounded-xl border px-4 py-3 text-left text-sm transition-colors", decision === d ? "border-primary bg-primary/10" : "border-border/70 hover:bg-accent/40")}>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Elected to</div>
              <div className="font-medium capitalize">{d}</div>
            </button>
          ))}
        </div>
        <Button loading={ctl.busy} disabled={!ctl.canRecord} onClick={() => ctl.append({ type: "toss", wonByTeamId: winner, decision }, { confirmWarnings })}>
          Record toss
        </Button>
      </CardContent>
    </Card>
  );
}

/* ───────────────────────────── innings start ───────────────────────────── */

export function InningsStartPanel({ ctl, confirmWarnings }: { ctl: ScoringController; confirmWarnings: (w: ValidationIssue[]) => Promise<boolean> }) {
  const state = ctl.state as MatchState;
  const m = ctl.match!;
  const cfg = state.config;
  const main = state.innings.filter((i) => !i.isSuperOver);
  const nextNumber = state.innings.length + 1;
  const allMainPlayed = main.length >= cfg.inningsPerSide * 2;
  const tied = state.status === "innings_break" && allMainPlayed && cfg.superOverOnTie;

  // Default batting side: toss outcome for innings 1, then alternate.
  const defaultBatting = React.useMemo(() => {
    if (!state.toss) return m.teamAId;
    const tossBats = state.toss.decision === "bat" ? state.toss.wonByTeamId : state.toss.wonByTeamId === m.teamAId ? m.teamBId : m.teamAId;
    const last = state.innings[state.innings.length - 1];
    if (!last) return tossBats;
    if (state.followOnEnforced && main.length === 2) return last.battingTeamId;
    return last.battingTeamId === m.teamAId ? m.teamBId : m.teamAId;
  }, [state, m.teamAId, m.teamBId, main.length]);

  const [batting, setBatting] = React.useState(defaultBatting);
  React.useEffect(() => setBatting(defaultBatting), [defaultBatting]);
  const bowling = batting === m.teamAId ? m.teamBId : m.teamAId;
  const [superOver, setSuperOver] = React.useState(false);
  const [followOn, setFollowOn] = React.useState(false);
  const pendingRevised = state.pendingRevisedBalls[nextNumber];
  const [oversOverride, setOversOverride] = React.useState<string>(pendingRevised ? String(Math.floor(pendingRevised / cfg.ballsPerOver)) : "");

  const canFollowOn = cfg.inningsPerSide === 2 && main.length === 2 && main.every((i) => i.status === "completed") && !state.followOnEnforced;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Play className="size-4 text-primary" /> Start innings {nextNumber}
        </CardTitle>
        <CardDescription>
          {state.toss ? `${ctl.teamName(state.toss.wonByTeamId)} won the toss and chose to ${state.toss.decision}.` : ""} {tied ? "Scores are level — a super over can be played." : ""}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid gap-2 sm:grid-cols-2">
          {[m.teamAId, m.teamBId].map((tid) => (
            <button key={tid} type="button" onClick={() => setBatting(tid)} className={cn("rounded-xl border px-4 py-3 text-left text-sm transition-colors", batting === tid ? "border-primary bg-primary/10" : "border-border/70 hover:bg-accent/40")}>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Batting</div>
              <div className="font-medium">{ctl.teamName(tid)}</div>
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">Bowling: {ctl.teamName(bowling)}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={`Overs for this innings (scheduled ${cfg.oversPerInnings ?? "unlimited"})`} hint={pendingRevised ? "A revised allocation was announced during the interruption." : "Leave blank to use the scheduled overs."}>
            <Input type="number" min={1} value={oversOverride} onChange={(e) => setOversOverride(e.target.value)} placeholder={cfg.oversPerInnings ? String(cfg.oversPerInnings) : "—"} disabled={superOver} />
          </Field>
          <div className="flex flex-col gap-2 pt-1">
            {cfg.superOverOnTie ? (
              <label className="flex items-center justify-between gap-3 rounded-lg border border-border/60 px-3 py-2 text-sm">
                <span>Super over</span>
                <Switch checked={superOver} onCheckedChange={setSuperOver} disabled={!allMainPlayed} />
              </label>
            ) : null}
            {canFollowOn ? (
              <label className="flex items-center justify-between gap-3 rounded-lg border border-border/60 px-3 py-2 text-sm">
                <span>Enforce the follow-on</span>
                <Switch checked={followOn} onCheckedChange={setFollowOn} />
              </label>
            ) : null}
          </div>
        </div>
        <Button
          loading={ctl.busy}
          disabled={!ctl.canRecord}
          onClick={async () => {
            if (followOn) {
              const r = await ctl.append({ type: "follow_on" }, { confirmWarnings });
              if (!r.ok) return;
            }
            const balls = oversOverride ? Number(oversOverride) * cfg.ballsPerOver : undefined;
            await ctl.append({ type: "innings_start", inningsNumber: nextNumber, battingTeamId: batting, bowlingTeamId: bowling, isSuperOver: superOver, isFollowOn: followOn, oversLimitBalls: superOver ? cfg.superOverBalls : balls ?? null }, { confirmWarnings });
          }}
        >
          Start innings
        </Button>
      </CardContent>
    </Card>
  );
}

/* ───────────────────────────── batter picker ───────────────────────────── */

export function BatterPicker({ ctl, inn, confirmWarnings }: { ctl: ScoringController; inn: InningsState; confirmWarnings: (w: ValidationIssue[]) => Promise<boolean> }) {
  const m = ctl.match!;
  const xi = m.players.filter((p) => p.teamId === inn.battingTeamId && p.isPlayingXi).sort((a, b) => (a.battingOrder ?? 99) - (b.battingOrder ?? 99));
  const rosterIds = ctl.roster.find((r) => r.teamId === inn.battingTeamId)?.playerIds ?? [];
  const candidates = (xi.length ? xi.map((p) => p.playerId) : rosterIds).filter((id) => {
    const b = inn.batters[id];
    if (!b) return true;
    if (b.status === "out" || b.status === "retired_out") return false;
    if (inn.strikerId === id || inn.nonStrikerId === id) return false;
    return true; // retired hurt / not out may resume
  });
  const slot: "striker" | "non_striker" = inn.strikerId === null && inn.nonStrikerId === null ? "striker" : inn.strikerId === null ? "striker" : "non_striker";
  const [end, setEnd] = React.useState<"striker" | "non_striker">(inn.pendingBatterEnd ?? slot);
  React.useEffect(() => setEnd(inn.pendingBatterEnd ?? slot), [inn.pendingBatterEnd, slot]);
  const [filter, setFilter] = React.useState("");

  const needBoth = inn.strikerId === null && inn.nonStrikerId === null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <UserRound className="size-4 text-primary" /> {needBoth ? "Opening batters" : "Next batter in"}
        </CardTitle>
        <CardDescription>
          {ctl.teamName(inn.battingTeamId)} · {inn.battingOrder.length} batted · wickets {inn.wickets}
          {inn.retiredAvailable.length ? ` · ${inn.retiredAvailable.length} retired batter(s) may resume` : ""}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">Takes the</span>
          {(["striker", "non_striker"] as const).map((e) => (
            <button key={e} type="button" onClick={() => setEnd(e)} className={cn("rounded-md border px-2.5 py-1 text-xs capitalize", end === e ? "border-primary bg-primary/10 text-primary" : "border-border/70 text-muted-foreground hover:bg-accent/40")}>
              {e.replace("_", "-")} end
            </button>
          ))}
          <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter…" className="ml-auto h-8 w-40" />
        </div>
        {candidates.length ? (
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {candidates
              .filter((id) => ctl.playerName(id).toLowerCase().includes(filter.toLowerCase()))
              .map((id) => {
                const b = inn.batters[id];
                const row = xi.find((p) => p.playerId === id);
                return (
                  <li key={id}>
                    <button
                      type="button"
                      disabled={!ctl.canRecord || ctl.busy}
                      onClick={() => ctl.append({ type: "batter_in", inningsNumber: inn.inningsNumber, batterId: id, end }, { confirmWarnings })}
                      className="flex w-full items-center gap-2 rounded-lg border border-border/60 px-3 py-2 text-left text-sm hover:border-primary/60 hover:bg-primary/5 disabled:opacity-50"
                    >
                      <span className="w-5 font-mono text-xs text-muted-foreground">{row?.battingOrder ?? ""}</span>
                      <span className="min-w-0 flex-1 truncate">{ctl.playerName(id)}</span>
                      {row?.isCaptain ? <Badge variant="secondary">C</Badge> : null}
                      {row?.isWicketkeeper ? <Badge variant="secondary">WK</Badge> : null}
                      {b ? <Badge variant="gold">{b.status.replace(/_/g, " ")} · {b.runs}({b.balls})</Badge> : null}
                    </button>
                  </li>
                );
              })}
          </ul>
        ) : (
          <p className="rounded-lg border border-dashed border-border/70 p-4 text-sm text-muted-foreground">No eligible batters remain in the playing side. End the innings or record a substitute first.</p>
        )}
        {!xi.length ? <p className="text-xs text-amber-200/90">No playing list was saved for this side — showing the whole squad. Set the XI on the setup page for accurate batting orders.</p> : null}
      </CardContent>
    </Card>
  );
}

/* ───────────────────────────── bowler picker ───────────────────────────── */

export function BowlerPicker({ ctl, inn, confirmWarnings, midOver = false, onDone }: { ctl: ScoringController; inn: InningsState; confirmWarnings: (w: ValidationIssue[]) => Promise<boolean>; midOver?: boolean; onDone?: () => void }) {
  const m = ctl.match!;
  const cfg = ctl.state!.config;
  const xi = m.players.filter((p) => p.teamId === inn.bowlingTeamId && p.isPlayingXi);
  const rosterIds = ctl.roster.find((r) => r.teamId === inn.bowlingTeamId)?.playerIds ?? [];
  const candidates = xi.length ? xi.map((p) => p.playerId) : rosterIds;
  const maxOvers = inn.isSuperOver ? 1 : cfg.maxOversPerBowler;
  const [filter, setFilter] = React.useState("");

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <UserRound className="size-4 text-primary" /> {midOver ? "Replacement bowler (mid-over)" : `Bowler for over ${inn.overs.length + 1}`}
        </CardTitle>
        <CardDescription>
          {ctl.teamName(inn.bowlingTeamId)}
          {maxOvers ? ` · max ${maxOvers} overs each` : ""}
          {inn.previousOverBowlerId ? ` · ${ctl.playerName(inn.previousOverBowlerId)} bowled the last over` : ""}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter…" className="h-8 w-48" />
        <ul className="grid gap-1.5 sm:grid-cols-2">
          {candidates
            .filter((id) => ctl.playerName(id).toLowerCase().includes(filter.toLowerCase()))
            .map((id) => {
              const bw = inn.bowlers[id];
              const prev = inn.previousOverBowlerId === id && !midOver;
              const quotaUsed = bw && maxOvers ? Math.floor(bw.balls / cfg.ballsPerOver) >= maxOvers : false;
              const disabled = !ctl.canRecord || ctl.busy || prev || quotaUsed || id === inn.strikerId || id === inn.nonStrikerId;
              return (
                <li key={id}>
                  <button
                    type="button"
                    disabled={disabled}
                    title={prev ? "Bowled the previous over" : quotaUsed ? "Quota complete" : undefined}
                    onClick={async () => {
                      const r = await ctl.append({ type: "bowler_change", inningsNumber: inn.inningsNumber, bowlerId: id, midOver }, { confirmWarnings });
                      if (r.ok) onDone?.();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg border border-border/60 px-3 py-2 text-left text-sm hover:border-primary/60 hover:bg-primary/5 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <span className="min-w-0 flex-1 truncate">{ctl.playerName(id)}</span>
                    {bw ? (
                      <span className="font-mono text-xs text-muted-foreground">
                        {formatOvers(bw.balls, cfg.ballsPerOver)}-{bw.maidens}-{bw.runsConceded}-{bw.wickets}
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">not yet bowled</span>
                    )}
                  </button>
                </li>
              );
            })}
        </ul>
        {onDone ? (
          <Button variant="ghost" size="sm" onClick={onDone} className="self-end">
            Cancel
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function phaseFor(state: MatchState): "toss" | "innings_start" | "batters" | "bowler" | "delivery" | "interrupted" | "finished" {
  if (["completed", "abandoned", "no_result", "cancelled"].includes(state.status)) return "finished";
  if (!state.toss) return "toss";
  const inn = currentInnings(state);
  if (!inn || inn.status === "completed") return "innings_start";
  if (inn.status === "interrupted") return "interrupted";
  if (inn.strikerId === null || inn.nonStrikerId === null) return "batters";
  if (!inn.currentBowlerId) return "bowler";
  return "delivery";
}
