import { z } from "zod";
import {
  AnalysisCategory,
  AnalysisRequestStatus,
  BookingStatus,
  CompetitionLevel,
  DiscoveryPostType,
  GroundType,
  MatchFormat,
  PitchType,
  PlayingRole,
  PracticeDiscipline,
  ProposalStatus,
  SkillLevel,
  SponsorshipCategory,
  MarketplaceCategory,
} from "./enums";
import { IsoDate, IsoDateTime, Money, PaginationQuery, TimeHHMM, Uuid } from "./common";

/* ───────────── SMART VENUES (Module 12) ───────────── */

export const VenueInput = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(3000).optional().nullable(),
  country: z.string().min(2).max(100),
  state: z.string().max(120).optional().nullable(),
  city: z.string().max(120),
  address: z.string().trim().min(3).max(300),
  postalCode: z.string().trim().max(20).optional().nullable(),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  groundType: GroundType,
  pitchType: PitchType,
  photoUrls: z.array(z.string().url()).max(12).default([]),
  hourlyPrice: Money,
  hasLighting: z.boolean().default(false),
  hasParking: z.boolean().default(false),
  hasChangingRooms: z.boolean().default(false),
  hasEquipment: z.boolean().default(false),
  equipmentDetails: z.string().trim().max(1000).optional().nullable(),
  capacity: z.number().int().min(0).max(100000).optional().nullable(),
  isActive: z.boolean().default(true),
});
export type VenueInput = z.infer<typeof VenueInput>;

export const VenueListQuery = PaginationQuery.extend({
  q: z.string().trim().max(100).optional(),
  country: z.string().optional(),
  city: z.string().optional(),
  groundType: GroundType.optional(),
  pitchType: PitchType.optional(),
  lighting: z.coerce.boolean().optional(),
  parking: z.coerce.boolean().optional(),
  changingRooms: z.coerce.boolean().optional(),
  maxHourlyPriceMinor: z.coerce.number().int().optional(),
  availableOn: IsoDate.optional(),
  mine: z.coerce.boolean().optional(),
  lat: z.coerce.number().optional(),
  lng: z.coerce.number().optional(),
  radiusKm: z.coerce.number().min(1).max(500).optional(),
});
export type VenueListQuery = z.infer<typeof VenueListQuery>;

export const AvailabilitySlotInput = z.object({
  dayOfWeek: z.number().int().min(0).max(6), // 0 = Sunday
  startTime: TimeHHMM,
  endTime: TimeHHMM,
  priceOverride: Money.optional().nullable(),
});
export const SetAvailabilityInput = z.object({
  slots: z.array(AvailabilitySlotInput).max(50),
  blackoutDates: z.array(IsoDate).max(365).default([]),
});
export type SetAvailabilityInput = z.infer<typeof SetAvailabilityInput>;

export const BookingRequestInput = z
  .object({
    startsAt: IsoDateTime,
    endsAt: IsoDateTime,
    purpose: z.enum(["match", "practice", "tournament", "event", "other"]).default("match"),
    matchId: Uuid.optional().nullable(),
    teamId: Uuid.optional().nullable(),
    note: z.string().trim().max(1000).optional(),
    expectedAttendees: z.number().int().min(1).max(10000).optional(),
  })
  .refine((v) => new Date(v.endsAt) > new Date(v.startsAt), { message: "End must be after start", path: ["endsAt"] });
export type BookingRequestInput = z.infer<typeof BookingRequestInput>;

export const BookingDecisionInput = z.object({
  status: BookingStatus.extract(["approved", "rejected"]),
  providerNote: z.string().trim().max(500).optional(),
});

export const ReviewInput = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).optional(),
});
export type ReviewInput = z.infer<typeof ReviewInput>;

/* ───────────── SMART ANALYSIS (Module 13) ───────────── */

export const AnalystProfileInput = z.object({
  headline: z.string().trim().min(3).max(120),
  bio: z.string().trim().max(3000),
  specializations: z.array(AnalysisCategory).min(1).max(7),
  experienceYears: z.number().int().min(0).max(60),
  qualifications: z.array(z.string().trim().min(1).max(160)).max(10).default([]),
  languages: z.array(z.string().min(2).max(10)).min(1).max(10).default(["en"]),
  basePrice: Money,
  /** Typical turnaround in hours. */
  turnaroundHours: z.number().int().min(1).max(24 * 30).default(72),
  acceptingRequests: z.boolean().default(true),
  sampleReportUrl: z.string().url().optional().nullable(),
});
export type AnalystProfileInput = z.infer<typeof AnalystProfileInput>;

export const AnalystListQuery = PaginationQuery.extend({
  q: z.string().trim().max(100).optional(),
  specialization: AnalysisCategory.optional(),
  maxPriceMinor: z.coerce.number().int().optional(),
  language: z.string().optional(),
  country: z.string().optional(),
  sort: z.enum(["rating", "price", "turnaround", "recent"]).default("rating"),
});

