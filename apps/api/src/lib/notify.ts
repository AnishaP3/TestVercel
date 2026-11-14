import type { NotificationType } from "@smart-cricket/types";
import type { Db } from "../db/pool";

export interface NotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  body?: string;
  data?: Record<string, unknown>;
  link?: string;
}

/** In-app notification (realtime subscribers receive it via the notifications table). Muted types are respected. */
export async function notify(db: Db, input: NotificationInput | NotificationInput[]): Promise<void> {
  const items = Array.isArray(input) ? input : [input];
  for (const n of items) {
    await db.query(
      `insert into public.notifications (user_id, type, title, body, data, link)
       select $1, $2, $3, $4, $5, $6
        where not exists (select 1 from public.notification_preferences p where p.user_id = $1 and (not p.in_app_enabled or $2 = any(p.muted_types)))`,
      [n.userId, n.type, n.title, n.body ?? "", JSON.stringify(n.data ?? {}), n.link ?? null],
    );
  }
}
