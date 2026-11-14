import type { DeliveryPayload, DismissalType, MatchConfig, ScoringEventPayload } from "@smart-cricket/types";
import { createRng, pick } from "./random";
import { deriveMatchState, type EngineEvent } from "./reducer";
import { currentInnings, type MatchState } from "./state";
import { validateEvent } from "./validate";

/**
 * Deterministic match simulator.
 *
 * Produces a legal, fully validated event log for a limited-overs match from a seed. It exists for
 * DEMONSTRATION data, tests and load fixtures only — simulated matches are flagged `is_demo` and are
 * never presented as real events (PDF p. 42, "clearly labelled demonstration data").
 */

export interface SimulatedTeam {
  id: string;
  /** Batting order. */
  playerIds: string[];
  /** Players who bowl (defaults to the last six in the batting order). */
  bowlerIds?: string[];
  wicketkeeperId?: string;
}

export interface SimulateOptions {
  config: MatchConfig;
  teamA: SimulatedTeam;
  teamB: SimulatedTeam;
  seed: number;
  tossWonBy?: string;
  decision?: "bat" | "bowl";
  /** Stop early (e.g. to leave a match "live"). Checked after every event. */
  stopWhen?: (state: MatchState, events: EngineEvent[]) => boolean;
  /** Wall-clock start for `recordedAt` stamps (optional). */
  startAt?: Date;
  secondsPerBall?: number;
  /** Outcome weights per legal ball; defaults approximate T20 cricket. */
  weights?: Partial<OutcomeWeights>;
}

export interface OutcomeWeights {
  wide: number;
  noBall: number;
  wicket: number;
  dot: number;
  one: number;
  two: number;
  three: number;
  four: number;
  six: number;
}

const DEFAULT_WEIGHTS: OutcomeWeights = { wide: 4, noBall: 1.5, wicket: 4.5, dot: 34, one: 31, two: 9.5, three: 1.5, four: 10, six: 4 };

const DISMISSALS: { type: DismissalType; weight: number }[] = [
  { type: "caught", weight: 52 },
  { type: "bowled", weight: 20 },
  { type: "lbw", weight: 10 },
  { type: "run_out", weight: 9 },
  { type: "stumped", weight: 4 },
  { type: "caught_and_bowled", weight: 4 },
  { type: "hit_wicket", weight: 1 },
];

function weighted<T extends { weight: number }>(items: readonly T[], rng: () => number): T {
  const total = items.reduce((s, i) => s + i.weight, 0);
  let r = rng() * total;
  for (const item of items) {
    r -= item.weight;
    if (r <= 0) return item;
  }
  return items[items.length - 1]!;
}

export interface SimulationResult {
  events: EngineEvent[];
  state: MatchState;
}