export const AnalysisRequestInput = z.object({
  analystUserId: Uuid,
  category: AnalysisCategory,
  title: z.string().trim().min(3).max(140),
  description: z.string().trim().max(3000).optional().nullable(),
  /** Supabase Storage object paths uploaded via the signed-upload endpoint. */
  videoPaths: z.array(z.string().min(1).max(500)).min(1).max(5),
  matchId: Uuid.optional().nullable(),
  focusAreas: z.array(z.string().trim().max(80)).max(10).default([]),
});
export type AnalysisRequestInput = z.infer<typeof AnalysisRequestInput>;

export const AnalysisStatusInput = z.object({
  status: AnalysisRequestStatus.extract(["accepted", "declined", "in_review", "completed", "cancelled"]),
  note: z.string().trim().max(1000).optional(),
});

export const TimestampedCommentInput = z.object({
  videoIndex: z.number().int().min(0).max(4).default(0),
  timestampSeconds: z.number().min(0).max(60 * 60 * 6),
  comment: z.string().trim().min(1).max(2000),
  category: z.enum(["technique", "tactics", "strength", "improvement", "observation"]).default("observation"),
});

export const AnalysisReportInput = z.object({
  summary: z.string().trim().min(10).max(10000),
  strengths: z.array(z.string().trim().max(500)).max(20).default([]),
  improvements: z.array(z.string().trim().max(500)).max(20).default([]),
  drills: z.array(z.string().trim().max(500)).max(20).default([]),
  reportFilePath: z.string().max(500).optional().nullable(),
  shareWithSponsors: z.boolean().default(false),
});
export type AnalysisReportInput = z.infer<typeof AnalysisReportInput>;

export const MessageInput = z.object({ body: z.string().trim().min(1).max(4000) });

export const SignedUploadInput = z.object({
  bucket: z.enum(["analysis-videos", "analysis-reports", "avatars", "team-logos", "venue-photos", "match-media"]),
  fileName: z.string().trim().min(1).max(200),
  contentType: z.string().min(3).max(100),
  sizeBytes: z.number().int().min(1),
});
export type SignedUploadInput = z.infer<typeof SignedUploadInput>;

/* ───────────── SMART SPONSORS (Module 14) ───────────── */

export const SponsorProfileInput = z.object({
  businessName: z.string().trim().min(2).max(140),
  logoUrl: z.string().url().optional().nullable(),
  industry: z.string().trim().min(2).max(100),
  website: z.string().url().optional().nullable(),
  country: z.string().min(2).max(100),
  city: z.string().max(120).optional().nullable(),
  description: z.string().trim().max(3000).optional().nullable(),
  annualBudget: Money.optional().nullable(),
  preferredCategories: z.array(SponsorshipCategory).min(1).max(6),
  preferredFormats: z.array(MatchFormat).max(6).default([]),
  contactEmail: z.string().email().optional().nullable(),
});
export type SponsorProfileInput = z.infer<typeof SponsorProfileInput>;

export const SponsorshipPackage = z.object({
  tier: z.enum(["title", "gold", "silver", "bronze", "match", "award", "custom"]),
  name: z.string().trim().min(2).max(80),
  price: Money,
  benefits: z.array(z.string().trim().max(200)).max(20).default([]),
  slots: z.number().int().min(1).max(100).default(1),
});

export const SponsorshipOpportunityInput = z.object({
  category: SponsorshipCategory,
  /** The sponsored entity (player profile id, team id, tournament id, …). */
  entityId: Uuid.optional().nullable(),
  title: z.string().trim().min(3).max(140),
  description: z.string().trim().min(10).max(5000),
  country: z.string().min(2).max(100),
  city: z.string().max(120).optional().nullable(),
  format: MatchFormat.optional().nullable(),
  competitionLevel: CompetitionLevel.optional().nullable(),
  expectedAudience: z.number().int().min(0).optional().nullable(),
  durationMonths: z.number().int().min(1).max(60).optional().nullable(),
  minBudget: Money.optional().nullable(),
  maxBudget: Money.optional().nullable(),
  packages: z.array(SponsorshipPackage).max(10).default([]),
  mediaUrls: z.array(z.string().url()).max(10).default([]),
  isOpen: z.boolean().default(true),
});
export type SponsorshipOpportunityInput = z.infer<typeof SponsorshipOpportunityInput>;

