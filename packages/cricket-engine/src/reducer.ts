import type {
  DeliveryPayload,
  MatchConfig,
  ScoringEventPayload,
  ScoringEventRecord,
} from "@smart-cricket/types";
import { DEFAULT_FIELDING_RULES, inningsFieldingPoints, type FieldingPointsRules } from "./fielding";
import { formatOvers } from "./overs";
import { chargedToBowler, countsAsBallFaced, creditsBowler, isLegalDelivery } from "./rules";
import {
  createBatterState,
  createBowlerState,
  createInitialMatchState,
  createInningsState,
  currentInnings,
  wicketsAvailable,
  type DeliveryView,
  type InningsEndReason,
  type InningsState,
  type MatchResult,
  type MatchState,
} from "./state";

/**
 * Minimal event shape accepted by the reducer. The API passes full records; tests may pass
 * `{ sequence, payload }` only.
 */
export interface EngineEvent {
  sequence: number;
  payload: ScoringEventPayload;
  createdAt?: string;
  createdBy?: string | null;
}

interface EffectiveEvent extends EngineEvent {
  corrected: boolean;
}

/**
 * Resolve `void` and `correct` events into an effective, ordered event list.
 * - A voided event is dropped entirely.
 * - A corrected event keeps its position but takes the replacement payload (latest correction wins).
 * - void/correct events themselves are not replayed.
 */
export function resolveCorrections(events: readonly EngineEvent[]): {
  effective: EffectiveEvent[];
  voided: number[];
  corrected: number[];
} {
  const sorted = [...events].sort((a, b) => a.sequence - b.sequence);
  const voided = new Set<number>();
  const replacements = new Map<number, DeliveryPayload>();

  for (const ev of sorted) {
    if (ev.payload.type === "void") voided.add(ev.payload.targetSequence);
    if (ev.payload.type === "correct") replacements.set(ev.payload.targetSequence, ev.payload.replacement);
  }

  const effective: EffectiveEvent[] = [];
  for (const ev of sorted) {
    if (ev.payload.type === "void" || ev.payload.type === "correct") continue;
    if (voided.has(ev.sequence)) continue;
    const replacement = replacements.get(ev.sequence);
    if (replacement) {
      effective.push({ ...ev, payload: replacement, corrected: true });
    } else {
      effective.push({ ...ev, corrected: false });
    }
  }
  return { effective, voided: [...voided].sort((a, b) => a - b), corrected: [...replacements.keys()].sort((a, b) => a - b) };
}

export interface DeriveOptions {
  /** Fielding point rules used where a format counts fielding points towards the result. */
  fieldingRules?: FieldingPointsRules;
}

/** Derive the complete match state from the event log. Never throws; inconsistencies are reported in `warnings`. */
export function deriveMatchState(
  config: MatchConfig,
  events: readonly (EngineEvent | ScoringEventRecord)[],
  options: DeriveOptions = {},
): MatchState {
  const { effective, voided, corrected } = resolveCorrections(events as EngineEvent[]);
  let state = createInitialMatchState(config);
  state.voidedSequences = voided;
  state.correctedSequences = corrected;
  const rules = options.fieldingRules ?? DEFAULT_FIELDING_RULES;
  for (const ev of effective) {
    state = applyEvent(state, ev);
    state.lastSequence = Math.max(state.lastSequence, ev.sequence);
    for (const inn of state.innings) inn.fieldingPointsForBowlingSide = inningsFieldingPoints(inn, rules);
  }
  // The raw max sequence (including void/correct) is what clients should send back as expectedSequence.
  for (const ev of events) state.lastSequence = Math.max(state.lastSequence, ev.sequence);
  if (!state.result && state.status === "completed") state.result = computeResult(state);
  return state;
}

/* ───────────────────────────────── apply ───────────────────────────────── */

