import { NextResponse } from "next/server";
import { z } from "zod";
import { purgeVoucherData } from "@/lib/ai/purge";
import { requireStaff } from "@/lib/auth/staff";
import { getDb } from "@/lib/db";
import type { VoucherRow } from "@/lib/db/types";
import { publishRealtime } from "@/lib/realtime/bus";

const patchVoucherSchema = z.object({
  action: z.enum(["extend", "revoke"]),
  extraMinutes: z.number().int().min(5).max(1440).optional(),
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
    const parsed = patchVoucherSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }

    const db = await getDb();
    const res = await db.query<VoucherRow>(
      "SELECT * FROM vouchers WHERE id = $1 LIMIT 1",
      [id]
    );
    const voucher = res.rows[0];
    if (!voucher) {
      return NextResponse.json({ error: "Voucher not found" }, { status: 404 });
    }

    if (parsed.data.action === "extend") {
      const mins = parsed.data.extraMinutes ?? 60;
      if (voucher.status === "unused") {
        await db.execute(
          "UPDATE vouchers SET duration_minutes = duration_minutes + $1 WHERE id = $2",
          [mins, id]
        );
      } else if (voucher.status === "active" && voucher.expires_at) {
        const base = Math.max(Date.now(), new Date(voucher.expires_at).getTime());
        const newExpiry = new Date(base + mins * 60_000).toISOString();
        await db.execute(
          "UPDATE vouchers SET expires_at = $1, duration_minutes = duration_minutes + $2 WHERE id = $3",
          [newExpiry, mins, id]
        );
      } else {
        return NextResponse.json(
          { error: "Cannot extend an expired or revoked voucher." },
          { status: 400 }
        );
      }
      const updated = (
        await db.query<VoucherRow>("SELECT * FROM vouchers WHERE id = $1", [id])
      ).rows[0];
      publishRealtime("vouchers.updated", { action: "voucher.extended", id });
      return NextResponse.json({ voucher: updated });
    }

    // Revoke + immediate privacy purge
    await db.execute("UPDATE vouchers SET status = 'revoked' WHERE id = $1", [id]);
    const purgeResult = await purgeVoucherData(db, id);
    const updated = (
      await db.query<VoucherRow>("SELECT * FROM vouchers WHERE id = $1", [id])
    ).rows[0];

    publishRealtime("vouchers.updated", { action: "voucher.revoked", id });
    publishRealtime("ai.updated", { action: "voucher.revoked", id });
    return NextResponse.json({ voucher: updated, purgeResult });
  } catch (err) {
    console.error("PATCH /api/admin/vouchers/[id] error:", err);
    return NextResponse.json({ error: "Voucher update failed" }, { status: 500 });
  }
}
