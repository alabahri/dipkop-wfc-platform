import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireStaff } from "@/lib/auth/staff";
import { getDb } from "@/lib/db";
import type { CafeSettingsRow, ReservationRow, SeatRow } from "@/lib/db/types";
import { publishRealtime } from "@/lib/realtime/bus";
import { hasTimeOverlap } from "@/lib/tables/availability";

const createReservationSchema = z.object({
  seatId: z.string().min(1),
  customerName: z.string().min(1).max(80),
  customerPhone: z.string().max(32).optional().nullable(),
  notes: z.string().max(200).optional().nullable(),
  startAt: z.string().optional(),
  durationMinutes: z.number().int().min(15).max(1440).optional(),
  endAt: z.string().optional(),
  status: z.enum(["reserved", "checked_in"]).default("reserved"),
});

export async function POST(request: Request) {
  try {
    await requireStaff();
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = createReservationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid reservation payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const db = await getDb();
    const seatRes = await db.query<SeatRow>(
      "SELECT * FROM seats WHERE id = $1 AND is_active = $2 LIMIT 1",
      [parsed.data.seatId, true]
    );
    if (seatRes.rowCount === 0) {
      return NextResponse.json({ error: "Seat not found" }, { status: 404 });
    }

    const settingsRes = await db.query<CafeSettingsRow>(
      "SELECT * FROM cafe_settings WHERE id = 1"
    );
    const defaultHours = settingsRes.rows[0]?.default_reservation_hours ?? 6;

    const now = new Date();
    const startDate = parsed.data.startAt ? new Date(parsed.data.startAt) : now;
    if (Number.isNaN(startDate.getTime())) {
      return NextResponse.json({ error: "Invalid start time" }, { status: 400 });
    }

    let endDate: Date;
    if (parsed.data.endAt) {
      endDate = new Date(parsed.data.endAt);
    } else {
      const mins = parsed.data.durationMinutes ?? defaultHours * 60;
      endDate = new Date(startDate.getTime() + mins * 60_000);
    }

    if (Number.isNaN(endDate.getTime()) || endDate <= startDate) {
      return NextResponse.json(
        { error: "End time must be after start time" },
        { status: 400 }
      );
    }

    const existingRes = await db.query<ReservationRow>(
      `SELECT * FROM reservations WHERE seat_id = $1 AND status IN ('reserved', 'checked_in')`,
      [parsed.data.seatId]
    );
    const conflict = hasTimeOverlap(
      existingRes.rows,
      startDate.toISOString(),
      endDate.toISOString()
    );
    if (conflict) {
      return NextResponse.json(
        {
          error: `Time overlaps with existing booking for ${conflict.customer_name}.`,
        },
        { status: 409 }
      );
    }

    const id = `res-${crypto.randomUUID().slice(0, 12)}`;
    const nowIso = now.toISOString();

    await db.execute(
      `INSERT INTO reservations (
        id, seat_id, customer_name, customer_phone, notes,
        start_at, end_at, actual_end_at, status, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        id,
        parsed.data.seatId,
        parsed.data.customerName.trim(),
        parsed.data.customerPhone?.trim() || null,
        parsed.data.notes?.trim() || null,
        startDate.toISOString(),
        endDate.toISOString(),
        null,
        parsed.data.status,
        nowIso,
        nowIso,
      ]
    );

    // If starting now / checked in, clear conflicting manual override on seat
    if (startDate.getTime() <= now.getTime()) {
      await db.execute(
        "UPDATE seats SET manual_override = NULL, override_note = NULL, override_until = NULL, updated_at = $1 WHERE id = $2",
        [nowIso, parsed.data.seatId]
      );
    }

    const created = await db.query<ReservationRow>(
      "SELECT * FROM reservations WHERE id = $1",
      [id]
    );
    publishRealtime("tables.updated", {
      action: "reservation.created",
      reservationId: id,
      seatId: parsed.data.seatId,
    });
    return NextResponse.json({ reservation: created.rows[0] }, { status: 201 });
  } catch (err) {
    console.error("POST /api/tables/reservations error:", err);
    return NextResponse.json(
      { error: "Failed to create reservation" },
      { status: 500 }
    );
  }
}
