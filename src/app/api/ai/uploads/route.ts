import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getUploadsBaseDir } from "@/lib/ai/purge";
import { getActiveVoucherFromCookies } from "@/lib/ai/voucher";
import { getDb } from "@/lib/db";
import type { AiAttachmentRow } from "@/lib/db/types";

const ALLOWED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/json",
  "application/pdf",
]);

function extractSimplePdfText(buf: Buffer): string {
  // Lightweight readable-ASCII extraction for plain-text PDF streams
  const raw = buf.toString("latin1");
  const matches = raw.match(/\(([^()]{3,200})\)/g);
  if (!matches) return "[PDF uploaded — binary/compressed content]";
  const cleaned = matches
    .map((m) => m.slice(1, -1).replace(/[^\x20-\x7E]/g, " ").trim())
    .filter((s) => s.length > 2)
    .slice(0, 120)
    .join(" ");
  return cleaned || "[PDF uploaded]";
}

export async function POST(request: Request) {
  const session = await getActiveVoucherFromCookies();
  if (!session.valid) {
    return NextResponse.json({ error: session.reason }, { status: 401 });
  }

  try {
    const db = await getDb();
    const countRes = await db.query<{ cnt: number }>(
      "SELECT COUNT(*) AS cnt FROM ai_attachments WHERE voucher_id = $1",
      [session.voucher.id]
    );
    const currentCount = Number(countRes.rows[0]?.cnt ?? 0);
    if (currentCount >= session.settings.ai_max_files_per_session) {
      return NextResponse.json(
        {
          error: `Upload limit reached (${session.settings.ai_max_files_per_session} files max per session).`,
        },
        { status: 400 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    const mime = file.type || "application/octet-stream";
    const ext = path.extname(file.name).toLowerCase();
    const effectiveMime =
      mime === "application/octet-stream" && ext === ".md"
        ? "text/markdown"
        : mime === "application/octet-stream" && ext === ".txt"
        ? "text/plain"
        : mime === "application/octet-stream" && ext === ".csv"
        ? "text/csv"
        : mime;

    if (!ALLOWED_MIME_TYPES.has(effectiveMime)) {
      return NextResponse.json(
        {
          error:
            "Unsupported file type. Allowed: PNG, JPG, WebP, GIF, TXT, MD, CSV, JSON, PDF.",
        },
        { status: 400 }
      );
    }

    const maxBytes = session.settings.ai_max_file_size_mb * 1024 * 1024;
    if (file.size > maxBytes) {
      return NextResponse.json(
        {
          error: `File too large. Max allowed size is ${session.settings.ai_max_file_size_mb} MB.`,
        },
        { status: 400 }
      );
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const id = `att-${crypto.randomUUID().slice(0, 12)}`;
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
    const isServerless = process.env.VERCEL === "1";
    const dir = path.join(getUploadsBaseDir(), session.voucher.id);
    const storagePath = isServerless
      ? `db://${session.voucher.id}/${id}-${safeName}`
      : path.join(dir, `${id}-${safeName}`);

    if (!isServerless) {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(storagePath, buf);
    }

    let extractedText: string | null = null;
    if (effectiveMime.startsWith("text/") || effectiveMime === "application/json") {
      extractedText = buf.toString("utf8").slice(0, 20000);
    } else if (effectiveMime === "application/pdf") {
      extractedText = extractSimplePdfText(buf).slice(0, 15000);
    }

    const fileBase64 = isServerless ? buf.toString("base64") : null;
    const nowIso = new Date().toISOString();
    await db.execute(
      `INSERT INTO ai_attachments (
        id, voucher_id, filename, mime_type, size_bytes, storage_path, extracted_text, file_base64, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        id,
        session.voucher.id,
        safeName,
        effectiveMime,
        file.size,
        storagePath,
        extractedText,
        fileBase64,
        nowIso,
      ]
    );

    const created = await db.query<AiAttachmentRow>(
      "SELECT id, voucher_id, filename, mime_type, size_bytes, created_at FROM ai_attachments WHERE id = $1",
      [id]
    );
    return NextResponse.json({ attachment: created.rows[0] }, { status: 201 });
  } catch (err) {
    console.error("POST /api/ai/uploads error:", err);
    return NextResponse.json({ error: "Failed to upload file" }, { status: 500 });
  }
}
