import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { getDb } from "../src/lib/db";
import type { CafeSettingsRow, ReservationRow, SeatRow } from "../src/lib/db/types";
import {
  buildTimelineBlocksForDate,
  computeSeatLiveState,
  getLocalYmd,
  hasTimeOverlap,
  maybeAutoClosingReset,
  performClosingReset,
  zonedDateTimeToUtcIso,
  zonedDayBoundsUtc,
} from "../src/lib/tables/availability";

async function main() {
  const testDbPath = path.join(process.cwd(), "data", "test-tables.sqlite");
  if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
  process.env.SQLITE_DB_PATH = testDbPath;

  const db = await getDb();
  const settings = (
    await db.query<CafeSettingsRow>("SELECT * FROM cafe_settings WHERE id = 1")
  ).rows[0];
  assert.ok(settings);

  const now = new Date();
  const seatO1 = (
    await db.query<SeatRow>("SELECT * FROM seats WHERE code = 'O1' LIMIT 1")
  ).rows[0];
  assert.ok(seatO1);

  // 1. Walk-in gap window: upcoming reservation in 4 hours -> O1 is available till HH:MM
  const in4h = new Date(now.getTime() + 4 * 3600_000).toISOString();
  const in10h = new Date(now.getTime() + 10 * 3600_000).toISOString();
  const futureBooking: ReservationRow = {
    id: "res-test-walkin",
    seat_id: seatO1.id,
    customer_name: "Walk-in Test",
    customer_phone: null,
    notes: null,
    start_at: in4h,
    end_at: in10h,
    actual_end_at: null,
    status: "reserved",
    created_at: now.toISOString(),
    updated_at: now.toISOString(),
  };

  // Use a stable morning reference so +4h is guaranteed same calendar day in Jakarta
  const morningNow = new Date(`${getLocalYmd(now, settings.timezone)}T04:00:00.000Z`); // 11:00 WIB
  const morningPlus4 = new Date(morningNow.getTime() + 4 * 3600_000).toISOString();
  const morningPlus10 = new Date(morningNow.getTime() + 10 * 3600_000).toISOString();

  const walkinState = computeSeatLiveState(
    seatO1,
    [
      {
        ...futureBooking,
        start_at: morningPlus4,
        end_at: morningPlus10,
      },
    ],
    morningNow,
    settings
  );
  assert.equal(walkinState.status, "available");
  assert.ok(
    walkinState.timingLabel?.startsWith("Available till 15:00"),
    `Expected Available till 15:00, got ${walkinState.timingLabel}`
  );
  assert.ok(walkinState.whatsappUrl?.includes("https://wa.me/"));

  // 2. Active reservation (6 hours) -> Reserved / Occupied + overlap detection
  const activeRes: ReservationRow = {
    ...futureBooking,
    id: "res-test-active",
    start_at: new Date(morningNow.getTime() - 1 * 3600_000).toISOString(),
    end_at: new Date(morningNow.getTime() + 5 * 3600_000).toISOString(),
    status: "checked_in",
  };
  const occupiedState = computeSeatLiveState(
    seatO1,
    [activeRes],
    morningNow,
    settings
  );
  assert.equal(occupiedState.status, "occupied");
  assert.ok(occupiedState.timingLabel?.includes("Available from"));

  const overlap = hasTimeOverlap(
    [activeRes],
    morningNow.toISOString(),
    new Date(morningNow.getTime() + 2 * 3600_000).toISOString()
  );
  assert.ok(overlap, "Expected overlap detection to catch conflicting booking");

  // 3. Status Overwrite (Early checkout after 5h) -> immediately Available & timeline shows ended
  const endedEarly: ReservationRow = {
    ...activeRes,
    status: "ended",
    actual_end_at: morningNow.toISOString(),
  };
  const freedState = computeSeatLiveState(
    seatO1,
    [endedEarly],
    morningNow,
    settings
  );
  assert.equal(freedState.status, "available");

  const blocks = buildTimelineBlocksForDate(
    [seatO1],
    [endedEarly],
    getLocalYmd(morningNow, settings.timezone),
    settings.timezone,
    morningNow
  );
  assert.equal(blocks[0]?.blockStatus, "ended");

  // 4. Closing-Time Reset clears manual overrides & started bookings while preserving ALL future bookings!
  await db.execute(
    "UPDATE seats SET manual_override = 'occupied' WHERE code = 'T2'"
  );
  const beforeResetFuture = await db.query<{ cnt: number }>(
    "SELECT COUNT(*) AS cnt FROM reservations WHERE status IN ('reserved', 'checked_in') AND start_at > $1",
    [now.toISOString()]
  );
  assert.ok(Number(beforeResetFuture.rows[0].cnt) >= 2);

  const resetResult = await performClosingReset(db, settings, now, "manual");
  assert.ok(resetResult.clearedOverridesCount >= 1);
  assert.equal(
    resetResult.preservedFutureReservationsCount,
    Number(beforeResetFuture.rows[0].cnt)
  );

  // 4b. Verify timezone conversion helper (18:00 Asia/Jakarta == 11:00 UTC)
  assert.equal(
    zonedDateTimeToUtcIso("2026-12-13", 18, 0, "Asia/Jakarta"),
    "2026-12-13T11:00:00.000Z"
  );

  // 4c. CRITICAL: Next-day midnight rollover (maybeAutoClosingReset at tomorrow 00:05 WIB)
  // Must clear yesterday's manual override while 100% preserving tomorrow's 11:00 & 13:00 advance bookings!
  const todayYmd = getLocalYmd(now, settings.timezone);
  const { endUtc: tomorrowStartUtc } = zonedDayBoundsUtc(todayYmd, settings.timezone);
  const tomorrow0005 = new Date(tomorrowStartUtc.getTime() + 5 * 60_000);
  await db.execute("UPDATE seats SET manual_override = 'occupied' WHERE code = 'T2'");
  const freshSettings = (
    await db.query<CafeSettingsRow>("SELECT * FROM cafe_settings WHERE id = 1")
  ).rows[0];
  const autoTriggered = await maybeAutoClosingReset(db, freshSettings, tomorrow0005);
  assert.equal(autoTriggered, true, "Auto-reset should trigger on new calendar day");

  const tmrwPreserved = await db.query<{ id: string }>(
    "SELECT id FROM reservations WHERE id LIKE 'res-demo-tmrw-%' AND status IN ('reserved', 'checked_in')"
  );
  assert.equal(
    tmrwPreserved.rowCount,
    2,
    "Midnight rollover must NEVER cancel the new day's advance bookings"
  );

  // 4d. Mid-day manual reset at 10:00 WIB on tomorrow preserves 11:00 & 13:00 bookings on that same day!
  const tomorrow1000 = new Date(tomorrowStartUtc.getTime() + 10 * 3600_000);
  const middayReset = await performClosingReset(db, freshSettings, tomorrow1000, "manual");
  assert.ok(
    middayReset.preservedFutureReservationsCount >= 2,
    "Mid-day manual reset must preserve upcoming bookings later the same day"
  );

  const t2After = (
    await db.query<SeatRow>("SELECT * FROM seats WHERE code = 'T2'")
  ).rows[0];
  assert.equal(t2After.manual_override, null);

  // 5. Soft-deactivate seat preserves reservations
  await db.execute("UPDATE seats SET is_active = $1 WHERE code = 'T2'", [false]);
  const t2ResStillExists = await db.query<{ id: string }>(
    "SELECT id FROM reservations WHERE seat_id = $1",
    [t2After.id]
  );
  assert.ok(t2ResStillExists.rowCount >= 1, "Soft-deactivating seat must preserve reservations");

  console.log("✅ test-tables-logic.ts passed: availability, walk-in windows, early checkout, overlap, closing reset, and seat preservation verified.");
}

main().catch((err) => {
  console.error("❌ test-tables-logic.ts failed:", err);
  process.exit(1);
});
