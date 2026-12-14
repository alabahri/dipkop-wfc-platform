import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/staff";
import { getDb } from "@/lib/db";
import type { SeatRow } from "@/lib/db/types";
import { publishRealtime } from "@/lib/realtime/bus";

const createSeatSchema = z.object({
  code: z.string().min(1).max(16),
  zone: z.string().min(1).max(60),
  seatType: z.enum(["outdoor", "table", "workstation", "lounge"]).default("table"),
  capacity: z.number().int().min(1).max(20).default(2),
  xPct: z.number().min(0).max(95).default(50),
  yPct: z.number().min(0).max(95).default(50),
  widthPct: z.number().min(5).max(40).default(11),
  heightPct: z.number().min(5).max(40).default(11),
});

export async function GET() {
  const db = await getDb();
  const res = await db.query<SeatRow>(
    "SELECT * FROM seats WHERE is_active = $1 ORDER BY sort_order ASC, code ASC",
    [true]
  );
  return NextResponse.json({ seats: res.rows });
}

export async function POST(request: Request) {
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
    const body = await request.json();
    const parsed = createSeatSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid seat payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const db = await getDb();
    const code = parsed.data.code.trim().toUpperCase();
    const dup = await db.query<{ id: string }>(
      "SELECT id FROM seats WHERE UPPER(code) = $1 LIMIT 1",
      [code]
    );
    if (dup.rowCount > 0) {
      return NextResponse.json(
        { error: `Seat code ${code} already exists.` },
        { status: 409 }
      );
    }

    const maxOrderRes = await db.query<{ max_order: number | null }>(
      "SELECT MAX(sort_order) AS max_order FROM seats"
    );
    const nextOrder = Number(maxOrderRes.rows[0]?.max_order ?? 0) + 1;
    const id = `seat-${crypto.randomUUID().slice(0, 8)}`;
    const nowIso = new Date().toISOString();

    await db.execute(
      `INSERT INTO seats (
        id, code, zone, seat_type, capacity,
        x_pct, y_pct, width_pct, height_pct,
        manual_override, override_note, override_until,
        sort_order, is_active, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
      [
        id,
        code,
        parsed.data.zone.trim(),
        parsed.data.seatType,
        parsed.data.capacity,
        parsed.data.xPct,
        parsed.data.yPct,
        parsed.data.widthPct,
        parsed.data.heightPct,
        null,
        null,
        null,
        nextOrder,
        true,
        nowIso,
      ]
    );

    const created = await db.query<SeatRow>("SELECT * FROM seats WHERE id = $1", [
      id,
    ]);
    publishRealtime("tables.updated", { action: "seat.created", seatId: id });
    return NextResponse.json({ seat: created.rows[0] }, { status: 201 });
  } catch (err) {
    console.error("POST /api/tables/seats error:", err);
    return NextResponse.json({ error: "Failed to create seat" }, { status: 500 });
  }
}
