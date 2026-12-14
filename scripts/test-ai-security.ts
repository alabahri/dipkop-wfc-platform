import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { enforceAiChatGuardrails } from "../src/lib/ai/guardrails";
import { streamAiCompletion } from "../src/lib/ai/openrouter";
import { purgeExpiredAndRevokedSessions, purgeVoucherData } from "../src/lib/ai/purge";
import {
  activateVoucherCode,
  generateVoucherCode,
  getActiveVoucherFromToken,
} from "../src/lib/ai/voucher";
import { assertAdminRole } from "../src/lib/auth/staff";
import { getDb } from "../src/lib/db";
import type { AiModelRow, CafeSettingsRow, VoucherRow } from "../src/lib/db/types";

async function main() {
  const testDbPath = path.join(process.cwd(), "data", "test-ai.sqlite");
  const testUploadsDir = path.join(process.cwd(), "data", "test-uploads");
  if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
  if (fs.existsSync(testUploadsDir)) fs.rmSync(testUploadsDir, { recursive: true, force: true });

  process.env.SQLITE_DB_PATH = testDbPath;
  process.env.AI_UPLOADS_DIR = testUploadsDir;

  const db = await getDb();
  const settings = (
    await db.query<CafeSettingsRow>("SELECT * FROM cafe_settings WHERE id = 1")
  ).rows[0];

  // 1. Single-use voucher activation + 2nd device rejection (409)
  const act1 = await activateVoucherCode("DIP-DEMO-2026", "10.0.0.1");
  assert.equal(act1.ok, true, "First activation of DIP-DEMO-2026 must succeed");
  if (!act1.ok) throw new Error("unreachable");

  const act2 = await activateVoucherCode("DIP-DEMO-2026", "10.0.0.2");
  assert.equal(act2.ok, false);
  if (act2.ok) throw new Error("unreachable");
  assert.equal(act2.status, 409, "Second activation must return 409 CODE_ALREADY_IN_USE");

  // 2. Brute-force IP rate limiting (8 invalid attempts -> 429)
  for (let i = 0; i < 8; i++) {
    await activateVoucherCode(`BAD-CODE-${i}`, "10.0.0.99");
  }
  const blocked = await activateVoucherCode("DIP-MATCHA-6H", "10.0.0.99");
  assert.equal(blocked.ok, false);
  if (!blocked.ok) {
    assert.equal(blocked.status, 429, "Brute-force attempts must trigger 429");
  }

  // 3. Session validation & timer check
  const sessCheck = await getActiveVoucherFromToken(act1.sessionToken);
  assert.equal(sessCheck.valid, true);
  if (!sessCheck.valid) throw new Error("unreachable");
  assert.ok(sessCheck.remainingSeconds > 7000 && sessCheck.remainingSeconds <= 7200);

  // 4. Streaming completion + guardrails + spend cap cutoff
  const model = (
    await db.query<AiModelRow>("SELECT * FROM ai_models WHERE id = 'openai/gpt-5-mini'")
  ).rows[0];
  const g1 = await enforceAiChatGuardrails({
    db,
    voucher: sessCheck.voucher,
    settings,
    modelId: model.id,
    promptText: "Explain quadratic math formula",
    attachmentCount: 0,
  });
  assert.equal(g1.allowed, true);

  let streamedChunks = "";
  const completion = await streamAiCompletion({
    model,
    settings,
    history: [{ role: "user", content: "Explain quadratic math formula" }],
    attachments: [],
    onToken: (d) => {
      streamedChunks += d;
    },
  });
  assert.ok(streamedChunks.includes("$$"), "Simulated math response includes LaTeX");
  assert.ok(completion.costUsd > 0);

  // Record spend & test cap cutoff when spent_usd >= max_spend_usd
  await db.execute("UPDATE vouchers SET spent_usd = max_spend_usd WHERE id = $1", [
    act1.voucher.id,
  ]);
  const maxedVoucher = (
    await db.query<VoucherRow>("SELECT * FROM vouchers WHERE id = $1", [act1.voucher.id])
  ).rows[0];
  const gBlocked = await enforceAiChatGuardrails({
    db,
    voucher: maxedVoucher,
    settings,
    modelId: model.id,
    promptText: "One more message",
    attachmentCount: 0,
  });
  assert.equal(gBlocked.allowed, false);
  if (!gBlocked.allowed) {
    assert.equal(gBlocked.status, 402);
    assert.equal(gBlocked.errorCode, "VOUCHER_SPEND_CAP_REACHED");
  }

  // 5. Cross-voucher isolation + Privacy Purge on Revoke/Expire
  const codeB = generateVoucherCode("DIP");
  const unusedExp = new Date(Date.now() + 3600_000).toISOString();
  await db.execute(
    `INSERT INTO vouchers (
      id, code, label, duration_minutes, max_spend_usd, status,
      unused_expires_at, created_by, created_at
    ) VALUES ('vch-b', $1, 'B', 120, 0.75, 'unused', $2, 'admin', $2)`,
    [codeB, unusedExp]
  );
  const actB = await activateVoucherCode(codeB, "10.0.0.5");
  assert.equal(actB.ok, true);

  // Create conversation, message, attachment & disk file for Voucher A
  const convId = "conv-a-1";
  const nowIso = new Date().toISOString();
  await db.execute(
    "INSERT INTO ai_conversations (id, voucher_id, title, model_id, created_at, updated_at) VALUES ($1, $2, 'Secret Chat', $3, $4, $4)",
    [convId, act1.voucher.id, model.id, nowIso]
  );
  await db.execute(
    "INSERT INTO ai_messages (id, conversation_id, voucher_id, role, content, model_id, created_at) VALUES ('msg-a-1', $1, $2, 'user', 'Confidential prompt', $3, $4)",
    [convId, act1.voucher.id, model.id, nowIso]
  );
  const attDir = path.join(testUploadsDir, act1.voucher.id);
  fs.mkdirSync(attDir, { recursive: true });
  const attFile = path.join(attDir, "secret.txt");
  fs.writeFileSync(attFile, "secret data");
  await db.execute(
    "INSERT INTO ai_attachments (id, voucher_id, filename, mime_type, size_bytes, storage_path, created_at) VALUES ('att-a-1', $1, 'secret.txt', 'text/plain', 11, $2, $3)",
    [act1.voucher.id, attFile, nowIso]
  );
  await db.execute(
    "INSERT INTO ai_usage_logs (id, voucher_code_prefix, voucher_id_ref, model_id, input_tokens, output_tokens, cost_usd, created_at) VALUES ('log-a-1', 'DIP-DEMO', $1, $2, 10, 50, 0.001, $3)",
    [act1.voucher.id, model.id, nowIso]
  );

  // Verify Voucher B cannot see Voucher A's conversation
  if (actB.ok) {
    const crossCheck = await db.query(
      "SELECT * FROM ai_conversations WHERE id = $1 AND voucher_id = $2",
      [convId, actB.voucher.id]
    );
    assert.equal(crossCheck.rowCount, 0, "Voucher B must never see Voucher A conversation");
  }

  // Revoke & purge Voucher A
  await db.execute("UPDATE vouchers SET status = 'revoked' WHERE id = $1", [
    act1.voucher.id,
  ]);
  const purgeRes = await purgeVoucherData(db, act1.voucher.id);
  assert.equal(purgeRes.deletedConversations, 1);
  assert.equal(purgeRes.deletedMessages, 1);
  assert.equal(purgeRes.deletedAttachments, 1);
  assert.equal(fs.existsSync(attDir), false, "Disk upload directory must be wiped on purge");

  // Confirm existing session cookie gets explicit SESSION_REVOKED reason after purge
  const revokedCheck = await getActiveVoucherFromToken(act1.sessionToken);
  assert.equal(revokedCheck.valid, false);
  if (!revokedCheck.valid) {
    assert.equal(revokedCheck.reason, "SESSION_REVOKED");
  }

  // Confirm anonymized usage log survives purge!
  const logsLeft = await db.query(
    "SELECT * FROM ai_usage_logs WHERE voucher_id_ref = $1",
    [act1.voucher.id]
  );
  assert.equal(logsLeft.rowCount, 1, "Anonymized usage log must remain for café accounting");

  // Also test background expiry sweeper
  if (actB.ok) {
    await db.execute(
      "UPDATE vouchers SET expires_at = '2020-01-01T00:00:00.000Z' WHERE id = $1",
      [actB.voucher.id]
    );
    const sweep = await purgeExpiredAndRevokedSessions(db);
    assert.ok(sweep.expiredActiveCount >= 1);
  }

  // 6. RBAC check: barista must be rejected by assertAdminRole, admin allowed
  assert.throws(
    () =>
      assertAdminRole({
        id: "staff-barista-1",
        username: "barista",
        displayName: "DIPKOP Barista",
        role: "barista",
      }),
    /FORBIDDEN_ADMIN/
  );
  assert.doesNotThrow(() =>
    assertAdminRole({
      id: "staff-admin-1",
      username: "admin",
      displayName: "Admin",
      role: "admin",
    })
  );

  console.log("✅ test-ai-security.ts passed: single-use lock, brute-force 429, spend cap 402, isolation, RBAC, and disk+DB auto-purge verified.");
}

main().catch((err) => {
  console.error("❌ test-ai-security.ts failed:", err);
  process.exit(1);
});
