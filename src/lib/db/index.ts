import os from "node:os";
import path from "node:path";
import { EdgePgDriver } from "./edge-pg-driver";
import { PgDriver } from "./pg-driver";
import { ensureSchema } from "./schema";
import { seedIfNeeded } from "./seed";
import type { DbDriver } from "./types";

const globalForDb = globalThis as unknown as {
  __dipkopDb?: DbDriver;
  __dipkopDbInitPromise?: Promise<DbDriver>;
};

function getConnectionString(): string | undefined {
  const candidates = [
    process.env.DATABASE_URL,
    process.env.POSTGRES_URL,
    process.env.POSTGRES_PRISMA_URL,
    process.env.SUPABASE_DB_URL,
  ];
  for (const val of candidates) {
    const trimmed = val?.trim();
    if (trimmed) return trimmed;
  }
  return undefined;
}

async function initDatabase(): Promise<DbDriver> {
  if (globalForDb.__dipkopDb) {
    return globalForDb.__dipkopDb;
  }

  const databaseUrl = getConnectionString();
  const gatewayUrl = process.env.DIPKOP_DB_GATEWAY_URL?.trim();
  const gatewaySecret = process.env.DIPKOP_DB_GATEWAY_SECRET?.trim();

  let driver: DbDriver;
  if (databaseUrl) {
    driver = new PgDriver(databaseUrl);
  } else if (gatewayUrl && gatewaySecret) {
    driver = new EdgePgDriver(gatewayUrl, gatewaySecret);
  } else {
    const { SqliteDriver } = await import("./sqlite-driver");
    const defaultSqlitePath =
      process.env.VERCEL === "1"
        ? path.join(os.tmpdir(), "dipkop-data", "dipkop.db")
        : path.join(process.cwd(), "data", "dipkop.db");
    driver = new SqliteDriver(process.env.SQLITE_DB_PATH || defaultSqlitePath);
  }

  let alreadySeeded = false;
  if (databaseUrl || (gatewayUrl && gatewaySecret)) {
    try {
      const check = await driver.query<{ id: number }>(
        "SELECT id FROM cafe_settings WHERE id = 1 LIMIT 1"
      );
      alreadySeeded = check.rowCount > 0;
    } catch {
      alreadySeeded = false;
    }
  }

  if (!alreadySeeded) {
    await ensureSchema(driver);
    await seedIfNeeded(driver);
  }

  globalForDb.__dipkopDb = driver;
  return driver;
}

export async function getDb(): Promise<DbDriver> {
  if (globalForDb.__dipkopDb) {
    return globalForDb.__dipkopDb;
  }
  if (!globalForDb.__dipkopDbInitPromise) {
    globalForDb.__dipkopDbInitPromise = initDatabase().catch((err) => {
      globalForDb.__dipkopDbInitPromise = undefined;
      throw err;
    });
  }
  return globalForDb.__dipkopDbInitPromise;
}
