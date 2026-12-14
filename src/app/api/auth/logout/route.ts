import { NextResponse } from "next/server";
import { logoutStaff, STAFF_COOKIE_NAME } from "@/lib/auth/staff";

export async function POST() {
  await logoutStaff();
  const res = NextResponse.json({ ok: true });
  res.cookies.set(STAFF_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}
