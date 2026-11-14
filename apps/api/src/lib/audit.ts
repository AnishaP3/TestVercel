import type { Request } from "express";
import type { Db } from "../db/pool";

export interface AuditEntry {
  actorId: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  req?: Request;
}

/** Append an audit record (the table is append-only; see migration 0002). */
export async function audit(db: Db, entry: AuditEntry): Promise<void> {
  await db.query(
    `insert into public.audit_logs (actor_id, action, entity_type, entity_id, before_data, after_data, ip_address, user_agent)
     values ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      entry.actorId,
      entry.action,
      entry.entityType,
      entry.entityId ?? null,
      entry.before === undefined ? null : JSON.stringify(entry.before),
      entry.after === undefined ? null : JSON.stringify(entry.after),
      entry.req?.ip ?? null,
      entry.req?.headers["user-agent"]?.slice(0, 300) ?? null,
    ],
  );
}
