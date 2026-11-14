"use client";

import * as React from "react";
import { toast } from "sonner";
import { validateEvent, type MatchState, type ValidationIssue } from "@smart-cricket/cricket-engine";
import type { ScoringEventPayload } from "@smart-cricket/types";
import { api, ApiError, errorMessage } from "@/lib/api";
import { useApi, useEventStream } from "@/lib/hooks";
import { useAuth } from "@/lib/auth/context";
import type { AppendEventResponse, MatchDetailPayload, MatchStatePayload } from "./types";

export type SessionMode = "idle" | "claiming" | "scorer" | "held_by_other" | "viewer" | "forbidden";

export interface AppendOutcome {
  ok: boolean;
  /** Blocking validation errors (client or server). */
  errors: ValidationIssue[];
  /** Non-blocking warnings returned by the engine. */
  warnings: ValidationIssue[];
  /** True when the server reported the state moved on (409). The state has been refetched. */
  stale?: boolean;
  response?: AppendEventResponse;
}

export interface ScoringController {
  match: MatchDetailPayload | null;
  state: MatchState | null;
  names: MatchStatePayload["names"];
  roster: MatchStatePayload["roster"];
  lastSequence: number;
  loading: boolean;
  error: unknown;
  session: { mode: SessionMode; holderName: string | null; holderId: string | null };
  canRecord: boolean;
  connected: boolean;
  busy: boolean;
  tick: number;
  refetch: () => Promise<void>;
  /** Validate locally without sending. */
  preview: (payload: ScoringEventPayload) => { ok: boolean; errors: ValidationIssue[]; warnings: ValidationIssue[] };
  /** Validate locally, then append on the server. `confirmWarnings` decides whether to proceed when the engine only warns. */
  append: (payload: ScoringEventPayload, opts?: { confirmWarnings?: (warnings: ValidationIssue[]) => Promise<boolean>; silent?: boolean }) => Promise<AppendOutcome>;
  claim: (takeOver?: boolean) => Promise<void>;
  release: () => Promise<void>;
  playerName: (id: string | null | undefined) => string;
  teamName: (id: string | null | undefined) => string;
}

const HEARTBEAT_MS = 60_000;

function newClientEventId(): string {
  const raw = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `web-${raw}`.slice(0, 64);
}

