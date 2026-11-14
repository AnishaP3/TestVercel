"use client";

import { MATCH_FORMAT_LABELS } from "@smart-cricket/types";
import { CalendarDays, ClipboardList, MapPin, Radio, Share2, ShieldCheck, Sparkles, Trophy, Users } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { DlsPanel } from "@/components/matches/dls-panel";
import type { MatchListItem } from "@/components/matches/match-card";
import { Scoreboard, teamLabel, type ScoreboardData } from "@/components/matches/scoreboard";
import { Scorecard, type ScorecardData } from "@/components/matches/scorecard";
import { DemoBadge, EmptyState, ErrorState, ListSkeleton, LiveDot, PageHeader, VerificationBadge } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Avatar } from "@/components/ui/misc";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth/context";
import { useApi, useEventStream } from "@/lib/hooks";
import { formatDateTime } from "@/lib/utils";

export interface MatchDetail extends MatchListItem {
  isPublic: boolean;
  skillLevel: string | null;
  createdBy: string | null;
  config: Record<string, unknown>;
  players: { teamId: string; playerId: string; fullName: string; avatarUrl: string | null; isPlayingXi: boolean; isCaptain: boolean; isWicketkeeper: boolean; battingOrder: number | null; primaryRole: string | null; confirmed: boolean }[];
  officials: { userId: string; role: string; fullName: string; accepted: boolean }[];
  scoringSession: { scorerId: string; scorerName: string; heartbeatAt: string } | null;
  summary: Record<string, unknown> | null;
  viewer: { canScore: boolean; canManage: boolean; isParticipant: boolean };
}

interface CommentaryLine {
  sequence: number;
  inningsNumber: number;
  label: string;
  text: string;
  kind: string;
}

interface SummaryData {
  headline: string;
  paragraphs: string[];
  aiGenerated: boolean;
  model: string | null;
  aiAvailable: boolean;
  facts: { awards?: Record<string, string | null> };
}

const LIVE_STATES = new Set(["toss", "live", "innings_break", "interrupted"]);

