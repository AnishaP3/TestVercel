import type { FieldingEventKind } from "@smart-cricket/types";
import type { FieldingEventView, InningsState } from "./state";

/**
 * Configurable fielding points. The PDF (p. 12) gives *illustrative* sample values which are
 * used here as the default rule set; organizers can store their own rule sets in
 * `performance_rule_sets` and pass them in.
 */
export interface FieldingPointsRules {
  id: string;
  name: string;
  catch: number;
  directHitRunOut: number;
  assistedRunOut: number;
  stumping: number;
  droppedCatch: number;
  misfield: number;
  /** Points per run saved. */
  runSaved: number;
  boundarySave: number;
  successfulThrow: number;
  wicketkeepingContribution: number;
}

export const DEFAULT_FIELDING_RULES: FieldingPointsRules = {
  id: "default-sample",
  name: "Sample defaults (PDF p.12 — illustrative, configurable)",
  catch: 8,
  directHitRunOut: 12,
  assistedRunOut: 6,
  stumping: 10,
  droppedCatch: -5,
  misfield: -2,
  runSaved: 1,
  boundarySave: 4,
  successfulThrow: 2,
  wicketkeepingContribution: 2,
};

/** Higher-value rule set used by the FIELDING CHALLENGE format (PDF p. 17). */
export const FIELDING_CHALLENGE_RULES: FieldingPointsRules = {
  ...DEFAULT_FIELDING_RULES,
  id: "fielding-challenge",
  name: "Fielding Challenge (extra catch points, direct-hit bonus)",
  catch: 12,
  directHitRunOut: 18,
  assistedRunOut: 8,
  stumping: 12,
  boundarySave: 5,
};

export const FIELDING_RULE_SETS: Record<string, FieldingPointsRules> = {
  [DEFAULT_FIELDING_RULES.id]: DEFAULT_FIELDING_RULES,
  [FIELDING_CHALLENGE_RULES.id]: FIELDING_CHALLENGE_RULES,
};

export function fieldingRulesById(id: string | undefined | null): FieldingPointsRules {
  return (id && FIELDING_RULE_SETS[id]) || DEFAULT_FIELDING_RULES;
}

export interface FieldingTally {
  playerId: string;
  teamId: string;
  catches: number;
  droppedCatches: number;
  runOutsDirect: number;
  runOutsAssisted: number;
  stumpings: number;
  misfields: number;
  runsSaved: number;
  boundarySaves: number;
  successfulThrows: number;
  wicketkeepingContributions: number;
  fieldingPoints: number;
}

export function emptyFieldingTally(playerId: string, teamId: string): FieldingTally {
  return {
    playerId,
    teamId,
    catches: 0,
    droppedCatches: 0,
    runOutsDirect: 0,
    runOutsAssisted: 0,
    stumpings: 0,
    misfields: 0,
    runsSaved: 0,
    boundarySaves: 0,
    successfulThrows: 0,
    wicketkeepingContributions: 0,
    fieldingPoints: 0,
  };
}

export function pointsForFieldingEvent(kind: FieldingEventKind, runs: number, rules: FieldingPointsRules): number {
  switch (kind) {
    case "catch":
      return rules.catch;
    case "dropped_catch":
      return rules.droppedCatch;
    case "direct_hit_run_out":
      return rules.directHitRunOut;
    case "assisted_run_out":
      return rules.assistedRunOut;
    case "stumping":
      return rules.stumping;
    case "misfield":
      return rules.misfield;
    case "runs_saved":
      return rules.runSaved * Math.max(0, runs);
    case "boundary_save":
      return rules.boundarySave + rules.runSaved * Math.max(0, runs);
    case "successful_throw":
      return rules.successfulThrow;
    case "wicketkeeping_contribution":
      return rules.wicketkeepingContribution;
    default:
      return 0;
  }
}

export function applyFieldingEvent(tally: FieldingTally, ev: FieldingEventView, rules: FieldingPointsRules): void {
  switch (ev.kind) {
    case "catch":
      tally.catches += 1;
      break;
    case "dropped_catch":
      tally.droppedCatches += 1;
      break;
    case "direct_hit_run_out":
      tally.runOutsDirect += 1;
      break;
    case "assisted_run_out":
      tally.runOutsAssisted += 1;
      break;
    case "stumping":
      tally.stumpings += 1;
      break;
    case "misfield":
      tally.misfields += 1;
      break;
    case "runs_saved":
      tally.runsSaved += ev.runs;
      break;
    case "boundary_save":
      tally.boundarySaves += 1;
      tally.runsSaved += ev.runs;
      break;
    case "successful_throw":
      tally.successfulThrows += 1;
      break;
    case "wicketkeeping_contribution":
      tally.wicketkeepingContributions += 1;
      break;
  }
  tally.fieldingPoints += pointsForFieldingEvent(ev.kind, ev.runs, rules);
}

/** Per-player fielding tallies for a set of innings (fielding side = bowling side of each innings). */
export function tallyFielding(innings: readonly InningsState[], rules: FieldingPointsRules = DEFAULT_FIELDING_RULES): Map<string, FieldingTally> {
  const map = new Map<string, FieldingTally>();
  for (const inn of innings) {
    for (const ev of inn.fieldingEvents) {
      let t = map.get(ev.fielderId);
      if (!t) {
        t = emptyFieldingTally(ev.fielderId, ev.teamId);
        map.set(ev.fielderId, t);
      }
      applyFieldingEvent(t, ev, rules);
    }
  }
  return map;
}

/** Total fielding points for the fielding side in one innings. */
export function inningsFieldingPoints(inn: InningsState, rules: FieldingPointsRules = DEFAULT_FIELDING_RULES): number {
  return inn.fieldingEvents.reduce((sum, ev) => sum + pointsForFieldingEvent(ev.kind, ev.runs, rules), 0);
}

export interface TeamFieldingSummary {
  teamId: string;
  catches: number;
  droppedCatches: number;
  runOuts: number;
  stumpings: number;
  runsSaved: number;
  misfields: number;
  fieldingPoints: number;
  catchEfficiency: number | null;
}

export function teamFieldingSummary(innings: readonly InningsState[], teamId: string, rules: FieldingPointsRules = DEFAULT_FIELDING_RULES): TeamFieldingSummary {
  const s: TeamFieldingSummary = { teamId, catches: 0, droppedCatches: 0, runOuts: 0, stumpings: 0, runsSaved: 0, misfields: 0, fieldingPoints: 0, catchEfficiency: null };
  for (const t of tallyFielding(innings, rules).values()) {
    if (t.teamId !== teamId) continue;
    s.catches += t.catches;
    s.droppedCatches += t.droppedCatches;
    s.runOuts += t.runOutsDirect + t.runOutsAssisted;
    s.stumpings += t.stumpings;
    s.runsSaved += t.runsSaved;
    s.misfields += t.misfields;
    s.fieldingPoints += t.fieldingPoints;
  }
  const chances = s.catches + s.droppedCatches;
  s.catchEfficiency = chances === 0 ? null : Math.round((s.catches / chances) * 1000) / 10;
  return s;
}
