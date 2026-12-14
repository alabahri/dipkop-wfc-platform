import { NextResponse } from "next/server";
import { z } from "zod";
import { requireStaff } from "@/lib/auth/staff";
import { getDb } from "@/lib/db";
import type { ReservationRow } from "@/lib/db/types";
import { publishRealtime } from "@/lib/realtime/bus";
import { hasTimeOverlap } from "@/lib/tables/availability";

const patchReservationSchema = z.object({
  action: z
    .enum(["check_in", "end_early", "cancel", "extend", "update"])
    .optional(),
  extraMinutes: z.number().int().min(15).max(720).optional(),
  customerName: z.string().min(1).max(80).optional(),
  customerPhone: z.string().max(32).nullable().optional(),
  notes: z.string().max(200).nullable().optional(),
  startAt: z.string().optional(),
  endAt: z.string().optional(),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireStaff();
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await params;
    const body = await request.json();
    const parsed = patchReservationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid update payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const db = await getDb();
    const existingRes = await db.query<ReservationRow>(
      "SELECT * FROM reservations WHERE id = $1 LIMIT 1",
      [id]
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      return NextResponse.json({ error: "Reservation not found" }, { status: 404 });
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const data = parsed.data;

    let nextStatus = existing.status;
    let nextStart = data.startAt ?? existing.start_at;
    let nextEnd = data.endAt ?? existing.end_at;
    let nextActualEnd = existing.actual_end_at;

    if (data.action === "check_in") {
      nextStatus = "checked_in";
      if (new Date(existing.start_at).getTime() > now.getTime()) {
        nextStart = nowIso;
      }
      await db.execute(
        "UPDATE seats SET manual_override = NULL, override_note = NULL, override_until = NULL, updated_at = $1 WHERE id = $2",
        [nowIso, existing.seat_id]
      );
    } else if (data.action === "end_early") {
      nextStatus = "ended";
      nextActualEnd = nowIso;
      await db.execute(
        "UPDATE seats SET manual_override = NULL, override_note = NULL, override_until = NULL, updated_at = $1 WHERE id = $2",
        [nowIso, existing.seat_id]
      );
    } else if (data.action === "cancel") {
      nextStatus = "cancelled";
    } else if (data.action === "extend") {
      const mins = data.extraMinutes ?? 60;
      const baseEnd = new Date(existing.actual_end_at ?? existing.end_at);
      nextEnd = new Date(baseEnd.getTime() + mins * 60_000).toISOString();
      nextActualEnd = null;
    }

    if (
      nextStatus !== "ended" &&
      nextStatus !== "cancelled" &&
      (data.startAt || data.endAt || data.action === "extend" || data.action === "check_in")
    ) {
      const siblings = await db.query<ReservationRow>(
        `SELECT * FROM reservations WHERE seat_id = $1 AND status IN ('reserved', 'checked_in')`,
        [existing.seat_id]
      );
      const conflict = hasTimeOverlap(
        siblings.rows,
        nextStart,
        nextActualEnd ?? nextEnd,
        existing.id
      );
      if (conflict) {
        return NextResponse.json(
          {
            error: `Updated time overlaps with ${conflict.customer_name}'s booking.`,
          },
          { status: 409 }
        );
      }
    }

    await db.execute(
      `UPDATE reservations SET
        customer_name = $1,
        customer_phone = $2,
        notes = $3,
        start_at = $4,
        end_at = $5,
        actual_end_at = $6,
        status = $7,
        updated_at = $8
       WHERE id = $9`,
      [
        data.customerName?.trim() ?? existing.customer_name,
        data.customerPhone !== undefined
          ? data.customerPhone
          : existing.customer_phone,
        data.notes !== undefined ? data.notes : existing.notes,
        nextStart,
        nextEnd,
        nextActualEnd,
        nextStatus,
        nowIso,
        id,
      ]
    );

    const updated = await db.query<ReservationRow>(
      "SELECT * FROM reservations WHERE id = $1",
      [id]
    );
    publishRealtime("tables.updated", {
      action: `reservation.${data.action ?? "updated"}`,
      reservationId: id,
      seatId: existing.seat_id,
    });
    return NextResponse.json({ reservation: updated.rows[0] });
  } catch (err) {
    console.error("PATCH /api/tables/reservations/[id] error:", err);
    return NextResponse.json(
      { error: "Failed to update reservation" },
      { status: 500 }
    );
  }
}