export function applyEvent(state: MatchState, ev: EffectiveEvent | EngineEvent): MatchState {
  const corrected = (ev as EffectiveEvent).corrected ?? false;
  const p = ev.payload;
  switch (p.type) {
    case "toss":
      state.toss = { wonByTeamId: p.wonByTeamId, decision: p.decision };
      if (state.status === "scheduled" || state.status === "draft") state.status = "toss";
      return state;

    case "innings_start":
      return applyInningsStart(state, ev.sequence, p);

    case "batter_in":
      return applyBatterIn(state, ev.sequence, p.inningsNumber, p.batterId, p.end);

    case "bowler_change": {
      const inn = inningsFor(state, p.inningsNumber, ev.sequence);
      if (!inn) return state;
      if (p.midOver && inn.currentOver) {
        inn.currentBowlerId = p.bowlerId;
        ensureBowler(inn, p.bowlerId);
        if (!inn.bowlers[p.bowlerId]!.oversBowled.includes(inn.currentOver.overNumber)) inn.bowlers[p.bowlerId]!.oversBowled.push(inn.currentOver.overNumber);
      } else {
        inn.currentBowlerId = p.bowlerId;
        ensureBowler(inn, p.bowlerId);
      }
      return state;
    }

    case "delivery":
      return applyDelivery(state, ev.sequence, p, corrected);

    case "retired":
      return applyRetired(state, ev.sequence, p);

    case "penalty_runs": {
      const inn = inningsFor(state, p.inningsNumber, ev.sequence);
      if (!inn) return state;
      if (p.awardedTo === "batting") {
        inn.runs += p.runs;
        inn.extras.penalties += p.runs;
        inn.extras.total += p.runs;
      } else {
        inn.penaltyRunsToBowlingSide += p.runs;
        creditPenaltyToTeam(state, inn.bowlingTeamId, p.runs);
      }
      state.incidents.push({ sequence: ev.sequence, inningsNumber: p.inningsNumber, type: "penalty_runs", description: `${p.runs} penalty runs awarded to the ${p.awardedTo} side: ${p.reason}` });
      checkInningsEnd(state, inn, ev.sequence);
      return state;
    }

    case "dead_ball":
      state.incidents.push({ sequence: ev.sequence, inningsNumber: p.inningsNumber, type: "dead_ball", description: p.note ? `Dead ball — ${p.note}` : "Dead ball" });
      return state;

    case "interruption": {
      const inn = inningsFor(state, p.inningsNumber, ev.sequence);
      if (!inn) return state;
      inn.status = "interrupted";
      state.status = "interrupted";
      inn.interruptions.push({ sequence: ev.sequence, reason: p.reason, note: p.note, atBalls: inn.legalBalls, score: inn.runs, wickets: inn.wickets, resumedAtSequence: null, revisedOversBalls: null });
      state.incidents.push({ sequence: ev.sequence, inningsNumber: p.inningsNumber, type: "interruption", description: `Play interrupted (${p.reason.replace(/_/g, " ")})${p.note ? ` — ${p.note}` : ""}` });
      return state;
    }

    case "resume": {
      const inn = inningsFor(state, p.inningsNumber, ev.sequence);
      if (!inn) return state;
      const open = [...inn.interruptions].reverse().find((i) => i.resumedAtSequence === null);
      if (open) {
        open.resumedAtSequence = ev.sequence;
        open.revisedOversBalls = p.revisedOversBalls ?? null;
      } else {
        state.warnings.push(`Resume at sequence ${ev.sequence} without an open interruption`);
      }
      if (p.revisedOversBalls) inn.oversLimitBalls = p.revisedOversBalls;
      if (p.revisedSecondInningsBalls) state.pendingRevisedBalls[inn.inningsNumber + 1] = p.revisedSecondInningsBalls;
      if (inn.status === "interrupted") inn.status = "in_progress";
      if (state.status === "interrupted") state.status = "live";
      state.incidents.push({ sequence: ev.sequence, inningsNumber: p.inningsNumber, type: "resume", description: `Play resumes${p.revisedOversBalls ? ` — innings revised to ${formatOvers(p.revisedOversBalls, state.config.ballsPerOver)} overs` : ""}` });
      checkInningsEnd(state, inn, ev.sequence);
      return state;
    }

    case "target_set": {
      const inn = inningsFor(state, p.inningsNumber, ev.sequence);
      if (!inn) return state;
      inn.target = p.target;
      inn.targetMethod = p.method;
      if (p.revisedOversBalls) inn.oversLimitBalls = p.revisedOversBalls;
      state.dls = { applied: true, method: p.method, target: p.target, inningsNumber: p.inningsNumber };
      state.incidents.push({ sequence: ev.sequence, inningsNumber: p.inningsNumber, type: "target_set", description: `Revised target ${p.target}${p.revisedOversBalls ? ` from ${formatOvers(p.revisedOversBalls, state.config.ballsPerOver)} overs` : ""} (${p.method.replace(/_/g, " ")})` });
      checkInningsEnd(state, inn, ev.sequence);
      return state;
    }

    case "declaration": {
      const inn = inningsFor(state, p.inningsNumber, ev.sequence);
      if (!inn) return state;
      inn.declared = true;
      endInnings(state, inn, "declared", ev.sequence);
      return state;
    }

    case "forfeit": {
      const inn = inningsFor(state, p.inningsNumber, ev.sequence);
      if (!inn) return state;
      inn.forfeited = true;
      endInnings(state, inn, "forfeited", ev.sequence);
      return state;
    }

    case "follow_on":
      state.followOnEnforced = true;
      state.incidents.push({ sequence: ev.sequence, inningsNumber: null, type: "follow_on", description: "Follow-on enforced" });
      return state;

    case "innings_end": {
      const inn = inningsFor(state, p.inningsNumber, ev.sequence);
      if (!inn) return state;
      endInnings(state, inn, p.reason, ev.sequence);
      return state;
    }

    case "substitute_fielder":
      state.substitutes.push({ sequence: ev.sequence, inningsNumber: p.inningsNumber, teamId: p.teamId, playerInId: p.playerInId, playerOutId: p.playerOutId ?? null, reason: p.reason, canBatOrBowl: p.canBatOrBowl });
      state.incidents.push({ sequence: ev.sequence, inningsNumber: p.inningsNumber, type: "substitute_fielder", description: `Substitute fielder on (${p.reason.replace(/_/g, " ")})` });
      return state;

    case "fielding": {
      const inn = inningsFor(state, p.inningsNumber, ev.sequence);
      if (!inn) return state;
      inn.fieldingEvents.push({ sequence: ev.sequence, inningsNumber: p.inningsNumber, fielderId: p.fielderId, teamId: inn.bowlingTeamId, kind: p.kind, runs: p.runs ?? 0, relatedSequence: p.relatedSequence ?? null, derivedFromWicket: false });
      return state;
    }

    case "abandon": {
      state.abandoned = { reason: p.reason, resultType: p.resultType, sequence: ev.sequence };
      const inn = currentInnings(state);
      if (inn && inn.status !== "completed") endInnings(state, inn, "abandoned", ev.sequence, true);
      state.status = p.resultType === "abandoned" ? "abandoned" : "no_result";
      state.result = {
        type: p.resultType,
        winnerTeamId: null,
        loserTeamId: null,
        marginRuns: null,
        marginWickets: null,
        ballsRemaining: null,
        byInnings: false,
        method: null,
        description: p.resultType === "abandoned" ? `Match abandoned — ${p.reason}` : `No result — ${p.reason}`,
      };
      return state;
    }

    case "match_end": {
      const inn = currentInnings(state);
      if (inn && inn.status !== "completed") endInnings(state, inn, "time", ev.sequence, true);
      state.status = "completed";
      state.result = computeResult(state);
      return state;
    }

    case "void":
    case "correct":
      return state; // handled in resolveCorrections

    default:
      return state;
  }
}

