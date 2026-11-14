import Link from "next/link";
import { CalendarDays, MapPin, Trophy } from "lucide-react";
import { Badge, DemoBadge, LiveBadge } from "@/components/ui/badge";
import { cn, formatDateTime, humanize } from "@/lib/utils";
import type { MatchCard as MatchCardData, ScoreboardInnings } from "@/lib/types";

const LIVE_STATUSES = new Set(["toss", "live", "innings_break", "interrupted"]);
export const isLiveStatus = (s: string) => LIVE_STATUSES.has(s);

export function TeamMark({ name, short, color, logo, size = "md" }: { name: string; short?: string | null; color?: string | null; logo?: string | null; size?: "sm" | "md" | "lg" }) {
  const sizes = { sm: "size-7 text-[10px]", md: "size-9 text-xs", lg: "size-12 text-sm" };
  if (logo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={logo} alt={name} className={cn("rounded-full object-cover ring-1 ring-border", sizes[size])} />;
  }
  return (
    <span className={cn("inline-flex shrink-0 items-center justify-center rounded-full font-bold tracking-tight text-white ring-1 ring-white/10", sizes[size])} style={{ background: color ?? "oklch(0.35 0.03 262)" }} aria-hidden>
      {(short ?? name).replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase()}
    </span>
  );
}

export function inningsForTeam(m: MatchCardData, teamId: string): ScoreboardInnings[] {
  return (m.scoreboard?.innings ?? []).filter((i) => i.battingTeamId === teamId && !i.isSuperOver);
}

export function scoreText(innings: ScoreboardInnings[]): string | null {
  if (!innings.length) return null;
  return innings.map((i) => `${i.runs}/${i.wickets}${i.status === "in_progress" ? "*" : ""}`).join(" & ");
}

export function oversText(innings: ScoreboardInnings[]): string | null {
  const current = innings.find((i) => i.status === "in_progress") ?? innings[innings.length - 1];
  return current ? `${current.overs} ov` : null;
}

export function statusLabel(m: MatchCardData): { label: string; variant: "live" | "success" | "muted" | "warning" | "destructive" | "outline" } {
  switch (m.status) {
    case "scheduled":
      return { label: "Upcoming", variant: "outline" };
    case "toss":
      return { label: "Toss", variant: "live" };
    case "live":
      return { label: "Live", variant: "live" };
    case "innings_break":
      return { label: "Innings break", variant: "warning" };
    case "interrupted":
      return { label: "Interrupted", variant: "warning" };
    case "completed":
      return { label: "Result", variant: "success" };
    case "abandoned":
    case "no_result":
      return { label: humanize(m.status), variant: "muted" };
    case "cancelled":
      return { label: "Cancelled", variant: "destructive" };
    default:
      return { label: humanize(m.status), variant: "muted" };
  }
}

function TeamRow({ m, teamId, name, short, color, logo }: { m: MatchCardData; teamId: string; name: string; short: string | null; color: string | null; logo: string | null }) {
  const inns = inningsForTeam(m, teamId);
  const score = scoreText(inns);
  const batting = inns.some((i) => i.status === "in_progress");
  const won = m.winnerTeamId === teamId;
  return (
    <div className={cn("flex items-center justify-between gap-3", m.status === "completed" && !won && m.winnerTeamId ? "opacity-60" : "")}>
      <div className="flex min-w-0 items-center gap-2.5">
        <TeamMark name={name} short={short} color={color} logo={logo} size="sm" />
        <span className="truncate text-sm font-semibold">{name}</span>
        {batting ? <span className="size-1.5 rounded-full bg-live animate-pulse-live" title="Batting" /> : null}
      </div>
      <div className="flex shrink-0 items-baseline gap-1.5 tabular">
        <span className={cn("text-base font-bold", score ? "" : "text-muted-foreground")}>{score ?? "—"}</span>
        {oversText(inns) ? <span className="text-xs text-muted-foreground">({oversText(inns)})</span> : null}
      </div>
    </div>
  );
}

export function MatchCard({ match: m, className, compact }: { match: MatchCardData; className?: string; compact?: boolean }) {
  const status = statusLabel(m);
  const current = m.scoreboard?.innings?.find((i) => i.status === "in_progress");
  const chase = current?.target ? `Need ${current.requiredRuns} off ${current.ballsRemaining} · RRR ${current.requiredRunRate ?? "—"}` : null;
  return (
    <Link href={`/matches/${m.id}`} className={cn("group block rounded-xl border border-border bg-card p-4 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-[0_12px_30px_-16px_oklch(0.78_0.2_145/0.5)]", className)}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
          <Badge variant="muted">{m.format.toUpperCase()}</Badge>
          {m.tournamentName ? (
            <span className="flex min-w-0 items-center gap-1 truncate">
              <Trophy className="size-3 shrink-0" />
              <span className="truncate">{m.tournamentName}</span>
            </span>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {m.isDemo ? <DemoBadge /> : null}
          {isLiveStatus(m.status) ? <LiveBadge label={status.label} /> : <Badge variant={status.variant}>{status.label}</Badge>}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <TeamRow m={m} teamId={m.teamAId} name={m.teamAName} short={m.teamAShort} color={m.teamAColor} logo={m.teamALogo} />
        <TeamRow m={m} teamId={m.teamBId} name={m.teamBName} short={m.teamBShort} color={m.teamBColor} logo={m.teamBLogo} />
      </div>
      <div className="mt-3 flex items-center justify-between gap-3 border-t border-border/70 pt-3 text-xs text-muted-foreground">
        <span className="truncate">
          {m.resultSummary ? <span className="font-medium text-foreground">{m.resultSummary}</span> : chase ? <span className="font-medium text-foreground">{chase}</span> : m.status === "scheduled" ? (
            <span className="inline-flex items-center gap-1">
              <CalendarDays className="size-3" />
              {formatDateTime(m.scheduledAt)}
            </span>
          ) : (
            humanize(m.status)
          )}
        </span>
        {!compact && (m.venueName || m.groundName || m.city) ? (
          <span className="inline-flex shrink-0 items-center gap-1 truncate">
            <MapPin className="size-3" />
            <span className="max-w-40 truncate">{m.venueName ?? m.groundName ?? m.city}</span>
          </span>
        ) : null}
      </div>
    </Link>
  );
}

export function MatchCardGrid({ matches, className, emptyLabel }: { matches: MatchCardData[]; className?: string; emptyLabel?: string }) {
  if (!matches.length) return emptyLabel ? <p className="text-sm text-muted-foreground">{emptyLabel}</p> : null;
  return (
    <div className={cn("grid gap-3 sm:grid-cols-2 xl:grid-cols-3", className)}>
      {matches.map((m) => (
        <MatchCard key={m.id} match={m} />
      ))}
    </div>
  );
}
