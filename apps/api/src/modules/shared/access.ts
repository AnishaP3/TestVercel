import type { AuthUser } from "../../auth/users";
import { isAdmin } from "../../auth/users";
import type { Db } from "../../db/pool";
import { forbidden, notFound } from "../../lib/errors";
import { one, scalar } from "../../db/sql";

export async function isTeamManager(db: Db, teamId: string, userId: string): Promise<boolean> {
  return Boolean(await scalar<boolean>(db, "select public.is_team_manager($1, $2)", [teamId, userId]));
}

export async function isTeamMember(db: Db, teamId: string, userId: string): Promise<boolean> {
  return Boolean(await scalar<boolean>(db, "select public.is_team_member($1, $2)", [teamId, userId]));
}

export async function requireTeamManager(db: Db, teamId: string, user: AuthUser): Promise<void> {
  if (isAdmin(user)) return;
  if (!(await isTeamManager(db, teamId, user.id))) throw forbidden("Only the team owner, captain, vice-captain or manager can do that");
}

export async function canScoreMatch(db: Db, matchId: string, userId: string): Promise<boolean> {
  return Boolean(await scalar<boolean>(db, "select public.can_score_match($1, $2)", [matchId, userId]));
}

export async function isMatchParticipant(db: Db, matchId: string, userId: string): Promise<boolean> {
  return Boolean(await scalar<boolean>(db, "select public.is_match_participant($1, $2)", [matchId, userId]));
}

export async function requireScorer(db: Db, matchId: string, user: AuthUser): Promise<void> {
  if (isAdmin(user)) return;
  if (!(await canScoreMatch(db, matchId, user.id))) throw forbidden("Only an assigned scorer, the match creator or a team manager can record scoring events");
}

export async function isTournamentOrganizer(db: Db, tournamentId: string, userId: string): Promise<boolean> {
  return Boolean(await scalar<boolean>(db, "select public.is_tournament_organizer($1, $2)", [tournamentId, userId]));
}

export async function requireTournamentOrganizer(db: Db, tournamentId: string, user: AuthUser): Promise<void> {
  if (isAdmin(user)) return;
  if (!(await isTournamentOrganizer(db, tournamentId, user.id))) throw forbidden("Only the tournament organizer or its officials can do that");
}

export async function requireOwner<T extends { [k: string]: unknown }>(db: Db, table: string, id: string, ownerColumn: string, user: AuthUser, what = "Resource"): Promise<T> {
  const row = await one<T>(db, `select * from ${table} where id = $1`, [id]);
  if (!row) throw notFound(what);
  // Rows come back camelCased; accept either "owner_id" or "ownerId" from callers.
  const key = ownerColumn.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
  if (!isAdmin(user) && row[key] !== user.id) throw forbidden();
  return row;
}

export function assertSelfOrAdmin(user: AuthUser, targetUserId: string): void {
  if (user.id !== targetUserId && !isAdmin(user)) throw forbidden();
}
