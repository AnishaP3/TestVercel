import { z } from "zod";
import { ChallengeStatus, FollowTargetType, MatchFormat, NotificationType, PaymentCategory, UserRole } from "./enums";
import { IsoDateTime, Money, PaginationQuery, Uuid } from "./common";

export const FollowInput = z.object({
  targetType: FollowTargetType,
  targetId: Uuid,
});
export type FollowInput = z.infer<typeof FollowInput>;

export const CreateGroupInput = z.object({
  name: z.string().trim().min(3).max(80),
  description: z.string().trim().max(2000).optional().nullable(),
  city: z.string().max(120).optional().nullable(),
  country: z.string().max(100).optional().nullable(),
  isPrivate: z.boolean().default(false),
});

export const PostInput = z.object({
  body: z.string().trim().min(1).max(4000),
  mediaUrls: z.array(z.string().url()).max(6).default([]),
  matchId: Uuid.optional().nullable(),
});

export const ChallengeInput = z.object({
  challengerTeamId: Uuid,
  challengedTeamId: Uuid,
  format: MatchFormat.default("t20"),
  proposedAt: IsoDateTime,
  venueId: Uuid.optional().nullable(),
  message: z.string().trim().max(1000).optional(),
  /** Set when the challenge is a rematch of a completed match. */
  rematchOfMatchId: Uuid.optional().nullable(),
});
export type ChallengeInput = z.infer<typeof ChallengeInput>;

export const ChallengeDecisionInput = z.object({
  status: ChallengeStatus.extract(["accepted", "declined", "cancelled"]),
  counterProposedAt: IsoDateTime.optional().nullable(),
  note: z.string().trim().max(500).optional(),
});

export const SportsmanshipRatingInput = z.object({
  matchId: Uuid,
  ratedTeamId: Uuid,
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(500).optional(),
});

export const NotificationSchema = z.object({
  id: Uuid,
  type: NotificationType,
  title: z.string(),
  body: z.string().nullable(),
  data: z.record(z.unknown()).nullable(),
  link: z.string().nullable(),
  readAt: IsoDateTime.nullable(),
  createdAt: IsoDateTime,
});
export type Notification = z.infer<typeof NotificationSchema>;

export const NotificationQuery = PaginationQuery.extend({
  unreadOnly: z.coerce.boolean().optional(),
});

export const LeaderboardQuery = z.object({
  metric: z
    .enum(["runs", "wickets", "batting_average", "strike_rate", "economy", "fielding_points", "performance_points", "sixes", "catches"])
    .default("performance_points"),
  format: MatchFormat.or(z.literal("all")).default("all"),
  scope: z.enum(["global", "country", "state", "city"]).default("global"),
  country: z.string().optional(),
  state: z.string().optional(),
  city: z.string().optional(),
  ageCategory: z.string().optional(),
  verifiedOnly: z.coerce.boolean().default(false),
  minMatches: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export type LeaderboardQuery = z.infer<typeof LeaderboardQuery>;

export const PaymentRequestInput = z.object({
  category: PaymentCategory,
  amount: Money,
  payeeUserId: Uuid.optional().nullable(),
  referenceType: z.string().max(60),
  referenceId: Uuid,
  description: z.string().trim().max(500).optional(),
});
export type PaymentRequestInput = z.infer<typeof PaymentRequestInput>;

/* ───────────── Admin ───────────── */

export const AdminUserQuery = PaginationQuery.extend({
  q: z.string().trim().max(100).optional(),
  role: UserRole.optional(),
  status: z.enum(["active", "deactivated", "suspended", "deleted"]).optional(),
});

export const AdminSetRolesInput = z.object({
  roles: z.array(UserRole).min(1).max(10),
  reason: z.string().trim().min(3).max(500),
});

export const AdminUserStatusInput = z.object({
  status: z.enum(["active", "suspended", "deactivated"]),
  reason: z.string().trim().min(3).max(500),
});

export const VerificationRequestInput = z.object({
  type: z.enum(["player_identity", "team", "tournament", "venue", "analyst", "sponsor", "club", "academy", "official"]),
  entityId: Uuid.optional().nullable(),
  note: z.string().trim().max(1000).optional(),
  documentPaths: z.array(z.string().max(500)).max(5).default([]),
});

export const VerificationDecisionInput = z.object({
  decision: z.enum(["approved", "rejected"]),
  note: z.string().trim().max(1000).optional(),
});

export const ReportInput = z.object({
  targetType: z.enum(["user", "team", "match", "post", "listing", "venue", "tournament", "discovery_post", "opportunity", "group"]),
  targetId: Uuid,
  reason: z.enum(["spam", "abuse", "harassment", "fake_data", "inappropriate_content", "other"]),
  details: z.string().trim().max(2000).optional(),
});

export const ResolveReportInput = z.object({
  status: z.enum(["reviewing", "resolved", "dismissed"]),
  resolution: z.string().trim().max(1000).optional(),
});

export const DisputeInput = z.object({
  matchId: Uuid,
  category: z.enum(["scoring_error", "result", "conduct", "eligibility", "other"]),
  description: z.string().trim().min(10).max(4000),
});

export const ResolveDisputeInput = z.object({
  status: z.enum(["under_review", "resolved", "rejected"]),
  resolution: z.string().trim().max(2000).optional(),
});

export const AuditLogQuery = PaginationQuery.extend({
  actorId: Uuid.optional(),
  entityType: z.string().optional(),
  entityId: Uuid.optional(),
  action: z.string().optional(),
  from: IsoDateTime.optional(),
  to: IsoDateTime.optional(),
});
