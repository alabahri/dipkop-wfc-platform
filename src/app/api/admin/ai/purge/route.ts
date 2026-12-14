import { NextResponse } from "next/server";
import { purgeExpiredAndRevokedSessions } from "@/lib/ai/purge";
import { requireAdmin } from "@/lib/auth/staff";

export async function POST() {
  try {
    await requireAdmin();
  } catch (err) {
    const isForbidden = err instanceof Error && err.message === "FORBIDDEN_ADMIN";
    return NextResponse.json(
      { error: isForbidden ? "Admin access required" : "Unauthorized" },
      { status: isForbidden ? 403 : 401 }
    );
  }

  const summary = await purgeExpiredAndRevokedSessions();
  return NextResponse.json({ ok: true, ...summary });
}
