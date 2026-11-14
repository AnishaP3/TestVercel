import type pg from "pg";
import type { ResourceTableProvider } from "@smart-cricket/cricket-engine";
import type { Env } from "./config/env";
import type { AiClient } from "./services/ai";
import type { StorageClient } from "./services/storage";
import type { RealtimeHub } from "./services/realtime";

/** Dependencies shared by every router. Built once in server.ts (or per test in tests/). */
export interface AppContext {
  env: Env;
  pool: pg.Pool;
  /** Configured DLS resource table, or null → interruption workflow + manual official target entry only. */
  dls: ResourceTableProvider | null;
  ai: AiClient;
  storage: StorageClient;
  realtime: RealtimeHub;
}
