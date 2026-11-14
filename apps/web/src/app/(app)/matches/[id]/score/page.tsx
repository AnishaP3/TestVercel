"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { MATCH_FORMAT_LABELS } from "@smart-cricket/types";
import { currentInnings } from "@smart-cricket/cricket-engine";
import { CheckCircle2, ClipboardList, Lock, Radio, Settings2, ShieldCheck, Wifi, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ErrorState, ListSkeleton, Notice, PageHeader } from "@/components/shared/states";
import { DemoBadge, StatusPill } from "@/components/shared";
import { Scorecard, type ScorecardData } from "@/components/matches/scorecard";
import { DlsPanel } from "@/components/matches/dls-panel";
import { useScoring } from "@/components/scoring/use-scoring";
import { LivePanel } from "@/components/scoring/live-panel";
import { BatterPicker, BowlerPicker, InningsStartPanel, TossPanel, phaseFor, useWarningsConfirm } from "@/components/scoring/phase-panels";
import { DeliveryPad } from "@/components/scoring/delivery-pad";
import { IncidentActions } from "@/components/scoring/incidents";
import { EventLog, type RawEvent } from "@/components/scoring/event-log";
import { useApi } from "@/lib/hooks";
import { errorMessage } from "@/lib/api";
import { formatDateTime, relativeTime } from "@/lib/utils";

