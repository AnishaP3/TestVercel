import type {
  DismissalType,
  ExtraType,
  FieldingEventKind,
  MatchConfig,
  MatchStatus,
  ScoringEventPayload,
  TossDecision,
} from "@smart-cricket/types";

export type BatterStatus = "not_out" | "out" | "retired_hurt" | "retired_out" | "retired_not_out";

export interface DismissalInfo {
  type: DismissalType;
  bowlerId: string | null;
  fielderIds: string[];
  isDirectHit: boolean;
  sequence: number;
  /** Legal balls bowled in the innings when the wicket fell. */
  atBalls: number;
  teamScore: number;
}

export interface BatterState {
  playerId: string;
  battingPosition: number;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  dots: number;
  status: BatterStatus;
  dismissal: DismissalInfo | null;
  inAtBalls: number;
  inAtScore: number;
  outAtBalls: number | null;
  /** Runs credited via power-over multipliers (already included in `runs`). */
  bonusRuns: number;
}

export interface BowlerState {
  playerId: string;
  balls: number;
  runsConceded: number;
  wickets: number;
  maidens: number;
  dots: number;
  wides: number;
  wideRuns: number;
  noBalls: number;
  noBallRuns: number;
  foursConceded: number;
  sixesConceded: number;
  /** 0-based over numbers bowled (fully or partially). */
  oversBowled: number[];
  consecutiveWicketBalls: number;
  hatTricks: number;
  /** Bowler-charged runs in the over currently being bowled (for maiden detection). */
  currentOverRuns: number;
}

export interface DeliveryView {
  sequence: number;
  inningsNumber: number;
  /** 0-based over index. */
  overNumber: number;
  /** 1-based legal ball count within the over at delivery time (wides/no-balls share the next legal number). */
  ballInOver: number;
  /** e.g. "4.3" */
  label: string;
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
  batRuns: number;
  extraType: ExtraType;
  extraRuns: number;
  /** Runs added to the team total by this delivery (incl. penalties/multipliers, excl. wicket penalties). */
  teamRuns: number;
  isLegal: boolean;
  isFreeHit: boolean;
  isFour: boolean;
  isSix: boolean;
  wicket: { type: DismissalType; batterOutId: string; fielderIds: string[]; isDirectHit: boolean; creditedToBowler: boolean } | null;
  scoreAfter: { runs: number; wickets: number; balls: number };
  isPowerOver: boolean;
  commentary?: string;
  recordedAt?: string;
  /** Set when this delivery's payload was changed by a correction event. */
  corrected: boolean;
}

export interface OverSummary {
  overNumber: number;
  bowlerId: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  isMaiden: boolean;
  deliveries: DeliveryView[];
}

export interface FallOfWicket {
  wicketNumber: number;
  score: number;
  balls: number;
  batterId: string;
  sequence: number;
  dismissalType: DismissalType;
}

export interface Partnership {
  batter1Id: string;
  batter2Id: string;
  runs: number;
  balls: number;
  startBalls: number;
  endBalls: number | null;
  wicketNumber: number;
}

export interface Interruption {
  sequence: number;
  reason: string;
  note?: string;
  atBalls: number;
  score: number;
  wickets: number;
  resumedAtSequence: number | null;
  revisedOversBalls: number | null;
}

export interface FieldingEventView {
  sequence: number;
  inningsNumber: number;
  fielderId: string;
  teamId: string;
  kind: FieldingEventKind;
  runs: number;
  relatedSequence: number | null;
  /** True when derived from a dismissal (catch, stumping, run-out) rather than an explicit fielding event. */
  derivedFromWicket: boolean;
}

export interface SubstituteView {
  sequence: number;
  inningsNumber: number;
  teamId: string;
  playerInId: string;
  playerOutId: string | null;
  reason: string;
  canBatOrBowl: boolean;
}

export type InningsEndReason =
  | "all_out"
  | "overs_completed"
  | "target_reached"
  | "declared"
  | "forfeited"
  | "time"
  | "abandoned"
  | "manual";

export interface InningsState {
  inningsNumber: number;
  battingTeamId: string;
  bowlingTeamId: string;
  isSuperOver: boolean;
  isFollowOn: boolean;
  status: "in_progress" | "interrupted" | "completed";
  endReason: InningsEndReason | null;
  runs: number;
  wickets: number;
  legalBalls: number;
  /** Penalty runs awarded to the batting team (incl. opponents' penalties credited to this team). */
  extras: { wides: number; noBalls: number; byes: number; legByes: number; penalties: number; total: number };
  /** Runs from format bonuses (boundary bonus etc.) included in `runs`. */
  bonusRuns: number;
  /** Runs deducted via format penalties (wicket penalty, dot-ball penalty) already removed from `runs`. */
  penaltyDeductions: number;
  oversLimitBalls: number | null;
  /** Original scheduled quota before any revision (balls). */
  scheduledBalls: number | null;
  target: number | null;
  targetMethod: "standard" | "dls_validated" | "dls_provisional_adopted" | "manual_official" | "other" | null;
  batters: Record<string, BatterState>;
  battingOrder: string[];
  bowlers: Record<string, BowlerState>;
  bowlingOrder: string[];
  strikerId: string | null;
  nonStrikerId: string | null;
  /** End the next incoming batter should take, when a slot is empty. */
  pendingBatterEnd: "striker" | "non_striker" | null;
  currentBowlerId: string | null;
  previousOverBowlerId: string | null;
  currentOver: { overNumber: number; legalBalls: number; runs: number; wickets: number; bowlerRuns: number; deliveries: DeliveryView[] } | null;
  overs: OverSummary[];
  deliveries: DeliveryView[];
  fallOfWickets: FallOfWicket[];
  partnerships: Partnership[];
  freeHitPending: boolean;
  interruptions: Interruption[];
  fieldingEvents: FieldingEventView[];
  /** Penalty runs awarded to the bowling side during this innings (credited to their own batting total). */
  penaltyRunsToBowlingSide: number;
  /** Batters currently off the field retired hurt / not out and eligible to resume. */
  retiredAvailable: string[];
  declared: boolean;
  forfeited: boolean;
  /** Fielding points accumulated by the fielding (bowling) side in this innings — used by formats where they count. */
  fieldingPointsForBowlingSide: number;
  dotBalls: number;
}

