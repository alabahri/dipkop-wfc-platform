import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { DbDriver, SqlQueryResult } from "./types";

function convertPlaceholders(sql: string, params: unknown[]): { sql: string; values: (string | number | bigint | null | Uint8Array)[] } {
  const values: (string | number | bigint | null | Uint8Array)[] = [];
  const convertedSql = sql.replace(/\$(\d+)/g, (_, numStr: string) => {
    const idx = Number(numStr) - 1;
    const raw = params[idx];
    if (raw === undefined || raw === null) {
      values.push(null);
    } else if (typeof raw === "boolean") {
      values.push(raw ? 1 : 0);
    } else if (raw instanceof Date) {
      values.push(raw.toISOString());
    } else if (
      typeof raw === "string" ||
      typeof raw === "number" ||
      typeof raw === "bigint" ||
      raw instanceof Uint8Array
    ) {
      values.push(raw);
    } else {
      values.push(JSON.stringify(raw));
    }
    return "?";
  });

  return { sql: convertedSql, values };
}

export class SqliteDriver implements DbDriver {
  readonly dialect = "sqlite" as const;
  private db: DatabaseSync;

  constructor(dbPath: string) {
    const resolved = path.resolve(dbPath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    this.db = new DatabaseSync(resolved);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA busy_timeout = 5000;");
    this.db.exec("PRAGMA foreign_keys = ON;");
  }

  async query<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = []
  ): Promise<SqlQueryResult<T>> {
    const { sql: qSql, values } = convertPlaceholders(sql, params);
    const stmt = this.db.prepare(qSql);
    const rows = stmt.all(...values) as T[];
    return { rows, rowCount: rows.length };
  }

  async execute(
    sql: string,
    params: unknown[] = []
  ): Promise<{ changes: number }> {
    const { sql: qSql, values } = convertPlaceholders(sql, params);
    const stmt = this.db.prepare(qSql);
    const res = stmt.run(...values);
    return { changes: Number(res.changes ?? 0) };
  }

  async execBatch(sql: string): Promise<void> {
    this.db.exec(sql);
  }

  async transaction<T>(fn: (tx: DbDriver) => Promise<T>): Promise<T> {
    this.db.exec("BEGIN IMMEDIATE;");
    try {
      const result = await fn(this);
      this.db.exec("COMMIT;");
      return result;
    } catch (error) {
      try {
        this.db.exec("ROLLBACK;");
      } catch {
        // ignore rollback error if transaction already aborted
      }
      throw error;
    }
  }

  close(): void {
    this.db.close();
  }
}
