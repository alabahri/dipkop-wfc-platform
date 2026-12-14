import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentStaff, requireAdmin } from "@/lib/auth/staff";
import { getDb } from "@/lib/db";
import type { CafeSettingsRow } from "@/lib/db/types";
import { asBool } from "@/lib/db/types";
import { publishRealtime } from "@/lib/realtime/bus";

export const dynamic = "force-dynamic";

const patchSettingsSchema = z.object({
  cafe_name: z.string().min(1).max(60).optional(),
  cafe_subtitle: z.string().min(1).max(80).optional(),
  whatsapp_number: z.string().min(5).max(30).optional(),
  whatsapp_template: z.string().min(5).max(300).optional(),
  timezone: z.string().min(2).max(60).optional(),
  open_hour: z.number().int().min(0).max(23).optional(),
  close_hour: z.number().int().min(1).max(24).optional(),
  default_reservation_hours: z.number().int().min(1).max(24).optional(),
  auto_reset_hour: z.number().int().min(0).max(24).optional(),
  ai_daily_cap_usd: z.number().min(0.1).max(5000).optional(),
  ai_monthly_cap_usd: z.number().min(1).max(50000).optional(),
  ai_default_duration_min: z.number().int().min(5).max(1440).optional(),
  ai_default_unused_expiry_hours: z.number().int().min(1).max(720).optional(),
  ai_default_code_spend_cap_usd: z.number().min(0.01).max(100).optional(),
  ai_rate_limit_per_min: z.number().int().min(1).max(120).optional(),
  ai_max_input_tokens: z.number().int().min(100).max(100000).optional(),
  ai_max_output_tokens: z.number().int().min(50).max(16000).optional(),
  ai_max_file_size_mb: z.number().int().min(1).max(25).optional(),
  ai_max_files_per_session: z.number().int().min(1).max(25).optional(),
  ai_zdr_only: z.boolean().optional(),
});

export async function GET() {
  const db = await getDb();
  const res = await db.query<CafeSettingsRow>(
    "SELECT * FROM cafe_settings WHERE id = 1"
  );
  const s = res.rows[0];
  if (!s) {
    return NextResponse.json({ error: "Settings not found" }, { status: 404 });
  }
  const staff = await getCurrentStaff();
  if (!staff) {
    return NextResponse.json({
      settings: {
        cafe_name: s.cafe_name,
        cafe_subtitle: s.cafe_subtitle,
        whatsapp_number: s.whatsapp_number,
        timezone: s.timezone,
        open_hour: s.open_hour,
        close_hour: s.close_hour,
        ai_max_file_size_mb: s.ai_max_file_size_mb,
        ai_max_files_per_session: s.ai_max_files_per_session,
        ai_zdr_only: asBool(s.ai_zdr_only),
      },
    });
  }
  return NextResponse.json({
    settings: {
      ...s,
      ai_zdr_only: asBool(s.ai_zdr_only),
    },
  });
}

export async function PATCH(request: Request) {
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
    const parsed = patchSettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid settings payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const db = await getDb();
    const res = await db.query<CafeSettingsRow>(
      "SELECT * FROM cafe_settings WHERE id = 1"
    );
    const cur = res.rows[0];
    if (!cur) {
      return NextResponse.json({ error: "Settings not found" }, { status: 404 });
    }

    const d = parsed.data;
    const nowIso = new Date().toISOString();

    await db.execute(
      `UPDATE cafe_settings SET
        cafe_name = $1,
        cafe_subtitle = $2,
        whatsapp_number = $3,
        whatsapp_template = $4,
        timezone = $5,
        open_hour = $6,
        close_hour = $7,
        default_reservation_hours = $8,
        auto_reset_hour = $9,
        ai_daily_cap_usd = $10,
        ai_monthly_cap_usd = $11,
        ai_default_duration_min = $12,
        ai_default_unused_expiry_hours = $13,
        ai_default_code_spend_cap_usd = $14,
        ai_rate_limit_per_min = $15,
        ai_max_input_tokens = $16,
        ai_max_output_tokens = $17,
        ai_max_file_size_mb = $18,
        ai_max_files_per_session = $19,
        ai_zdr_only = $20,
        updated_at = $21
       WHERE id = 1`,
      [
        d.cafe_name ?? cur.cafe_name,
        d.cafe_subtitle ?? cur.cafe_subtitle,
        d.whatsapp_number ?? cur.whatsapp_number,
        d.whatsapp_template ?? cur.whatsapp_template,
        d.timezone ?? cur.timezone,
        d.open_hour ?? cur.open_hour,
        d.close_hour ?? cur.close_hour,
        d.default_reservation_hours ?? cur.default_reservation_hours,
        d.auto_reset_hour ?? cur.auto_reset_hour,
        d.ai_daily_cap_usd ?? cur.ai_daily_cap_usd,
        d.ai_monthly_cap_usd ?? cur.ai_monthly_cap_usd,
        d.ai_default_duration_min ?? cur.ai_default_duration_min,
        d.ai_default_unused_expiry_hours ?? cur.ai_default_unused_expiry_hours,
        d.ai_default_code_spend_cap_usd ?? cur.ai_default_code_spend_cap_usd,
        d.ai_rate_limit_per_min ?? cur.ai_rate_limit_per_min,
        d.ai_max_input_tokens ?? cur.ai_max_input_tokens,
        d.ai_max_output_tokens ?? cur.ai_max_output_tokens,
        d.ai_max_file_size_mb ?? cur.ai_max_file_size_mb,
        d.ai_max_files_per_session ?? cur.ai_max_files_per_session,
        d.ai_zdr_only !== undefined ? d.ai_zdr_only : asBool(cur.ai_zdr_only),
        nowIso,
      ]
    );

    const updated = await db.query<CafeSettingsRow>(
      "SELECT * FROM cafe_settings WHERE id = 1"
    );
    publishRealtime("settings.updated", {});
    publishRealtime("tables.updated", { action: "settings.updated" });
    return NextResponse.json({
      settings: {
        ...updated.rows[0],
        ai_zdr_only: asBool(updated.rows[0].ai_zdr_only),
      },
    });
  } catch (err) {
    console.error("PATCH /api/settings error:", err);
    return NextResponse.json(
      { error: "Failed to update settings" },
      { status: 500 }
    );
  }
}
