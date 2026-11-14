"use client";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../ui/table";
import { teamLabel, type TeamsInfo } from "./scoreboard";

export interface ScorecardBatter {
  playerId: string;
  name: string;
  position: number;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number | null;
  status: string;
  dismissalText: string;
  isOnStrike: boolean;
  isAtCrease: boolean;
}

export interface ScorecardBowler {
  playerId: string;
  name: string;
  overs: string;
  balls: number;
  maidens: number;
  runs: number;
  wickets: number;
  economy: number | null;
  dots: number;
  wides: number;
  noBalls: number;
  isBowling: boolean;
}

export interface ScorecardInnings {
  inningsNumber: number;
  battingTeamId: string;
  bowlingTeamId: string;
  isSuperOver: boolean;
  title: string;
  runs: number;
  wickets: number;
  overs: string;
  balls: number;
  runRate: number | null;
  extras: { byes: number; legByes: number; wides: number; noBalls: number; penalties: number; total: number };
  bonusRuns: number;
  penaltyDeductions: number;
  target: number | null;
  targetMethod: string | null;
  requiredRuns: number | null;
  ballsRemaining: number | null;
  requiredRunRate: number | null;
  status: string;
  endReason: string | null;
  batting: ScorecardBatter[];
  didNotBat: { playerId: string; name: string }[];
  bowling: ScorecardBowler[];
  fallOfWickets: { wicketNumber: number; score: number; overs: string; batterId: string; name: string }[];
  partnerships: { wicketNumber: number; runs: number; balls: number; batter1: string; batter2: string }[];
  currentPartnership: { runs: number; balls: number; batter1: string; batter2: string } | null;
  projectedScore: number | null;
}

export interface ScorecardData {
  status: string;
  toss: { wonByTeamId: string; decision: string } | null;
  innings: ScorecardInnings[];
  result: { description: string; winnerTeamId: string | null } | null;
  lastSequence: number;
  warnings: string[];
}