export function simulateMatch(options: SimulateOptions): SimulationResult {
  const { config, teamA, teamB } = options;
  const rng = createRng(options.seed);
  const weights = { ...DEFAULT_WEIGHTS, ...options.weights };
  const events: EngineEvent[] = [];
  let seq = 0;
  let clock = options.startAt ? options.startAt.getTime() : null;
  const secondsPerBall = options.secondsPerBall ?? 38;

  const teams: Record<string, SimulatedTeam> = { [teamA.id]: teamA, [teamB.id]: teamB };
  const bowlersOf = (team: SimulatedTeam) => team.bowlerIds ?? team.playerIds.slice(Math.max(0, team.playerIds.length - 6));
  const keeperOf = (team: SimulatedTeam) => team.wicketkeeperId ?? team.playerIds[Math.min(6, team.playerIds.length - 1)]!;

  let state = deriveMatchState(config, events);

  const push = (payload: ScoringEventPayload) => {
    const v = validateEvent(state, payload, config);
    if (!v.ok) {
      throw new Error(`simulateMatch produced an invalid event (${payload.type}): ${v.errors.map((e) => e.message).join("; ")}`);
    }
    seq += 1;
    const ev: EngineEvent = { sequence: seq, payload };
    if (clock !== null) {
      ev.createdAt = new Date(clock).toISOString();
      clock += (payload.type === "delivery" ? secondsPerBall : 20) * 1000;
    }
    events.push(ev);
    state = deriveMatchState(config, events);
  };

  const shouldStop = () => options.stopWhen?.(state, events) ?? false;

  // Toss
  const tossWonBy = options.tossWonBy ?? (rng() < 0.5 ? teamA.id : teamB.id);
  const decision = options.decision ?? (rng() < 0.55 ? "bat" : "bowl");
  push({ type: "toss", wonByTeamId: tossWonBy, decision });
  if (shouldStop()) return { events, state };

  const other = (id: string) => (id === teamA.id ? teamB.id : teamA.id);
  let battingTeamId = decision === "bat" ? tossWonBy : other(tossWonBy);

  const maxInnings = config.inningsPerSide * 2;
  let guard = 0;

  while (state.status !== "completed" && state.status !== "abandoned" && guard++ < 20000) {
    const inn = currentInnings(state);

    // Start the next innings when needed.
    if (!inn || inn.status === "completed") {
      const mainDone = state.innings.filter((i) => !i.isSuperOver).length;
      if (mainDone >= maxInnings) {
        // Tie with super over configured → one-over eliminator each.
        const superDone = state.innings.filter((i) => i.isSuperOver).length;
        if (!config.superOverOnTie || superDone >= 2) break;
        const lastMain = state.innings[state.innings.length - 1]!;
        const soBatting = superDone === 0 ? lastMain.battingTeamId : other(state.innings[state.innings.length - 1]!.battingTeamId);
        push({ type: "innings_start", inningsNumber: state.innings.length + 1, battingTeamId: soBatting, bowlingTeamId: other(soBatting), isSuperOver: true, isFollowOn: false, oversLimitBalls: config.superOverBalls });
      } else {
        if (mainDone > 0) battingTeamId = other(state.innings[state.innings.length - 1]!.battingTeamId);
        push({ type: "innings_start", inningsNumber: mainDone + 1, battingTeamId, bowlingTeamId: other(battingTeamId), isSuperOver: false, isFollowOn: false, oversLimitBalls: null });
      }
      if (shouldStop()) break;
      continue;
    }

    const batting = teams[inn.battingTeamId]!;
    const bowling = teams[inn.bowlingTeamId]!;
    const n = inn.inningsNumber;

    // Batters
    if (!inn.strikerId || !inn.nonStrikerId) {
      const used = new Set(inn.battingOrder);
      const next = batting.playerIds.find((id) => !used.has(id) && !(inn.batters[id] && inn.batters[id]!.status !== "not_out"));
      if (!next) {
        // No batter available (e.g. retired hurt with nobody left) — close the innings.
        push({ type: "innings_end", inningsNumber: n, reason: "all_out" });
        if (shouldStop()) break;
        continue;
      }
      const end = inn.pendingBatterEnd ?? (!inn.strikerId ? "striker" : "non_striker");
      push({ type: "batter_in", inningsNumber: n, batterId: next, end });
      if (shouldStop()) break;
      continue;
    }

    // Bowler for a new over
    if (!inn.currentBowlerId) {
      const quota = inn.isSuperOver ? 1 : config.maxOversPerBowler;
      const bpo = config.ballsPerOver;
      const candidates = bowlersOf(bowling).filter((id) => {
        if (id === inn.previousOverBowlerId) return false;
        if (quota === null || quota === undefined) return true;
        const b = inn.bowlers[id];
        return !b || Math.floor(b.balls / bpo) < quota;
      });
      const pool = candidates.length ? candidates : bowling.playerIds.filter((id) => id !== inn.previousOverBowlerId);
      // Prefer frontline bowlers early, rotate deterministically.
      const over = inn.overs.length;
      const chosen = pool[(over + Math.floor(rng() * 2)) % pool.length]!;
      push({ type: "bowler_change", inningsNumber: n, bowlerId: chosen, midOver: false });
      if (shouldStop()) break;
      continue;
    }

    // A delivery
    const strikerId = inn.strikerId;
    const nonStrikerId = inn.nonStrikerId;
    const bowlerId = inn.currentBowlerId;
    const outcome = weighted(
      [
        { k: "wide", weight: weights.wide },
        { k: "noBall", weight: weights.noBall },
        { k: "wicket", weight: inn.freeHitPending ? weights.wicket * 0.2 : weights.wicket },
        { k: "dot", weight: weights.dot },
        { k: "one", weight: weights.one },
        { k: "two", weight: weights.two },
        { k: "three", weight: weights.three },
        { k: "four", weight: weights.four },
        { k: "six", weight: weights.six },
      ] as const,
      rng,
    ).k;

    const base: DeliveryPayload = { type: "delivery", inningsNumber: n, strikerId, nonStrikerId, bowlerId, batRuns: 0, extraType: "none", extraRuns: 0, isFour: false, isSix: false };
    let payload: DeliveryPayload = base;
    switch (outcome) {
      case "wide":
        payload = { ...base, extraType: "wide", extraRuns: rng() < 0.08 ? 4 : 0 };
        break;
      case "noBall":
        payload = { ...base, extraType: "no_ball", batRuns: rng() < 0.4 ? (rng() < 0.5 ? 1 : 4) : 0 };
        if (payload.batRuns === 4) payload = { ...payload, isFour: true };
        break;
      case "dot":
        break;
      case "one":
        payload = { ...base, batRuns: 1 };
        break;
      case "two":
        payload = { ...base, batRuns: 2 };
        break;
      case "three":
        payload = { ...base, batRuns: 3 };
        break;
      case "four":
        payload = { ...base, batRuns: 4, isFour: true };
        break;
      case "six":
        payload = { ...base, batRuns: 6, isSix: true };
        break;
      case "wicket": {
        let d = weighted(DISMISSALS, rng).type;
        if (inn.freeHitPending && d !== "run_out") d = "run_out";
        const fielders = bowling.playerIds.filter((id) => id !== bowlerId);
        const keeper = keeperOf(bowling);
        if (d === "caught") payload = { ...base, wicket: { type: d, batterOutId: strikerId, fielderIds: [rng() < 0.3 ? keeper : (pick(fielders, rng) ?? keeper)], batsmenCrossed: rng() < 0.3 } };
        else if (d === "stumped") payload = { ...base, extraType: rng() < 0.3 ? "wide" : "none", wicket: { type: d, batterOutId: strikerId, fielderIds: [keeper] } };
        else if (d === "run_out") {
          const direct = rng() < 0.5;
          const f1 = pick(fielders, rng) ?? keeper;
          const outId = rng() < 0.6 ? strikerId : nonStrikerId;
          payload = { ...base, batRuns: rng() < 0.6 ? 1 : 0, wicket: { type: d, batterOutId: outId, fielderIds: direct ? [f1] : [f1, keeper], isDirectHit: direct } };
        } else payload = { ...base, wicket: { type: d, batterOutId: strikerId, fielderIds: [] } };
        break;
      }
    }

    push(payload);
    if (shouldStop()) break;

    // Occasional fielding incidents for the fielding statistics module.
    const r = rng();
    const liveInn = currentInnings(state);
    if (liveInn && liveInn.status !== "completed" && state.status === "live") {
      const fielders = bowling.playerIds.filter((id) => id !== bowlerId);
      if (r < 0.012) push({ type: "fielding", inningsNumber: n, fielderId: pick(fielders, rng) ?? keeperOf(bowling), kind: "dropped_catch", relatedSequence: seq });
      else if (r < 0.03) push({ type: "fielding", inningsNumber: n, fielderId: pick(fielders, rng) ?? keeperOf(bowling), kind: "runs_saved", runs: 1 + Math.floor(rng() * 2), relatedSequence: seq });
      else if (r < 0.04) push({ type: "fielding", inningsNumber: n, fielderId: pick(fielders, rng) ?? keeperOf(bowling), kind: "misfield", runs: 1, relatedSequence: seq });
      if (shouldStop()) break;
    }
  }

  return { events, state };
}
