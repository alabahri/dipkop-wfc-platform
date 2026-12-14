import { Pool, type PoolClient } from "pg";
import type { DbDriver, SqlQueryResult } from "./types";

class PgClientDriver implements DbDriver {
  readonly dialect = "postgres" as const;
  constructor(private client: PoolClient) {}

  async query<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = []
  ): Promise<SqlQueryResult<T>> {
    const res = await this.client.query(sql, params);
    return { rows: res.rows as T[], rowCount: res.rowCount ?? res.rows.length };
  }

  async execute(sql: string, params: unknown[] = []): Promise<{ changes: number }> {
    const res = await this.client.query(sql, params);
    return { changes: res.rowCount ?? 0 };
  }

  async execBatch(sql: string): Promise<void> {
    await this.client.query(sql);
  }

  async transaction<T>(fn: (tx: DbDriver) => Promise<T>): Promise<T> {
    return fn(this);
  }
}

export class PgDriver implements DbDriver {
  readonly dialect = "postgres" as const;
  private pool: Pool;

  constructor(connectionString: string) {
    this.pool = new Pool({
      connectionString,
      max: process.env.VERCEL === "1" ? 3 : 10,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 8000,
      ssl:
        connectionString.includes("supabase") ||
        connectionString.includes("sslmode=require") ||
        connectionString.includes("neon")
          ? { rejectUnauthorized: false }
          : undefined,
    });
  }

  async query<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = []
  ): Promise<SqlQueryResult<T>> {
    const cleanParams = params.map((p) => (p === undefined ? null : p));
    const res = await this.pool.query(sql, cleanParams);
    return { rows: res.rows as T[], rowCount: res.rowCount ?? res.rows.length };
  }

  async execute(sql: string, params: unknown[] = []): Promise<{ changes: number }> {
    const cleanParams = params.map((p) => (p === undefined ? null : p));
    const res = await this.pool.query(sql, cleanParams);
    return { changes: res.rowCount ?? 0 };
  }

  async execBatch(sql: string): Promise<void> {
    await this.pool.query(sql);
  }

  async transaction<T>(fn: (tx: DbDriver) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await fn(new PgClientDriver(client));
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
}