export function Scorecard({ data, match }: { data: ScorecardData; match: TeamsInfo }) {
  if (!data.innings.length) return <p className="text-sm text-muted-foreground">No innings have started yet.</p>;
  return (
    <div className="flex flex-col gap-6">
      {data.innings.map((inn) => (
        <section key={inn.inningsNumber} className="rounded-2xl border border-border/70 bg-card/60">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 px-4 py-3">
            <div>
              <h3 className="font-semibold">
                {teamLabel(match, inn.battingTeamId)} {inn.isSuperOver ? "· Super over" : `· ${ordinal(inn.inningsNumber)} innings`}
              </h3>
              <div className="text-xs text-muted-foreground">
                {inn.status === "in_progress" ? "In progress" : inn.endReason ? `Ended: ${inn.endReason.replace(/_/g, " ")}` : "Completed"}
                {inn.target ? ` · Target ${inn.target}${inn.targetMethod && inn.targetMethod !== "standard" ? ` (${inn.targetMethod.replace(/_/g, " ")})` : ""}` : ""}
              </div>
            </div>
            <div className="font-display text-2xl font-semibold tabular">
              {inn.runs}/{inn.wickets} <span className="text-sm font-normal text-muted-foreground">({inn.overs} ov, RR {inn.runRate ?? "—"})</span>
            </div>
          </header>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[40%]">Batter</TableHead>
                <TableHead></TableHead>
                <TableHead className="text-right">R</TableHead>
                <TableHead className="text-right">B</TableHead>
                <TableHead className="text-right">4s</TableHead>
                <TableHead className="text-right">6s</TableHead>
                <TableHead className="text-right">SR</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {inn.batting.map((b) => (
                <TableRow key={b.playerId}>
                  <TableCell className="font-medium">
                    {b.name}
                    {b.isOnStrike ? " *" : ""}
                  </TableCell>
                  <TableCell className="whitespace-normal text-xs text-muted-foreground">{b.isAtCrease ? (b.isOnStrike ? "batting" : "not out") : b.dismissalText || b.status.replace(/_/g, " ")}</TableCell>
                  <TableCell className="text-right font-mono font-semibold tabular">{b.runs}</TableCell>
                  <TableCell className="text-right font-mono tabular">{b.balls}</TableCell>
                  <TableCell className="text-right font-mono tabular">{b.fours}</TableCell>
                  <TableCell className="text-right font-mono tabular">{b.sixes}</TableCell>
                  <TableCell className="text-right font-mono tabular">{b.strikeRate ?? "—"}</TableCell>
                </TableRow>
              ))}
              <TableRow>
                <TableCell className="font-medium">Extras</TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  b {inn.extras.byes}, lb {inn.extras.legByes}, w {inn.extras.wides}, nb {inn.extras.noBalls}
                  {inn.extras.penalties ? `, pen ${inn.extras.penalties}` : ""}
                </TableCell>
                <TableCell className="text-right font-mono font-semibold tabular">{inn.extras.total}</TableCell>
                <TableCell colSpan={4}></TableCell>
              </TableRow>
              <TableRow className="bg-muted/30">
                <TableCell className="font-semibold">Total</TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  {inn.wickets} wkts, {inn.overs} ov{inn.bonusRuns ? `, bonus +${inn.bonusRuns}` : ""}
                  {inn.penaltyDeductions ? `, deductions −${inn.penaltyDeductions}` : ""}
                </TableCell>
                <TableCell className="text-right font-mono font-semibold tabular">{inn.runs}</TableCell>
                <TableCell colSpan={4}></TableCell>
              </TableRow>
            </TableBody>
          </Table>

          {inn.didNotBat.length ? (
            <div className="border-t border-border/60 px-4 py-2 text-xs text-muted-foreground">
              <b className="text-foreground/80">Did not bat:</b> {inn.didNotBat.map((p) => p.name).join(", ")}
            </div>
          ) : null}
          {inn.fallOfWickets.length ? (
            <div className="border-t border-border/60 px-4 py-2 text-xs text-muted-foreground">
              <b className="text-foreground/80">Fall of wickets:</b> {inn.fallOfWickets.map((f) => `${f.wicketNumber}-${f.score} (${f.name}, ${f.overs} ov)`).join(", ")}
            </div>
          ) : null}

          <div className="border-t border-border/60">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[40%]">Bowler</TableHead>
                  <TableHead className="text-right">O</TableHead>
                  <TableHead className="text-right">M</TableHead>
                  <TableHead className="text-right">R</TableHead>
                  <TableHead className="text-right">W</TableHead>
                  <TableHead className="text-right">Econ</TableHead>
                  <TableHead className="text-right">Dots</TableHead>
                  <TableHead className="text-right">Wd</TableHead>
                  <TableHead className="text-right">Nb</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {inn.bowling.map((b) => (
                  <TableRow key={b.playerId}>
                    <TableCell className="font-medium">
                      {b.name}
                      {b.isBowling ? " *" : ""}
                    </TableCell>
                    <TableCell className="text-right font-mono tabular">{b.overs}</TableCell>
                    <TableCell className="text-right font-mono tabular">{b.maidens}</TableCell>
                    <TableCell className="text-right font-mono tabular">{b.runs}</TableCell>
                    <TableCell className="text-right font-mono font-semibold tabular">{b.wickets}</TableCell>
                    <TableCell className="text-right font-mono tabular">{b.economy ?? "—"}</TableCell>
                    <TableCell className="text-right font-mono tabular">{b.dots}</TableCell>
                    <TableCell className="text-right font-mono tabular">{b.wides}</TableCell>
                    <TableCell className="text-right font-mono tabular">{b.noBalls}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {inn.partnerships.length || inn.currentPartnership ? (
            <div className="border-t border-border/60 px-4 py-3">
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Partnerships</div>
              <div className="flex flex-wrap gap-2 text-xs">
                {inn.partnerships.map((p) => (
                  <span key={p.wicketNumber} className="rounded-md bg-muted/60 px-2 py-1">
                    {p.wicketNumber}: {p.batter1} & {p.batter2} — <b>{p.runs}</b> ({p.balls}b)
                  </span>
                ))}
                {inn.currentPartnership ? (
                  <span className="rounded-md bg-primary/10 px-2 py-1 text-primary">
                    Current: {inn.currentPartnership.batter1} & {inn.currentPartnership.batter2} — <b>{inn.currentPartnership.runs}</b> ({inn.currentPartnership.balls}b)
                  </span>
                ) : null}
              </div>
            </div>
          ) : null}
        </section>
      ))}
      {data.result ? <div className="rounded-xl bg-primary/10 px-4 py-3 text-sm font-medium text-primary">{teamLabel(match, data.result.winnerTeamId)} {data.result.description}</div> : null}
      {data.warnings?.length ? (
        <ul className="rounded-xl border border-gold/30 bg-gold/10 px-4 py-3 text-xs text-gold">
          {data.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function ordinal(n: number) {
  return ["1st", "2nd", "3rd", "4th", "5th", "6th"][n - 1] ?? `${n}th`;
}
