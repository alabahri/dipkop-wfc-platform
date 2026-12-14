import { NextResponse } from "next/server";
import { z } from "zod";
import { getActiveVoucherFromCookies } from "@/lib/ai/voucher";
import { getDb } from "@/lib/db";
import type { AiAttachmentRow, AiConversationRow, AiMessageRow } from "@/lib/db/types";

export const dynamic = "force-dynamic";

const patchConvSchema = z.object({
  title: z.string().min(1).max(100).optional(),
  modelId: z.string().min(1).max(100).optional(),
});

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getActiveVoucherFromCookies();
  if (!session.valid) {
    return NextResponse.json({ error: session.reason }, { status: 401 });
  }

  const { id } = await params;
  const db = await getDb();
  const convRes = await db.query<AiConversationRow>(
    "SELECT * FROM ai_conversations WHERE id = $1 AND voucher_id = $2 LIMIT 1",
    [id, session.voucher.id]
  );
  if (convRes.rowCount === 0) {
    return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
  }

  const msgsRes = await db.query<AiMessageRow>(
    `SELECT * FROM ai_messages
     WHERE conversation_id = $1 AND voucher_id = $2
     ORDER BY created_at ASC`,
    [id, session.voucher.id]
  );

  const attRes = await db.query<AiAttachmentRow>(
    "SELECT id, voucher_id, filename, mime_type, size_bytes, created_at FROM ai_attachments WHERE voucher_id = $1",
    [session.voucher.id]
  );
  const attMap = new Map(attRes.rows.map((a) => [a.id, a]));

  const messages = msgsRes.rows.map((m) => {
    const ids: string[] = m.attachment_ids_json
      ? JSON.parse(m.attachment_ids_json)
      : [];
    return {
      ...m,
      attachments: ids
        .map((aid) => attMap.get(aid))
        .filter((x): x is AiAttachmentRow => Boolean(x)),
    };
  });

  return NextResponse.json({
    conversation: convRes.rows[0],
    messages,
  });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getActiveVoucherFromCookies();
  if (!session.valid) {
    return NextResponse.json({ error: session.reason }, { status: 401 });
  }

  const { id } = await params;
  const body = await request.json();
  const parsed = patchConvSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid update payload" }, { status: 400 });
  }

  const db = await getDb();
  const convRes = await db.query<AiConversationRow>(
    "SELECT * FROM ai_conversations WHERE id = $1 AND voucher_id = $2 LIMIT 1",
    [id, session.voucher.id]
  );
  const conv = convRes.rows[0];
  if (!conv) {
    return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
  }

  const nowIso = new Date().toISOString();
  await db.execute(
    `UPDATE ai_conversations
     SET title = $1, model_id = $2, updated_at = $3
     WHERE id = $4 AND voucher_id = $5`,
    [
      parsed.data.title?.trim() ?? conv.title,
      parsed.data.modelId ?? conv.model_id,
      nowIso,
      id,
      session.voucher.id,
    ]
  );

  const updated = await db.query<AiConversationRow>(
    "SELECT * FROM ai_conversations WHERE id = $1 AND voucher_id = $2",
    [id, session.voucher.id]
  );
  return NextResponse.json({ conversation: updated.rows[0] });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getActiveVoucherFromCookies();
  if (!session.valid) {
    return NextResponse.json({ error: session.reason }, { status: 401 });
  }

  const { id } = await params;
  const db = await getDb();
  await db.execute(
    "DELETE FROM ai_messages WHERE conversation_id = $1 AND voucher_id = $2",
    [id, session.voucher.id]
  );
  const res = await db.execute(
    "DELETE FROM ai_conversations WHERE id = $1 AND voucher_id = $2",
    [id, session.voucher.id]
  );
  if (res.changes === 0) {
    return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
