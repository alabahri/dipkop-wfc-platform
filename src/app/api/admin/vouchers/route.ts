import crypto from "node:crypto";
import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { z } from "zod";
import { purgeExpiredAndRevokedSessions } from "@/lib/ai/purge";
import { generateVoucherCode } from "@/lib/ai/voucher";
import { requireStaff } from "@/lib/auth/staff";
import { getDb } from "@/lib/db";
import type { CafeSettingsRow, VoucherRow } from "@/lib/db/types";
import { publishRealtime } from "@/lib/realtime/bus";

export const dynamic = "force-dynamic";

const createVouchersSchema = z.object({
  count: z.number().int().min(1).max(50).default(1),
  durationMinutes: z.number().int().min(5).max(1440).optional(),
  unusedExpiryHours: z.number().int().min(1).max(720).optional(),
  maxSpendUsd: z.number().min(0.05).max(100).optional(),
  label: z.string().max(80).optional(),
});

export async function GET(request: Request) {
  try {
    await requireStaff();
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDb();
  await purgeExpiredAndRevokedSessions(db);

  const { searchParams } = new URL(request.url);
  const statusFilter = searchParams.get("status");

  const rows = statusFilter
    ? (
        await db.query<VoucherRow>(
          "SELECT * FROM vouchers WHERE status = $1 ORDER BY created_at DESC LIMIT 200",
          [statusFilter]
        )
      ).rows
    : (
        await db.query<VoucherRow>(
          "SELECT * FROM vouchers ORDER BY created_at DESC LIMIT 200"
        )
      ).rows;

  const baseUrl =
    process.env.OPENROUTER_SITE_URL || "http://localhost:3000";

  const vouchers = await Promise.all(
    rows.map(async (v) => {
      const qrDataUrl =
        v.status === "unused" || v.status === "active"
          ? await QRCode.toDataURL(`${baseUrl}/ai?code=${encodeURIComponent(v.code)}`, {
              width: 180,
              margin: 1,
            })
          : null;
      return {
        ...v,
        qrDataUrl,
      };
    })
  );

  return NextResponse.json({ vouchers });
}

export async function POST(request: Request) {
  let staff;
  try {
    staff = await requireStaff();
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const parsed = createVouchersSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid voucher parameters", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const db = await getDb();
    const settingsRes = await db.query<CafeSettingsRow>(
      "SELECT * FROM cafe_settings WHERE id = 1"
    );
    const settings = settingsRes.rows[0];

    const durationMinutes =
      parsed.data.durationMinutes ?? settings?.ai_default_duration_min ?? 120;
    const unusedExpiryHours =
      parsed.data.unusedExpiryHours ??
      settings?.ai_default_unused_expiry_hours ??
      48;
    const maxSpendUsd =
      parsed.data.maxSpendUsd ?? settings?.ai_default_code_spend_cap_usd ?? 0.75;

    const now = new Date();
    const nowIso = now.toISOString();
    const unusedExpiresAt = new Date(
      now.getTime() + unusedExpiryHours * 3600_000
    ).toISOString();

    const baseUrl =
      process.env.OPENROUTER_SITE_URL || "http://localhost:3000";
    const createdVouchers: Array<VoucherRow & { qrDataUrl: string }> = [];

    for (let i = 0; i < parsed.data.count; i++) {
      let code = generateVoucherCode("DIP");
      for (let attempt = 0; attempt < 5; attempt++) {
        const dup = await db.query<{ id: string }>(
          "SELECT id FROM vouchers WHERE code = $1",
          [code]
        );
        if (dup.rowCount === 0) break;
        code = generateVoucherCode("DIP");
      }

      const id = `vch-${crypto.randomUUID().slice(0, 12)}`;
      await db.execute(
        `INSERT INTO vouchers (
          id, code, label, duration_minutes, max_spend_usd, status,
          unused_expires_at, activated_at, expires_at, session_token_hash,
          spent_usd, request_count, created_by, created_at, purged_at
        ) VALUES ($1, $2, $3, $4, $5, 'unused', $6, NULL, NULL, NULL, 0, 0, $7, $8, NULL)`,
        [
          id,
          code,
          parsed.data.label?.trim() || `WFC ${durationMinutes}m Meal Voucher`,
          durationMinutes,
          maxSpendUsd,
          unusedExpiresAt,
          staff.username,
          nowIso,
        ]
      );

      const row = (
        await db.query<VoucherRow>("SELECT * FROM vouchers WHERE id = $1", [id])
      ).rows[0];
      const qrDataUrl = await QRCode.toDataURL(
        `${baseUrl}/ai?code=${encodeURIComponent(code)}`,
        { width: 220, margin: 1 }
      );
      createdVouchers.push({ ...row, qrDataUrl });
    }

    publishRealtime("vouchers.updated", {
      action: "voucher.created",
      count: createdVouchers.length,
    });
    return NextResponse.json({ vouchers: createdVouchers }, { status: 201 });
  } catch (err) {
    console.error("POST /api/admin/vouchers error:", err);
    return NextResponse.json(
      { error: "Failed to generate voucher(s)" },
      { status: 500 }
    );
  }
}
