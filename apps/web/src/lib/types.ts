/**
 * Lightweight response shapes for the API payloads the web app renders.
 * These mirror the SQL projections in apps/api (camelCased by the pg row mapper).
 */

export interface ScoreboardBatter {
  playerId: string;
  name: string;
  runs: number;
  balls: number;
  onStrike: boolean;
}
export interface ScoreboardBowler {
  playerId: string;
  name: string;
  overs: string;
  runs: number;
  wickets: number;
}
export interface ScoreboardInnings {
  inningsNumber: number;
  battingTeamId: string;
  bowlingTeamId: string;
  isSuperOver: boolean;
  status: "in_progress" | "completed" | string;
  runs: number;
  wickets: number;
  balls: number;
  overs: string;
  runRate: number | null;
  target: number | null;
  targetMethod: string | null;
  requiredRuns: number | null;
  requiredRunRate: number | null;
  ballsRemaining: number | null;
  batters: ScoreboardBatter[];
  bowler: ScoreboardBowler | null;
  recentDeliveries: string[];
}
export interface Scoreboard {
  status: string;
  toss: { wonByTeamId: string; decision: "bat" | "bowl" } | null;
  innings: ScoreboardInnings[];
  currentInningsIndex: number | null;
  result: unknown;
  resultText: string | null;
  lastSequence: number;
  dls: unknown;
  warnings: string[];
}

export interface MatchCard {
  id: string;
  title: string | null;
  status: string;
  format: string;
  oversPerInnings: number | null;
  scheduledAt: string;
  startedAt: string | null;
  completedAt: string | null;
  groundName: string | null;
  city: string | null;
  country: string | null;
  venueId: string | null;
  venueName: string | null;
  teamAId: string;
  teamAName: string;
  teamAShort: string | null;
  teamALogo: string | null;
  teamAColor: string | null;
  teamBId: string;
  teamBName: string;
  teamBShort: string | null;
  teamBLogo: string | null;
  teamBColor: string | null;
  tournamentId: string | null;
  tournamentName: string | null;
  resultType: string | null;
  winnerTeamId: string | null;
  resultSummary: string | null;
  verification: string;
  scoreboard: Scoreboard | null;
  lastSequence: number;
  isPublic: boolean;
  lookingForPlayers: boolean;
  skillLevel: string | null;
  isDemo: boolean;
  createdBy: string | null;
}

export interface TeamCard {
  id: string;
  name: string;
  slug: string;
  shortName: string | null;
  logoUrl: string | null;
  description: string | null;
  country: string;
  countryCode: string | null;
  state: string | null;
  city: string | null;
  homeGroundName: string | null;
  homeVenueId: string | null;
  preferredFormat: string;
  skillLevel: string;
  ownerId: string;
  captainUserId: string | null;
  isRecruiting: boolean;
  primaryColor: string | null;
  isVerified: boolean;
  isActive: boolean;
  isDemo: boolean;
  createdAt: string;
  ownerName?: string;
  captainName?: string | null;
  homeVenueName?: string | null;
  memberCount?: number;
  matchesPlayed?: number;
  wins?: number;
}

export interface BattingLine {
  playerId: string;
  name: string;
  position: number;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number | null;
  status: string;
  dismissalText: string | null;
  isOnStrike: boolean;
  isAtCrease: boolean;
}
export interface BowlingLine {
  playerId: string;
  name: string;
  overs: string;
  balls: number;
  maidens: number;
  runs: number;
  wickets: number;
  economy: number | null;
  dots: number;
  wides: number;
  noBalls: number;
  isBowling: boolean;
}
export interface InningsScorecard {
  inningsNumber: number;
  battingTeamId: string;
  bowlingTeamId: string;
  isSuperOver: boolean;
  title: string;
  runs: number;
  wickets: number;
  overs: string;
  balls: number;
  runRate: number | null;
  extras: { byes: number; legByes: number; wides: number; noBalls: number; penalties: number; total: number };
  bonusRuns: number;
  penaltyDeductions: number;
  target: number | null;
  targetMethod: string | null;
  requiredRuns: number | null;
  ballsRemaining: number | null;
  requiredRunRate: number | null;
  status: string;
  endReason: string | null;
  batting: BattingLine[];
  didNotBat: { playerId: string; name: string }[];
  bowling: BowlingLine[];
  fallOfWickets: { wicketNumber: number; score: number; overs: string; batterId: string; name: string }[];
  partnerships: { wicket: number; runs: number; balls: number; batter1: string; batter2: string }[];
  currentPartnership: { runs: number; balls: number } | null;
  recentDeliveries: string[];
  projectedScore: number | null;
}
export interface FullScorecard {
  status: string;
  toss: { wonByTeamId: string; decision: string } | null;
  innings: InningsScorecard[];
  result: { type: string; winnerTeamId: string | null; margin?: string; method?: string; text?: string } | null;
  lastSequence: number;
  warnings: string[];
}

