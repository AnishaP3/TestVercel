import { z } from "zod";
import { Availability, MatchFormat, PlayingRole, SkillLevel, TeamMemberRole } from "./enums";
import { PaginationQuery, Uuid } from "./common";

export const CreateTeamInput = z.object({
  name: z.string().trim().min(2).max(80),
  shortName: z.string().trim().min(2).max(6).toUpperCase().optional(),
  logoUrl: z.string().url().optional().nullable(),
  description: z.string().trim().max(1000).optional().nullable(),
  country: z.string().min(2).max(100),
  countryCode: z.string().length(2).optional(),
  state: z.string().max(120).optional().nullable(),
  city: z.string().max(120).optional().nullable(),
  homeGroundName: z.string().trim().max(120).optional().nullable(),
  homeVenueId: Uuid.optional().nullable(),
  preferredFormat: MatchFormat.default("t20"),
  skillLevel: SkillLevel.default("club"),
  captainUserId: Uuid.optional(),
  viceCaptainUserId: Uuid.optional().nullable(),
  isRecruiting: z.boolean().default(false),
  primaryColor: z.string().regex(/^#([0-9a-fA-F]{6})$/).optional().nullable(),
});
export type CreateTeamInput = z.infer<typeof CreateTeamInput>;

export const UpdateTeamInput = CreateTeamInput.partial();
export type UpdateTeamInput = z.infer<typeof UpdateTeamInput>;

export const TeamListQuery = PaginationQuery.extend({
  q: z.string().trim().max(100).optional(),
  country: z.string().optional(),
  city: z.string().optional(),
  format: MatchFormat.optional(),
  skillLevel: SkillLevel.optional(),
  recruiting: z.coerce.boolean().optional(),
  mine: z.coerce.boolean().optional(),
});
export type TeamListQuery = z.infer<typeof TeamListQuery>;

export const InviteTeamMemberInput = z
  .object({
    userId: Uuid.optional(),
    email: z.string().trim().email().toLowerCase().optional(),
    role: TeamMemberRole.default("player"),
    playingRole: PlayingRole.optional().nullable(),
    message: z.string().trim().max(500).optional(),
  })
  .refine((v) => v.userId || v.email, { message: "Provide a userId or an email" });
export type InviteTeamMemberInput = z.infer<typeof InviteTeamMemberInput>;

export const UpdateTeamMemberInput = z.object({
  role: TeamMemberRole.optional(),
  playingRole: PlayingRole.optional().nullable(),
  jerseyNumber: z.number().int().min(0).max(999).optional().nullable(),
  availability: Availability.optional(),
  isAvailableNextMatch: z.boolean().optional(),
});
export type UpdateTeamMemberInput = z.infer<typeof UpdateTeamMemberInput>;

export const TeamAnnouncementInput = z.object({
  title: z.string().trim().min(2).max(120),
  body: z.string().trim().min(1).max(4000),
  pinned: z.boolean().default(false),
});
export type TeamAnnouncementInput = z.infer<typeof TeamAnnouncementInput>;

export const JoinRequestInput = z.object({
  message: z.string().trim().max(500).optional(),
  playingRole: PlayingRole.optional(),
});
export type JoinRequestInput = z.infer<typeof JoinRequestInput>;

export const TeamStats = z.object({
  teamId: Uuid,
  matches: z.number().int(),
  wins: z.number().int(),
  losses: z.number().int(),
  ties: z.number().int(),
  noResults: z.number().int(),
  totalRuns: z.number().int(),
  totalWicketsTaken: z.number().int(),
  totalCatches: z.number().int(),
  totalRunOuts: z.number().int(),
  totalStumpings: z.number().int(),
  fieldingPoints: z.number(),
  winPercentage: z.number().nullable(),
  recentForm: z.array(z.enum(["W", "L", "T", "N"])).max(10),
});
export type TeamStats = z.infer<typeof TeamStats>;
