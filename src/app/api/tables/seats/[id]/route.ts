import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, requireStaff } from "@/lib/auth/staff";
import { getDb } from "@/lib/db";
import { asBool, type SeatRow } from "@/lib/db/types";
import { publishRealtime } from "@/lib/realtime/bus";

const patchSeatSchema = z.object({
  code: z.string().min(1).max(16).optional(),
  zone: z.string().min(1).max(60).optional(),
  seatType: z.enum(["outdoor", "table", "workstation", "lounge"]).optional(),
  capacity: z.number().int().min(1).max(20).optional(),
  xPct: z.number().min(0).max(95).optional(),
  yPct: z.number().min(0).max(95).optional(),
  widthPct: z.number().min(5).max(40).optional(),
  heightPct: z.number().min(5).max(40).optional(),
  manualOverride: z.enum(["occupied", "unavailable"]).nullable().optional(),
  overrideNote: z.string().max(120).nullable().optional(),
  overrideUntil: z.string().nullable().optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  let staff;
  try {
    staff = await requireStaff();
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await params;
    const body = await request.json();
    const parsed = patchSeatSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid seat update payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const isStructuralEdit =
      d.code !== undefined ||
      d.zone !== undefined ||
      d.seatType !== undefined ||
      d.capacity !== undefined ||
      d.xPct !== undefined ||
      d.yPct !== undefined ||
      d.widthPct !== undefined ||
      d.heightPct !== undefined ||
      d.isActive !== undefined ||
      d.sortOrder !== undefined;
    if (isStructuralEdit && staff.role !== "admin") {
      return NextResponse.json(
        { error: "Admin access required for floor plan changes" },
        { status: 403 }
      );
    }

    const db = await getDb();
    const existingRes = await db.query<SeatRow>(
      "SELECT * FROM seats WHERE id = $1 LIMIT 1",
      [id]
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      return NextResponse.json({ error: "Seat not found" }, { status: 404 });
    }

    const data = parsed.data;
    const nextCode = data.code ? data.code.trim().toUpperCase() : existing.code;
    if (nextCode !== existing.code) {
      const dup = await db.query<{ id: string }>(
        "SELECT id FROM seats WHERE UPPER(code) = $1 AND id != $2 LIMIT 1",
        [nextCode, id]
      );
      if (dup.rowCount > 0) {
        return NextResponse.json(
          { error: `Seat code ${nextCode} already exists.` },
          { status: 409 }
        );
      }
    }

    const nowIso = new Date().toISOString();
    await db.execute(
      `UPDATE seats SET
        code = $1,
        zone = $2,
        seat_type = $3,
        capacity = $4,
        x_pct = $5,
        y_pct = $6,
        width_pct = $7,
        height_pct = $8,
        manual_override = $9,
        override_note = $10,
        override_until = $11,
        is_active = $12,
        sort_order = $13,
        updated_at = $14
       WHERE id = $15`,
      [
        nextCode,
        data.zone?.trim() ?? existing.zone,
        data.seatType ?? existing.seat_type,
        data.capacity ?? existing.capacity,
        data.xPct ?? existing.x_pct,
        data.yPct ?? existing.y_pct,
        data.widthPct ?? existing.width_pct,
        data.heightPct ?? existing.height_pct,
        data.manualOverride !== undefined
          ? data.manualOverride
          : existing.manual_override,
        data.overrideNote !== undefined ? data.overrideNote : existing.override_note,
        data.overrideUntil !== undefined
          ? data.overrideUntil
          : existing.override_until,
        data.isActive !== undefined ? data.isActive : asBool(existing.is_active),
        data.sortOrder ?? existing.sort_order,
        nowIso,
        id,
      ]
    );

    const updated = await db.query<SeatRow>("SELECT * FROM seats WHERE id = $1", [
      id,
    ]);
    publishRealtime("tables.updated", { action: "seat.updated", seatId: id });
    return NextResponse.json({ seat: updated.rows[0] });
  } catch (err) {
    console.error("PATCH /api/tables/seats/[id] error:", err);
    return NextResponse.json({ error: "Failed to update seat" }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin();
  } catch (err) {
    const isForbidden = err instanceof Error && err.message === "FORBIDDEN_ADMIN";
    return NextResponse.json(
      { error: isForbidden ? "Admin access required" : "Unauthorized" },
      { status: isForbidden ? 403 : 401 }
    );
  }

  try {
    const { id } = await params;
    const db = await getDb();
    const nowIso = new Date().toISOString();
    // Soft-deactivate seat so historical reservations stay intact
    const res = await db.execute(
      "UPDATE seats SET is_active = $1, manual_override = NULL, updated_at = $2 WHERE id = $3",
      [false, nowIso, id]
    );
    if (res.changes === 0) {
      return NextResponse.json({ error: "Seat not found" }, { status: 404 });
    }
    publishRealtime("tables.updated", { action: "seat.deactivated", seatId: id });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/tables/seats/[id] error:", err);
    return NextResponse.json({ error: "Failed to remove seat" }, { status: 500 });
  }
}
