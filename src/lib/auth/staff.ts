import crypto from "node:crypto";
import { cookies } from "next/headers";
import { getDb } from "@/lib/db";
import { verifyPassword } from "@/lib/db/seed";
import type { StaffUserRow } from "@/lib/db/types";

export const STAFF_COOKIE_NAME = "dipkop_staff_session";
const SESSION_TTL_HOURS = 24 * 7;

export interface AuthenticatedStaff {
  id: string;
  username: string;
  displayName: string;
  role: "admin" | "barista";
}

function sha256(input: string): string {
  return crypto.createHash("sha256").update(input).digest("hex");
}

export async function loginStaff(
  username: string,
  password: string
): Promise<{ user: AuthenticatedStaff; token: string; expiresAt: string } | null> {
  const db = await getDb();
  const res = await db.query<StaffUserRow>(
    "SELECT * FROM staff_users WHERE username = $1 LIMIT 1",
    [username.trim().toLowerCase()]
  );
  const user = res.rows[0];
  if (!user || !verifyPassword(password, user.password_hash)) {
    return null;
  }

  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = sha256(token);
  const now = new Date();
  const expiresAt = new Date(
    now.getTime() + SESSION_TTL_HOURS * 3600_000
  ).toISOString();

  await db.execute(
    `INSERT INTO staff_sessions (token_hash, user_id, expires_at, created_at)
     VALUES ($1, $2, $3, $4)`,
    [tokenHash, user.id, expiresAt, now.toISOString()]
  );

  return {
    user: {
      id: user.id,
      username: user.username,
      displayName: user.display_name,
      role: user.role,
    },
    token,
    expiresAt,
  };
}

export async function getCurrentStaff(): Promise<AuthenticatedStaff | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(STAFF_COOKIE_NAME)?.value;
  if (!token) return null;

  const db = await getDb();
  const tokenHash = sha256(token);
  const res = await db.query<StaffUserRow & { expires_at: string }>(
    `SELECT u.id, u.username, u.display_name, u.role, u.password_hash, u.created_at, s.expires_at
     FROM staff_sessions s
     JOIN staff_users u ON u.id = s.user_id
     WHERE s.token_hash = $1
     LIMIT 1`,
    [tokenHash]
  );

  const row = res.rows[0];
  if (!row) return null;

  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await db.execute("DELETE FROM staff_sessions WHERE token_hash = $1", [
      tokenHash,
    ]);
    return null;
  }

  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role: row.role,
  };
}

export async function requireStaff(): Promise<AuthenticatedStaff> {
  const staff = await getCurrentStaff();
  if (!staff) {
    throw new Error("UNAUTHORIZED_STAFF");
  }
  return staff;
}

export function assertAdminRole(staff: AuthenticatedStaff): void {
  if (staff.role !== "admin") {
    throw new Error("FORBIDDEN_ADMIN");
  }
}

export async function requireAdmin(): Promise<AuthenticatedStaff> {
  const staff = await requireStaff();
  assertAdminRole(staff);
  return staff;
}

export async function logoutStaff(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(STAFF_COOKIE_NAME)?.value;
  if (!token) return;
  const db = await getDb();
  await db.execute("DELETE FROM staff_sessions WHERE token_hash = $1", [
    sha256(token),
  ]);
}
