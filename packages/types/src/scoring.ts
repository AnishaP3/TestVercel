import { z } from "zod";
import { DismissalType, ExtraType, FieldingEventKind, MatchFormat, TossDecision } from "./enums";
import { IsoDateTime, Uuid } from "./common";

/* ────────────────────────────────────────────────────────────────────────────
 * Match configuration consumed by the cricket engine.
 * ──────────────────────────────────────────────────────────────────────────── */

export const FormatModifiers = z
  .object({
    /** Overs (1-based over numbers) in which batting runs are multiplied. */
    powerOvers: z.array(z.number().int().min(1)).max(10).optional(),
    powerOverRunMultiplier: z.number().min(1).max(5).optional(),
    /** Fielding points added to the team total for result purposes (Fielding Challenge Cricket). */
    fieldingPointsCountTowardsResult: z.boolean().optional(),
    fieldingPointsRuleSetId: z.string().optional(),
    /** Extra runs awarded to the batting team for each boundary beyond the standard value. */
    boundaryBonusFour: z.number().int().min(0).max(10).optional(),
    boundaryBonusSix: z.number().int().min(0).max(10).optional(),
    /** Batter must retire (not out) on reaching this score; may return when all others are out. */
    retireAtRuns: z.number().int().min(10).max(500).optional(),
    /** Last batter may bat alone when all partners are out. */
    lastManStands: z.boolean().optional(),
    /** A wicket deducts runs from the batting side (common in street formats). */
    wicketRunPenalty: z.number().int().min(0).max(50).optional(),
    /** Penalty applied to the striker's team when a dot ball is bowled (e.g. "no dot balls"). */
    dotBallPenalty: z.number().int().min(0).max(5).optional(),
    /** Number of impact (substitute) players allowed per side. */
    impactPlayers: z.number().int().min(0).max(2).optional(),
    /** Every bowler must bowl at least this many overs (validated at innings end). */
    minOversPerBowler: z.number().int().min(0).max(10).optional(),
    /** Maximum consecutive overs for one bowler (1 = cannot bowl consecutive overs). */
    maxConsecutiveOversPerBowler: z.number().int().min(1).max(10).optional(),
    /** Wides and no-balls are re-bowled with no extra run (e.g. for beginners). */
    freeExtras: z.boolean().optional(),
  })
  .strict();
export type FormatModifiers = z.infer<typeof FormatModifiers>;

export const MatchConfigSchema = z.object({
  matchId: Uuid,
  format: MatchFormat,
  teamAId: Uuid,
  teamBId: Uuid,
  /** Scheduled overs per innings; null for unlimited (multi-day cricket). */
  oversPerInnings: z.number().int().min(1).max(200).nullable(),
  ballsPerOver: z.number().int().min(4).max(10).default(6),
  playersPerSide: z.number().int().min(2).max(15).default(11),
  inningsPerSide: z.union([z.literal(1), z.literal(2)]).default(1),
  maxOversPerBowler: z.number().int().min(1).max(200).nullable().default(null),
  freeHitOnNoBall: z.boolean().default(true),
  noBallRuns: z.number().int().min(0).max(2).default(1),
  wideRuns: z.number().int().min(0).max(2).default(1),
  superOverOnTie: z.boolean().default(false),
  /** Overs a bowler can bowl in a super over (always 1 over, 2 wickets by convention). */
  superOverBalls: z.number().int().min(1).max(12).default(6),
  /** Timed out limit in seconds (informational; enforced by umpire). */
  modifiers: FormatModifiers.default({}),
});
export type MatchConfig = z.infer<typeof MatchConfigSchema>;

/* ────────────────────────────────────────────────────────────────────────────
 * Scoring events — every delivery and match incident is an individual event.
 * ──────────────────────────────────────────────────────────────────────────── */

export const WicketPayload = z.object({
  type: DismissalType,
  /** Player dismissed. Normally the striker; non-striker for run-outs / obstructing / timed out replacements. */
  batterOutId: Uuid,
  /** Fielders involved (catcher, thrower → keeper, etc.). Order matters: [primary, assist]. */
  fielderIds: z.array(Uuid).max(3).default([]),
  /** For run-outs: a direct hit by fielderIds[0]. */
  isDirectHit: z.boolean().optional(),
  /** Fielder was a substitute at the time of the dismissal. */
  bySubstitute: z.boolean().optional(),
  /** Batters crossed before the catch was completed — the incoming batter takes the non-striker end. */
  batsmenCrossed: z.boolean().optional(),
});
export type WicketPayload = z.infer<typeof WicketPayload>;

