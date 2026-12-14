import fs from "node:fs";
import { NextResponse } from "next/server";
import { getActiveVoucherFromCookies } from "@/lib/ai/voucher";
import { getDb } from "@/lib/db";
import type { AiAttachmentRow } from "@/lib/db/types";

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
  const res = await db.query<AiAttachmentRow>(
    "SELECT * FROM ai_attachments WHERE id = $1 AND voucher_id = $2 LIMIT 1",
    [id, session.voucher.id]
  );
  const att = res.rows[0];
  if (!att) {
    return NextResponse.json({ error: "Attachment not found" }, { status: 404 });
  }

  let data: Buffer;
  if (att.file_base64) {
    data = Buffer.from(att.file_base64, "base64");
  } else if (fs.existsSync(att.storage_path)) {
    data = fs.readFileSync(att.storage_path);
  } else {
    return NextResponse.json({ error: "Attachment not found" }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(data), {
    headers: {
      "Content-Type": att.mime_type,
      "Content-Disposition": `inline; filename="${att.filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