export interface PlayerSummary {
  userId: string;
  displayName: string;
  fullName?: string;
  photoUrl: string | null;
  avatarUrl?: string | null;
  city: string | null;
  country: string | null;
  primaryRole: string;
  secondaryRole: string | null;
  battingStyle: string;
  bowlingStyle: string;
  skillLevel: string;
  ageCategory: string;
  availability: string;
  preferredFormats: string[] | string;
  isSearchable: boolean;
  isOpenToRecruitment: boolean;
  isVerified?: boolean;
  isDemo?: boolean;
  matches?: number;
  runs?: number;
  wickets?: number;
  performancePoints?: number;
}

/** Mirrors `CareerStats` from @smart-cricket/types — computed from scored performances, never hand-entered. */
export type CareerStats = import("@smart-cricket/types").CareerStats;

export interface Notification {
  id: string;
  type: string;
  title: string;
  body: string | null;
  data: Record<string, unknown> | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface DashboardPayload {
  user: { id: string; fullName: string; email: string; roles: string[]; emailVerified: boolean; onboardingCompleted: boolean; avatarUrl: string | null; city: string | null; country: string | null; memberSince: string | null };
  teams: (TeamCard & { role: string; playingRole: string | null; memberCount: number })[];
  matches: { upcoming: MatchCard[]; live: MatchCard[]; recent: MatchCard[] };
  tournaments: { id: string; name: string; status: string; format: string; startDate: string; endDate: string; city: string | null; country: string; logoUrl: string | null; organising: boolean }[];
  invitations: {
    team: { id: string; teamId: string; teamName: string; teamLogo: string | null; role: string; playingRole: string | null; message: string | null; createdAt: string; expiresAt: string; invitedByName: string }[];
    match: { id: string; matchId: string; title: string | null; scheduledAt: string; teamId: string; teamName: string; message: string | null }[];
    officiating: { matchId: string; role: string; title: string | null; scheduledAt: string }[];
  };
  careerStats: CareerStats;
  careerStatsByFormat: CareerStats[];
  notifications: { recent: Notification[]; unread: number };
}

export interface Tournament {
  id: string;
  organizerId: string;
  name: string;
  slug: string;
  description: string | null;
  logoUrl: string | null;
  bannerUrl: string | null;
  country: string;
  state: string | null;
  city: string | null;
  format: string;
  oversPerInnings: number | null;
  type: string;
  status: string;
  startDate: string;
  endDate: string;
  maxTeams: number;
  groupCount: number;
  advancingPerGroup: number;
  registrationFeeMinor: number;
  currency: string;
  rules: string | null;
  prizeInfo: string | null;
  competitionLevel: string;
  standingsRules: Record<string, unknown>;
  isPublic: boolean;
  registrationOpen: boolean;
  isVerified: boolean;
  isDemo: boolean;
  organizerName?: string;
  approvedTeams?: number;
  pendingTeams?: number;
  matchCount?: number;
  completedMatches?: number;
}

export interface StandingRow {
  teamId: string;
  teamName?: string;
  shortName?: string | null;
  logoUrl?: string | null;
  groupKey: string | null;
  played: number;
  won: number;
  lost: number;
  tied: number;
  noResult: number;
  points: number;
  bonusPoints?: number;
  runsFor: number;
  ballsFaced: number;
  runsAgainst: number;
  ballsBowled: number;
  nrr: number | string | null;
  position?: number;
  form?: string[];
}

export interface Venue {
  id: string;
  name: string;
  slug?: string;
  description: string | null;
  country: string;
  state: string | null;
  city: string | null;
  addressLine: string | null;
  latitude: number | null;
  longitude: number | null;
  pitchType: string;
  pitchCount?: number;
  facilities: string[] | string;
  photos: string[] | string;
  capacity: number | null;
  hourlyRateMinor: number | null;
  dayRateMinor: number | null;
  currency: string;
  isVerified: boolean;
  isActive: boolean;
  isDemo: boolean;
  ownerId: string;
  ownerName?: string;
  averageRating?: number | string | null;
  reviewCount?: number;
  distanceKm?: number | null;
}
