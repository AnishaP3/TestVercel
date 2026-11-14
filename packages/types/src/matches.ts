import { z } from "zod";
import { MatchFormat, MatchParticipantRole, MatchStatus, SkillLevel } from "./enums";
import { IsoDateTime, PaginationQuery, Uuid } from "./common";
import { FormatModifiers } from "./scoring";

export const CreateMatchInput = z
  .object({
    title: z.string().trim().max(120).optional(),
    teamAId: Uuid,
    teamBId: Uuid,
    format: MatchFormat.default("t20"),
    oversPerInnings: z.number().int().min(1).max(200).nullable().default(20),
    ballsPerOver: z.number().int().min(4).max(10).default(6),
    playersPerSide: z.number().int().min(2).max(15).default(11),
    inningsPerSide: z.union([z.literal(1), z.literal(2)]).default(1),
    maxOversPerBowler: z.number().int().min(1).max(200).nullable().optional(),
    freeHitOnNoBall: z.boolean().default(true),
    superOverOnTie: z.boolean().default(false),
    customFormatId: Uuid.optional().nullable(),
    modifiers: FormatModifiers.optional(),
    venueId: Uuid.optional().nullable(),
    groundName: z.string().trim().max(160).optional().nullable(),
    city: z.string().trim().max(120).optional().nullable(),
    country: z.string().trim().max(100).optional().nullable(),
    scheduledAt: IsoDateTime,
    tournamentId: Uuid.optional().nullable(),
    playingConditions: z.string().trim().max(2000).optional().nullable(),
    ballType: z.enum(["leather_red", "leather_white", "leather_pink", "tennis", "tape", "other"]).default("leather_white"),
    isPublic: z.boolean().default(true),
    lookingForPlayers: z.boolean().default(false),
    skillLevel: SkillLevel.optional().nullable(),
  })
  .refine((v) => v.teamAId !== v.teamBId, { message: "Teams must be different", path: ["teamBId"] });
export type CreateMatchInput = z.infer<typeof CreateMatchInput>;

export const UpdateMatchInput = z.object({
  title: z.string().trim().max(120).optional().nullable(),
  venueId: Uuid.optional().nullable(),
  groundName: z.string().trim().max(160).optional().nullable(),
  scheduledAt: IsoDateTime.optional(),
  playingConditions: z.string().trim().max(2000).optional().nullable(),
  isPublic: z.boolean().optional(),
  lookingForPlayers: z.boolean().optional(),
  status: MatchStatus.extract(["scheduled", "cancelled"]).optional(),
});
export type UpdateMatchInput = z.infer<typeof UpdateMatchInput>;

export const MatchListQuery = PaginationQuery.extend({
  status: MatchStatus.optional(),
  teamId: Uuid.optional(),
  tournamentId: Uuid.optional(),
  playerId: Uuid.optional(),
  country: z.string().optional(),
  city: z.string().optional(),
  format: MatchFormat.optional(),
  from: IsoDateTime.optional(),
  to: IsoDateTime.optional(),
  lookingForPlayers: z.coerce.boolean().optional(),
  mine: z.coerce.boolean().optional(),
  live: z.coerce.boolean().optional(),
});
export type MatchListQuery = z.infer<typeof MatchListQuery>;

export const MatchPlayerInput = z.object({
  playerId: Uuid,
  isPlayingXi: z.boolean().default(true),
  isSubstitute: z.boolean().default(false),
  isCaptain: z.boolean().default(false),
  isWicketkeeper: z.boolean().default(false),
  battingOrder: z.number().int().min(1).max(15).optional().nullable(),
});

export const SetMatchPlayersInput = z.object({
  teamId: Uuid,
  players: z.array(MatchPlayerInput).min(1).max(15),
});
export type SetMatchPlayersInput = z.infer<typeof SetMatchPlayersInput>;

export const MatchInvitationInput = z
  .object({
    role: MatchParticipantRole,
    teamId: Uuid.optional().nullable(),
    userId: Uuid.optional(),
    email: z.string().trim().email().toLowerCase().optional(),
    message: z.string().trim().max(500).optional(),
    expiresInHours: z.number().int().min(1).max(24 * 30).default(72),
  })
  .refine((v) => v.role !== "player" || v.teamId, { message: "teamId is required for player invitations", path: ["teamId"] });
export type MatchInvitationInput = z.infer<typeof MatchInvitationInput>;

export const AddMatchOfficialInput = z.object({
  userId: Uuid,
  role: MatchParticipantRole.exclude(["player"]),
});
export type AddMatchOfficialInput = z.infer<typeof AddMatchOfficialInput>;

export const TossInput = z.object({
  wonByTeamId: Uuid,
  decision: z.enum(["bat", "bowl"]),
});
export type TossInput = z.infer<typeof TossInput>;
