import type { MatchState } from "@smart-cricket/cricket-engine";
import type { MatchConfig, MatchFormat } from "@smart-cricket/types";

/** `GET /matches/:id` as consumed by the setup page and the scoring console. */
export interface MatchDetailPayload {
  id: string;
  title: string | null;
  status: string;
  format: MatchFormat;
  oversPerInnings: number | null;
  ballsPerOver?: number;
  playersPerSide?: number;
  scheduledAt: string;
  startedAt: string | null;
  completedAt: string | null;
  groundName: string | null;
  city: string | null;
  country: string | null;
  venueName: string | null;
  teamAId: string;
  teamAName: string;
  teamAShort?: string | null;
  teamAColor?: string | null;
  teamBId: string;
  teamBName: string;
  teamBShort?: string | null;
  teamBColor?: string | null;
  tournamentId: string | null;
  tournamentName: string | null;
  resultSummary: string | null;
  verification: string;
  lastSequence: number;
  isDemo: boolean;
  isPublic: boolean;
  createdBy: string | null;
  config: MatchConfig;
  players: MatchPlayerRow[];
  officials: MatchOfficialRow[];
  scoringSession: { scorerId: string; scorerName: string; heartbeatAt: string; deviceLabel?: string | null } | null;
  viewer: { canScore: boolean; canManage: boolean; isParticipant: boolean };
}

export interface MatchPlayerRow {
  teamId: string;
  playerId: string;
  fullName: string;
  avatarUrl: string | null;
  isPlayingXi: boolean;
  isSubstitute: boolean;
  isCaptain: boolean;
  isWicketkeeper: boolean;
  battingOrder: number | null;
  primaryRole: string | null;
  battingStyle?: string | null;
  bowlingStyle?: string | null;
  confirmed: boolean;
}

export interface MatchOfficialRow {
  userId: string;
  role: string;
  fullName: string;
  avatarUrl?: string | null;
  accepted: boolean;
}

/** `GET /matches/:id/state`. */
export interface MatchStatePayload {
  state: MatchState;
  lastSequence: number;
  stateVersion: number;
  names: { players: Record<string, string>; teams: Record<string, string> };
  roster: { teamId: string; playerIds: string[] }[];
}

/** `POST /matches/:id/events` response. */
export interface AppendEventResponse {
  event: { sequence: number; payload: { type: string } & Record<string, unknown> };
  idempotent: boolean;
  warnings: { code: string; message: string; path?: string }[];
  scoreboard: unknown;
  lastSequence: number;
  status: string;
  completedNow: boolean;
}

export const TERMINAL_STATES = new Set(["completed", "abandoned", "no_result", "cancelled"]);
