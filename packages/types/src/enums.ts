import { z } from "zod";

/**
 * Shared enumerations. Values are lowercase snake_case and mirror the PostgreSQL
 * enums declared in database/migrations. Changing a value here requires a migration.
 */

export const UserRole = z.enum([
  "player",
  "team_captain",
  "tournament_organizer",
  "venue_provider",
  "analyst",
  "sponsor",
  "coach_academy",
  "umpire_scorer",
  "club_association",
  "administrator",
]);
export type UserRole = z.infer<typeof UserRole>;

/** Roles a user may self-select at registration (administrator is assigned by admins only). */
export const SelfAssignableRole = UserRole.exclude(["administrator"]);
export type SelfAssignableRole = z.infer<typeof SelfAssignableRole>;

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  player: "Player",
  team_captain: "Team Captain / Owner",
  tournament_organizer: "Tournament Organizer",
  venue_provider: "Venue Provider",
  analyst: "Cricket Analyst",
  sponsor: "Sponsor",
  coach_academy: "Coach / Academy",
  umpire_scorer: "Umpire / Scorer",
  club_association: "Club / Association",
  administrator: "Administrator",
};

export const MatchFormat = z.enum(["t10", "t20", "odi", "test", "the_hundred", "custom"]);
export type MatchFormat = z.infer<typeof MatchFormat>;

export const MATCH_FORMAT_LABELS: Record<MatchFormat, string> = {
  t10: "T10",
  t20: "T20",
  odi: "One Day (50 overs)",
  test: "Multi-day / Test",
  the_hundred: "The Hundred",
  custom: "Custom format",
};

export const BattingStyle = z.enum(["right_hand", "left_hand"]);
export type BattingStyle = z.infer<typeof BattingStyle>;

export const BowlingStyle = z.enum([
  "right_arm_fast",
  "right_arm_fast_medium",
  "right_arm_medium",
  "right_arm_off_spin",
  "right_arm_leg_spin",
  "left_arm_fast",
  "left_arm_fast_medium",
  "left_arm_medium",
  "left_arm_orthodox",
  "left_arm_wrist_spin",
  "none",
]);
export type BowlingStyle = z.infer<typeof BowlingStyle>;

export const PlayingRole = z.enum(["batter", "bowler", "all_rounder", "wicketkeeper", "wicketkeeper_batter"]);
export type PlayingRole = z.infer<typeof PlayingRole>;

export const AgeCategory = z.enum(["under_13", "under_15", "under_17", "under_19", "open", "over_35", "over_45", "over_55"]);
export type AgeCategory = z.infer<typeof AgeCategory>;

export const SkillLevel = z.enum(["beginner", "social", "club", "competitive", "elite"]);
export type SkillLevel = z.infer<typeof SkillLevel>;

export const Availability = z.enum(["weekdays", "weekends", "evenings", "flexible", "unavailable"]);
export type Availability = z.infer<typeof Availability>;

export const VerificationLevel = z.enum(["self_reported", "scorer_verified", "organizer_verified", "officially_certified"]);
export type VerificationLevel = z.infer<typeof VerificationLevel>;

export const VERIFICATION_LABELS: Record<VerificationLevel, string> = {
  self_reported: "Self-reported",
  scorer_verified: "Scorer verified",
  organizer_verified: "Organizer verified",
  officially_certified: "Officially certified",
};

export const TeamMemberRole = z.enum(["owner", "captain", "vice_captain", "player", "manager"]);
export type TeamMemberRole = z.infer<typeof TeamMemberRole>;

export const MembershipStatus = z.enum(["active", "inactive", "left", "removed"]);
export type MembershipStatus = z.infer<typeof MembershipStatus>;

export const InvitationStatus = z.enum(["pending", "accepted", "declined", "expired", "revoked"]);
export type InvitationStatus = z.infer<typeof InvitationStatus>;

export const MatchStatus = z.enum([
  "draft",
  "scheduled",
  "toss",
  "live",
  "innings_break",
  "interrupted",
  "completed",
  "abandoned",
  "no_result",
  "cancelled",
]);
export type MatchStatus = z.infer<typeof MatchStatus>;

export const MatchResultType = z.enum(["win", "tie", "draw", "no_result", "abandoned", "super_over"]);
export type MatchResultType = z.infer<typeof MatchResultType>;

export const MatchParticipantRole = z.enum(["player", "scorer", "umpire", "referee", "volunteer"]);
export type MatchParticipantRole = z.infer<typeof MatchParticipantRole>;

export const TossDecision = z.enum(["bat", "bowl"]);
export type TossDecision = z.infer<typeof TossDecision>;

export const ExtraType = z.enum(["none", "wide", "no_ball", "bye", "leg_bye"]);
export type ExtraType = z.infer<typeof ExtraType>;

export const DismissalType = z.enum([
  "bowled",
  "caught",
  "lbw",
  "run_out",
  "stumped",
  "hit_wicket",
  "caught_and_bowled",
  "obstructing_the_field",
  "hit_the_ball_twice",
  "timed_out",
  "retired_out",
]);
export type DismissalType = z.infer<typeof DismissalType>;

export const DISMISSAL_LABELS: Record<DismissalType, string> = {
  bowled: "Bowled",
  caught: "Caught",
  lbw: "LBW",
  run_out: "Run out",
  stumped: "Stumped",
  hit_wicket: "Hit wicket",
  caught_and_bowled: "Caught & bowled",
  obstructing_the_field: "Obstructing the field",
  hit_the_ball_twice: "Hit the ball twice",
  timed_out: "Timed out",
  retired_out: "Retired out",
};

