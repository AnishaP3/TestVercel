"use client";

import { MATCH_FORMAT_LABELS, type MatchFormat } from "@smart-cricket/types";
import { CalendarDays, MapPin, Trophy } from "lucide-react";
import Link from "next/link";
import { formatDateTime } from "@/lib/utils";
import { DemoBadge, StatusPill, VerificationBadge } from "../shared";
import { Card } from "../ui/card";
import { teamColor, type ScoreboardData, type TeamsInfo } from "./scoreboard";

export interface MatchListItem extends TeamsInfo {
  id: string;
  title: string | null;
  status: string;
  format: MatchFormat;
  oversPerInnings: number | null;
  scheduledAt: string;
  startedAt: string | null;
  completedAt: string | null;
  groundName: string | null;
  city: string | null;
  country: string | null;
  venueName: string | null;
  teamAId: string;
  teamBId: string;
  tournamentId: string | null;
  tournamentName: string | null;
  resultType: string | null;
  winnerTeamId: string | null;
  resultSummary: string | null;
  verification: string;
  scoreboard: ScoreboardData | null;
  lastSequence: number;
  isDemo: boolean;
  lookingForPlayers?: boolean;
}

function inningsFor(m: MatchListItem, teamId: string) {
  return m.scoreboard?.innings?.filter((i) => i.battingTeamId === teamId && !i.isSuperOver) ?? [];
}

function scoreText(m: MatchListItem, teamId: string): string {
  const inns = inningsFor(m, teamId);
  if (!inns.length) return m.status === "scheduled" || m.status === "draft" ? "" : "yet to bat";
  return inns.map((i) => `${i.runs}/${i.wickets} (${i.overs})`).join(" & ");
}

export function MatchCard({ match: m }: { match: MatchListItem }) {
  const live = ["live", "toss", "innings_break", "interrupted"].includes(m.status);
  const current = m.scoreboard?.innings?.find((i) => i.status === "in_progress");
  return (
    <Link href={`/matches/${m.id}`} className="block">
      <Card className="p-4 transition-colors hover:border-primary/40">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill status={m.status} />
            <span>{MATCH_FORMAT_LABELS[m.format] ?? m.format}{m.oversPerInnings ? ` · ${m.oversPerInnings} ov` : ""}</span>
            {m.tournamentName ? (
              <span className="inline-flex items-center gap-1">
                <Trophy className="size-3" /> {m.tournamentName}
              </span>
            ) : null}
            <DemoBadge isDemo={m.isDemo} />
          </div>
          <span className="inline-flex items-center gap-1">
            <CalendarDays className="size-3" /> {formatDateTime(m.scheduledAt)}
          </span>
        </div>
        <div className="grid gap-2">
          {[m.teamAId, m.teamBId].map((teamId) => {
            const name = teamId === m.teamAId ? m.teamAName : m.teamBName;
            const short = teamId === m.teamAId ? m.teamAShort : m.teamBShort;
            const winner = m.winnerTeamId === teamId;
            const batting = current?.battingTeamId === teamId;
            return (
              <div key={teamId} className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-md text-[10px] font-bold text-white" style={{ background: teamColor(m, teamId) }}>
                    {short ?? name.slice(0, 3).toUpperCase()}
                  </span>
                  <span className={winner ? "truncate font-semibold" : "truncate"}>{name}</span>
                  {batting && live ? <span className="text-[10px] font-semibold uppercase text-live">batting</span> : null}
                </div>
                <span className={`shrink-0 font-mono text-sm tabular ${winner ? "font-semibold" : "text-foreground/80"}`}>{scoreText(m, teamId)}</span>
              </div>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1 truncate">
            <MapPin className="size-3" /> {m.venueName ?? m.groundName ?? "Venue TBC"}
            {m.city ? `, ${m.city}` : ""}
          </span>
          {m.resultSummary ? <span className="font-medium text-primary">{m.resultSummary}</span> : live && current?.target ? <span className="text-live">need {current.requiredRuns} off {current.ballsRemaining}</span> : <VerificationBadge level={m.verification} />}
        </div>
      </Card>
    </Link>
  );
}