/* ───────────────────────────── innings lifecycle ───────────────────────────── */

function applyInningsStart(state: MatchState, sequence: number, p: Extract<ScoringEventPayload, { type: "innings_start" }>): MatchState {
  const cfg = state.config;
  const open = currentInnings(state);
  if (open && open.status !== "completed") {
    state.warnings.push(`Innings ${p.inningsNumber} started while innings ${open.inningsNumber} was still in progress; previous innings closed`);
    endInnings(state, open, "manual", sequence, true);
  }
  const scheduled = p.isSuperOver ? cfg.superOverBalls : cfg.oversPerInnings === null ? null : cfg.oversPerInnings * cfg.ballsPerOver;
  const revised = state.pendingRevisedBalls[p.inningsNumber];
  const oversLimitBalls = p.oversLimitBalls ?? revised ?? scheduled;
  const openingRuns = state.pendingPenaltyCredits[p.battingTeamId] ?? 0;
  delete state.pendingPenaltyCredits[p.battingTeamId];

  const target = computeTarget(state, p.battingTeamId, p.bowlingTeamId, p.isSuperOver);
  const innings = createInningsState({
    inningsNumber: p.inningsNumber,
    battingTeamId: p.battingTeamId,
    bowlingTeamId: p.bowlingTeamId,
    isSuperOver: p.isSuperOver,
    isFollowOn: p.isFollowOn || (state.followOnEnforced && p.inningsNumber === 3),
    oversLimitBalls,
    target,
    openingRuns,
  });
  state.innings.push(innings);
  state.currentInningsIndex = state.innings.length - 1;
  state.status = "live";
  return state;
}

/** Target for a chasing innings: opponents' aggregate minus own aggregate (for multi-innings) + 1. */
function computeTarget(state: MatchState, battingTeamId: string, bowlingTeamId: string, isSuperOver: boolean): number | null {
  const prior = state.innings.filter((i) => i.isSuperOver === isSuperOver && i.status === "completed");
  if (prior.length === 0) return null;
  const inningsPerSide = isSuperOver ? 1 : state.config.inningsPerSide;
  const ownCompleted = prior.filter((i) => i.battingTeamId === battingTeamId).length;
  // Only the final innings of the match (per side) has a target.
  if (ownCompleted !== inningsPerSide - 1) return null;
  const oppCompleted = prior.filter((i) => i.battingTeamId === bowlingTeamId);
  if (oppCompleted.length < inningsPerSide) return null;
  const oppRuns = oppCompleted.reduce((s, i) => s + i.runs, 0);
  const ownRuns = prior.filter((i) => i.battingTeamId === battingTeamId).reduce((s, i) => s + i.runs, 0);
  const pendingCredit = state.pendingPenaltyCredits[battingTeamId] ?? 0;
  return Math.max(1, oppRuns - ownRuns - pendingCredit + 1);
}

function creditPenaltyToTeam(state: MatchState, teamId: string, runs: number): void {
  // If the team has an innings (completed or ongoing), add to the latest; otherwise hold as pending credit.
  const latest = [...state.innings].reverse().find((i) => i.battingTeamId === teamId && !i.isSuperOver);
  if (latest) {
    latest.runs += runs;
    latest.extras.penalties += runs;
    latest.extras.total += runs;
  } else {
    state.pendingPenaltyCredits[teamId] = (state.pendingPenaltyCredits[teamId] ?? 0) + runs;
  }
}

function inningsFor(state: MatchState, inningsNumber: number, sequence: number): InningsState | null {
  const inn = state.innings.find((i) => i.inningsNumber === inningsNumber);
  if (!inn) {
    state.warnings.push(`Event at sequence ${sequence} refers to innings ${inningsNumber} which has not started`);
    return null;
  }
  return inn;
}

function endInnings(state: MatchState, inn: InningsState, reason: InningsEndReason, sequence: number, forceMatch = false): void {
  if (inn.status === "completed") return;
  finalizeCurrentOver(inn, state.config);
  inn.status = "completed";
  inn.endReason = reason;
  for (const b of Object.values(inn.batters)) {
    if (b.status === "not_out" && b.outAtBalls === null) b.outAtBalls = null; // remains not out
  }
  const lastPartnership = inn.partnerships[inn.partnerships.length - 1];
  if (lastPartnership && lastPartnership.endBalls === null) lastPartnership.endBalls = inn.legalBalls;
  state.incidents.push({ sequence, inningsNumber: inn.inningsNumber, type: "innings_end", description: `Innings ${inn.inningsNumber} closed (${reason.replace(/_/g, " ")}) — ${inn.runs}/${inn.wickets} in ${formatOvers(inn.legalBalls, state.config.ballsPerOver)} overs` });

  if (forceMatch) return;
  state.status = "innings_break";
  if (isMatchDecided(state)) {
    state.status = "completed";
    state.result = computeResult(state);
  }
}

