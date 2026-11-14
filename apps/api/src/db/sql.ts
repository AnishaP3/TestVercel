import type { Db } from "./pool";

/* Small, explicit SQL helpers. No ORM: every query is visible and parameterised. */

export function toCamel(key: string): string {
  return key.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());
}

export function toSnake(key: string): string {
  return key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
}

export function camelRow<T = Record<string, unknown>>(row: Record<string, unknown>): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) out[toCamel(k)] = v instanceof Date ? v.toISOString() : v;
  return out as T;
}

export async function many<T = Record<string, unknown>>(db: Db, text: string, params: unknown[] = []): Promise<T[]> {
  const { rows } = await db.query(text, params);
  return rows.map((r) => camelRow<T>(r));
}

export async function one<T = Record<string, unknown>>(db: Db, text: string, params: unknown[] = []): Promise<T | null> {
  const { rows } = await db.query(text, params);
  return rows[0] ? camelRow<T>(rows[0]) : null;
}

export async function scalar<T = unknown>(db: Db, text: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query(text, params);
  const row = rows[0] as Record<string, unknown> | undefined;
  return (row ? Object.values(row)[0] : undefined) as T;
}

export interface InsertOptions {
  returning?: string;
  onConflict?: string;
}

/** Insert a camelCase object as snake_case columns. Undefined values are skipped; JSON values must be pre-stringified when the column is jsonb and the value is an array. */
export async function insert<T = Record<string, unknown>>(db: Db, table: string, data: Record<string, unknown>, options: InsertOptions = {}): Promise<T> {
  const entries = Object.entries(data).filter(([, v]) => v !== undefined);
  const cols = entries.map(([k]) => `"${toSnake(k)}"`);
  const params = entries.map(([, v]) => v);
  const placeholders = params.map((_, i) => `$${i + 1}`);
  const text = `insert into ${table} (${cols.join(", ")}) values (${placeholders.join(", ")}) ${options.onConflict ?? ""} returning ${options.returning ?? "*"}`;
  const { rows } = await db.query(text, params);
  return camelRow<T>(rows[0] ?? {});
}

/** Update by id; returns the updated row (or null when not found). */
export async function updateById<T = Record<string, unknown>>(db: Db, table: string, id: string, data: Record<string, unknown>, idColumn = "id"): Promise<T | null> {
  const entries = Object.entries(data).filter(([, v]) => v !== undefined);
  if (entries.length === 0) return one<T>(db, `select * from ${table} where "${idColumn}" = $1`, [id]);
  const sets = entries.map(([k], i) => `"${toSnake(k)}" = $${i + 2}`);
  const params = [id, ...entries.map(([, v]) => v)];
  const { rows } = await db.query(`update ${table} set ${sets.join(", ")} where "${idColumn}" = $1 returning *`, params);
  return rows[0] ? camelRow<T>(rows[0]) : null;
}

/** Build a WHERE clause from optional conditions. Each condition supplies SQL with `?` placeholders. */
export class Where {
  private clauses: string[] = [];
  readonly params: unknown[] = [];
  constructor(private offset = 0) {}

  add(sql: string, ...values: unknown[]): this {
    let i = 0;
    const text = sql.replace(/\?/g, () => {
      this.params.push(values[i++]);
      return `$${this.offset + this.params.length}`;
    });
    this.clauses.push(`(${text})`);
    return this;
  }

  addIf(condition: unknown, sql: string, ...values: unknown[]): this {
    if (condition !== undefined && condition !== null && condition !== "" && condition !== false) this.add(sql, ...values);
    return this;
  }

  get sql(): string {
    return this.clauses.length ? `where ${this.clauses.join(" and ")}` : "";
  }

  next(): number {
    return this.offset + this.params.length + 1;
  }
}

export function jsonParam(value: unknown): string {
  return JSON.stringify(value ?? null);
}
