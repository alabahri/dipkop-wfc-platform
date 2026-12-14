import crypto from "node:crypto";
import { cookies } from "next/headers";
import { getDb } from "@/lib/db";
import type { CafeSettingsRow, DbDriver, VoucherRow } from "@/lib/db/types";
import {
  ensureBackgroundPurgeSweeper,
  purgeExpiredAndRevokedSessions,
  purgeVoucherData,
} from "./purge";

export const AI_COOKIE_NAME = "dipkop_ai_session";
const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // unambiguous 32 chars

export function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export function generateVoucherCode(prefix = "DIP"): string {
  const bytes = crypto.randomBytes(6);
  const chars: string[] = [];
  for (let i = 0; i < 6; i++) {
    chars.push(CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length]);
  }
  return `${prefix}-${chars.slice(0, 4).join("")}-${chars.slice(4, 6).join("")}`;
}

export async function checkAndIncrementRateLimit(
  db: DbDriver,
  key: string,
  windowMs: number,
  maxAttempts: number
): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number }> {
  const now = Date.now();
  const rowRes = await db.query<{ window_start: number; count: number }>(
    "SELECT window_start, count FROM rate_limits WHERE key = $1 LIMIT 1",
    [key]
  );
  const row = rowRes.rows[0];

  if (!row || now - Number(row.window_start) >= windowMs) {
    await db.execute(
      `INSERT INTO rate_limits (key, window_start, count)
       VALUES ($1, $2, 1)
       ON CONFLICT (key) DO UPDATE SET window_start = $2, count = 1`,
      [key, now]
    );
    return {
      allowed: true,
      remaining: Math.max(0, maxAttempts - 1),
      retryAfterSeconds: Math.ceil(windowMs / 1000),
    };
  }

  const currentCount = Number(row.count);
  if (currentCount >= maxAttempts) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((Number(row.window_start) + windowMs - now) / 1000)
    );
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  await db.execute("UPDATE rate_limits SET count = count + 1 WHERE key = $1", [
    key,
  ]);
  return {
    allowed: true,
    remaining: Math.max(0, maxAttempts - currentCount - 1),
    retryAfterSeconds: Math.ceil((Number(row.window_start) + windowMs - now) / 1000),
  };
}

export async function resetRateLimit(db: DbDriver, key: string): Promise<void> {
  await db.execute("DELETE FROM rate_limits WHERE key = $1", [key]);
}

export interface ActivationSuccess {
  ok: true;
  voucher: VoucherRow;
  sessionToken: string;
}

export interface ActivationFailure {
  ok: false;
  status: number;
  errorCode: string;
  message: string;
}