export const FieldingEventKind = z.enum([
  "catch",
  "dropped_catch",
  "direct_hit_run_out",
  "assisted_run_out",
  "stumping",
  "misfield",
  "runs_saved",
  "boundary_save",
  "successful_throw",
  "wicketkeeping_contribution",
]);
export type FieldingEventKind = z.infer<typeof FieldingEventKind>;

export const TournamentType = z.enum([
  "round_robin",
  "knockout",
  "group_stage",
  "league_playoffs",
  "double_elimination",
  "custom",
]);
export type TournamentType = z.infer<typeof TournamentType>;

export const TournamentStatus = z.enum(["draft", "registration_open", "registration_closed", "in_progress", "completed", "cancelled"]);
export type TournamentStatus = z.infer<typeof TournamentStatus>;

export const TournamentTeamStatus = z.enum(["pending", "approved", "rejected", "withdrawn"]);
export type TournamentTeamStatus = z.infer<typeof TournamentTeamStatus>;

export const FixtureStage = z.enum([
  "league",
  "group",
  "round_of_32",
  "round_of_16",
  "quarter_final",
  "semi_final",
  "qualifier_1",
  "eliminator",
  "qualifier_2",
  "third_place",
  "final",
  "winners_bracket",
  "losers_bracket",
  "grand_final",
]);
export type FixtureStage = z.infer<typeof FixtureStage>;

export const GroundType = z.enum(["turf", "artificial", "matting", "concrete", "indoor", "hard_tennis_ball", "other"]);
export type GroundType = z.infer<typeof GroundType>;

export const PitchType = z.enum(["natural_turf", "artificial", "matting", "concrete", "indoor", "other"]);
export type PitchType = z.infer<typeof PitchType>;

export const BookingStatus = z.enum(["requested", "approved", "rejected", "cancelled", "completed"]);
export type BookingStatus = z.infer<typeof BookingStatus>;

export const AnalysisCategory = z.enum([
  "batting",
  "bowling",
  "fielding",
  "wicketkeeping",
  "match_performance",
  "team_strategy",
  "opposition_analysis",
]);
export type AnalysisCategory = z.infer<typeof AnalysisCategory>;

export const AnalysisRequestStatus = z.enum(["submitted", "accepted", "in_review", "report_delivered", "completed", "declined", "cancelled"]);
export type AnalysisRequestStatus = z.infer<typeof AnalysisRequestStatus>;

export const SponsorshipCategory = z.enum(["athlete", "team", "tournament", "academy", "club", "event"]);
export type SponsorshipCategory = z.infer<typeof SponsorshipCategory>;

export const ProposalStatus = z.enum(["submitted", "under_review", "negotiating", "accepted", "declined", "withdrawn"]);
export type ProposalStatus = z.infer<typeof ProposalStatus>;

export const DiscoveryPostType = z.enum(["find_game", "find_opponent", "find_substitute", "find_practice_partner"]);
export type DiscoveryPostType = z.infer<typeof DiscoveryPostType>;

export const PracticeDiscipline = z.enum(["batting", "bowling", "wicketkeeping", "fielding"]);
export type PracticeDiscipline = z.infer<typeof PracticeDiscipline>;

export const ChallengeStatus = z.enum(["proposed", "accepted", "declined", "scheduled", "completed", "cancelled"]);
export type ChallengeStatus = z.infer<typeof ChallengeStatus>;

export const FollowTargetType = z.enum(["player", "team", "tournament"]);
export type FollowTargetType = z.infer<typeof FollowTargetType>;

export const NotificationType = z.enum([
  "team_invitation",
  "team_join_request",
  "match_invitation",
  "match_scheduled",
  "match_started",
  "match_result",
  "tournament_update",
  "booking_update",
  "analysis_update",
  "sponsorship_update",
  "challenge",
  "achievement",
  "system",
]);
export type NotificationType = z.infer<typeof NotificationType>;

export const PaymentCategory = z.enum([
  "tournament_registration",
  "venue_booking",
  "analyst_service",
  "academy_fee",
  "club_membership",
  "equipment_rental",
  "sponsorship",
  "premium_subscription",
]);
export type PaymentCategory = z.infer<typeof PaymentCategory>;

export const PaymentStatus = z.enum(["requested", "pending", "succeeded", "failed", "refund_requested", "refunded", "cancelled"]);
export type PaymentStatus = z.infer<typeof PaymentStatus>;

export const MarketplaceCategory = z.enum([
  "equipment_rental",
  "equipment_lending",
  "used_equipment",
  "training_equipment",
  "cricket_nets",
  "bowling_machines",
  "coaching_services",
  "scoring_services",
  "umpiring_services",
  "photography",
  "videography",
]);
export type MarketplaceCategory = z.infer<typeof MarketplaceCategory>;

export const CompetitionLevel = z.enum(["social", "club", "district", "regional", "national", "international"]);
export type CompetitionLevel = z.infer<typeof CompetitionLevel>;

export const UserStatus = z.enum(["active", "deactivated", "suspended", "deleted"]);
export type UserStatus = z.infer<typeof UserStatus>;

export const VerificationRequestStatus = z.enum(["pending", "approved", "rejected"]);
export type VerificationRequestStatus = z.infer<typeof VerificationRequestStatus>;

export const AuditAction = z.string().min(1).max(120);
