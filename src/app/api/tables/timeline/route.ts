import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/auth/staff";
import { getDb } from "@/lib/db";
import type { CafeSettingsRow, ReservationRow, SeatRow } from "@/lib/db/types";
import {
  buildTimelineBlocksForDate,
  getLocalMinutesOfDay,
  getLocalYmd,
  sanitizeSeatActiveFilter,
  zonedDayBoundsUtc,
} from "@/lib/tables/availability";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requireStaff();
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const db = await getDb();
    const settingsRes = await db.query<CafeSettingsRow>(
      "SELECT * FROM cafe_settings WHERE id = 1"
    );
    const settings = settingsRes.rows[0];
    const tz = settings?.timezone || "Asia/Jakarta";
    const now = new Date();

    const { searchParams } = new URL(request.url);
    const requestedDate = searchParams.get("date");
    const todayYmd = getLocalYmd(now, tz);
    const dateYmd =
      requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate)
        ? requestedDate
        : todayYmd;

    const { startUtc, endUtc } = zonedDayBoundsUtc(dateYmd, tz);

    const seatsRes = await db.query<SeatRow>(
      "SELECT * FROM seats ORDER BY sort_order ASC, code ASC"
    );
    const activeSeats = sanitizeSeatActiveFilter(seatsRes.rows);

    const resRows = await db.query<ReservationRow>(
      `SELECT * FROM reservations
       WHERE status != 'cancelled'
         AND start_at < $1
         AND end_at > $2
       ORDER BY start_at ASC`,
      [endUtc.toISOString(), startUtc.toISOString()]
    );

    const blocks = buildTimelineBlocksForDate(
      activeSeats,
      resRows.rows,
      dateYmd,
      tz,
      now
    );

    return NextResponse.json({
      date: dateYmd,
      todayYmd,
      isToday: dateYmd === todayYmd,
      timezone: tz,
      openHour: settings?.open_hour ?? 10,
      closeHour: settings?.close_hour ?? 24,
      defaultReservationHours: settings?.default_reservation_hours ?? 6,
      nowMinutes: dateYmd === todayYmd ? getLocalMinutesOfDay(now, tz) : null,
      seats: activeSeats,
      blocks,
    });
  } catch (err) {
    console.error("GET /api/tables/timeline error:", err);
    return NextResponse.json({ error: "Failed to load timeline" }, { status: 500 });
  }
}