export const DeliveryPayload = z.object({
  type: z.literal("delivery"),
  inningsNumber: z.number().int().min(1).max(4),
  strikerId: Uuid,
  nonStrikerId: Uuid,
  bowlerId: Uuid,
  /** Runs credited to the striker's bat (includes overthrows run or hit). 0–7. */
  batRuns: z.number().int().min(0).max(7).default(0),
  extraType: ExtraType.default("none"),
  /**
   * Runs in addition to the automatic wide/no-ball penalty, or the byes/leg-byes run.
   * wide: extra wides run (e.g. 4 for a wide to the boundary) · no_ball: runs run that were NOT off the bat
   * (recorded as no-balls) · bye/leg_bye: byes run · none: must be 0.
   */
  extraRuns: z.number().int().min(0).max(7).default(0),
  isFour: z.boolean().default(false),
  isSix: z.boolean().default(false),
  /** Informational breakdown of overthrows included in batRuns/extraRuns. */
  overthrowRuns: z.number().int().min(0).max(7).optional(),
  /** Runs declared short by the umpire (already excluded from batRuns/extraRuns). */
  shortRuns: z.number().int().min(0).max(4).optional(),
  wicket: WicketPayload.optional().nullable(),
  /** Scorer-entered or auto-generated commentary line. */
  commentary: z.string().max(500).optional(),
  /** Wagon-wheel style zone 1–8 for future analytics. */
  shotZone: z.number().int().min(1).max(8).optional(),
  /** Client wall clock when the ball was recorded (for future video sync). */
  recordedAt: IsoDateTime.optional(),
});
export type DeliveryPayload = z.infer<typeof DeliveryPayload>;

export const TossPayload = z.object({
  type: z.literal("toss"),
  wonByTeamId: Uuid,
  decision: TossDecision,
});

export const InningsStartPayload = z.object({
  type: z.literal("innings_start"),
  inningsNumber: z.number().int().min(1).max(6),
  battingTeamId: Uuid,
  bowlingTeamId: Uuid,
  isSuperOver: z.boolean().default(false),
  isFollowOn: z.boolean().default(false),
  /** Override of the scheduled overs (balls) for this innings — e.g. a reduced second innings. */
  oversLimitBalls: z.number().int().min(1).optional().nullable(),
});

export const BatterInPayload = z.object({
  type: z.literal("batter_in"),
  inningsNumber: z.number().int().min(1).max(6),
  batterId: Uuid,
  /** Which end the incoming batter takes. Defaults to replacing the dismissed batter's end. */
  end: z.enum(["striker", "non_striker"]).optional(),
});

export const BowlerChangePayload = z.object({
  type: z.literal("bowler_change"),
  inningsNumber: z.number().int().min(1).max(6),
  bowlerId: Uuid,
  /** Mid-over replacement because of injury (does not start a new over). */
  midOver: z.boolean().default(false),
});

export const RetiredPayload = z.object({
  type: z.literal("retired"),
  inningsNumber: z.number().int().min(1).max(6),
  batterId: Uuid,
  kind: z.enum(["hurt", "out", "not_out"]),
  note: z.string().max(300).optional(),
});

export const PenaltyRunsPayload = z.object({
  type: z.literal("penalty_runs"),
  inningsNumber: z.number().int().min(1).max(6),
  runs: z.number().int().min(1).max(50),
  awardedTo: z.enum(["batting", "bowling"]),
  reason: z.string().max(300),
});

export const DeadBallPayload = z.object({
  type: z.literal("dead_ball"),
  inningsNumber: z.number().int().min(1).max(6),
  note: z.string().max(300).optional(),
});

export const InterruptionPayload = z.object({
  type: z.literal("interruption"),
  inningsNumber: z.number().int().min(1).max(6),
  reason: z.enum(["rain", "bad_light", "wet_outfield", "injury", "crowd", "other"]),
  note: z.string().max(500).optional(),
});

export const ResumePayload = z.object({
  type: z.literal("resume"),
  inningsNumber: z.number().int().min(1).max(6),
  /** Revised overs (balls) for the current innings after the interruption. */
  revisedOversBalls: z.number().int().min(1).optional().nullable(),
  /** Revised overs (balls) for the not-yet-started second innings, if known. */
  revisedSecondInningsBalls: z.number().int().min(1).optional().nullable(),
  note: z.string().max(500).optional(),
});

