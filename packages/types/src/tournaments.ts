import { z } from "zod";
import { CompetitionLevel, FixtureStage, MatchFormat, TournamentStatus, TournamentType } from "./enums";
import { IsoDate, Money, PaginationQuery, Uuid } from "./common";

export const StandingsRules = z.object({
  pointsForWin: z.number().int().min(0).max(10).default(2),
  pointsForTie: z.number().int().min(0).max(10).default(1),
  pointsForNoResult: z.number().int().min(0).max(10).default(1),
  pointsForLoss: z.number().int().min(0).max(10).default(0),
  bonusPointEnabled: z.boolean().default(false),
  /** Bonus point awarded when the winner's run rate ≥ this multiple of the loser's. */
  bonusPointRunRateRatio: z.number().min(1).max(3).default(1.25),
  /** Tie-breaker order after points. */
  tieBreakers: z
    .array(z.enum(["nrr", "wins", "head_to_head", "runs_scored", "wickets_taken", "fielding_points", "coin_toss"]))
    .default(["nrr", "wins", "head_to_head"]),
  /** Fielding points count towards awards (true) or appear in statistics only (false). PDF p. 12. */
  fieldingPointsAffectAwards: z.boolean().default(false),
});
export type StandingsRules = z.infer<typeof StandingsRules>;

export const CreateTournamentInput = z.object({
  name: z.string().trim().min(3).max(120),
  slug: z
    .string()
    .trim()
    .min(3)
    .max(80)
    .regex(/^[a-z0-9-]+$/)
    .optional(),
  description: z.string().trim().max(5000).optional().nullable(),
  logoUrl: z.string().url().optional().nullable(),
  bannerUrl: z.string().url().optional().nullable(),
  country: z.string().min(2).max(100),
  state: z.string().max(120).optional().nullable(),
  city: z.string().max(120).optional().nullable(),
  format: MatchFormat.default("t20"),
  oversPerInnings: z.number().int().min(1).max(200).nullable().default(20),
  customFormatId: Uuid.optional().nullable(),
  type: TournamentType.default("round_robin"),
  startDate: IsoDate,
  endDate: IsoDate,
  maxTeams: z.number().int().min(2).max(128).default(8),
  groupCount: z.number().int().min(1).max(16).default(1),
  /** Teams advancing from each group to playoffs (league_playoffs / group_stage). */
  advancingPerGroup: z.number().int().min(1).max(8).default(2),
  registrationFee: Money.optional().nullable(),
  rules: z.string().trim().max(10000).optional().nullable(),
  prizeInfo: z.string().trim().max(2000).optional().nullable(),
  competitionLevel: CompetitionLevel.default("club"),
  venueIds: z.array(Uuid).max(20).default([]),
  standingsRules: StandingsRules.default({}),
  isPublic: z.boolean().default(true),
  registrationOpen: z.boolean().default(true),
});
export type CreateTournamentInput = z.infer<typeof CreateTournamentInput>;

export const UpdateTournamentInput = CreateTournamentInput.partial().extend({
  status: TournamentStatus.optional(),
});
export type UpdateTournamentInput = z.infer<typeof UpdateTournamentInput>;

export const TournamentListQuery = PaginationQuery.extend({
  q: z.string().trim().max(100).optional(),
  country: z.string().optional(),
  city: z.string().optional(),
  format: MatchFormat.optional(),
  status: TournamentStatus.optional(),
  mine: z.coerce.boolean().optional(),
});
export type TournamentListQuery = z.infer<typeof TournamentListQuery>;

export const RegisterTeamInput = z.object({
  teamId: Uuid,
  squadPlayerIds: z.array(Uuid).max(25).default([]),
  note: z.string().trim().max(500).optional(),
});
export type RegisterTeamInput = z.infer<typeof RegisterTeamInput>;

export const GenerateFixturesInput = z.object({
  /** Override the tournament type for generation. */
  type: TournamentType.optional(),
  /** First match date/time; subsequent matches spaced by `intervalHours`. */
  startAt: z.string().datetime({ offset: true }),
  intervalHours: z.number().min(0.5).max(24 * 7).default(24),
  matchesPerDay: z.number().int().min(1).max(12).default(2),
  /** Rotate matches across these venue IDs (ground allocation). */
  venueIds: z.array(Uuid).max(20).default([]),
  /** Round-robin legs (1 = single, 2 = home & away). */
  legs: z.union([z.literal(1), z.literal(2)]).default(1),
  /** Deterministic seed for shuffling. */
  seed: z.number().int().optional(),
  replaceExisting: z.boolean().default(false),
});
export type GenerateFixturesInput = z.infer<typeof GenerateFixturesInput>;

export const AssignOfficialsInput = z.object({
  matchId: Uuid,
  umpireUserIds: z.array(Uuid).max(3).default([]),
  scorerUserIds: z.array(Uuid).max(2).default([]),
  venueId: Uuid.optional().nullable(),
});
export type AssignOfficialsInput = z.infer<typeof AssignOfficialsInput>;

export const TournamentAwardInput = z.object({
  awardType: z.enum([
    "player_of_the_tournament",
    "best_batter",
    "best_bowler",
    "best_fielder",
    "best_all_rounder",
    "smart_impact_player",
    "most_improved",
    "fair_play",
    "custom",
  ]),
  title: z.string().trim().min(2).max(120),
  playerId: Uuid.optional().nullable(),
  teamId: Uuid.optional().nullable(),
  note: z.string().trim().max(500).optional(),
});
export type TournamentAwardInput = z.infer<typeof TournamentAwardInput>;

export const StandingRow = z.object({
  teamId: Uuid,
  teamName: z.string(),
  groupKey: z.string().nullable(),
  played: z.number().int(),
  won: z.number().int(),
  lost: z.number().int(),
  tied: z.number().int(),
  noResult: z.number().int(),
  points: z.number(),
  bonusPoints: z.number(),
  runsFor: z.number().int(),
  ballsFaced: z.number().int(),
  runsAgainst: z.number().int(),
  ballsBowled: z.number().int(),
  nrr: z.number().nullable(),
  fieldingPoints: z.number(),
  rank: z.number().int(),
  form: z.array(z.enum(["W", "L", "T", "N"])),
});
export type StandingRow = z.infer<typeof StandingRow>;

export const FixtureStageSchema = FixtureStage;