export default function ScoringConsolePage() {
  const { id } = useParams<{ id: string }>();
  const ctl = useScoring(id);
  const { confirmWarnings, dialog: warningsDialog } = useWarningsConfirm();
  const [midOverChange, setMidOverChange] = React.useState(false);
  const events = useApi<RawEvent[]>(ctl.match ? `/matches/${id}/events` : null, { query: { limit: 2000 }, deps: [ctl.tick] });

  if (ctl.loading && !ctl.state) return <ListSkeleton rows={5} />;
  if (ctl.error || !ctl.match || !ctl.state) return <ErrorState message={errorMessage(ctl.error, "Could not load this match — check that the API is running")} retry={() => void ctl.refetch()} />;

  const m = ctl.match;
  const state = ctl.state;
  const inn = currentInnings(state);
  const phase = phaseFor(state);
  const sess = ctl.session;

  return (
    <>
      <PageHeader
        eyebrow={
          <span className="flex items-center gap-2">
            <Link href={`/matches/${m.id}`} className="hover:text-foreground">
              Match
            </Link>
            <span>·</span>
            <span>{MATCH_FORMAT_LABELS[m.format] ?? m.format}</span>
            {m.oversPerInnings ? <span>· {m.oversPerInnings} overs</span> : null}
            <span>· {formatDateTime(m.scheduledAt)}</span>
          </span>
        }
        title={
          <span className="flex flex-wrap items-center gap-2">
            <ClipboardList className="size-6 text-primary" /> Scoring console <DemoBadge isDemo={m.isDemo} />
          </span>
        }
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-medium text-foreground">
              {m.teamAName} v {m.teamBName}
            </span>
            <StatusPill status={state.status} />
            <span className="font-mono text-xs">#{ctl.lastSequence}</span>
            {phase !== "finished" ? (
              <span className="inline-flex items-center gap-1 text-xs">
                {ctl.connected ? <Wifi className="size-3.5 text-primary" /> : <WifiOff className="size-3.5 text-muted-foreground" />}
                {ctl.connected ? "live sync on" : "reconnecting…"}
              </span>
            ) : null}
          </span>
        }
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href={`/matches/${m.id}/setup`}>
                <Settings2 /> Setup
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href={`/matches/${m.id}`}>Public match page</Link>
            </Button>
            {sess.mode === "scorer" ? (
              <Badge variant="live" className="h-8 px-3">
                <Radio /> You hold the console
              </Badge>
            ) : null}
          </>
        }
      />

      {sess.mode === "held_by_other" ? (
        <Notice tone="warning" title={`Console held by ${sess.holderName ?? "another scorer"}`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>
              Only one device records at a time. You can watch here, or take over if the other scorer has stopped
              {m.scoringSession ? ` (last heartbeat ${relativeTime(m.scoringSession.heartbeatAt)})` : ""}.
            </span>
            <Button size="sm" variant="gold" loading={ctl.busy} onClick={() => ctl.claim(true)}>
              Take over scoring
            </Button>
          </div>
        </Notice>
      ) : null}
      {sess.mode === "viewer" || sess.mode === "forbidden" ? (
        <Notice tone="info" title="Read-only view">
          <span className="inline-flex items-center gap-1.5">
            <Lock className="size-3.5" /> Only assigned scorers, the match creator, team managers or tournament organisers can record events.
            {m.scoringSession ? ` ${m.scoringSession.scorerName} is scoring this match.` : ""}
          </span>
        </Notice>
      ) : null}
      {sess.mode === "claiming" ? <Notice tone="info">Claiming the scoring console…</Notice> : null}
      {state.warnings.length ? (
        <Notice tone="warning" title="Engine notes on this match's log">
          <ul className="list-disc pl-4">
            {state.warnings.slice(-5).map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </Notice>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
        <div className="flex flex-col gap-4">
          <Card>
            <CardContent className="p-4">
              <LivePanel ctl={ctl} />
            </CardContent>
          </Card>

          {phase === "toss" ? <TossPanel ctl={ctl} confirmWarnings={confirmWarnings} /> : null}
          {phase === "innings_start" ? <InningsStartPanel ctl={ctl} confirmWarnings={confirmWarnings} /> : null}
          {phase === "batters" && inn ? <BatterPicker ctl={ctl} inn={inn} confirmWarnings={confirmWarnings} /> : null}
          {phase === "bowler" && inn ? <BowlerPicker ctl={ctl} inn={inn} confirmWarnings={confirmWarnings} /> : null}
          {phase === "delivery" && inn ? (
            midOverChange ? (
              <BowlerPicker ctl={ctl} inn={inn} confirmWarnings={confirmWarnings} midOver onDone={() => setMidOverChange(false)} />
            ) : (
              <DeliveryPad ctl={ctl} inn={inn} confirmWarnings={confirmWarnings} onChangeBowler={() => setMidOverChange(true)} />
            )
          ) : null}
          {phase === "interrupted" && inn ? (
            <Notice tone="warning" title="Play is interrupted">
              Deliveries cannot be recorded until play resumes. Use <b>Resume play</b> below (enter revised overs if announced). If a revised target has been officially adopted, record it in the DLS tab — it is never calculated automatically without a validated resource table.
            </Notice>
          ) : null}
          {phase === "finished" ? (
            <Card>
              <CardContent className="flex flex-col gap-3 p-5">
                <div className="flex items-center gap-2 text-base font-semibold">
                  <CheckCircle2 className="size-5 text-primary" /> {state.result?.description ?? `Match ${state.status.replace(/_/g, " ")}`}
                </div>
                <p className="text-sm text-muted-foreground">The scoring log is closed. Only voids and corrections can be recorded now (Events tab). Statistics remain <b>self-reported</b> until an authorised official verifies them on the match page.</p>
                <div className="flex flex-wrap gap-2">
                  <Button asChild>
                    <Link href={`/matches/${m.id}`}>
                      <ShieldCheck /> Match page & verification
                    </Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {phase !== "toss" ? <IncidentActions ctl={ctl} inn={inn} events={events.data ?? []} confirmWarnings={confirmWarnings} /> : null}
        </div>

        <aside className="flex flex-col gap-4">
          <Tabs defaultValue="scorecard">
            <TabsList>
              <TabsTrigger value="scorecard">Scorecard</TabsTrigger>
              <TabsTrigger value="events">Events ({events.data?.length ?? 0})</TabsTrigger>
              <TabsTrigger value="dls">DLS / weather</TabsTrigger>
            </TabsList>
            <TabsContent value="scorecard">
              <ScorecardTab id={m.id} tick={ctl.tick} match={m} />
            </TabsContent>
            <TabsContent value="events">
              <EventLog ctl={ctl} events={events.data ?? []} loading={events.loading} confirmWarnings={confirmWarnings} />
            </TabsContent>
            <TabsContent value="dls">
              <DlsPanel matchId={m.id} canManage={sess.mode === "scorer"} status={state.status} />
            </TabsContent>
          </Tabs>
        </aside>
      </div>

      {warningsDialog}
    </>
  );
}

function ScorecardTab({ id, tick, match }: { id: string; tick: number; match: { teamAId: string; teamAName: string; teamBId: string; teamBName: string; teamAShort?: string | null; teamBShort?: string | null; teamAColor?: string | null; teamBColor?: string | null } }) {
  const { data, error, loading, refetch } = useApi<ScorecardData>(`/matches/${id}/scorecard`, { deps: [tick] });
  if (loading && !data) return <ListSkeleton rows={3} />;
  if (error || !data) return <ErrorState message={errorMessage(error, "Scorecard unavailable")} retry={refetch} />;
  return <Scorecard data={data} match={match} />;
}
