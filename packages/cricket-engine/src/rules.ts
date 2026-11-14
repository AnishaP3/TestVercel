import type { DismissalType, ExtraType } from "@smart-cricket/types";

/**
 * Laws-of-cricket rules for dismissals. Values follow the MCC Laws (2017 code, 2022 edition)
 * and standard limited-overs playing conditions.
 */

/** Dismissals credited to the bowler (count in the bowler's wickets). */
const BOWLER_CREDITED: ReadonlySet<DismissalType> = new Set([
  "bowled",
  "caught",
  "lbw",
  "stumped",
  "hit_wicket",
  "caught_and_bowled",
]);

/** Dismissals possible off a wide (Law 22.6). */
const ALLOWED_ON_WIDE: ReadonlySet<DismissalType> = new Set(["run_out", "stumped", "hit_wicket", "obstructing_the_field"]);

/** Dismissals possible off a no-ball (Law 21.18). */
const ALLOWED_ON_NO_BALL: ReadonlySet<DismissalType> = new Set(["run_out", "obstructing_the_field", "hit_the_ball_twice"]);

/** Dismissals possible on a free hit (same as a no-ball). */
const ALLOWED_ON_FREE_HIT: ReadonlySet<DismissalType> = ALLOWED_ON_NO_BALL;

/** Dismissals where the batter out may be the non-striker. */
const CAN_DISMISS_NON_STRIKER: ReadonlySet<DismissalType> = new Set(["run_out", "obstructing_the_field", "retired_out", "timed_out"]);

/** Dismissals that are not a delivery outcome (recorded via `retired` / `innings` incidents). */
const NON_DELIVERY_DISMISSALS: ReadonlySet<DismissalType> = new Set(["timed_out", "retired_out"]);

export function creditsBowler(type: DismissalType): boolean {
  return BOWLER_CREDITED.has(type);
}

export function isDismissalAllowed(
  type: DismissalType,
  extraType: ExtraType,
  isFreeHit: boolean,
): { allowed: boolean; reason?: string } {
  if (NON_DELIVERY_DISMISSALS.has(type)) {
    return { allowed: false, reason: `${type} is recorded as an incident, not as part of a delivery` };
  }
  if (extraType === "wide" && !ALLOWED_ON_WIDE.has(type)) {
    return { allowed: false, reason: `A batter cannot be ${type} off a wide` };
  }
  if (extraType === "no_ball" && !ALLOWED_ON_NO_BALL.has(type)) {
    return { allowed: false, reason: `A batter cannot be ${type} off a no-ball` };
  }
  if (isFreeHit && !ALLOWED_ON_FREE_HIT.has(type)) {
    return { allowed: false, reason: `A batter cannot be ${type} on a free hit` };
  }
  if ((extraType === "bye" || extraType === "leg_bye") && (type === "bowled" || type === "caught" || type === "caught_and_bowled" || type === "lbw")) {
    return { allowed: false, reason: `${type} cannot be combined with ${extraType}` };
  }
  return { allowed: true };
}

export function canDismissNonStriker(type: DismissalType): boolean {
  return CAN_DISMISS_NON_STRIKER.has(type);
}

/** Does this dismissal require at least one fielder reference? */
export function requiresFielder(type: DismissalType): boolean {
  return type === "caught" || type === "stumped" || type === "run_out";
}

/** Whether the batter faced a ball for statistics purposes. */
export function countsAsBallFaced(extraType: ExtraType): boolean {
  return extraType !== "wide";
}

/** Whether the delivery counts as a legal ball in the over. */
export function isLegalDelivery(extraType: ExtraType): boolean {
  return extraType !== "wide" && extraType !== "no_ball";
}

/** Whether runs of this extra type are charged against the bowler's figures. */
export function chargedToBowler(extraType: ExtraType): boolean {
  return extraType === "none" || extraType === "wide" || extraType === "no_ball";
}
