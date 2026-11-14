import { z } from "zod";
import {
  AgeCategory,
  Availability,
  BattingStyle,
  BowlingStyle,
  MatchFormat,
  PlayingRole,
  SkillLevel,
  VerificationLevel,
} from "./enums";
import { IsoDateTime, PaginationQuery, Uuid } from "./common";

export const PlayerProfileInput = z.object({
  displayName: z.string().trim().min(2).max(80),
  bio: z.string().trim().max(1000).optional().nullable(),
  photoUrl: z.string().url().optional().nullable(),
  ageCategory: AgeCategory,
  preferredFormats: z.array(MatchFormat).min(1).max(6),
  availability: Availability,
  skillLevel: SkillLevel,
  battingStyle: BattingStyle,
  bowlingStyle: BowlingStyle,
  primaryRole: PlayingRole,
  secondaryRole: PlayingRole.optional().nullable(),
  canKeepWicket: z.boolean().default(false),
  clubAffiliations: z.array(z.string().trim().min(1).max(120)).max(10).default([]),
  previousTeams: z.array(z.string().trim().min(1).max(120)).max(20).default([]),
  isSearchable: z.boolean().default(true),
  isOpenToRecruitment: z.boolean().default(false),
  sponsorshipInterests: z.string().trim().max(500).optional().nullable(),
  highlightVideoUrls: z.array(z.string().url()).max(5).default([]),
});
export type PlayerProfileInput = z.infer<typeof PlayerProfileInput>;

export const BattingCareerStats = z.object({
  matches: z.number().int(),
  innings: z.number().int(),
  notOuts: z.number().int(),
  runs: z.number().int(),
  ballsFaced: z.number().int(),
  highestScore: z.number().int(),
  highestScoreNotOut: z.boolean(),
  average: z.number().nullable(),
  strikeRate: z.number().nullable(),
  fours: z.number().int(),
  sixes: z.number().int(),
  fifties: z.number().int(),
  hundreds: z.number().int(),
  ducks: z.number().int(),
});
export type BattingCareerStats = z.infer<typeof BattingCareerStats>;

export const BowlingCareerStats = z.object({
  innings: z.number().int(),
  balls: z.number().int(),
  runsConceded: z.number().int(),
  wickets: z.number().int(),
  maidens: z.number().int(),
  average: z.number().nullable(),
  economy: z.number().nullable(),
  strikeRate: z.number().nullable(),
  bestFiguresWickets: z.number().int(),
  bestFiguresRuns: z.number().int().nullable(),
  fiveWicketHauls: z.number().int(),
  hatTricks: z.number().int(),
  wides: z.number().int(),
  noBalls: z.number().int(),
});
export type BowlingCareerStats = z.infer<typeof BowlingCareerStats>;

export const FieldingCareerStats = z.object({
  catches: z.number().int(),
  runOutsDirect: z.number().int(),
  runOutsAssisted: z.number().int(),
  stumpings: z.number().int(),
  droppedCatches: z.number().int(),
  misfields: z.number().int(),
  runsSaved: z.number().int(),
  boundarySaves: z.number().int(),
  successfulThrows: z.number().int(),
  wicketkeepingContributions: z.number().int(),
  fieldingPoints: z.number(),
});
export type FieldingCareerStats = z.infer<typeof FieldingCareerStats>;

export const CareerStats = z.object({
  playerId: Uuid,
  format: MatchFormat.or(z.literal("all")),
  verificationFilter: z.array(VerificationLevel),
  matches: z.number().int(),
  batting: BattingCareerStats,
  bowling: BowlingCareerStats,
  fielding: FieldingCareerStats,
  performancePoints: z.number(),
  battingPoints: z.number(),
  bowlingPoints: z.number(),
  playerOfTheMatchAwards: z.number().int(),
});
export type CareerStats = z.infer<typeof CareerStats>;

export const PlayerDirectoryQuery = PaginationQuery.extend({
  q: z.string().trim().max(100).optional(),
  country: z.string().max(100).optional(),
  state: z.string().max(120).optional(),
  city: z.string().max(120).optional(),
  role: PlayingRole.optional(),
  format: MatchFormat.optional(),
  skillLevel: SkillLevel.optional(),
  ageCategory: AgeCategory.optional(),
  availability: Availability.optional(),
  openToRecruitment: z.coerce.boolean().optional(),
  minRuns: z.coerce.number().int().min(0).optional(),
  minWickets: z.coerce.number().int().min(0).optional(),
  sort: z.enum(["recent", "runs", "wickets", "points", "name"]).default("recent"),
});
export type PlayerDirectoryQuery = z.infer<typeof PlayerDirectoryQuery>;

export const Achievement = z.object({
  code: z.string(),
  title: z.string(),
  description: z.string(),
  count: z.number().int(),
  firstAchievedAt: IsoDateTime.nullable(),
  verificationLevel: VerificationLevel.nullable(),
});
export type Achievement = z.infer<typeof Achievement>;