function isMatchDecided(state: MatchState): boolean {
  const cfg = state.config;
  const main = state.innings.filter((i) => !i.isSuperOver);
  const superOvers = state.innings.filter((i) => i.isSuperOver);
  const expectedMain = cfg.inningsPerSide * 2;
  if (main.length < expectedMain) {
    // A forfeited final innings or an innings win can decide early in multi-innings cricket.
    if (cfg.inningsPerSide === 2 && main.length === 3 && main.every((i) => i.status === "completed")) {
      const first = main[0]!;
      const teamA = first.battingTeamId;
      const totals = aggregate(main);
      const aInnings = main.filter((i) => i.battingTeamId === teamA).length;
      const bInnings = main.filter((i) => i.battingTeamId !== teamA).length;
      const other = main.find((i) => i.battingTeamId !== teamA)!.battingTeamId;
      if (aInnings === 2 && (totals[teamA] ?? 0) < (totals[other] ?? 0)) return true;
      if (bInnings === 2 && (totals[other] ?? 0) < (totals[teamA] ?? 0)) return true;
    }
    return false;
  }
  if (!main.every((i) => i.status === "completed")) return false;
  const totals = aggregate(main);
  const [a, b] = Object.values(totals);
  if (a !== b) return true;
  if (!cfg.superOverOnTie) return true;
  if (superOvers.length < 2) return false;
  const soTotals = aggregate(superOvers.slice(-2));
  const [sa, sb] = Object.values(soTotals);
  if (sa !== sb) return true;
  // Tied super over: another super over may follow; the match is not decided until match_end.
  return false;
}

function aggregate(innings: InningsState[]): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const i of innings) totals[i.battingTeamId] = (totals[i.battingTeamId] ?? 0) + i.runs;
  return totals;
}

/* ───────────────────────────── batters ───────────────────────────── */

function applyBatterIn(state: MatchState, sequence: number, inningsNumber: number, batterId: string, end?: "striker" | "non_striker"): MatchState {
  const inn = inningsFor(state, inningsNumber, sequence);
  if (!inn) return state;
  if (inn.status === "completed") {
    state.warnings.push(`batter_in at sequence ${sequence} after innings ${inningsNumber} ended`);
    return state;
  }
  let batter = inn.batters[batterId];
  if (batter && batter.status === "out") {
    state.warnings.push(`Batter ${batterId} re-entered after being dismissed (sequence ${sequence})`);
    return state;
  }
  if (!batter) {
    batter = createBatterState(batterId, inn.battingOrder.length + 1, inn.legalBalls, inn.runs);
    inn.batters[batterId] = batter;
    inn.battingOrder.push(batterId);
  } else {
    // Returning retired batter
    batter.status = "not_out";
    inn.retiredAvailable = inn.retiredAvailable.filter((id) => id !== batterId);
  }

  const slot: "striker" | "non_striker" =
    end ?? (inn.strikerId === null && inn.nonStrikerId !== null ? "striker" : inn.nonStrikerId === null && inn.strikerId !== null ? "non_striker" : inn.pendingBatterEnd ?? (inn.strikerId === null ? "striker" : "non_striker"));

  if (slot === "striker") {
    if (inn.strikerId !== null && inn.strikerId !== batterId) {
      // Both slots requested striker — if the other is empty move existing striker across.
      if (inn.nonStrikerId === null) inn.nonStrikerId = inn.strikerId;
      else state.warnings.push(`Striker slot occupied when ${batterId} came in (sequence ${sequence})`);
    }
    inn.strikerId = batterId;
  } else {
    if (inn.nonStrikerId !== null && inn.nonStrikerId !== batterId) {
      if (inn.strikerId === null) inn.strikerId = inn.nonStrikerId;
      else state.warnings.push(`Non-striker slot occupied when ${batterId} came in (sequence ${sequence})`);
    }
    inn.nonStrikerId = batterId;
  }
  inn.pendingBatterEnd = null;

  if (inn.strikerId && inn.nonStrikerId) {
    const last = inn.partnerships[inn.partnerships.length - 1];
    if (!last || last.endBalls !== null) {
      inn.partnerships.push({ batter1Id: inn.strikerId, batter2Id: inn.nonStrikerId, runs: 0, balls: 0, startBalls: inn.legalBalls, endBalls: null, wicketNumber: inn.wickets + 1 });
    }
  }
  return state;
}

function applyRetired(state: MatchState, sequence: number, p: Extract<ScoringEventPayload, { type: "retired" }>): MatchState {
  const inn = inningsFor(state, p.inningsNumber, sequence);
  if (!inn) return state;
  const batter = inn.batters[p.batterId];
  if (!batter) {
    state.warnings.push(`Retired event for unknown batter ${p.batterId} (sequence ${sequence})`);
    return state;
  }
  const end: "striker" | "non_striker" | null = inn.strikerId === p.batterId ? "striker" : inn.nonStrikerId === p.batterId ? "non_striker" : null;
  if (end === "striker") inn.strikerId = null;
  if (end === "non_striker") inn.nonStrikerId = null;
  inn.pendingBatterEnd = end;
  closePartnership(inn);

  if (p.kind === "out") {
    batter.status = "retired_out";
    batter.outAtBalls = inn.legalBalls;
    batter.dismissal = { type: "retired_out", bowlerId: null, fielderIds: [], isDirectHit: false, sequence, atBalls: inn.legalBalls, teamScore: inn.runs };
    inn.wickets += 1;
    inn.fallOfWickets.push({ wicketNumber: inn.wickets, score: inn.runs, balls: inn.legalBalls, batterId: p.batterId, sequence, dismissalType: "retired_out" });
    state.incidents.push({ sequence, inningsNumber: p.inningsNumber, type: "retired", description: `Batter retired out${p.note ? ` — ${p.note}` : ""}` });
    checkInningsEnd(state, inn, sequence);
  } else {
    batter.status = p.kind === "hurt" ? "retired_hurt" : "retired_not_out";
    inn.retiredAvailable.push(p.batterId);
    state.incidents.push({ sequence, inningsNumber: p.inningsNumber, type: "retired", description: `Batter retired ${p.kind === "hurt" ? "hurt" : "not out"}${p.note ? ` — ${p.note}` : ""}` });
    checkInningsEnd(state, inn, sequence);
  }
  return state;
}