export const OpportunityListQuery = PaginationQuery.extend({
  q: z.string().trim().max(100).optional(),
  category: SponsorshipCategory.optional(),
  country: z.string().optional(),
  city: z.string().optional(),
  format: MatchFormat.optional(),
  competitionLevel: CompetitionLevel.optional(),
  maxBudgetMinor: z.coerce.number().int().optional(),
  minAudience: z.coerce.number().int().optional(),
  maxDurationMonths: z.coerce.number().int().optional(),
  /** Minimum athlete performance points (athlete opportunities only). */
  minPerformancePoints: z.coerce.number().optional(),
  mine: z.coerce.boolean().optional(),
  saved: z.coerce.boolean().optional(),
});

export const ProposalInput = z.object({
  packageIndex: z.number().int().min(0).optional().nullable(),
  amount: Money,
  message: z.string().trim().min(10).max(4000),
  durationMonths: z.number().int().min(1).max(60).optional().nullable(),
});
export type ProposalInput = z.infer<typeof ProposalInput>;

export const ProposalDecisionInput = z.object({
  status: ProposalStatus.extract(["under_review", "negotiating", "accepted", "declined", "withdrawn"]),
  note: z.string().trim().max(2000).optional(),
});

/* ───────────── SMART PLAY (Module 11) ───────────── */

export const DiscoveryPostInput = z.object({
  type: DiscoveryPostType,
  title: z.string().trim().min(3).max(140),
  description: z.string().trim().max(2000).optional().nullable(),
  country: z.string().min(2).max(100),
  state: z.string().max(120).optional().nullable(),
  city: z.string().max(120),
  latitude: z.number().optional().nullable(),
  longitude: z.number().optional().nullable(),
  date: IsoDate.optional().nullable(),
  startTime: TimeHHMM.optional().nullable(),
  format: MatchFormat.optional().nullable(),
  skillLevel: SkillLevel.optional().nullable(),
  teamId: Uuid.optional().nullable(),
  matchId: Uuid.optional().nullable(),
  venueId: Uuid.optional().nullable(),
  /** Empty array = any position. */
  positionsNeeded: z.array(PlayingRole).max(5).default([]),
  playersNeeded: z.number().int().min(1).max(22).optional().nullable(),
  discipline: PracticeDiscipline.optional().nullable(),
  expiresAt: IsoDateTime.optional().nullable(),
});
export type DiscoveryPostInput = z.infer<typeof DiscoveryPostInput>;

export const DiscoveryQuery = PaginationQuery.extend({
  type: DiscoveryPostType.optional(),
  country: z.string().optional(),
  state: z.string().optional(),
  city: z.string().optional(),
  lat: z.coerce.number().optional(),
  lng: z.coerce.number().optional(),
  radiusKm: z.coerce.number().min(1).max(500).optional(),
  dateFrom: IsoDate.optional(),
  dateTo: IsoDate.optional(),
  timeFrom: TimeHHMM.optional(),
  timeTo: TimeHHMM.optional(),
  format: MatchFormat.optional(),
  skillLevel: SkillLevel.optional(),
  position: PlayingRole.optional(),
  discipline: PracticeDiscipline.optional(),
});
export type DiscoveryQuery = z.infer<typeof DiscoveryQuery>;

export const BalanceTeamsInput = z.object({
  playerIds: z.array(Uuid).min(4).max(30),
  teamCount: z.union([z.literal(2), z.literal(3), z.literal(4)]).default(2),
  /** Pre-assigned players (captain adjustments). */
  locks: z.array(z.object({ playerId: Uuid, team: z.number().int().min(0).max(3) })).default([]),
});
export type BalanceTeamsInput = z.infer<typeof BalanceTeamsInput>;

/* ───────────── Equipment & services marketplace (Module 19) ───────────── */

export const ListingInput = z.object({
  category: MarketplaceCategory,
  title: z.string().trim().min(3).max(140),
  description: z.string().trim().max(4000),
  price: Money,
  priceUnit: z.enum(["flat", "per_hour", "per_day", "per_session", "per_match"]).default("flat"),
  country: z.string().min(2).max(100),
  city: z.string().max(120),
  photoUrls: z.array(z.string().url()).max(10).default([]),
  condition: z.enum(["new", "like_new", "good", "fair"]).optional().nullable(),
  isActive: z.boolean().default(true),
});
export type ListingInput = z.infer<typeof ListingInput>;

export const ListingQuery = PaginationQuery.extend({
  q: z.string().trim().max(100).optional(),
  category: MarketplaceCategory.optional(),
  country: z.string().optional(),
  city: z.string().optional(),
  maxPriceMinor: z.coerce.number().int().optional(),
  mine: z.coerce.boolean().optional(),
});

export const ListingRequestInput = z.object({
  type: z.enum(["rent", "borrow", "buy", "book", "enquire"]),
  message: z.string().trim().min(1).max(2000),
  startsAt: IsoDateTime.optional().nullable(),
  endsAt: IsoDateTime.optional().nullable(),
  quantity: z.number().int().min(1).max(100).default(1),
});
