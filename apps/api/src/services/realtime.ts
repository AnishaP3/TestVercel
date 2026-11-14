import { EventEmitter } from "node:events";
import type pg from "pg";
import { logger } from "../lib/logger";

/**
 * Realtime fan-out for live scoring.
 *  • Browser clients on Supabase subscribe directly to `match_events` / `matches` with the anon key (RLS applies).
 *  • Additionally the API exposes Server-Sent Events (`GET /matches/:id/stream`) backed by this hub, so live
 *    updates also work on plain PostgreSQL. Multi-instance deployments stay in sync through PostgreSQL
 *    LISTEN/NOTIFY (see migration 0009); if LISTEN is unavailable (e.g. transaction-mode poolers) the hub
 *    still delivers events published by the same instance.
 */
export interface RealtimeMessage {
  channel: string;
  type: string;
  payload: unknown;
  at: string;
}

export interface RealtimeHub {
  publish(channel: string, type: string, payload: unknown): void;
  subscribe(channel: string, listener: (m: RealtimeMessage) => void): () => void;
  start(): Promise<void>;
  stop(): Promise<void>;
  readonly listening: boolean;
}

export function createRealtimeHub(pool: pg.Pool): RealtimeHub {
  const emitter = new EventEmitter();
  emitter.setMaxListeners(0);
  let client: pg.PoolClient | null = null;
  let listening = false;
  const seen = new Set<string>();

  const deliver = (m: RealtimeMessage) => emitter.emit(m.channel, m);

  return {
    get listening() {
      return listening;
    },
    publish(channel, type, payload) {
      const m: RealtimeMessage = { channel, type, payload, at: new Date().toISOString() };
      const key = `${channel}:${type}:${(payload as { sequence?: number })?.sequence ?? ""}:${m.at.slice(0, 19)}`;
      seen.add(key);
      if (seen.size > 5000) seen.clear();
      deliver(m);
    },
    subscribe(channel, listener) {
      emitter.on(channel, listener);
      return () => emitter.off(channel, listener);
    },
    async start() {
      try {
        client = await pool.connect();
        client.on("notification", (msg) => {
          if (msg.channel !== "smart_cricket" || !msg.payload) return;
          try {
            const parsed = JSON.parse(msg.payload) as { channel: string; type: string; payload: unknown };
            const key = `${parsed.channel}:${parsed.type}:${(parsed.payload as { sequence?: number })?.sequence ?? ""}`;
            // Skip notifications for events this instance already published locally.
            for (const s of seen) if (s.startsWith(key)) return;
            deliver({ ...parsed, at: new Date().toISOString() });
          } catch (err) {
            logger.warn({ err }, "bad realtime notification payload");
          }
        });
        client.on("error", (err) => {
          logger.warn({ err }, "realtime LISTEN connection error");
          listening = false;
        });
        await client.query("listen smart_cricket");
        listening = true;
      } catch (err) {
        listening = false;
        logger.warn({ err }, "PostgreSQL LISTEN unavailable — realtime limited to this instance");
        client?.release();
        client = null;
      }
    },
    async stop() {
      if (client) {
        await client.query("unlisten *").catch(() => {});
        client.release();
        client = null;
      }
      listening = false;
      emitter.removeAllListeners();
    },
  };
}
