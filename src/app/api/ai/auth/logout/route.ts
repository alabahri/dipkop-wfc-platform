import { NextResponse } from "next/server";
import { AI_COOKIE_NAME } from "@/lib/ai/voucher";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(AI_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}