export default function MatchPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const match = useApi<MatchDetail>(`/matches/${id}`, { deps: [user?.id] });
  const [tick, setTick] = useState(0);

  const onEvent = useCallback(
    (payload: unknown) => {
      const p = payload as { scoreboard?: ScoreboardData; status?: string; sequence?: number };
      match.setData((prev) => (prev ? { ...prev, scoreboard: p.scoreboard ?? prev.scoreboard, status: p.status ?? prev.status, lastSequence: p.sequence ?? prev.lastSequence } : prev));
      setTick((t) => t + 1);
    },
    [match],
  );

  const isLive = match.data ? LIVE_STATES.has(match.data.status) : false;
  const connected = useEventStream(match.data && isLive ? `/matches/${id}/stream` : null, (_type, data) => onEvent(data));
  const streamStatus: "connecting" | "open" | "closed" = connected ? "open" : "connecting";

  if (match.loading && !match.data) return <ListSkeleton rows={4} />;
  if (match.error || !match.data) return <ErrorState error={match.error ?? new Error("Match not found")} onRetry={match.refetch} />;
  const m = match.data;

  return (
    <>
      <PageHeader
        back={{ href: "/matches", label: "All matches" }}
        eyebrow={
          <span className="flex items-center gap-2">
            {MATCH_FORMAT_LABELS[m.format] ?? m.format}
            {m.oversPerInnings ? ` · ${m.oversPerInnings} overs` : ""}
            {m.tournamentName ? (
              <Link href={`/tournaments/${m.tournamentId}`} className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">
                <Trophy className="size-3" /> {m.tournamentName}
              </Link>
            ) : null}
          </span>
        }
        title={
          <span className="flex flex-wrap items-center gap-2">
            {m.teamAName} <span className="text-muted-foreground">v</span> {m.teamBName}
            <DemoBadge isDemo={m.isDemo} />
          </span>
        }
        description={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1">
              <CalendarDays className="size-3.5" /> {formatDateTime(m.scheduledAt)}
            </span>
            <span className="inline-flex items-center gap-1">
              <MapPin className="size-3.5" /> {m.venueName ?? m.groundName ?? "Venue TBC"}
              {m.city ? `, ${m.city}` : ""}
            </span>
            <VerificationBadge level={m.verification} />
          </span>
        }
        actions={
          <>
            {isLive ? (
              <Badge variant={streamStatus === "open" ? "live" : "muted"} className="h-8 px-3">
                {streamStatus === "open" ? <LiveDot className="size-2" /> : <Radio />} {streamStatus === "open" ? "Live updates on" : streamStatus === "connecting" ? "Connecting…" : "Reconnecting…"}
              </Badge>
            ) : null}
            {m.viewer.canScore && !["completed", "abandoned", "no_result", "cancelled"].includes(m.status) ? (
              <Button asChild>
                <Link href={`/matches/${m.id}/score`}>
                  <ClipboardList /> Open scoring console
                </Link>
              </Button>
            ) : null}
            {m.isPublic ? <ShareButton title={`${m.teamAName} v ${m.teamBName}`} /> : null}
            {m.viewer.canManage && m.status === "completed" ? <VerifyButton matchId={m.id} onDone={match.refetch} /> : null}
            {m.viewer.isParticipant && ["live", "innings_break", "interrupted", "completed", "no_result", "abandoned"].includes(m.status) ? <DisputeDialog matchId={m.id} /> : null}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
        <div className="flex flex-col gap-6">
          <Card>
            <CardContent className="p-4">{m.scoreboard ? <Scoreboard data={m.scoreboard} match={m} /> : <p className="text-sm text-muted-foreground">Scoring has not started.</p>}</CardContent>
          </Card>

          <Tabs defaultValue="scorecard">
            <TabsList>
              <TabsTrigger value="scorecard">Scorecard</TabsTrigger>
              <TabsTrigger value="commentary">Commentary</TabsTrigger>
              <TabsTrigger value="summary">Summary</TabsTrigger>
              <TabsTrigger value="dls">DLS / Interruptions</TabsTrigger>
              <TabsTrigger value="squads">Squads</TabsTrigger>
            </TabsList>
            <TabsContent value="scorecard">
              <ScorecardTab id={m.id} match={m} tick={tick} />
            </TabsContent>
            <TabsContent value="commentary">
              <CommentaryTab id={m.id} tick={tick} />
            </TabsContent>
            <TabsContent value="summary">
              <SummaryTab id={m.id} status={m.status} />
            </TabsContent>
            <TabsContent value="dls">
              <DlsPanel matchId={m.id} canManage={m.viewer.canScore || m.viewer.canManage} status={m.status} />
            </TabsContent>
            <TabsContent value="squads">
              <Squads m={m} />
            </TabsContent>
          </Tabs>
        </div>

        <aside className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <ShieldCheck className="size-4 text-primary" /> Match officials
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2 text-sm">
              {m.officials.length ? (
                m.officials.map((o) => (
                  <div key={`${o.userId}-${o.role}`} className="flex items-center justify-between">
                    <span>{o.fullName}</span>
                    <span className="text-xs capitalize text-muted-foreground">
                      {o.role}
                      {o.accepted ? "" : " (pending)"}
                    </span>
                  </div>
                ))
              ) : (
                <span className="text-muted-foreground">No officials assigned</span>
              )}
              {m.scoringSession ? (
                <div className="mt-1 rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                  Scoring console held by <b className="text-foreground">{m.scoringSession.scorerName}</b>
                </div>
              ) : null}
            </CardContent>
          </Card>
          {m.status === "completed" && user && m.players.some((p) => p.playerId === user.id) ? <SportsmanshipCard m={m} userId={user.id} /> : null}
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Details</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Status</dt>
              <dd className="capitalize">{m.status.replace(/_/g, " ")}</dd>
              <dt className="text-muted-foreground">Visibility</dt>
              <dd>{m.isPublic ? "Public" : "Private"}</dd>
              <dt className="text-muted-foreground">Skill level</dt>
              <dd className="capitalize">{m.skillLevel ?? "—"}</dd>
              <dt className="text-muted-foreground">Looking for players</dt>
              <dd>{m.lookingForPlayers ? "Yes" : "No"}</dd>
              <dt className="text-muted-foreground">Events logged</dt>
              <dd className="font-mono">{m.lastSequence}</dd>
              <dt className="text-muted-foreground">Result</dt>
              <dd>{m.resultSummary ?? "—"}</dd>
            </CardContent>
          </Card>
        </aside>
      </div>
    </>
  );
}

