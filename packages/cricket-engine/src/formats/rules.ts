import type { FormatRule } from "@smart-cricket/types";

/**
 * Approved rule library for SMART FORMATS (PDF Module 9, pp. 17–18).
 * Every rule maps to deterministic engine behaviour via `modifiers` / `configOverrides`.
 * Rules without engine effect are "playing conditions" enforced by the players/umpire and are
 * flagged as such in their description.
 */
const rule = (r: Omit<FormatRule, "incompatibleWith" | "requires" | "modifiers" | "configOverrides" | "minVariation"> & Partial<FormatRule>): FormatRule => ({
  incompatibleWith: [],
  requires: [],
  modifiers: {},
  configOverrides: {},
  minVariation: "classic",
  ...r,
});

export const FORMAT_RULES: FormatRule[] = [
  /* ───── structure ───── */
  rule({ id: "std_overs", category: "structure", title: "Standard overs", description: "Six-ball overs; standard limited-overs playing conditions.", minVariation: "classic" }),
  rule({
    id: "five_ball_overs",
    category: "structure",
    title: "Five-ball overs",
    description: "Overs are five legal deliveries long — quicker rotation of bowlers.",
    minVariation: "light",
    incompatibleWith: ["std_overs", "eight_ball_overs"],
    configOverrides: { ballsPerOver: 5 },
  }),
  rule({
    id: "eight_ball_overs",
    category: "structure",
    title: "Eight-ball overs",
    description: "Old-school eight-ball overs. Fewer bowling changes, longer spells.",
    minVariation: "wild",
    incompatibleWith: ["std_overs", "five_ball_overs"],
    configOverrides: { ballsPerOver: 8 },
  }),
  rule({
    id: "super_over_tie",
    category: "structure",
    title: "Super Over decider",
    description: "A tied match is decided by a one-over eliminator.",
    minVariation: "light",
    configOverrides: { superOverOnTie: true },
  }),

  /* ───── batting ───── */
  rule({
    id: "power_over",
    category: "batting",
    title: "One power over",
    description: "The batting side nominates one over in which all batting runs are doubled.",
    minVariation: "light",
    incompatibleWith: ["double_power_over"],
    modifiers: { powerOvers: [0], powerOverRunMultiplier: 2 },
  }),
  rule({
    id: "double_power_over",
    category: "batting",
    title: "Two power overs",
    description: "Two nominated overs with doubled batting runs.",
    minVariation: "wild",
    minOvers: 8,
    incompatibleWith: ["power_over"],
    modifiers: { powerOvers: [0, 0], powerOverRunMultiplier: 2 },
  }),
  rule({
    id: "boundary_bonus",
    category: "batting",
    title: "Boundary bonus",
    description: "Every four is worth 5 and every six is worth 8 (bonus runs added to the team total).",
    minVariation: "light",
    modifiers: { boundaryBonusFour: 1, boundaryBonusSix: 2 },
  }),
  rule({
    id: "retire_at_30",
    category: "batting",
    title: "Retire at 30",
    description: "A batter retires not out on reaching 30 and may return once all other batters are out — everyone gets a bat.",
    minVariation: "light",
    skillLevels: ["beginner", "social", "club"],
    incompatibleWith: ["retire_at_50"],
    modifiers: { retireAtRuns: 30 },
  }),
  rule({
    id: "retire_at_50",
    category: "batting",
    title: "Retire at 50",
    description: "A batter retires not out on reaching 50 and may return once all other batters are out.",
    minVariation: "light",
    incompatibleWith: ["retire_at_30"],
    modifiers: { retireAtRuns: 50 },
  }),
  rule({
    id: "last_man_stands",
    category: "batting",
    title: "Last man stands",
    description: "When the ninth wicket falls the last batter bats alone; runs must be even to count (umpire-applied).",
    minVariation: "wild",
    modifiers: { lastManStands: true },
  }),
  rule({
    id: "wicket_minus_5",
    category: "batting",
    title: "Wicket costs 5 runs",
    description: "Each dismissal deducts 5 runs from the batting side's total (never below zero).",
    minVariation: "wild",
    modifiers: { wicketRunPenalty: 5 },
  }),
  rule({
    id: "no_dot_balls",
    category: "batting",
    title: "No dot balls",
    description: "A dot ball costs the batting side 1 run — keeps the scoreboard moving.",
    minVariation: "wild",
    skillLevels: ["club", "competitive", "elite"],
    modifiers: { dotBallPenalty: 1 },
  }),

  /* ───── bowling ───── */
  rule({
    id: "max_two_overs",
    category: "bowling",
    title: "Maximum two overs per bowler",
    description: "No bowler may bowl more than two overs — everybody bowls.",
    minVariation: "classic",
    maxOvers: 10,
    incompatibleWith: ["max_one_over", "max_four_overs", "everyone_bowls"],
    configOverrides: { maxOversPerBowler: 2 },
  }),
  rule({
    id: "max_one_over",
    category: "bowling",
    title: "One over per bowler",
    description: "Every bowler bowls exactly one over.",
    minVariation: "light",
    maxOvers: 10,
    incompatibleWith: ["max_two_overs", "max_four_overs", "everyone_bowls"],
    configOverrides: { maxOversPerBowler: 1 },
  }),
  rule({
    id: "max_four_overs",
    category: "bowling",
    title: "Maximum four overs per bowler",
    description: "Standard T20-style bowling quota.",
    minVariation: "classic",
    minOvers: 12,
    incompatibleWith: ["max_two_overs", "max_one_over", "everyone_bowls"],
    configOverrides: { maxOversPerBowler: 4 },
  }),
  rule({
    id: "everyone_bowls",
    category: "bowling",
    title: "Everyone bowls",
    description: "Each fielder must bowl at least one over (checked at innings end).",
    minVariation: "light",
    minOvers: 8,
    incompatibleWith: ["max_two_overs", "max_one_over", "max_four_overs"],
    modifiers: { minOversPerBowler: 1 },
  }),
  rule({
    id: "no_free_hit",
    category: "bowling",
    title: "No free hits",
    description: "No-balls carry the usual penalty but no free hit.",
    minVariation: "light",
    incompatibleWith: ["free_extras"],
    configOverrides: { freeHitOnNoBall: false },
  }),
  rule({
    id: "free_extras",
    category: "bowling",
    title: "Re-bowl extras (beginner friendly)",
    description: "Wides and no-balls are re-bowled with no run penalty.",
    minVariation: "light",
    skillLevels: ["beginner", "social"],
    incompatibleWith: ["no_free_hit"],
    modifiers: { freeExtras: true },
  }),
  rule({
    id: "consecutive_overs",
    category: "bowling",
    title: "Back-to-back overs allowed",
    description: "A bowler may bowl two consecutive overs (useful with very small squads).",
    minVariation: "wild",
    maxPlayersPerSide: 7,
    modifiers: { maxConsecutiveOversPerBowler: 2 },
  }),

  /* ───── fielding ───── */
  rule({
    id: "fielding_points_result",
    category: "fielding",
    title: "Fielding points count",
    description: "Fielding points (catches, direct hits, saves) are added to the team total when deciding the result.",
    minVariation: "light",
    modifiers: { fieldingPointsCountTowardsResult: true },
  }),
  rule({
    id: "catch_bonus",
    category: "fielding",
    title: "Extra points for catches",
    description: "Each catch is worth additional fielding points (uses the Fielding Challenge rule set).",
    minVariation: "light",
    requires: ["fielding_points_result"],
    modifiers: { fieldingPointsRuleSetId: "fielding-challenge" },
  }),
  rule({
    id: "direct_hit_bonus",
    category: "fielding",
    title: "Direct-hit bonus",
    description: "Direct-hit run-outs earn a bonus (uses the Fielding Challenge rule set).",
    minVariation: "light",
    requires: ["fielding_points_result"],
    modifiers: { fieldingPointsRuleSetId: "fielding-challenge" },
  }),
  rule({
    id: "one_hand_one_bounce",
    category: "fielding",
    title: "One hand, one bounce",
    description: "A one-handed catch after one bounce is out (umpire-applied; recorded as caught).",
    minVariation: "wild",
    groundTypes: ["concrete", "indoor", "hard_tennis_ball", "artificial"],
  }),

  /* ───── players ───── */
  rule({
    id: "impact_player",
    category: "players",
    title: "One impact player",
    description: "Each side may bring on one impact substitute who can bat and bowl.",
    minVariation: "light",
    minPlayersPerSide: 6,
    incompatibleWith: ["two_impact_players"],
    modifiers: { impactPlayers: 1 },
  }),
  rule({
    id: "two_impact_players",
    category: "players",
    title: "Two impact players",
    description: "Each side may use two impact substitutes.",
    minVariation: "wild",
    minPlayersPerSide: 8,
    incompatibleWith: ["impact_player"],
    modifiers: { impactPlayers: 2 },
  }),

  /* ───── special ───── */
  rule({
    id: "pairs_cricket",
    category: "special",
    title: "Pairs cricket",
    description: "Batters bat in fixed pairs for a set number of overs; a wicket costs 5 runs instead of ending the pair's innings.",
    minVariation: "wild",
    skillLevels: ["beginner", "social"],
    requires: ["wicket_minus_5"],
    incompatibleWith: ["retire_at_30", "retire_at_50", "last_man_stands"],
  }),
  rule({
    id: "tape_ball",
    category: "special",
    title: "Tape ball",
    description: "Played with a taped tennis ball — LBW is not given (umpire-applied).",
    minVariation: "classic",
    groundTypes: ["concrete", "hard_tennis_ball", "artificial", "indoor", "other"],
  }),
];

export const FORMAT_RULE_MAP: ReadonlyMap<string, FormatRule> = new Map(FORMAT_RULES.map((r) => [r.id, r]));

/** Presets reproduce the PDF's two example games exactly from the approved library. */
export const PRESET_FORMATS = {
  powerSix: {
    name: "POWER SIX CRICKET",
    tagline: "Six overs. One power over. Double the drama.",
    playersPerSide: 8,
    oversPerInnings: 6,
    ruleIds: ["std_overs", "power_over", "impact_player", "max_two_overs"],
  },
  fieldingChallenge: {
    name: "FIELDING CHALLENGE CRICKET",
    tagline: "Eight overs where every catch and direct hit counts on the scoreboard.",
    playersPerSide: 11,
    oversPerInnings: 8,
    ruleIds: ["std_overs", "fielding_points_result", "catch_bonus", "direct_hit_bonus", "max_two_overs"],
  },
} as const;
