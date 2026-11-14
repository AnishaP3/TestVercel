"use client";

import { cn } from "@/lib/utils";
import { StatusPill } from "../shared";

export interface ScoreboardInnings {
  inningsNumber: number;
  battingTeamId: string;
  bowlingTeamId: string;
  runs: number;
  wickets: number;
  balls: number;
  overs: string;
  runRate: number | null;
  status: "in_progress" | "completed" | string;
  target: number | null;
  targetMethod: string | null;
  requiredRuns: number | null;
  ballsRemaining: number | null;
  requiredRunRate: number | null;
  isSuperOver: boolean;
  batters: { playerId: string; name: string; runs: number; balls: number; onStrike: boolean }[];
  bowler: { playerId: string; name: string; overs: string; runs: number; wickets: number } | null;
  recentDeliveries: string[];
}

export interface ScoreboardData {
  status: string;
  toss: { wonByTeamId: string; decision: "bat" | "bowl" } | null;
  innings: ScoreboardInnings[];
  resultText: string | null;
  lastSequence: number;
  warnings?: string[];
}

export interface TeamsInfo {
  teamAId?: string;
  teamAName: string;
  teamAShort?: string | null;
  teamAColor?: string | null;
  teamBId?: string;
  teamBName: string;
  teamBShort?: string | null;
  teamBColor?: string | null;
}

export function teamLabel(match: TeamsInfo, teamId: string | null | undefined, short = false): string {
  if (!teamId) return "—";
  if (teamId === match.teamAId) return short ? (match.teamAShort ?? match.teamAName) : match.teamAName;
  if (teamId === match.teamBId) return short ? (match.teamBShort ?? match.teamBName) : match.teamBName;
  return "—";
}

export function teamColor(match: TeamsInfo, teamId: string | null | undefined): string {
  if (teamId && teamId === match.teamAId && match.teamAColor) return match.teamAColor;
  if (teamId && teamId === match.teamBId && match.teamBColor) return match.teamBColor;
  return "oklch(0.5 0.02 262)";
}

function BallChip({ v }: { v: string }) {
  const isWicket = v.startsWith("W");
  const isBoundary = v === "4" || v === "6";
  const isExtra = /wd|nb|b$|lb/.test(v);
  return (
    <span
      className={cn(
        "inline-flex h-7 min-w-7 items-center justify-center rounded-full border px-1.5 font-mono text-[11px] font-semibold",
        isWicket ? "border-live bg-live/20 text-[oklch(0.85_0.15_27)]" : isBoundary ? "border-primary/60 bg-primary/15 text-primary" : isExtra ? "border-gold/50 bg-gold/10 text-gold" : "border-border bg-muted/50 text-foreground/80",
      )}
    >
      {v}
    </span>
  );
}

/** Live scoreboard: current innings big, previous innings summarised, chase status and recent balls. */
export function Scoreboard({ data, match, compact = false, teams: _teams }: { data: ScoreboardData; match: TeamsInfo; compact?: boolean; teams?: Record<string, string> }) {
  const innings = data.innings ?? [];
  const current = [...innings].reverse().find((i) => i.status === "in_progress") ?? innings[innings.length - 1] ?? null;
  const previous = innings.filter((i) => i !== current);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <StatusPill status={data.status} />
          {data.toss ? (
            <span className="truncate">
              {teamLabel(match, data.toss.wonByTeamId, true)} won the toss, chose to {data.toss.decision}
            </span>
          ) : null}
        </div>
        {data.lastSequence ? <span className="font-mono text-[10px] text-muted-foreground">#{data.lastSequence}</span> : null}
      </div>

      {previous.map((inn) => (
        <div key={inn.inningsNumber} className="flex items-center justify-between rounded-lg border border-border/60 bg-background/40 px-3 py-2 text-sm">
          <span className="flex items-center gap-2">
            <span className="size-2 rounded-full" style={{ background: teamColor(match, inn.battingTeamId) }} />
            {teamLabel(match, inn.battingTeamId)} {inn.isSuperOver ? "(super over)" : ""}
          </span>
          <span className="font-mono tabular">
            <b className="text-base">
              {inn.runs}/{inn.wickets}
            </b>{" "}
            <span className="text-muted-foreground">({inn.overs} ov)</span>
          </span>
        </div>
      ))}

      {current ? (
        <div className="rounded-xl border border-border/70 bg-gradient-to-br from-background/80 to-card p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <span className="size-2 rounded-full" style={{ background: teamColor(match, current.battingTeamId) }} />
                <span className="truncate">
                  {teamLabel(match, current.battingTeamId)} {current.isSuperOver ? "· super over" : current.status === "in_progress" ? "batting" : ""}
                </span>
              </div>
              <div className="mt-1 font-display text-4xl font-semibold tabular sm:text-5xl">
                {current.runs}
                <span className="text-muted-foreground">/{current.wickets}</span>
                <span className="ml-2 text-lg font-medium text-muted-foreground">({current.overs} ov)</span>
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                CRR {current.runRate ?? "—"}
                {current.target ? (
                  <>
                    {" · "}Target {current.target}
                    {current.targetMethod && current.targetMethod !== "standard" ? <span className="ml-1 rounded bg-gold/15 px-1 text-[10px] font-semibold uppercase text-gold">{current.targetMethod.replace(/_/g, " ")}</span> : null}
                  </>
                ) : null}
              </div>
            </div>
            {current.target && current.status === "in_progress" ? (
              <div className="shrink-0 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-right">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-primary">Need</div>
                <div className="font-display text-xl font-semibold tabular">
                  {current.requiredRuns} <span className="text-xs font-normal text-muted-foreground">off {current.ballsRemaining}</span>
                </div>
                <div className="text-[11px] text-muted-foreground">RRR {current.requiredRunRate ?? "—"}</div>
              </div>
            ) : null}
          </div>

          {!compact || current.status === "in_progress" ? (
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <div className="rounded-lg bg-background/50 p-2.5">
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Batting</div>
                {current.batters.length ? (
                  current.batters.map((b) => (
                    <div key={b.playerId} className="flex items-center justify-between text-sm">
                      <span className={cn("truncate", b.onStrike && "font-semibold")}>
                        {b.name}
                        {b.onStrike ? " *" : ""}
                      </span>
                      <span className="font-mono tabular">
                        {b.runs} <span className="text-muted-foreground">({b.balls})</span>
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="text-sm text-muted-foreground">Waiting for batters</div>
                )}
              </div>
              <div className="rounded-lg bg-background/50 p-2.5">
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Bowling</div>
                {current.bowler ? (
                  <div className="flex items-center justify-between text-sm">
                    <span className="truncate">{current.bowler.name}</span>
                    <span className="font-mono tabular">
                      {current.bowler.wickets}/{current.bowler.runs} <span className="text-muted-foreground">({current.bowler.overs})</span>
                    </span>
                  </div>
                ) : (
                  <div className="text-sm text-muted-foreground">—</div>
                )}
                {current.recentDeliveries?.length ? (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {current.recentDeliveries.slice(-12).map((d, i) => (
                      <BallChip key={`${i}-${d}`} v={d} />
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-border/70 p-4 text-sm text-muted-foreground">Match has not started. {data.toss ? "" : "Toss pending."}</div>
      )}

      {data.resultText ? <div className="rounded-lg bg-primary/10 px-3 py-2 text-sm font-medium text-primary">{data.resultText}</div> : null}
    </div>
  );
}