function ScorecardTab({ id, match, tick }: { id: string; match: MatchDetail; tick: number }) {
  const { data, error, loading, refetch: reload } = useApi<ScorecardData>(`/matches/${id}/scorecard`, { deps: [tick] });
  if (loading && !data) return <ListSkeleton rows={3} />;
  if (error || !data) return <ErrorState error={error} onRetry={reload} />;
  return <Scorecard data={data} match={match} />;
}

function CommentaryTab({ id, tick }: { id: string; tick: number }) {
  const { data, error, loading, refetch: reload } = useApi<CommentaryLine[]>(`/matches/${id}/commentary`, { query: { limit: 120 }, deps: [tick] });
  if (loading && !data) return <ListSkeleton rows={3} />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data?.length) return <EmptyState title="No commentary yet" description="Ball-by-ball commentary is generated from the scoring log as deliveries are recorded." />;
  return (
    <ol className="flex flex-col divide-y divide-border/60 rounded-2xl border border-border/70 bg-card/60">
      {data.map((c) => (
        <li key={c.sequence} className="flex gap-3 px-4 py-2.5 text-sm">
          <span className={`w-12 shrink-0 font-mono text-xs ${c.kind === "wicket" ? "text-live" : c.kind === "boundary" ? "text-primary" : "text-muted-foreground"}`}>{c.label}</span>
          <span className={c.kind === "wicket" ? "font-medium" : ""}>{c.text}</span>
        </li>
      ))}
    </ol>
  );
}

