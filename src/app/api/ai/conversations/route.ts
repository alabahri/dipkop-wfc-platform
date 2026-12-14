import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getActiveVoucherFromCookies } from "@/lib/ai/voucher";
import { getDb } from "@/lib/db";
import type { AiConversationRow } from "@/lib/db/types";

export const dynamic = "force-dynamic";

const createConvSchema = z.object({
  title: z.string().min(1).max(100).optional(),
  modelId: z.string().min(1).max(100).optional(),
});

export async function GET() {
  const session = await getActiveVoucherFromCookies();
  if (!session.valid) {
    return NextResponse.json({ error: session.reason }, { status: 401 });
  }

  const db = await getDb();
  const res = await db.query<AiConversationRow>(
    `SELECT * FROM ai_conversations
     WHERE voucher_id = $1
     ORDER BY updated_at DESC`,
    [session.voucher.id]
  );

  return NextResponse.json({ conversations: res.rows });
}

export async function POST(request: Request) {
  const session = await getActiveVoucherFromCookies();
  if (!session.valid) {
    return NextResponse.json({ error: session.reason }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const parsed = createConvSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid conversation payload" }, { status: 400 });
  }

  const db = await getDb();
  const id = `conv-${crypto.randomUUID().slice(0, 12)}`;
  const nowIso = new Date().toISOString();
  const title = parsed.data.title?.trim() || "New Chat";
  const modelId = parsed.data.modelId || "openai/gpt-4o-mini";

  await db.execute(
    `INSERT INTO ai_conversations (id, voucher_id, title, model_id, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [id, session.voucher.id, title, modelId, nowIso, nowIso]
  );

  const created = await db.query<AiConversationRow>(
    "SELECT * FROM ai_conversations WHERE id = $1 AND voucher_id = $2",
    [id, session.voucher.id]
  );
  return NextResponse.json({ conversation: created.rows[0] }, { status: 201 });
}
