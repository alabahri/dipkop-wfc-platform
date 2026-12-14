import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import type { CafeSettingsRow, ReservationRow, SeatRow } from "@/lib/db/types";
import { asBool } from "@/lib/db/types";
import {
  computeSeatLiveState,
  maybeAutoClosingReset,
  sanitizeSeatActiveFilter,
} from "@/lib/tables/availability";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = await getDb();
    const settingsRes = await db.query<CafeSettingsRow>(
      "SELECT * FROM cafe_settings WHERE id = 1"
    );
    const settings = settingsRes.rows[0];
    if (!settings) {
      return NextResponse.json({ error: "Settings not initialized" }, { status: 500 });
    }

    const now = new Date();
    await maybeAutoClosingReset(db, settings, now);

    const seatsRes = await db.query<SeatRow>(
      "SELECT * FROM seats ORDER BY sort_order ASC, code ASC"
    );
    const activeSeats = sanitizeSeatActiveFilter(seatsRes.rows);

    const windowStart = new Date(now.getTime() - 24 * 3600_000).toISOString();
    const resRes = await db.query<ReservationRow>(
      `SELECT * FROM reservations
       WHERE status != 'cancelled' AND end_at >= $1
       ORDER BY start_at ASC`,
      [windowStart]
    );

    const bySeat = new Map<string, ReservationRow[]>();
    for (const r of resRes.rows) {
      const list = bySeat.get(r.seat_id) ?? [];
      list.push(r);
      bySeat.set(r.seat_id, list);
    }

    const liveSeats = activeSeats.map((seat) =>
      computeSeatLiveState(seat, bySeat.get(seat.id) ?? [], now, settings)
    );

    const availableCount = liveSeats.filter((s) => s.status === "available").length;

    return NextResponse.json({
      serverNow: now.toISOString(),
      cafe: {
        name: settings.cafe_name,
        subtitle: settings.cafe_subtitle,
        timezone: settings.timezone,
        whatsappNumber: settings.whatsapp_number,
        openHour: settings.open_hour,
        closeHour: settings.close_hour,
        defaultReservationHours: settings.default_reservation_hours,
        floorPlanBgUrl: settings.floor_plan_bg_url,
      },
      summary: {
        availableCount,
        occupiedCount: liveSeats.filter((s) => s.status === "occupied").length,
        reservedCount: liveSeats.filter((s) => s.status === "reserved").length,
        unavailableCount: liveSeats.filter((s) => s.status === "unavailable").length,
        totalCount: liveSeats.length,
        zdrEnabled: asBool(settings.ai_zdr_only),
      },
      seats: liveSeats,
    });
  } catch (err) {
    console.error("GET /api/tables/live error:", err);
    return NextResponse.json({ error: "Failed to load live tables" }, { status: 500 });
  }
}