function SummaryTab({ id, status }: { id: string; status: string }) {
  const { data, error, loading, refetch: reload } = useApi<SummaryData>(`/matches/${id}/summary`, { deps: [status] });
  if (loading && !data) return <ListSkeleton rows={2} />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return null;
  return (
    <Card>
      <CardContent className="p-5">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Badge variant={data.aiGenerated ? "gold" : "secondary"}>
            <Sparkles /> {data.aiGenerated ? `AI-generated (${data.model})` : "Engine-generated summary"}
          </Badge>
          {!data.aiAvailable ? <span className="text-xs text-muted-foreground">No generative model configured — this summary is built deterministically from the scoring log.</span> : null}
        </div>
        <h3 className="text-lg font-semibold">{data.headline}</h3>
        <div className="mt-3 space-y-3 text-sm text-foreground/90">
          {data.paragraphs.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
        {data.facts?.awards ? (
          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            {Object.entries(data.facts.awards)
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <div key={k} className="rounded-lg border border-border/60 bg-background/40 px-3 py-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{k.replace(/([A-Z])/g, " $1")}</div>
                  <div className="text-sm font-medium">{v}</div>
                </div>
              ))}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function Squads({ m }: { m: MatchDetail }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {[m.teamAId, m.teamBId].map((teamId) => {
        const squad = m.players.filter((p) => p.teamId === teamId);
        return (
          <Card key={teamId}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <Users className="size-4 text-primary" /> {teamLabel(m, teamId)}
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-1.5">
              {squad.length ? (
                squad.map((p) => (
                  <Link key={p.playerId} href={`/players/${p.playerId}`} className="flex items-center gap-2 rounded-md px-1 py-1 text-sm hover:bg-accent">
                    <Avatar name={p.fullName} src={p.avatarUrl} size="sm" />
                    <span className="truncate">{p.fullName}</span>
                    <span className="ml-auto flex gap-1 text-[10px] font-semibold uppercase text-muted-foreground">
                      {p.isCaptain ? <span className="rounded bg-muted px-1">C</span> : null}
                      {p.isWicketkeeper ? <span className="rounded bg-muted px-1">WK</span> : null}
                      {!p.isPlayingXi ? <span className="rounded bg-muted px-1">sub</span> : null}
                    </span>
                  </Link>
                ))
              ) : (
                <span className="text-sm text-muted-foreground">Squad not announced</span>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

/** Participants rate the opposition's sportsmanship after a completed match (one rating per rater per match; re-submitting updates it). */
function SportsmanshipCard({ m, userId }: { m: MatchDetail; userId: string }) {
  const myTeamId = m.players.find((p) => p.playerId === userId)?.teamId ?? null;
  const opposition = myTeamId === m.teamAId ? { id: m.teamBId, name: m.teamBName } : { id: m.teamAId, name: m.teamAName };
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  if (!myTeamId) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <Sparkles className="size-4 text-primary" /> Rate {opposition.name}&apos;s sportsmanship
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        {done ? (
          <p className="text-muted-foreground">Thanks — your rating has been recorded. Sportsmanship is aggregated per team (average and count) and never affects statistics.</p>
        ) : (
          <>
            <div className="flex gap-1" role="radiogroup" aria-label="Sportsmanship rating">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? "s" : ""}`} onClick={() => setRating(n)} className={`size-9 rounded-md border text-base transition-colors ${n <= rating ? "border-primary/60 bg-primary/15 text-primary" : "border-border text-muted-foreground hover:text-foreground"}`}>
                  ★
                </button>
              ))}
            </div>
            <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} rows={2} placeholder="Optional comment (visible to administrators and the rated team's captain)" className="w-full rounded-md border border-input bg-background/60 px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50" />
            <Button
              size="sm"
              disabled={!rating}
              loading={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await api.post("/sportsmanship", { matchId: m.id, ratedTeamId: opposition.id, rating, comment: comment.trim() || undefined });
                  toast.success("Sportsmanship rating saved");
                  setDone(true);
                } catch (err) {
                  toast.error(errorMessage(err));
                } finally {
                  setBusy(false);
                }
              }}
            >
              Submit rating
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}

/** Share the public match page: native share sheet where available, otherwise copy the link. */
function ShareButton({ title }: { title: string }) {
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={async () => {
        const url = window.location.href;
        try {
          if (typeof navigator.share === "function") {
            await navigator.share({ title: `${title} — SMART CRICKET`, url });
            return;
          }
          await navigator.clipboard.writeText(url);
          toast.success("Link copied");
        } catch (err) {
          if ((err as { name?: string })?.name === "AbortError") return;
          toast.error("Could not share this page");
        }
      }}
    >
      <Share2 /> Share
    </Button>
  );
}

const DISPUTE_CATEGORIES = ["scoring_error", "result", "conduct", "eligibility", "other"] as const;

/** Participants raise a dispute; administrators review it in the admin console. The scorecard is never edited here. */
function DisputeDialog({ matchId }: { matchId: string }) {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<(typeof DISPUTE_CATEGORIES)[number]>("scoring_error");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm">
          Raise a dispute
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Raise a dispute</DialogTitle>
          <DialogDescription>Administrators review disputes and record a resolution. Scoring corrections are still made by the scorer as new events — nothing here edits the scorecard.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (description.trim().length < 10) {
              setError("Describe the issue in at least 10 characters");
              return;
            }
            setBusy(true);
            setError(null);
            try {
              await api.post("/disputes", { matchId, category, description: description.trim() });
              toast.success("Dispute raised — administrators have been notified");
              setOpen(false);
              setDescription("");
            } catch (err) {
              toast.error(errorMessage(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label="Category">
            <NativeSelect value={category} onChange={(e) => setCategory(e.target.value as (typeof DISPUTE_CATEGORIES)[number])}>
              {DISPUTE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c.replace(/_/g, " ")}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="What happened?" required error={error ?? undefined} hint="Include the over/ball or the specific entry you believe is wrong.">
            <Textarea rows={4} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={4000} />
          </Field>
          <div className="flex justify-end">
            <Button type="submit" loading={busy}>
              Submit dispute
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function VerifyButton({ matchId, onDone }: { matchId: string; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="outline"
      loading={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await api.post(`/matches/${matchId}/verify`, { level: "organizer_verified" });
          toast.success("Match marked organiser-verified");
          onDone();
        } catch (err) {
          toast.error(errorMessage(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      <ShieldCheck /> Verify result
    </Button>
  );
}
