import type { PaginationMeta } from "@smart-cricket/types";
import type { Db } from "../db/pool";
import { many, scalar } from "../db/sql";
import { reply, type Reply } from "./route";

export interface PageArgs {
  page: number;
  pageSize: number;
}

export function pageMeta(args: PageArgs, total: number): PaginationMeta {
  return { page: args.page, pageSize: args.pageSize, total, totalPages: Math.max(1, Math.ceil(total / args.pageSize)) };
}

/**
 * Run a paginated query. `selectSql` must not contain LIMIT/OFFSET; `countSql` returns a single count.
 */
export async function paginate<T>(db: Db, args: PageArgs, selectSql: string, countSql: string, params: unknown[] = [], extraMeta: Record<string, unknown> = {}): Promise<Reply> {
  const offset = (args.page - 1) * args.pageSize;
  const n = params.length;
  const [rows, total] = await Promise.all([
    many<T>(db, `${selectSql} limit $${n + 1} offset $${n + 2}`, [...params, args.pageSize, offset]),
    scalar<number>(db, countSql, params),
  ]);
  return reply(rows, { meta: { pagination: pageMeta(args, Number(total)), ...extraMeta } });
}