export interface MatchResult {
  type: "win" | "tie" | "draw" | "no_result" | "abandoned";
  winnerTeamId: string | null;
  loserTeamId: string | null;
  marginRuns: number | null;
  marginWickets: number | null;
  ballsRemaining: number | null;
  byInnings: boolean;
  method: "standard" | "dls" | "super_over" | "fielding_points" | "forfeit" | null;
  description: string;
}

export interface MatchState {
  config: MatchConfig;
  status: MatchStatus;
  toss: { wonByTeamId: string; decision: TossDecision } | null;
  innings: InningsState[];
  currentInningsIndex: number | null;
  result: MatchResult | null;
  lastSequence: number;
  /** Sequences voided by correction events (not applied). */
  voidedSequences: number[];
  /** Sequences whose payload was replaced by a correction. */
  correctedSequences: number[];
  followOnEnforced: boolean;
  substitutes: SubstituteView[];
  /** Revised overs (balls) announced for an innings that has not started yet. */
  pendingRevisedBalls: Record<number, number>;
  /** Penalty runs owed to a team that has not batted yet. */
  pendingPenaltyCredits: Record<string, number>;
  abandoned: { reason: string; resultType: "abandoned" | "no_result"; sequence: number } | null;
  dls: { applied: boolean; method: string | null; target: number | null; inningsNumber: number | null } | null;
  warnings: string[];
  /** Incidents (dead balls, interruptions, etc.) in timeline order for commentary. */
  incidents: { sequence: number; inningsNumber: number | null; type: ScoringEventPayload["type"]; description: string }[];
}

/* ───────────── factories ───────────── */

export function createBatterState(playerId: string, position: number, atBalls: number, atScore: number): BatterState {
  return {
    playerId,
    battingPosition: position,
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
    dots: 0,
    status: "not_out",
    dismissal: null,
    inAtBalls: atBalls,
    inAtScore: atScore,
    outAtBalls: null,
    bonusRuns: 0,
  };
}

export function createBowlerState(playerId: string): BowlerState {
  return {
    playerId,
    balls: 0,
    runsConceded: 0,
    wickets: 0,
    maidens: 0,
    dots: 0,
    wides: 0,
    wideRuns: 0,
    noBalls: 0,
    noBallRuns: 0,
    foursConceded: 0,
    sixesConceded: 0,
    oversBowled: [],
    consecutiveWicketBalls: 0,
    hatTricks: 0,
    currentOverRuns: 0,
  };
}

export function createInningsState(args: {
  inningsNumber: number;
  battingTeamId: string;
  bowlingTeamId: string;
  isSuperOver: boolean;
  isFollowOn: boolean;
  oversLimitBalls: number | null;
  target: number | null;
  openingRuns: number;
}): InningsState {
  return {
    inningsNumber: args.inningsNumber,
    battingTeamId: args.battingTeamId,
    bowlingTeamId: args.bowlingTeamId,
    isSuperOver: args.isSuperOver,
    isFollowOn: args.isFollowOn,
    status: "in_progress",
    endReason: null,
    runs: args.openingRuns,
    wickets: 0,
    legalBalls: 0,
    extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, penalties: args.openingRuns, total: args.openingRuns },
    bonusRuns: 0,
    penaltyDeductions: 0,
    oversLimitBalls: args.oversLimitBalls,
    scheduledBalls: args.oversLimitBalls,
    target: args.target,
    targetMethod: args.target === null ? null : "standard",
    batters: {},
    battingOrder: [],
    bowlers: {},
    bowlingOrder: [],
    strikerId: null,
    nonStrikerId: null,
    pendingBatterEnd: null,
    currentBowlerId: null,
    previousOverBowlerId: null,
    currentOver: null,
    overs: [],
    deliveries: [],
    fallOfWickets: [],
    partnerships: [],
    freeHitPending: false,
    interruptions: [],
    fieldingEvents: [],
    penaltyRunsToBowlingSide: 0,
    retiredAvailable: [],
    declared: false,
    forfeited: false,
    fieldingPointsForBowlingSide: 0,
    dotBalls: 0,
  };
}

export function createInitialMatchState(config: MatchConfig): MatchState {
  return {
    config,
    status: "scheduled",
    toss: null,
    innings: [],
    currentInningsIndex: null,
    result: null,
    lastSequence: 0,
    voidedSequences: [],
    correctedSequences: [],
    followOnEnforced: false,
    substitutes: [],
    pendingRevisedBalls: {},
    pendingPenaltyCredits: {},
    abandoned: null,
    dls: null,
    warnings: [],
    incidents: [],
  };
}

export function currentInnings(state: MatchState): InningsState | null {
  if (state.currentInningsIndex === null) return null;
  return state.innings[state.currentInningsIndex] ?? null;
}

export function wicketsAvailable(config: MatchConfig, innings: InningsState): number {
  const base = innings.isSuperOver ? 2 : config.playersPerSide - 1;
  return config.modifiers.lastManStands && !innings.isSuperOver ? base + 1 : base;
}