export async function activateVoucherCode(
  rawCode: string,
  clientIp: string
): Promise<ActivationSuccess | ActivationFailure> {
  const db = await getDb();
  ensureBackgroundPurgeSweeper();
  await purgeExpiredAndRevokedSessions(db);

  const normalized = rawCode.trim().toUpperCase();
  const ipKey = `voucher_fail:${clientIp}`;

  // Pre-check brute force limit (read-only check first)
  const preCheck = await db.query<{ window_start: number; count: number }>(
    "SELECT window_start, count FROM rate_limits WHERE key = $1 LIMIT 1",
    [ipKey]
  );
  const existingLimit = preCheck.rows[0];
  if (
    existingLimit &&
    Date.now() - Number(existingLimit.window_start) < 15 * 60_000 &&
    Number(existingLimit.count) >= 8
  ) {
    return {
      ok: false,
      status: 429,
      errorCode: "TOO_MANY_ATTEMPTS",
      message: "Too many invalid access code attempts. Please wait 15 minutes.",
    };
  }

  if (!normalized || normalized.length < 4) {
    await checkAndIncrementRateLimit(db, ipKey, 15 * 60_000, 8);
    return {
      ok: false,
      status: 400,
      errorCode: "INVALID_FORMAT",
      message: "Please enter a valid access code.",
    };
  }

  const res = await db.query<VoucherRow>(
    "SELECT * FROM vouchers WHERE UPPER(code) = $1 LIMIT 1",
    [normalized]
  );
  const voucher = res.rows[0];

  if (!voucher) {
    const rl = await checkAndIncrementRateLimit(db, ipKey, 15 * 60_000, 8);
    if (!rl.allowed) {
      return {
        ok: false,
        status: 429,
        errorCode: "TOO_MANY_ATTEMPTS",
        message: `Too many invalid attempts. Try again in ${rl.retryAfterSeconds}s.`,
      };
    }
    return {
      ok: false,
      status: 404,
      errorCode: "INVALID_CODE",
      message: "Access code not found. Please check with a barista.",
    };
  }

  const now = new Date();
  const nowIso = now.toISOString();

  if (voucher.status === "unused" && new Date(voucher.unused_expires_at) <= now) {
    await db.execute(
      "UPDATE vouchers SET status = 'unused_expired' WHERE id = $1",
      [voucher.id]
    );
    return {
      ok: false,
      status: 410,
      errorCode: "UNUSED_CODE_EXPIRED",
      message: "This unused voucher has passed its validity window.",
    };
  }

  if (voucher.status === "unused_expired" || voucher.status === "expired") {
    return {
      ok: false,
      status: 410,
      errorCode: "CODE_EXPIRED",
      message: "This access code has expired and cannot be reused.",
    };
  }

  if (voucher.status === "revoked") {
    return {
      ok: false,
      status: 403,
      errorCode: "CODE_REVOKED",
      message: "This access code was revoked by staff.",
    };
  }

  if (voucher.status === "active") {
    return {
      ok: false,
      status: 409,
      errorCode: "CODE_ALREADY_IN_USE",
      message:
        "This code is already active on a session. Each voucher allows only one active session.",
    };
  }

  // Atomic activation inside transaction
  const sessionToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = sha256Hex(sessionToken);
  const expiresAt = new Date(
    now.getTime() + voucher.duration_minutes * 60_000
  ).toISOString();

  const updated = await db.transaction(async (tx) => {
    const claim = await tx.execute(
      `UPDATE vouchers
       SET status = 'active',
           activated_at = $1,
           expires_at = $2,
           session_token_hash = $3
       WHERE id = $4 AND status = 'unused'`,
      [nowIso, expiresAt, tokenHash, voucher.id]
    );
    if (claim.changes === 0) return null;
    const fresh = await tx.query<VoucherRow>(
      "SELECT * FROM vouchers WHERE id = $1",
      [voucher.id]
    );
    return fresh.rows[0] ?? null;
  });

  if (!updated) {
    return {
      ok: false,
      status: 409,
      errorCode: "CODE_ALREADY_IN_USE",
      message: "This voucher has already been activated.",
    };
  }

  await resetRateLimit(db, ipKey);
  return { ok: true, voucher: updated, sessionToken };
}

export async function getActiveVoucherFromToken(
  token: string | undefined | null
): Promise<
  | { valid: true; voucher: VoucherRow; settings: CafeSettingsRow; remainingSeconds: number }
  | { valid: false; reason: "MISSING_TOKEN" | "INVALID_SESSION" | "SESSION_EXPIRED" | "SESSION_REVOKED" }
> {
  if (!token) {
    return { valid: false, reason: "MISSING_TOKEN" };
  }

  const db = await getDb();
  ensureBackgroundPurgeSweeper();

  const tokenHash = sha256Hex(token);
  const res = await db.query<VoucherRow>(
    "SELECT * FROM vouchers WHERE session_token_hash = $1 LIMIT 1",
    [tokenHash]
  );
  const voucher = res.rows[0];
  if (!voucher) {
    return { valid: false, reason: "INVALID_SESSION" };
  }

  if (voucher.status === "revoked") {
    await purgeVoucherData(db, voucher.id);
    return { valid: false, reason: "SESSION_REVOKED" };
  }

  const nowMs = Date.now();
  const expiresMs = voucher.expires_at ? new Date(voucher.expires_at).getTime() : 0;

  if (voucher.status !== "active" || expiresMs <= nowMs) {
    await db.execute("UPDATE vouchers SET status = 'expired' WHERE id = $1", [
      voucher.id,
    ]);
    await purgeVoucherData(db, voucher.id);
    return { valid: false, reason: "SESSION_EXPIRED" };
  }

  const settingsRes = await db.query<CafeSettingsRow>(
    "SELECT * FROM cafe_settings WHERE id = 1"
  );
  const settings = settingsRes.rows[0];

  return {
    valid: true,
    voucher,
    settings,
    remainingSeconds: Math.max(0, Math.floor((expiresMs - nowMs) / 1000)),
  };
}

export async function getActiveVoucherFromCookies() {
  const cookieStore = await cookies();
  const token = cookieStore.get(AI_COOKIE_NAME)?.value;
  return getActiveVoucherFromToken(token);
}