function closePartnership(inn: InningsState): void {
  const last = inn.partnerships[inn.partnerships.length - 1];
  if (last && last.endBalls === null) last.endBalls = inn.legalBalls;
}

function ensureBowler(inn: InningsState, bowlerId: string) {
  if (!inn.bowlers[bowlerId]) {
    inn.bowlers[bowlerId] = createBowlerState(bowlerId);
    inn.bowlingOrder.push(bowlerId);
  }
  return inn.bowlers[bowlerId]!;
}

/* ───────────────────────────── deliveries ───────────────────────────── */

function applyDelivery(state: MatchState, sequence: number, p: DeliveryPayload, corrected: boolean): MatchState {
  const cfg = state.config;
  const inn = inningsFor(state, p.inningsNumber, sequence);
  if (!inn) return state;
  if (inn.status === "completed") {
    state.warnings.push(`Delivery at sequence ${sequence} recorded after innings ${p.inningsNumber} ended; ignored`);
    return state;
  }
  if (inn.status === "interrupted") {
    state.warnings.push(`Delivery at sequence ${sequence} recorded during an interruption; play assumed resumed`);
    inn.status = "in_progress";
    state.status = "live";
  }

  // Ensure batters exist (lenient: auto-register if the scorer skipped batter_in).
  for (const id of [p.strikerId, p.nonStrikerId]) {
    if (!inn.batters[id]) {
      state.warnings.push(`Batter ${id} appeared without a batter_in event (sequence ${sequence})`);
      inn.batters[id] = createBatterState(id, inn.battingOrder.length + 1, inn.legalBalls, inn.runs);
      inn.battingOrder.push(id);
    }
  }
  if (inn.strikerId !== p.strikerId || inn.nonStrikerId !== p.nonStrikerId) {
    // Trust the scorer's assertion of who is where (handles odd situations), but warn when it conflicts.
    const expected = new Set([inn.strikerId, inn.nonStrikerId]);
    if (inn.strikerId && inn.nonStrikerId && !(expected.has(p.strikerId) && expected.has(p.nonStrikerId))) {
      state.warnings.push(`Batters at crease (${p.strikerId}, ${p.nonStrikerId}) differ from derived state at sequence ${sequence}`);
    }
    inn.strikerId = p.strikerId;
    inn.nonStrikerId = p.nonStrikerId;
    const last = inn.partnerships[inn.partnerships.length - 1];
    if (!last || last.endBalls !== null) {
      inn.partnerships.push({ batter1Id: p.strikerId, batter2Id: p.nonStrikerId, runs: 0, balls: 0, startBalls: inn.legalBalls, endBalls: null, wicketNumber: inn.wickets + 1 });
    }
  }

  // Over / bowler management
  if (!inn.currentOver) {
    const overNumber = inn.overs.length;
    inn.currentOver = { overNumber, legalBalls: 0, runs: 0, wickets: 0, bowlerRuns: 0, deliveries: [] };
    inn.currentBowlerId = p.bowlerId;
    const bowler = ensureBowler(inn, p.bowlerId);
    bowler.currentOverRuns = 0;
    if (!bowler.oversBowled.includes(overNumber)) bowler.oversBowled.push(overNumber);
  } else if (inn.currentBowlerId !== p.bowlerId) {
    // Mid-over bowler change without explicit event (injury) — accept.
    inn.currentBowlerId = p.bowlerId;
    const bowler = ensureBowler(inn, p.bowlerId);
    if (!bowler.oversBowled.includes(inn.currentOver.overNumber)) bowler.oversBowled.push(inn.currentOver.overNumber);
  }
  const over = inn.currentOver;
  const bowler = ensureBowler(inn, p.bowlerId);
  const striker = inn.batters[p.strikerId]!;

  const isFreeHit = inn.freeHitPending;
  const legal = isLegalDelivery(p.extraType);
  const freeExtras = cfg.modifiers.freeExtras === true;
  const overNumber1 = over.overNumber + 1;
  const isPowerOver = (cfg.modifiers.powerOvers ?? []).includes(overNumber1);
  const multiplier = isPowerOver ? (cfg.modifiers.powerOverRunMultiplier ?? 2) : 1;

  let batRuns = p.extraType === "wide" ? 0 : p.batRuns;
  const batRunsCredited = batRuns * multiplier;
  const bonusFromMultiplier = batRunsCredited - batRuns;
  batRuns = batRunsCredited;

  let wideRuns = 0;
  let noBallRuns = 0;
  let byes = 0;
  let legByes = 0;
  if (p.extraType === "wide") wideRuns = (freeExtras ? 0 : cfg.wideRuns) + p.extraRuns;
  if (p.extraType === "no_ball") noBallRuns = (freeExtras ? 0 : cfg.noBallRuns) + p.extraRuns;
  if (p.extraType === "bye") byes = p.extraRuns;
  if (p.extraType === "leg_bye") legByes = p.extraRuns;

  let boundaryBonus = 0;
  if (p.isFour && cfg.modifiers.boundaryBonusFour) boundaryBonus += cfg.modifiers.boundaryBonusFour;
  if (p.isSix && cfg.modifiers.boundaryBonusSix) boundaryBonus += cfg.modifiers.boundaryBonusSix;

  const teamRuns = batRuns + wideRuns + noBallRuns + byes + legByes + boundaryBonus;

  // Team totals
  inn.runs += teamRuns;
  inn.extras.wides += wideRuns;
  inn.extras.noBalls += noBallRuns;
  inn.extras.byes += byes;
  inn.extras.legByes += legByes;
  inn.extras.total += wideRuns + noBallRuns + byes + legByes;
  inn.bonusRuns += boundaryBonus + bonusFromMultiplier;
  over.runs += teamRuns;

  // Striker
  if (countsAsBallFaced(p.extraType)) striker.balls += 1;
  striker.runs += batRuns;
  striker.bonusRuns += bonusFromMultiplier;
  if (p.isFour) striker.fours += 1;
  if (p.isSix) striker.sixes += 1;
  const isDot = legal && teamRuns === 0;
  if (isDot) {
    striker.dots += 1;
    inn.dotBalls += 1;
  }

  // Bowler
  const bowlerCharged = chargedToBowler(p.extraType) ? batRuns + wideRuns + noBallRuns : 0;
  bowler.runsConceded += bowlerCharged;
  bowler.currentOverRuns += bowlerCharged;
  over.bowlerRuns += bowlerCharged;
  if (legal) bowler.balls += 1;
  if (isDot) bowler.dots += 1;
  if (p.extraType === "wide") {
    bowler.wides += 1;
    bowler.wideRuns += wideRuns;
  }
  if (p.extraType === "no_ball") {
    bowler.noBalls += 1;
    bowler.noBallRuns += noBallRuns;
  }
  if (p.isFour && chargedToBowler(p.extraType)) bowler.foursConceded += 1;
  if (p.isSix && chargedToBowler(p.extraType)) bowler.sixesConceded += 1;

  // Dot-ball penalty format modifier
  if (isDot && cfg.modifiers.dotBallPenalty) {
    const deduction = Math.min(inn.runs, cfg.modifiers.dotBallPenalty);
    inn.runs -= deduction;
    inn.penaltyDeductions += deduction;
  }

  // Partnership
  const partnership = inn.partnerships[inn.partnerships.length - 1];
  if (partnership && partnership.endBalls === null) {
    partnership.runs += teamRuns;
    if (legal) partnership.balls += 1;
  }

  // Legal ball count
  if (legal) {
    inn.legalBalls += 1;
    over.legalBalls += 1;
  }

  // Wicket
  let wicketView: DeliveryView["wicket"] = null;
  if (p.wicket) {
    const w = p.wicket;
    const credited = creditsBowler(w.type);
    const outBatter = inn.batters[w.batterOutId];
    if (!outBatter) {
      state.warnings.push(`Wicket for unknown batter ${w.batterOutId} at sequence ${sequence}`);
    } else {
      outBatter.status = "out";
      outBatter.outAtBalls = inn.legalBalls;
      outBatter.dismissal = { type: w.type, bowlerId: credited ? p.bowlerId : null, fielderIds: w.fielderIds, isDirectHit: w.isDirectHit ?? false, sequence, atBalls: inn.legalBalls, teamScore: inn.runs };
      inn.wickets += 1;
      over.wickets += 1;
      inn.fallOfWickets.push({ wicketNumber: inn.wickets, score: inn.runs, balls: inn.legalBalls, batterId: w.batterOutId, sequence, dismissalType: w.type });
      if (credited) {
        bowler.wickets += 1;
        bowler.consecutiveWicketBalls += 1;
        if (bowler.consecutiveWicketBalls === 3) bowler.hatTricks += 1;
      }
      // Fielding credit derived from the dismissal
      const fielderTeam = inn.bowlingTeamId;
      if (w.type === "caught" && w.fielderIds[0]) inn.fieldingEvents.push({ sequence, inningsNumber: inn.inningsNumber, fielderId: w.fielderIds[0], teamId: fielderTeam, kind: "catch", runs: 0, relatedSequence: sequence, derivedFromWicket: true });
      if (w.type === "caught_and_bowled") inn.fieldingEvents.push({ sequence, inningsNumber: inn.inningsNumber, fielderId: p.bowlerId, teamId: fielderTeam, kind: "catch", runs: 0, relatedSequence: sequence, derivedFromWicket: true });
      if (w.type === "stumped" && w.fielderIds[0]) inn.fieldingEvents.push({ sequence, inningsNumber: inn.inningsNumber, fielderId: w.fielderIds[0], teamId: fielderTeam, kind: "stumping", runs: 0, relatedSequence: sequence, derivedFromWicket: true });
      if (w.type === "run_out") {
        if (w.isDirectHit && w.fielderIds[0]) {
          inn.fieldingEvents.push({ sequence, inningsNumber: inn.inningsNumber, fielderId: w.fielderIds[0], teamId: fielderTeam, kind: "direct_hit_run_out", runs: 0, relatedSequence: sequence, derivedFromWicket: true });
        } else {
          for (const f of w.fielderIds) inn.fieldingEvents.push({ sequence, inningsNumber: inn.inningsNumber, fielderId: f, teamId: fielderTeam, kind: "assisted_run_out", runs: 0, relatedSequence: sequence, derivedFromWicket: true });
        }
      }
      // Format modifier: wicket run penalty
      if (cfg.modifiers.wicketRunPenalty) {
        const deduction = Math.min(inn.runs, cfg.modifiers.wicketRunPenalty);
        inn.runs -= deduction;
        inn.penaltyDeductions += deduction;
      }
      wicketView = { type: w.type, batterOutId: w.batterOutId, fielderIds: w.fielderIds, isDirectHit: w.isDirectHit ?? false, creditedToBowler: credited };
      closePartnership(inn);
    }
  }
  if (legal && !(p.wicket && creditsBowler(p.wicket.type))) bowler.consecutiveWicketBalls = 0;

  // Strike rotation — runs physically run (boundaries do not change ends)
  const runsRun = p.isFour || p.isSix ? 0 : (p.extraType === "wide" ? p.extraRuns : p.batRuns + (p.extraType === "no_ball" || p.extraType === "bye" || p.extraType === "leg_bye" ? p.extraRuns : 0));
  let swap = runsRun % 2 === 1;
  if (p.wicket && (p.wicket.type === "caught" || p.wicket.type === "caught_and_bowled") && p.wicket.batsmenCrossed) swap = !swap;
  if (swap) {
    const s = inn.strikerId;
    inn.strikerId = inn.nonStrikerId;
    inn.nonStrikerId = s;
  }
  // Vacate the dismissed batter's end
  if (wicketView) {
    if (inn.strikerId === wicketView.batterOutId) {
      inn.strikerId = null;
      inn.pendingBatterEnd = "striker";
    } else if (inn.nonStrikerId === wicketView.batterOutId) {
      inn.nonStrikerId = null;
      inn.pendingBatterEnd = "non_striker";
    }
  }

  // Free hit bookkeeping
  if (p.extraType === "no_ball" && cfg.freeHitOnNoBall && !freeExtras) inn.freeHitPending = true;
  else if (legal) inn.freeHitPending = false;
  // (a wide on a free hit keeps the free hit pending)

  const view: DeliveryView = {
    sequence,
    inningsNumber: inn.inningsNumber,
    overNumber: over.overNumber,
    ballInOver: legal ? over.legalBalls : over.legalBalls + 1,
    label: `${over.overNumber}.${legal ? over.legalBalls : over.legalBalls + 1}`,
    strikerId: p.strikerId,
    nonStrikerId: p.nonStrikerId,
    bowlerId: p.bowlerId,
    batRuns,
    extraType: p.extraType,
    extraRuns: p.extraRuns,
    teamRuns,
    isLegal: legal,
    isFreeHit,
    isFour: p.isFour,
    isSix: p.isSix,
    wicket: wicketView,
    scoreAfter: { runs: inn.runs, wickets: inn.wickets, balls: inn.legalBalls },
    isPowerOver,
    commentary: p.commentary,
    recordedAt: p.recordedAt,
    corrected,
  };
  over.deliveries.push(view);
  inn.deliveries.push(view);

  // Over completion
  if (over.legalBalls >= cfg.ballsPerOver) {
    finalizeCurrentOver(inn, cfg);
    const s = inn.strikerId;
    inn.strikerId = inn.nonStrikerId;
    inn.nonStrikerId = s;
    if (inn.pendingBatterEnd) inn.pendingBatterEnd = inn.pendingBatterEnd === "striker" ? "non_striker" : "striker";
  }

  checkInningsEnd(state, inn, sequence);
  return state;
}

