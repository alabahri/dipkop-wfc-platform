import { NextResponse } from "next/server";
import { z } from "zod";
import { activateVoucherCode, AI_COOKIE_NAME } from "@/lib/ai/voucher";
import { publishRealtime } from "@/lib/realtime/bus";

const activateSchema = z.object({
  code: z.string().min(1).max(40),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = activateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Access code is required." },
        { status: 400 }
      );
    }

    let ip = "direct-client";
    if (process.env.TRUST_PROXY === "true") {
      const fwd = request.headers.get("x-forwarded-for");
      const realIp = request.headers.get("x-real-ip");
      ip = (fwd ? fwd.split(",")[0].trim() : realIp?.trim()) || "direct-client";
    }

    const result = await activateVoucherCode(parsed.data.code, ip);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.message, errorCode: result.errorCode },
        { status: result.status }
      );
    }

    publishRealtime("vouchers.updated", {
      action: "voucher.activated",
      voucherId: result.voucher.id,
    });

    const expiresAt = new Date(result.voucher.expires_at!);
    const remainingSeconds = Math.max(
      0,
      Math.floor((expiresAt.getTime() - Date.now()) / 1000)
    );

    const res = NextResponse.json({
      ok: true,
      voucher: {
        id: result.voucher.id,
        code: result.voucher.code,
        label: result.voucher.label,
        durationMinutes: result.voucher.duration_minutes,
        expiresAt: result.voucher.expires_at,
        remainingSeconds,
        spentUsd: result.voucher.spent_usd,
        maxSpendUsd: result.voucher.max_spend_usd,
      },
    });

    res.cookies.set(AI_COOKIE_NAME, result.sessionToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: expiresAt,
    });
    return res;
  } catch (err) {
    console.error("POST /api/ai/auth/activate error:", err);
    return NextResponse.json(
      { error: "Failed to activate voucher." },
      { status: 500 }
    );
  }
}
