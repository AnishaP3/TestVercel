"use client";

import * as React from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatTile } from "@/components/shared/states";
import type { CareerStats } from "@/lib/types";
import { ballsToOvers, formatDate, humanize } from "@/lib/utils";

export const VERIFICATION_LABEL: Record<string, string> = {
  self_reported: "Self-reported",
  scorer_verified: "Scorer-verified",
  organizer_verified: "Organiser-verified",
  officially_certified: "Officially certified",
};

export function VerificationBadge({ level }: { level: string }) {
  const variant = level === "officially_certified" ? "gold" : level === "organizer_verified" || level === "scorer_verified" ? "success" : "muted";
  return (
    <Badge variant={variant} title="Verification level of the underlying scorecards">
      {VERIFICATION_LABEL[level] ?? humanize(level)}
    </Badge>
  );
}

/** Formats a nullable ratio the way scorecards do ("—" when undefined, e.g. no dismissals yet). */
export function ratio(value: number | null | undefined, digits = 2): string {
  return value === null || value === undefined || Number.isNaN(value) ? "—" : value.toFixed(digits);
}
export function strikeRate(runs: number, balls: number): string {
  return balls > 0 ? ((runs / balls) * 100).toFixed(1) : "—";
}
export function economy(runsConceded: number, balls: number): string {
  return balls > 0 ? (runsConceded / (balls / 6)).toFixed(2) : "—";
}

export function CareerStatTiles({ stats, compact }: { stats: CareerStats | null | undefined; compact?: boolean }) {
  if (!stats || stats.matches === 0) return null;
  const b = stats.batting;
  const w = stats.bowling;
  const f = stats.fielding;
  return (
    <div className={compact ? "grid grid-cols-2 gap-3 sm:grid-cols-4" : "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6"}>
      <StatTile label="Matches" value={stats.matches} hint={stats.playerOfTheMatchAwards ? `${stats.playerOfTheMatchAwards}× Player of the Match` : undefined} />
      <StatTile label="Runs" value={b.runs} hint={`HS ${b.highestScore}${b.highestScoreNotOut ? "*" : ""} · ${b.fifties}×50 · ${b.hundreds}×100`} accent="primary" />
      <StatTile label="Bat avg / SR" value={`${ratio(b.average)} / ${ratio(b.strikeRate, 1)}`} hint={`${b.innings} inns · ${b.notOuts} not out`} />
      <StatTile label="Wickets" value={w.wickets} hint={w.wickets > 0 ? `Best ${w.bestFiguresWickets}/${w.bestFiguresRuns ?? 0} · Avg ${ratio(w.average)}` : `${ballsToOvers(w.balls)} overs bowled`} />
      {!compact ? <StatTile label="Economy" value={ratio(w.economy)} hint={`${w.maidens} maidens · ${w.fiveWicketHauls}×5w`} /> : null}
      {!compact ? <StatTile label="Fielding" value={f.catches + f.runOutsDirect + f.runOutsAssisted + f.stumpings} hint={`${f.catches} ct · ${f.runOutsDirect + f.runOutsAssisted} RO · ${f.stumpings} st`} accent="gold" /> : null}
    </div>
  );
}

const tooltipStyle = { background: "oklch(0.2 0.03 255)", border: "1px solid oklch(0.3 0.03 255)", borderRadius: 8, fontSize: 12 };

export interface PerformancePoint {
  matchId: string;
  matchDate: string;
  runs: number;
  ballsFaced: number;
  wickets: number;
  runsConceded: number;
  ballsBowled: number;
  totalPoints: number;
  batted: boolean;
  bowled: boolean;
  notOut: boolean;
}

export function PerformanceCharts({ points }: { points: PerformancePoint[] }) {
  const data = [...points].sort((a, b) => a.matchDate.localeCompare(b.matchDate)).map((p, i) => ({ ...p, idx: i + 1, label: formatDate(p.matchDate, { month: "short", day: "numeric" }), sr: p.ballsFaced ? Math.round((p.runs / p.ballsFaced) * 100) : 0 }));
  if (data.length === 0) return null;
  const batting = data.filter((d) => d.batted);
  const bowling = data.filter((d) => d.bowled);
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">Runs per innings</CardTitle>
        </CardHeader>
        <CardContent className="h-44 p-2">
          <ResponsiveContainer>
            <BarChart data={batting}>
              <CartesianGrid vertical={false} stroke="oklch(0.3 0.03 255 / 50%)" />
              <XAxis dataKey="label" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false} width={28} />
              <Tooltip contentStyle={tooltipStyle} formatter={(v: number, _n, item) => [`${v}${item.payload.notOut ? "*" : ""} (${item.payload.ballsFaced}b)`, "Runs"]} />
              <Bar dataKey="runs" fill="var(--primary)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">Wickets & economy</CardTitle>
        </CardHeader>
        <CardContent className="h-44 p-2">
          {bowling.length ? (
            <ResponsiveContainer>
              <LineChart data={bowling.map((d) => ({ ...d, econ: d.ballsBowled ? +(d.runsConceded / (d.ballsBowled / 6)).toFixed(2) : 0 }))}>
                <CartesianGrid vertical={false} stroke="oklch(0.3 0.03 255 / 50%)" />
                <XAxis dataKey="label" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="w" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} width={24} allowDecimals={false} />
                <YAxis yAxisId="e" orientation="right" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} width={28} />
                <Tooltip contentStyle={tooltipStyle} />
                <Line yAxisId="w" type="monotone" dataKey="wickets" stroke="var(--primary)" strokeWidth={2} dot={{ r: 3 }} name="Wickets" />
                <Line yAxisId="e" type="monotone" dataKey="econ" stroke="var(--gold)" strokeWidth={2} dot={false} name="Economy" />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <p className="flex h-full items-center justify-center text-xs text-muted-foreground">No bowling in this period</p>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">Performance points</CardTitle>
        </CardHeader>
        <CardContent className="h-44 p-2">
          <ResponsiveContainer>
            <AreaChart data={data}>
              <defs>
                <linearGradient id="pts" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.5} />
                  <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="oklch(0.3 0.03 255 / 50%)" />
              <XAxis dataKey="label" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false} width={28} />
              <Tooltip contentStyle={tooltipStyle} />
              <Area type="monotone" dataKey="totalPoints" stroke="var(--primary)" fill="url(#pts)" strokeWidth={2} name="Points" />
            </AreaChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
    </div>
  );
}
