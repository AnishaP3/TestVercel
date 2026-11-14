import type { MatchConfig, ScoringEventPayload } from "@smart-cricket/types";
import { canDismissNonStriker, isDismissalAllowed, requiresFielder } from "./rules";
import { currentInnings, wicketsAvailable, type MatchState } from "./state";

export interface ValidationIssue {
  code: string;
  message: string;
  path?: string;
}

export interface ValidationResult {
  ok: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
}

/**
 * Validate an event against the current derived state *before* it is appended.
 * Errors block the append; warnings are returned to the scorer for confirmation.
 */
export function validateEvent(state: MatchState, payload: ScoringEventPayload, config: MatchConfig = state.config): ValidationResult {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const err = (code: string, message: string, path?: string) => errors.push({ code, message, path });
  const warn = (code: string, message: string, path?: string) => warnings.push({ code, message, path });

  const terminal = state.status === "completed" || state.status === "abandoned" || state.status === "no_result" || state.status === "cancelled";
  if (terminal && payload.type !== "void" && payload.type !== "correct") {
    err("MATCH_OVER", `The match is ${state.status}; only corrections are allowed`);
    return { ok: false, errors, warnings };
  }

  switch (payload.type) {
    case "toss": {
      if (state.toss) err("TOSS_RECORDED", "The toss has already been recorded");
      if (payload.wonByTeamId !== config.teamAId && payload.wonByTeamId !== config.teamBId) err("INVALID_TEAM", "Toss winner must be one of the two teams", "wonByTeamId");
      break;
    }
    case "innings_start": {
      if (!state.toss) err("NO_TOSS", "Record the toss before starting an innings");
      const open = currentInnings(state);
      if (open && open.status !== "completed") err("INNINGS_OPEN", `Innings ${open.inningsNumber} is still in progress`);
      const expected = state.innings.length + 1;
      if (payload.inningsNumber !== expected) err("INNINGS_SEQUENCE", `Expected innings number ${expected}`, "inningsNumber");
      const teams = new Set([config.teamAId, config.teamBId]);
      if (!teams.has(payload.battingTeamId) || !teams.has(payload.bowlingTeamId)) err("INVALID_TEAM", "Teams must be the two match teams");
      if (payload.battingTeamId === payload.bowlingTeamId) err("SAME_TEAM", "Batting and bowling teams must differ");
      const mainInnings = state.innings.filter((i) => !i.isSuperOver);
      if (!payload.isSuperOver && mainInnings.length >= config.inningsPerSide * 2) err("TOO_MANY_INNINGS", "All scheduled innings have been played");
      if (payload.isSuperOver && !config.superOverOnTie) err("SUPER_OVER_DISABLED", "Super overs are not enabled for this match");
      if (payload.isSuperOver && mainInnings.length < config.inningsPerSide * 2) err("SUPER_OVER_EARLY", "A super over can only follow a tied match");
      break;
    }
    case "batter_in": {
      const inn = requireInnings(state, payload.inningsNumber, err);
      if (!inn) break;
      if (inn.status === "completed") err("INNINGS_CLOSED", "The innings has ended");
      const existing = inn.batters[payload.batterId];
      if (existing?.status === "out" || existing?.status === "retired_out") err("BATTER_OUT", "This batter has already been dismissed", "batterId");
      if (existing?.status === "not_out" && (inn.strikerId === payload.batterId || inn.nonStrikerId === payload.batterId)) err("ALREADY_BATTING", "This batter is already at the crease", "batterId");
      if (inn.strikerId !== null && inn.nonStrikerId !== null) err("CREASE_FULL", "Two batters are already at the crease");
      const playersPerSide = inn.isSuperOver ? 3 : config.playersPerSide;
      if (!existing && inn.battingOrder.length >= playersPerSide) err("NO_BATTERS_LEFT", `All ${playersPerSide} batters have already batted`);
      break;
    }
    case "bowler_change": {
      const inn = requireInnings(state, payload.inningsNumber, err);
      if (!inn) break;
      checkBowlerEligibility(state, inn.inningsNumber, payload.bowlerId, payload.midOver, err, warn);
      break;
    }
    case "delivery": {
      const inn = requireInnings(state, payload.inningsNumber, err);
      if (!inn) break;
      if (inn.status === "completed") err("INNINGS_CLOSED", "The innings has ended");
      if (inn.status === "interrupted") err("INTERRUPTED", "Play is interrupted; record a resume event first");
      if (inn.strikerId === null || inn.nonStrikerId === null) err("BATTERS_MISSING", "Two batters must be at the crease before a delivery");
      if (payload.strikerId === payload.nonStrikerId) err("SAME_BATTER", "Striker and non-striker must be different players");
      const atCrease = new Set([inn.strikerId, inn.nonStrikerId]);
      if (inn.strikerId && inn.nonStrikerId && (!atCrease.has(payload.strikerId) || !atCrease.has(payload.nonStrikerId))) {
        err("BATTER_NOT_AT_CREASE", "Striker/non-striker do not match the batters at the crease");
      } else if (inn.strikerId && payload.strikerId !== inn.strikerId) {
        warn("STRIKE_OVERRIDE", "Striker differs from the derived strike; the scorer's choice will be used");
      }
      if (payload.bowlerId === payload.strikerId || payload.bowlerId === payload.nonStrikerId) err("BOWLER_IS_BATTER", "The bowler cannot be one of the batters");
      if (!inn.currentOver || inn.currentOver.legalBalls === 0) {
        checkBowlerEligibility(state, inn.inningsNumber, payload.bowlerId, false, err, warn);
      } else if (inn.currentBowlerId && payload.bowlerId !== inn.currentBowlerId) {
        warn("MID_OVER_CHANGE", "Bowler changed mid-over (treated as an injury replacement)");
      }

      // Extras / runs consistency
      if (payload.extraType === "wide" && payload.batRuns > 0) err("WIDE_BAT_RUNS", "No bat runs can be scored off a wide", "batRuns");
      if ((payload.extraType === "bye" || payload.extraType === "leg_bye") && payload.batRuns > 0) err("BYE_BAT_RUNS", "Byes/leg-byes cannot be combined with bat runs", "batRuns");
      if ((payload.extraType === "bye" || payload.extraType === "leg_bye") && payload.extraRuns === 0) err("BYE_ZERO", "Enter the number of byes/leg-byes run", "extraRuns");
      if (payload.extraType === "none" && payload.extraRuns > 0) err("EXTRA_RUNS_WITHOUT_EXTRA", "extraRuns requires an extra type", "extraRuns");
      if (payload.isFour && payload.isSix) err("FOUR_AND_SIX", "A delivery cannot be both a four and a six");
      if (payload.isSix && payload.batRuns !== 6) err("SIX_RUNS", "A six must credit 6 bat runs", "batRuns");
      if (payload.isFour) {
        const boundaryRuns = payload.extraType === "wide" ? payload.extraRuns : payload.extraType === "bye" || payload.extraType === "leg_bye" ? payload.extraRuns : payload.batRuns;
        if (boundaryRuns < 4) err("FOUR_RUNS", "A boundary four must be worth at least 4 runs", "batRuns");
      }
      if (payload.batRuns === 6 && !payload.isSix) warn("SIX_FLAG", "6 bat runs without the six flag — treated as all run");

      // Wicket
      if (payload.wicket) {
        const w = payload.wicket;
        const allowed = isDismissalAllowed(w.type, payload.extraType, inn.freeHitPending);
        if (!allowed.allowed) err("DISMISSAL_NOT_ALLOWED", allowed.reason ?? "Dismissal not allowed", "wicket.type");
        if (w.batterOutId !== payload.strikerId && w.batterOutId !== payload.nonStrikerId) err("WICKET_BATTER", "Dismissed batter must be at the crease", "wicket.batterOutId");
        if (w.batterOutId === payload.nonStrikerId && !canDismissNonStriker(w.type)) err("NON_STRIKER_DISMISSAL", `The non-striker cannot be ${w.type}`, "wicket.batterOutId");
        if (requiresFielder(w.type) && w.fielderIds.length === 0) err("FIELDER_REQUIRED", `${w.type} requires a fielder`, "wicket.fielderIds");
        if (w.type === "caught" && payload.batRuns > 0 && !payload.isFour) warn("RUNS_ON_CATCH", "Runs recorded on a caught dismissal (only possible if completed before the catch) — please confirm");
        if (w.type === "bowled" || w.type === "lbw" || w.type === "caught" || w.type === "caught_and_bowled" || w.type === "stumped" || w.type === "hit_wicket") {
          if (payload.batRuns > 0 && w.type !== "caught") err("RUNS_WITH_DISMISSAL", `No runs can be scored when ${w.type}`, "batRuns");
        }
        if (inn.wickets + 1 > wicketsAvailable(config, inn)) err("TOO_MANY_WICKETS", "All wickets have already fallen");
      }
      if (inn.oversLimitBalls !== null && inn.legalBalls >= inn.oversLimitBalls) err("OVERS_COMPLETE", "The overs quota has been bowled");
      break;
    }
    case "retired": {
      const inn = requireInnings(state, payload.inningsNumber, err);
      if (!inn) break;
      if (inn.strikerId !== payload.batterId && inn.nonStrikerId !== payload.batterId) err("NOT_AT_CREASE", "Only a batter at the crease can retire", "batterId");
      break;
    }
    case "penalty_runs":
    case "dead_ball":
    case "fielding": {
      const inn = requireInnings(state, payload.inningsNumber, err);
      if (inn && inn.status === "completed" && payload.type !== "fielding") err("INNINGS_CLOSED", "The innings has ended");
      if (payload.type === "fielding") {
        const derivedKinds = new Set(["catch", "stumping", "direct_hit_run_out", "assisted_run_out"]);
        if (derivedKinds.has(payload.kind)) err("DERIVED_KIND", `${payload.kind} is derived from the dismissal on the delivery; record the wicket instead`, "kind");
        if ((payload.kind === "runs_saved" || payload.kind === "boundary_save") && !payload.runs) err("RUNS_REQUIRED", "Enter the runs saved", "runs");
      }
      break;
    }
    case "interruption": {
      const inn = requireInnings(state, payload.inningsNumber, err);
      if (inn?.status === "interrupted") err("ALREADY_INTERRUPTED", "Play is already interrupted");
      if (inn?.status === "completed") err("INNINGS_CLOSED", "The innings has ended");
      break;
    }
    case "resume": {
      const inn = requireInnings(state, payload.inningsNumber, err);
      if (inn && inn.status !== "interrupted") err("NOT_INTERRUPTED", "Play is not interrupted");
      if (inn && payload.revisedOversBalls && payload.revisedOversBalls < inn.legalBalls) err("REVISED_BELOW_BOWLED", "Revised overs cannot be fewer than overs already bowled", "revisedOversBalls");
      if (inn && payload.revisedOversBalls && inn.scheduledBalls && payload.revisedOversBalls > inn.scheduledBalls) err("REVISED_ABOVE_SCHEDULED", "Revised overs cannot exceed the scheduled overs", "revisedOversBalls");
      break;
    }
    case "target_set": {
      const inn = requireInnings(state, payload.inningsNumber, err);
      if (inn && inn.status === "completed") err("INNINGS_CLOSED", "The innings has ended");
      if (inn && inn.target === null) warn("NO_STANDARD_TARGET", "This innings had no target (first innings) — setting one is unusual");
      if (inn && payload.target <= inn.runs) err("TARGET_REACHED", "Target must exceed the current score");
      break;
    }
    case "declaration": {
      const inn = requireInnings(state, payload.inningsNumber, err);
      if (config.inningsPerSide !== 2) warn("DECLARATION_LIMITED_OVERS", "Declarations are unusual in limited-overs cricket");
      if (inn?.status === "completed") err("INNINGS_CLOSED", "The innings has ended");
      break;
    }
    case "forfeit": {
      const inn = requireInnings(state, payload.inningsNumber, err);
      if (inn && payload.teamId !== inn.battingTeamId) err("FORFEIT_TEAM", "Only the batting side can forfeit its innings", "teamId");
      break;
    }
    case "follow_on": {
      if (config.inningsPerSide !== 2) err("FOLLOW_ON_FORMAT", "Follow-on applies only to two-innings matches");
      const main = state.innings.filter((i) => !i.isSuperOver);
      if (main.length !== 2 || !main.every((i) => i.status === "completed")) err("FOLLOW_ON_TIMING", "Follow-on can be enforced only after both first innings");
      break;
    }
    case "innings_end": {
      const inn = requireInnings(state, payload.inningsNumber, err);
      if (inn?.status === "completed") err("INNINGS_CLOSED", "The innings has already ended");
      break;
    }
    case "substitute_fielder": {
      if (payload.teamId !== config.teamAId && payload.teamId !== config.teamBId) err("INVALID_TEAM", "Unknown team", "teamId");
      if (payload.playerInId === payload.playerOutId) err("SAME_PLAYER", "Substitute must differ from the replaced player");
      break;
    }
    case "abandon":
    case "match_end": {
      if (payload.type === "match_end") {
        const inn = currentInnings(state);
        if (inn && inn.status !== "completed" && config.inningsPerSide === 1) warn("MATCH_END_INCOMPLETE", "Ending the match with an innings in progress — result will be no result/draw");
      }
      break;
    }
    case "void": {
      if (!eventExists(state, payload.targetSequence)) err("TARGET_NOT_FOUND", `No event with sequence ${payload.targetSequence}`);
      if (state.voidedSequences.includes(payload.targetSequence)) err("ALREADY_VOID", "This event has already been voided");
      break;
    }
    case "correct": {
      if (!eventExists(state, payload.targetSequence)) err("TARGET_NOT_FOUND", `No event with sequence ${payload.targetSequence}`);
      if (state.voidedSequences.includes(payload.targetSequence)) err("TARGET_VOID", "Cannot correct a voided event");
      break;
    }
    default:
      break;
  }

  return { ok: errors.length === 0, errors, warnings };
}