function finalizeCurrentOver(inn: InningsState, cfg: MatchConfig): void {
  const over = inn.currentOver;
  if (!over) return;
  const bowler = inn.currentBowlerId ? inn.bowlers[inn.currentBowlerId] : undefined;
  const complete = over.legalBalls >= cfg.ballsPerOver;
  const isMaiden = complete && over.bowlerRuns === 0 && over.deliveries.every((d) => d.extraType !== "wide" && d.extraType !== "no_ball");
  if (isMaiden && bowler) bowler.maidens += 1;
  inn.overs.push({ overNumber: over.overNumber, bowlerId: inn.currentBowlerId ?? over.deliveries[0]?.bowlerId ?? "", runs: over.runs, wickets: over.wickets, legalBalls: over.legalBalls, isMaiden, deliveries: over.deliveries });
  inn.previousOverBowlerId = inn.currentBowlerId;
  inn.currentOver = null;
  inn.currentBowlerId = null;
  if (bowler) bowler.currentOverRuns = 0;
}

function checkInningsEnd(state: MatchState, inn: InningsState, sequence: number): void {
  if (inn.status === "completed") return;
  const cfg = state.config;
  if (inn.target !== null && inn.runs >= inn.target) {
    endInnings(state, inn, "target_reached", sequence);
    return;
  }
  const maxWickets = wicketsAvailable(cfg, inn);
  const playersPerSide = inn.isSuperOver ? 3 : cfg.playersPerSide;
  const battersRemaining = playersPerSide - inn.wickets - inn.retiredAvailable.length;
  const minAtCrease = cfg.modifiers.lastManStands && !inn.isSuperOver ? 1 : 2;
  if (inn.wickets >= maxWickets || battersRemaining < minAtCrease) {
    // If retired batters can return, the innings continues only if someone is available.
    if (inn.wickets >= maxWickets || inn.retiredAvailable.length === 0) {
      endInnings(state, inn, "all_out", sequence);
      return;
    }
  }
  if (inn.oversLimitBalls !== null && inn.legalBalls >= inn.oversLimitBalls) {
    endInnings(state, inn, "overs_completed", sequence);
  }
}