export const TargetSetPayload = z.object({
  type: z.literal("target_set"),
  inningsNumber: z.number().int().min(1).max(6),
  target: z.number().int().min(1).max(2000),
  method: z.enum(["dls_validated", "dls_provisional_adopted", "manual_official", "other"]),
  revisedOversBalls: z.number().int().min(1).optional().nullable(),
  note: z.string().max(500).optional(),
});

export const DeclarationPayload = z.object({
  type: z.literal("declaration"),
  inningsNumber: z.number().int().min(1).max(6),
});

export const ForfeitPayload = z.object({
  type: z.literal("forfeit"),
  inningsNumber: z.number().int().min(1).max(6),
  teamId: Uuid,
});

export const FollowOnPayload = z.object({ type: z.literal("follow_on") });

export const InningsEndPayload = z.object({
  type: z.literal("innings_end"),
  inningsNumber: z.number().int().min(1).max(6),
  reason: z.enum(["all_out", "overs_completed", "target_reached", "declared", "forfeited", "time", "abandoned", "manual"]),
  note: z.string().max(300).optional(),
});

export const SubstituteFielderPayload = z.object({
  type: z.literal("substitute_fielder"),
  inningsNumber: z.number().int().min(1).max(6),
  teamId: Uuid,
  playerInId: Uuid,
  playerOutId: Uuid.optional().nullable(),
  reason: z.enum(["injury", "illness", "impact_player", "other"]),
  /** Impact/substitute player may bat or bowl (format dependent). */
  canBatOrBowl: z.boolean().default(false),
});

export const FieldingPayload = z.object({
  type: z.literal("fielding"),
  inningsNumber: z.number().int().min(1).max(6),
  fielderId: Uuid,
  kind: FieldingEventKind,
  /** Runs saved (positive) for runs_saved / boundary_save; runs conceded (positive) for misfield. */
  runs: z.number().int().min(0).max(10).optional(),
  /** Sequence of the delivery this relates to, if any. */
  relatedSequence: z.number().int().min(1).optional(),
  note: z.string().max(300).optional(),
});

export const AbandonPayload = z.object({
  type: z.literal("abandon"),
  reason: z.string().max(500),
  resultType: z.enum(["abandoned", "no_result"]),
});

export const MatchEndPayload = z.object({
  type: z.literal("match_end"),
  note: z.string().max(500).optional(),
});

export const VoidPayload = z.object({
  type: z.literal("void"),
  targetSequence: z.number().int().min(1),
  reason: z.string().min(1).max(500),
});

export const CorrectPayload = z.object({
  type: z.literal("correct"),
  targetSequence: z.number().int().min(1),
  replacement: DeliveryPayload,
  reason: z.string().min(1).max(500),
});

export const ScoringEventPayload = z.discriminatedUnion("type", [
  TossPayload,
  InningsStartPayload,
  BatterInPayload,
  BowlerChangePayload,
  DeliveryPayload,
  RetiredPayload,
  PenaltyRunsPayload,
  DeadBallPayload,
  InterruptionPayload,
  ResumePayload,
  TargetSetPayload,
  DeclarationPayload,
  ForfeitPayload,
  FollowOnPayload,
  InningsEndPayload,
  SubstituteFielderPayload,
  FieldingPayload,
  AbandonPayload,
  MatchEndPayload,
  VoidPayload,
  CorrectPayload,
]);
export type ScoringEventPayload = z.infer<typeof ScoringEventPayload>;
export type ScoringEventType = ScoringEventPayload["type"];

/** A persisted event. `sequence` is monotonic per match and is the ordering key. */
export const ScoringEventRecord = z.object({
  id: Uuid,
  matchId: Uuid,
  sequence: z.number().int().min(1),
  payload: ScoringEventPayload,
  createdBy: Uuid.nullable(),
  createdAt: IsoDateTime,
});
export type ScoringEventRecord = z.infer<typeof ScoringEventRecord>;

/** Request body for appending an event. `expectedSequence` enables optimistic concurrency. */
export const AppendEventInput = z.object({
  event: ScoringEventPayload,
  /** The last sequence number the client has seen; rejected with 409 if stale. */
  expectedSequence: z.number().int().min(0).optional(),
  /** Idempotency key so retries after network failure do not duplicate deliveries. */
  clientEventId: z.string().min(8).max(64).optional(),
});
export type AppendEventInput = z.infer<typeof AppendEventInput>;
