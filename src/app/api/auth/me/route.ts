import { NextResponse } from "next/server";
import { getCurrentStaff } from "@/lib/auth/staff";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentStaff();
  if (!user) {
    return NextResponse.json({ authenticated: false, user: null }, { status: 401 });
  }
  return NextResponse.json({ authenticated: true, user });
}