/* ───────────────────────────── result ───────────────────────────── */

export function computeResult(state: MatchState): MatchResult | null {
  if (state.abandoned) return state.result;
  const cfg = state.config;
  const main = state.innings.filter((i) => !i.isSuperOver);
  if (main.length === 0) return null;
  const teamA = cfg.teamAId;
  const teamB = cfg.teamBId;
  const totals = aggregate(main);
  const fieldingPoints: Record<string, number> = {};
  if (cfg.modifiers.fieldingPointsCountTowardsResult) {
    for (const i of main) fieldingPoints[i.bowlingTeamId] = (fieldingPoints[i.bowlingTeamId] ?? 0) + i.fieldingPointsForBowlingSide;
  }
  const scoreA = (totals[teamA] ?? 0) + (fieldingPoints[teamA] ?? 0);
  const scoreB = (totals[teamB] ?? 0) + (fieldingPoints[teamB] ?? 0);
  const lastInnings = main[main.length - 1]!;
  const allCompleted = main.every((i) => i.status === "completed");
  const expectedInnings = cfg.inningsPerSide * 2;

  const describeMargin = (winner: string, loser: string): MatchResult => {
    const winnerBattedLast = lastInnings.battingTeamId === winner;
    const method: MatchResult["method"] = cfg.modifiers.fieldingPointsCountTowardsResult ? "fielding_points" : state.dls?.applied ? "dls" : main.some((i) => i.forfeited) ? "forfeit" : "standard";
    if (winnerBattedLast && lastInnings.endReason === "target_reached") {
      const wicketsInHand = wicketsAvailable(cfg, lastInnings) - lastInnings.wickets;
      const ballsRemaining = lastInnings.oversLimitBalls !== null ? lastInnings.oversLimitBalls - lastInnings.legalBalls : null;
      return {
        type: "win",
        winnerTeamId: winner,
        loserTeamId: loser,
        marginRuns: null,
        marginWickets: wicketsInHand,
        ballsRemaining,
        byInnings: false,
        method,
        description: `won by ${wicketsInHand} wicket${wicketsInHand === 1 ? "" : "s"}${ballsRemaining !== null && ballsRemaining > 0 ? ` with ${ballsRemaining} ball${ballsRemaining === 1 ? "" : "s"} remaining` : ""}${method === "dls" ? " (DLS method)" : ""}`,
      };
    }
    // Innings victory in multi-innings cricket
    if (cfg.inningsPerSide === 2) {
      const winnerInnings = main.filter((i) => i.battingTeamId === winner).length;
      const loserInnings = main.filter((i) => i.battingTeamId === loser).length;
      if (winnerInnings === 1 && loserInnings === 2) {
        const margin = (totals[winner] ?? 0) - (totals[loser] ?? 0);
        return { type: "win", winnerTeamId: winner, loserTeamId: loser, marginRuns: margin, marginWickets: null, ballsRemaining: null, byInnings: true, method, description: `won by an innings and ${margin} run${margin === 1 ? "" : "s"}` };
      }
    }
    const winnerScore = winner === teamA ? scoreA : scoreB;
    const loserScore = winner === teamA ? scoreB : scoreA;
    const margin = winnerScore - loserScore;
    return {
      type: "win",
      winnerTeamId: winner,
      loserTeamId: loser,
      marginRuns: margin,
      marginWickets: null,
      ballsRemaining: null,
      byInnings: false,
      method,
      description: `won by ${margin} run${margin === 1 ? "" : "s"}${method === "dls" ? " (DLS method)" : method === "fielding_points" ? " (including fielding points)" : ""}`,
    };
  };

  if (!allCompleted || main.length < expectedInnings) {
    // Early decision (innings win) handled by isMatchDecided; otherwise undecided/draw if match_end forced.
    if (state.status === "completed") {
      if (cfg.inningsPerSide === 2) {
        if (scoreA !== scoreB && main.length === 3 && allCompleted) {
          const winner = scoreA > scoreB ? teamA : teamB;
          return describeMargin(winner, winner === teamA ? teamB : teamA);
        }
        return { type: "draw", winnerTeamId: null, loserTeamId: null, marginRuns: null, marginWickets: null, ballsRemaining: null, byInnings: false, method: null, description: "Match drawn" };
      }
      return { type: "no_result", winnerTeamId: null, loserTeamId: null, marginRuns: null, marginWickets: null, ballsRemaining: null, byInnings: false, method: null, description: "No result" };
    }
    return null;
  }

  if (scoreA === scoreB) {
    const superOvers = state.innings.filter((i) => i.isSuperOver);
    if (cfg.superOverOnTie && superOvers.length >= 2) {
      const pair = superOvers.slice(-2);
      const soTotals = aggregate(pair);
      const sa = soTotals[teamA] ?? 0;
      const sb = soTotals[teamB] ?? 0;
      if (sa !== sb) {
        const winner = sa > sb ? teamA : teamB;
        return { type: "win", winnerTeamId: winner, loserTeamId: winner === teamA ? teamB : teamA, marginRuns: null, marginWickets: null, ballsRemaining: null, byInnings: false, method: "super_over", description: "won the Super Over" };
      }
    }
    return { type: "tie", winnerTeamId: null, loserTeamId: null, marginRuns: null, marginWickets: null, ballsRemaining: null, byInnings: false, method: state.dls?.applied ? "dls" : "standard", description: "Match tied" };
  }
  const winner = scoreA > scoreB ? teamA : teamB;
  return describeMargin(winner, winner === teamA ? teamB : teamA);
}
