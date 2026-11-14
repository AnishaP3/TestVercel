"use client";

import { currentInnings, formatOvers, runRate, wicketsAvailable, type DeliveryView, type InningsState, type MatchState } from "@smart-cricket/cricket-engine";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { ScoringController } from "./use-scoring";

export function ballLabel(d: DeliveryView): string {
  if (d.wicket) return d.batRuns || d.extraRuns ? `W+${d.batRuns + d.extraRuns}` : "W";
  switch (d.extraType) {
    case "wide":
      return d.extraRuns ? `${d.extraRuns + 1}wd` : "wd";
    case "no_ball":
      return `${d.batRuns + d.extraRuns}nb`;
    case "bye":
      return `${d.extraRuns}b`;
    case "leg_bye":
      return `${d.extraRuns}lb`;
    default:
      return String(d.batRuns);
  }
}

export function BallChip({ d, size = "md" }: { d: DeliveryView; size?: "sm" | "md" }) {
  const label = ballLabel(d);
  const isWicket = Boolean(d.wicket);
  const isBoundary = d.isFour || d.isSix;
  const isExtra = d.extraType !== "none";
  return (
    <span
      title={`${d.label}${d.corrected ? " (corrected)" : ""}`}
      className={cn(
        "inline-flex items-center justify-center rounded-full border font-mono font-semibold",
        size === "sm" ? "h-6 min-w-6 px-1 text-[10px]" : "h-8 min-w-8 px-1.5 text-xs",
        isWicket ? "border-live bg-live/20 text-[oklch(0.85_0.15_27)]" : isBoundary ? "border-primary/60 bg-primary/15 text-primary" : isExtra ? "border-gold/50 bg-gold/10 text-gold" : "border-border bg-muted/50 text-foreground/80",
        d.corrected && "ring-1 ring-amber-400/60",
      )}
    >
      {label}
    </span>
  );
}

function inningsOvers(inn: InningsState, ballsPerOver: number) {
  return formatOvers(inn.legalBalls, ballsPerOver);
}

export function LivePanel({ ctl }: { ctl: ScoringController }) {
  const state = ctl.state as MatchState;
  const cfg = state.config;
  const inn = currentInnings(state);
  const previous = state.innings.filter((i) => i !== inn);

  return (
    <div className="flex flex-col gap-3">
      {previous.map((p) => (
        <div key={p.inningsNumber} className="flex items-center justify-between rounded-lg border border-border/60 bg-background/40 px-3 py-2 text-sm">
          <span>
            {ctl.teamName(p.battingTeamId)} {p.isSuperOver ? "(super over)" : p.isFollowOn ? "(following on)" : ""}
            {p.endReason ? <span className="ml-2 text-xs text-muted-foreground">{p.endReason.replace(/_/g, " ")}</span> : null}
          </span>
          <span className="font-mono tabular">
            <b className="text-base">
              {p.runs}/{p.wickets}
              {p.declared ? "d" : ""}
            </b>{" "}
            <span className="text-muted-foreground">({inningsOvers(p, cfg.ballsPerOver)} ov)</span>
          </span>
        </div>
      ))}

      {inn ? <CurrentInnings ctl={ctl} inn={inn} /> : <div className="rounded-xl border border-dashed border-border/70 p-4 text-sm text-muted-foreground">{state.toss ? "Waiting for the innings to start." : "Toss pending."}</div>}

      {state.result ? <div className="rounded-lg bg-primary/10 px-3 py-2 text-sm font-medium text-primary">{state.result.description}</div> : null}
    </div>
  );
}

