import { z } from "zod";
import { AgeCategory, Availability, MatchParticipantRole, PlayingRole, PracticeDiscipline, SkillLevel } from "./enums";
import { IsoDate, Money, PaginationQuery, Uuid } from "./common";

/* ───────────── Clubs & associations (Module 16) ───────────── */

export const ClubInput = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(3000).optional().nullable(),
  logoUrl: z.string().url().optional().nullable(),
  country: z.string().min(2).max(100),
  state: z.string().max(120).optional().nullable(),
  city: z.string().max(120).optional().nullable(),
  website: z.string().url().optional().nullable(),
  foundedYear: z.number().int().min(1700).max(2100).optional().nullable(),
  membershipFee: Money.optional().nullable(),
});
export type ClubInput = z.infer<typeof ClubInput>;

export const ClubMemberInput = z.object({
  userId: Uuid,
  role: z.enum(["committee", "coach", "member"]).default("member"),
  membershipValidUntil: IsoDate.optional().nullable(),
});

/* ───────────── Academies & coaching (Module 17) ───────────── */

export const AcademyInput = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(3000).optional().nullable(),
  logoUrl: z.string().url().optional().nullable(),
  country: z.string().min(2).max(100),
  state: z.string().max(120).optional().nullable(),
  city: z.string().max(120).optional().nullable(),
  disciplines: z.array(PracticeDiscipline).max(4).default([]),
  ageCategories: z.array(AgeCategory).max(8).default([]),
  monthlyFee: Money.optional().nullable(),
});
export type AcademyInput = z.infer<typeof AcademyInput>;

export const AcademyProgramInput = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(2000).optional().nullable(),
  discipline: PracticeDiscipline.optional().nullable(),
  schedule: z.string().trim().max(500).optional().nullable(),
  capacity: z.number().int().min(1).max(1000).optional().nullable(),
  fee: Money.optional().nullable(),
  startsOn: IsoDate.optional().nullable(),
  endsOn: IsoDate.optional().nullable(),
  isActive: z.boolean().default(true),
});

export const EnrolmentDecisionInput = z.object({
  status: z.enum(["enrolled", "rejected", "completed", "withdrawn"]),
  progressNote: z.string().trim().max(1000).optional(),
});

/* ───────────── Officials (Module 18) ───────────── */

export const OfficialProfileInput = z.object({
  roles: z.array(MatchParticipantRole.exclude(["player", "volunteer"])).min(1).max(3),
  certificationLevel: z.string().trim().max(120).optional().nullable(),
  certificationBody: z.string().trim().max(120).optional().nullable(),
  experienceYears: z.number().int().min(0).max(60).default(0),
  ratePerMatch: Money.optional().nullable(),
  travelRadiusKm: z.number().int().min(0).max(2000).optional().nullable(),
  availability: Availability.default("weekends"),
  acceptingAssignments: z.boolean().default(true),
});
export type OfficialProfileInput = z.infer<typeof OfficialProfileInput>;

export const OfficialListQuery = PaginationQuery.extend({
  role: MatchParticipantRole.exclude(["player", "volunteer"]).optional(),
  country: z.string().optional(),
  city: z.string().optional(),
  maxRateMinor: z.coerce.number().int().optional(),
});

export const OfficialRatingInput = z.object({
  matchId: Uuid,
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(500).optional(),
});

/* ───────────── Recruitment (Module 15) ───────────── */

export const RecruitmentPostInput = z.object({
  teamId: Uuid,
  title: z.string().trim().min(3).max(140),
  description: z.string().trim().max(3000).optional().nullable(),
  rolesNeeded: z.array(PlayingRole).max(5).default([]),
  skillLevel: SkillLevel.optional().nullable(),
  ageCategory: AgeCategory.optional().nullable(),
  country: z.string().max(100).optional().nullable(),
  city: z.string().max(120).optional().nullable(),
  trialDate: IsoDate.optional().nullable(),
});
export type RecruitmentPostInput = z.infer<typeof RecruitmentPostInput>;

export const RecruitmentQuery = PaginationQuery.extend({
  country: z.string().optional(),
  city: z.string().optional(),
  role: PlayingRole.optional(),
  skillLevel: SkillLevel.optional(),
  mine: z.coerce.boolean().optional(),
});

export const ApplicationDecisionInput = z.object({
  status: z.enum(["accepted", "declined"]),
});

export const OrgListQuery = PaginationQuery.extend({
  q: z.string().trim().max(100).optional(),
  country: z.string().optional(),
  city: z.string().optional(),
  mine: z.coerce.boolean().optional(),
});
