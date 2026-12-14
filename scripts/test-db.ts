import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { getDb } from "../src/lib/db";
import { loginStaff } from "../src/lib/auth/staff";

async function main() {
  // Use isolated test DB path
  const testDbPath = path.join(process.cwd(), "data", "test-db.sqlite");
  if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
  process.env.SQLITE_DB_PATH = testDbPath;

  const db = await getDb();
  assert.equal(db.dialect, "sqlite");

  // 1. Settings check
  const settings = await db.query<{ cafe_name: string; timezone: string }>(
    "SELECT cafe_name, timezone FROM cafe_settings WHERE id = 1"
  );
  assert.equal(settings.rowCount, 1);
  assert.equal(settings.rows[0].cafe_name, "DIPKOP.");
  assert.equal(settings.rows[0].timezone, "Asia/Jakarta");

  // 2. Seats seeded check (14 seats)
  const seats = await db.query<{ code: string }>(
    "SELECT code FROM seats WHERE is_active = $1",
    [true]
  );
  assert.equal(seats.rowCount, 14, "Expected 14 active seeded DIPKOP seats");

  // 3. AI models seeded check (7 models)
  const models = await db.query<{ id: string }>(
    "SELECT id FROM ai_models WHERE is_enabled = $1",
    [true]
  );
  assert.equal(models.rowCount, 7, "Expected 7 enabled AI models");

  // 4. Demo vouchers seeded check
  const demoVoucher = await db.query<{ code: string; status: string }>(
    "SELECT code, status FROM vouchers WHERE code = $1",
    ["DIP-DEMO-2026"]
  );
  assert.equal(demoVoucher.rowCount, 1);
  assert.equal(demoVoucher.rows[0].status, "unused");

  // 5. Staff auth check
  const okAdmin = await loginStaff("admin", "dipkop2026");
  assert.ok(okAdmin, "Admin login should succeed");
  assert.equal(okAdmin.user.role, "admin");

  const badLogin = await loginStaff("admin", "wrong-pass");
  assert.equal(badLogin, null, "Wrong password must fail");

  console.log("✅ test-db.ts passed: schema, seeding, and staff auth verified.");
}

main().catch((err) => {
  console.error("❌ test-db.ts failed:", err);
  process.exit(1);
});
