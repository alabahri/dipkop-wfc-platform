import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getDb } from "@/lib/db";
import type { DbDriver } from "@/lib/db/types";

const globalForPurge = globalThis as unknown as {
  __dipkopPurgeTimer?: ReturnType<typeof setInterval>;
};

export function getUploadsBaseDir(): string {
  if (process.env.AI_UPLOADS_DIR) return process.env.AI_UPLOADS_DIR;
  if (process.env.VERCEL === "1") {
    return path.join(os.tmpdir(), "dipkop-uploads");
  }
  return path.join(process.cwd(), "data", "uploads");
}

export async function purgeVoucherData(
  db: DbDriver,
  voucherId: string
): Promise<{ deletedMessages: number; deletedConversations: number; deletedAttachments: number }> {
  const delMsg = await db.execute(
    "DELETE FROM ai_messages WHERE voucher_id = $1",
    [voucherId]
  );
  const delConv = await db.execute(
    "DELETE FROM ai_conversations WHERE voucher_id = $1",
    [voucherId]
  );
  const delAtt = await db.execute(
    "DELETE FROM ai_attachments WHERE voucher_id = $1",
    [voucherId]
  );

  const uploadDir = path.join(getUploadsBaseDir(), voucherId);
  if (fs.existsSync(uploadDir)) {
    fs.rmSync(uploadDir, { recursive: true, force: true });
  }

  await db.execute(
    "UPDATE vouchers SET purged_at = $1 WHERE id = $2",
    [new Date().toISOString(), voucherId]
  );

  return {
    deletedMessages: delMsg.changes,
    deletedConversations: delConv.changes,
    deletedAttachments: delAtt.changes,
  };
}

export async function purgeExpiredAndRevokedSessions(
  dbArg?: DbDriver
): Promise<{
  expiredActiveCount: number;
  expiredUnusedCount: number;
  purgedVouchersCount: number;
}> {
  const db = dbArg ?? (await getDb());
  const nowIso = new Date().toISOString();

  // 1. Transition active vouchers whose timer expired
  const expActive = await db.execute(
    `UPDATE vouchers
     SET status = 'expired'
     WHERE status = 'active' AND expires_at IS NOT NULL AND expires_at <= $1`,
    [nowIso]
  );

  // 2. Transition unused vouchers whose unused_expires_at passed
  const expUnused = await db.execute(
    `UPDATE vouchers
     SET status = 'unused_expired'
     WHERE status = 'unused' AND unused_expires_at <= $1`,
    [nowIso]
  );

  // 3. Purge conversation history & uploaded files for any expired or revoked vouchers not yet purged
  const toPurge = await db.query<{ id: string }>(
    `SELECT id FROM vouchers
     WHERE status IN ('expired', 'revoked') AND purged_at IS NULL`
  );

  for (const v of toPurge.rows) {
    await purgeVoucherData(db, v.id);
  }

  // 4. Clean expired staff sessions
  await db.execute("DELETE FROM staff_sessions WHERE expires_at <= $1", [nowIso]);

  return {
    expiredActiveCount: expActive.changes,
    expiredUnusedCount: expUnused.changes,
    purgedVouchersCount: toPurge.rowCount,
  };
}

export function ensureBackgroundPurgeSweeper(): void {
  if (globalForPurge.__dipkopPurgeTimer) return;
  globalForPurge.__dipkopPurgeTimer = setInterval(() => {
    purgeExpiredAndRevokedSessions().catch((err) => {
      console.error("Background AI purge error:", err);
    });
  }, 60_000);
  if (typeof globalForPurge.__dipkopPurgeTimer.unref === "function") {
    globalForPurge.__dipkopPurgeTimer.unref();
  }
}