function requireInnings(state: MatchState, inningsNumber: number, err: (c: string, m: string, p?: string) => void) {
  const inn = state.innings.find((i) => i.inningsNumber === inningsNumber);
  if (!inn) err("INNINGS_NOT_FOUND", `Innings ${inningsNumber} has not started`, "inningsNumber");
  return inn ?? null;
}

function eventExists(state: MatchState, sequence: number): boolean {
  return sequence >= 1 && sequence <= state.lastSequence;
}

function checkBowlerEligibility(
  state: MatchState,
  inningsNumber: number,
  bowlerId: string,
  midOver: boolean,
  err: (c: string, m: string, p?: string) => void,
  warn: (c: string, m: string, p?: string) => void,
) {
  const inn = state.innings.find((i) => i.inningsNumber === inningsNumber);
  if (!inn) return;
  const cfg = state.config;
  if (!midOver && inn.previousOverBowlerId === bowlerId && inn.currentOver === null) {
    const allowed = cfg.modifiers.maxConsecutiveOversPerBowler ?? 1;
    if (allowed <= 1) err("CONSECUTIVE_OVERS", "A bowler cannot bowl consecutive overs", "bowlerId");
  }
  const bowler = inn.bowlers[bowlerId];
  const maxOvers = inn.isSuperOver ? 1 : cfg.maxOversPerBowler;
  if (bowler && maxOvers !== null) {
    const completedOvers = Math.floor(bowler.balls / cfg.ballsPerOver);
    if (!midOver && completedOvers >= maxOvers) err("BOWLER_QUOTA", `This bowler has already bowled the maximum of ${maxOvers} overs`, "bowlerId");
    else if (!midOver && completedOvers === maxOvers - 1) warn("BOWLER_LAST_OVER", "This is the bowler's final permitted over");
  }
  if (bowlerId === inn.strikerId || bowlerId === inn.nonStrikerId) err("BOWLER_IS_BATTER", "The bowler cannot be one of the batters", "bowlerId");
}