function CurrentInnings({ ctl, inn }: { ctl: ScoringController; inn: InningsState }) {
  const cfg = ctl.state!.config;
  const crr = runRate(inn.runs, inn.legalBalls, cfg.ballsPerOver);
  const ballsRemaining = inn.oversLimitBalls !== null ? Math.max(0, inn.oversLimitBalls - inn.legalBalls) : null;
  const need = inn.target !== null ? inn.target - inn.runs : null;
  const rrr = need !== null && ballsRemaining ? Math.round(((need / ballsRemaining) * cfg.ballsPerOver) * 100) / 100 : null;
  const striker = inn.strikerId ? inn.batters[inn.strikerId] : null;
  const nonStriker = inn.nonStrikerId ? inn.batters[inn.nonStrikerId] : null;
  const bowler = inn.currentBowlerId ? (inn.bowlers[inn.currentBowlerId] ?? null) : null;
  const lastOver = inn.overs[inn.overs.length - 1];
  const thisOver = inn.currentOver?.deliveries ?? [];
  const wktsLeft = wicketsAvailable(cfg, inn) - inn.wickets;

  return (
    <div className="rounded-xl border border-border/70 bg-gradient-to-br from-background/80 to-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span className="truncate">
              {ctl.teamName(inn.battingTeamId)} · innings {inn.inningsNumber}
              {inn.isSuperOver ? " · super over" : ""}
            </span>
            <Badge variant={inn.status === "interrupted" ? "gold" : inn.status === "completed" ? "muted" : "live"}>{inn.status.replace(/_/g, " ")}</Badge>
            {inn.freeHitPending ? <Badge variant="gold">FREE HIT</Badge> : null}
          </div>
          <div className="mt-1 font-display text-5xl font-semibold tabular">
            {inn.runs}
            <span className="text-muted-foreground">/{inn.wickets}</span>
            <span className="ml-2 text-lg font-medium text-muted-foreground">
              ({inningsOvers(inn, cfg.ballsPerOver)}
              {inn.oversLimitBalls !== null ? ` / ${formatOvers(inn.oversLimitBalls, cfg.ballsPerOver)}` : ""} ov)
            </span>
          </div>
          <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
            <span>CRR {crr ?? "—"}</span>
            <span>Extras {inn.extras.total}</span>
            <span>{wktsLeft} wkt{wktsLeft === 1 ? "" : "s"} in hand</span>
            {inn.target !== null ? (
              <span>
                Target {inn.target}
                {inn.targetMethod && inn.targetMethod !== "standard" ? <span className="ml-1 rounded bg-gold/15 px-1 text-[10px] font-semibold uppercase text-gold">{inn.targetMethod.replace(/_/g, " ")}</span> : null}
              </span>
            ) : null}
          </div>
        </div>
        {need !== null && inn.status !== "completed" ? (
          <div className="shrink-0 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-right">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-primary">Need</div>
            <div className="font-display text-2xl font-semibold tabular">
              {Math.max(0, need)} {ballsRemaining !== null ? <span className="text-xs font-normal text-muted-foreground">off {ballsRemaining}</span> : null}
            </div>
            <div className="text-[11px] text-muted-foreground">RRR {rrr ?? "—"}</div>
          </div>
        ) : null}
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <div className="rounded-lg bg-background/50 p-2.5">
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Batting</div>
          {[striker, nonStriker].map((b, i) =>
            b ? (
              <div key={b.playerId} className="flex items-center justify-between text-sm">
                <span className={cn("truncate", i === 0 && "font-semibold")}>
                  {ctl.playerName(b.playerId)}
                  {i === 0 ? " *" : ""}
                </span>
                <span className="font-mono tabular">
                  {b.runs} <span className="text-muted-foreground">({b.balls})</span>
                  <span className="ml-2 text-xs text-muted-foreground">
                    {b.fours}×4 {b.sixes}×6
                  </span>
                </span>
              </div>
            ) : (
              <div key={`empty-${i}`} className="text-sm italic text-muted-foreground">
                {i === 0 ? "Striker" : "Non-striker"} needed
              </div>
            ),
          )}
          {inn.partnerships.length ? (
            <div className="mt-1 text-[11px] text-muted-foreground">
              Partnership {inn.partnerships[inn.partnerships.length - 1]!.runs} ({inn.partnerships[inn.partnerships.length - 1]!.balls})
            </div>
          ) : null}
        </div>
        <div className="rounded-lg bg-background/50 p-2.5">
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Bowling</div>
          {bowler ? (
            <div className="flex items-center justify-between text-sm">
              <span className="truncate">{ctl.playerName(bowler.playerId)}</span>
              <span className="font-mono tabular">
                {bowler.wickets}/{bowler.runsConceded} <span className="text-muted-foreground">({formatOvers(bowler.balls, cfg.ballsPerOver)})</span>
              </span>
            </div>
          ) : (
            <div className="text-sm italic text-muted-foreground">{inn.status === "completed" ? "Innings over" : "Bowler for this over needed"}</div>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-1">
            <span className="mr-1 text-[10px] uppercase text-muted-foreground">This over</span>
            {thisOver.length ? thisOver.map((d) => <BallChip key={d.sequence} d={d} />) : <span className="text-xs text-muted-foreground">—</span>}
          </div>
          {lastOver ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              <span className="mr-1 text-[10px] uppercase text-muted-foreground">Last over</span>
              {lastOver.deliveries.map((d) => (
                <BallChip key={d.sequence} d={d} size="sm" />
              ))}
              <span className="ml-1 text-[11px] text-muted-foreground">
                {lastOver.runs} run{lastOver.runs === 1 ? "" : "s"}
                {lastOver.wickets ? `, ${lastOver.wickets} wkt` : ""} · {ctl.playerName(lastOver.bowlerId)}
              </span>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
