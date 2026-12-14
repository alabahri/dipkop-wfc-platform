import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/auth/staff";
import { getDb } from "@/lib/db";
import type { CafeSettingsRow } from "@/lib/db/types";
import { publishRealtime } from "@/lib/realtime/bus";
import { performClosingReset } from "@/lib/tables/availability";

export async function POST() {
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
    if (!settings) {
      return NextResponse.json({ error: "Settings not found" }, { status: 500 });
    }

    const summary = await performClosingReset(db, settings, new Date(), "manual");
    publishRealtime("tables.updated", { action: "closing.reset", ...summary });
    return NextResponse.json({ ok: true, ...summary });
  } catch (err) {
    console.error("POST /api/tables/reset error:", err);
    return NextResponse.json(
      { error: "Closing-time reset failed" },
      { status: 500 }
    );
  }
}