export function useScoring(matchId: string): ScoringController {
  const { user } = useAuth();
  const detail = useApi<MatchDetailPayload>(`/matches/${matchId}`, { deps: [user?.id] });
  const stateQ = useApi<MatchStatePayload>(`/matches/${matchId}/state`, { deps: [user?.id] });
  const [busy, setBusy] = React.useState(false);
  const [tick, setTick] = React.useState(0);
  const [session, setSession] = React.useState<ScoringController["session"]>({ mode: "idle", holderName: null, holderId: null });
  const claimedRef = React.useRef(false);

  const refetch = React.useCallback(async () => {
    await Promise.all([stateQ.refetch(), detail.refetch()]);
    setTick((t) => t + 1);
  }, [stateQ, detail]);

  /* ───────── scoring session ───────── */
  const claim = React.useCallback(
    async (takeOver = false) => {
      setSession((s) => ({ ...s, mode: "claiming" }));
      try {
        const label = typeof navigator !== "undefined" ? navigator.platform || "web" : "web";
        await api.post(`/matches/${matchId}/scoring-session`, { deviceLabel: `Web · ${label}`.slice(0, 80), takeOver });
        claimedRef.current = true;
        setSession({ mode: "scorer", holderName: null, holderId: user?.id ?? null });
        await detail.refetch();
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          const holderId = (err.details as { scorerId?: string } | undefined)?.scorerId ?? null;
          setSession({ mode: "held_by_other", holderName: detail.data?.scoringSession?.scorerName ?? null, holderId });
        } else if (err instanceof ApiError && err.status === 403) {
          setSession({ mode: "forbidden", holderName: null, holderId: null });
        } else {
          toast.error(errorMessage(err));
          setSession({ mode: "viewer", holderName: null, holderId: null });
        }
      }
    },
    [matchId, user?.id, detail],
  );

  const release = React.useCallback(async () => {
    if (!claimedRef.current) return;
    claimedRef.current = false;
    try {
      await api.delete(`/matches/${matchId}/scoring-session`);
    } catch {
      /* best effort */
    }
    setSession({ mode: "viewer", holderName: null, holderId: null });
  }, [matchId]);

  // Claim once we know the viewer may score; otherwise stay a viewer.
  const canScore = detail.data?.viewer.canScore ?? false;
  const status = detail.data?.status;
  React.useEffect(() => {
    if (!detail.data) return;
    if (!canScore) {
      setSession({ mode: "viewer", holderName: detail.data.scoringSession?.scorerName ?? null, holderId: detail.data.scoringSession?.scorerId ?? null });
      return;
    }
    if (session.mode === "idle") void claim(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail.data?.id, canScore]);

  // Heartbeat while we hold the console; release on unmount.
  React.useEffect(() => {
    if (session.mode !== "scorer") return;
    const t = setInterval(() => {
      api.post(`/matches/${matchId}/scoring-session`, { takeOver: false }).catch(() => {
        /* a failed heartbeat simply lets the session go stale */
      });
    }, HEARTBEAT_MS);
    return () => clearInterval(t);
  }, [session.mode, matchId]);

  React.useEffect(() => {
    return () => {
      if (claimedRef.current) {
        claimedRef.current = false;
        api.delete(`/matches/${matchId}/scoring-session`).catch(() => undefined);
      }
    };
  }, [matchId]);

  // Keep the holder's name fresh when another scorer holds the match.
  React.useEffect(() => {
    if (session.mode === "held_by_other" && detail.data?.scoringSession && detail.data.scoringSession.scorerId !== user?.id) {
      setSession((s) => ({ ...s, holderName: detail.data!.scoringSession!.scorerName, holderId: detail.data!.scoringSession!.scorerId }));
    }
  }, [detail.data, session.mode, user?.id]);

  /* ───────── realtime ───────── */
  const lastSequence = stateQ.data?.lastSequence ?? 0;
  const lastSeqRef = React.useRef(lastSequence);
  lastSeqRef.current = lastSequence;
  const live = status ? !["completed", "abandoned", "no_result", "cancelled"].includes(status) : false;
  const connected = useEventStream(detail.data && live ? `/matches/${matchId}/stream` : null, (type, data) => {
    if (type !== "event" && type !== "status") return;
    const seq = (data as { sequence?: number } | null)?.sequence;
    if (typeof seq === "number" && seq <= lastSeqRef.current) return;
    void refetch();
  });

  /* ───────── appending ───────── */
  const state = stateQ.data?.state ?? null;

  const preview = React.useCallback(
    (payload: ScoringEventPayload) => {
      if (!state) return { ok: false, errors: [{ code: "NO_STATE", message: "Match state not loaded" }], warnings: [] };
      const r = validateEvent(state, payload);
      return { ok: r.ok, errors: r.errors, warnings: r.warnings };
    },
    [state],
  );

  const append = React.useCallback<ScoringController["append"]>(
    async (payload, opts = {}) => {
      if (!state) return { ok: false, errors: [{ code: "NO_STATE", message: "Match state not loaded" }], warnings: [] };
      const local = validateEvent(state, payload);
      if (!local.ok) {
        if (!opts.silent) toast.error(local.errors.map((e) => e.message).join(" · "));
        return { ok: false, errors: local.errors, warnings: local.warnings };
      }
      if (local.warnings.length && opts.confirmWarnings) {
        const go = await opts.confirmWarnings(local.warnings);
        if (!go) return { ok: false, errors: [], warnings: local.warnings };
      }
      setBusy(true);
      try {
        const res = await api.post<AppendEventResponse>(`/matches/${matchId}/events`, { event: payload, expectedSequence: lastSeqRef.current, clientEventId: newClientEventId() });
        await refetch();
        if (res.data.warnings?.length && !opts.silent) toast.warning(res.data.warnings.map((w) => w.message).join(" · "));
        return { ok: true, errors: [], warnings: res.data.warnings ?? [], response: res.data };
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          await refetch();
          if (!opts.silent) toast.error("The match moved on since this screen was last updated (another device recorded an event). Review the refreshed state and try again.");
          return { ok: false, stale: true, errors: [{ code: "STALE", message: err.message }], warnings: [] };
        }
        if (err instanceof ApiError && err.status === 422) {
          const details = (err.details ?? {}) as { errors?: ValidationIssue[]; warnings?: ValidationIssue[] };
          const errors = details.errors?.length ? details.errors : [{ code: "REJECTED", message: err.message }];
          if (!opts.silent) toast.error(errors.map((e) => e.message).join(" · "));
          return { ok: false, errors, warnings: details.warnings ?? [] };
        }
        if (!opts.silent) toast.error(errorMessage(err));
        return { ok: false, errors: [{ code: "REQUEST_FAILED", message: errorMessage(err) }], warnings: [] };
      } finally {
        setBusy(false);
      }
    },
    [state, matchId, refetch],
  );

  const names = stateQ.data?.names ?? { players: {}, teams: {} };
  const roster = stateQ.data?.roster ?? [];
  const playerName = React.useCallback(
    (id: string | null | undefined) => {
      if (!id) return "—";
      return names.players[id] ?? detail.data?.players.find((p) => p.playerId === id)?.fullName ?? "Unknown player";
    },
    [names.players, detail.data?.players],
  );
  const teamName = React.useCallback(
    (id: string | null | undefined) => {
      if (!id) return "—";
      if (detail.data) {
        if (id === detail.data.teamAId) return detail.data.teamAName;
        if (id === detail.data.teamBId) return detail.data.teamBName;
      }
      return names.teams[id] ?? "Team";
    },
    [names.teams, detail.data],
  );

  return {
    match: detail.data ?? null,
    state,
    names,
    roster,
    lastSequence,
    loading: (detail.loading && !detail.data) || (stateQ.loading && !stateQ.data),
    error: detail.error ?? stateQ.error,
    session,
    canRecord: session.mode === "scorer" && live,
    connected,
    busy,
    tick,
    refetch,
    preview,
    append,
    claim,
    release,
    playerName,
    teamName,
  };
}
