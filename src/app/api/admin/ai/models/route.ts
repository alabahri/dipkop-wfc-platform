import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, requireStaff } from "@/lib/auth/staff";
import { getDb } from "@/lib/db";
import type { AiModelRow } from "@/lib/db/types";
import { asBool } from "@/lib/db/types";

export const dynamic = "force-dynamic";

const patchModelSchema = z.object({
  id: z.string().min(1),
  isEnabled: z.boolean().optional(),
  maxRequestsPerSession: z.number().int().min(1).max(500).nullable().optional(),
});

export async function GET() {
  try {
    await requireStaff();
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDb();
  const res = await db.query<AiModelRow>(
    "SELECT * FROM ai_models ORDER BY sort_order ASC"
  );
  return NextResponse.json({
    models: res.rows.map((m) => ({
      ...m,
      supports_vision: asBool(m.supports_vision),
      supports_docs: asBool(m.supports_docs),
      is_enabled: asBool(m.is_enabled),
    })),
  });
}

export async function PATCH(request: Request) {
  try {
    await requireAdmin();
  } catch (err) {
    const isForbidden = err instanceof Error && err.message === "FORBIDDEN_ADMIN";
    return NextResponse.json(
      { error: isForbidden ? "Admin access required" : "Unauthorized" },
      { status: isForbidden ? 403 : 401 }
    );
  }

  try {
    const body = await request.json();
    const parsed = patchModelSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid model update" }, { status: 400 });
    }

    const db = await getDb();
    const existingRes = await db.query<AiModelRow>(
      "SELECT * FROM ai_models WHERE id = $1 LIMIT 1",
      [parsed.data.id]
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      return NextResponse.json({ error: "Model not found" }, { status: 404 });
    }

    await db.execute(
      `UPDATE ai_models
       SET is_enabled = $1, max_requests_per_session = $2
       WHERE id = $3`,
      [
        parsed.data.isEnabled !== undefined
          ? parsed.data.isEnabled
          : asBool(existing.is_enabled),
        parsed.data.maxRequestsPerSession !== undefined
          ? parsed.data.maxRequestsPerSession
          : existing.max_requests_per_session,
        parsed.data.id,
      ]
    );

    const updated = (
      await db.query<AiModelRow>("SELECT * FROM ai_models WHERE id = $1", [
        parsed.data.id,
      ])
    ).rows[0];

    return NextResponse.json({
      model: {
        ...updated,
        supports_vision: asBool(updated.supports_vision),
        supports_docs: asBool(updated.supports_docs),
        is_enabled: asBool(updated.is_enabled),
      },
    });
  } catch (err) {
    console.error("PATCH /api/admin/ai/models error:", err);
    return NextResponse.json({ error: "Failed to update model" }, { status: 500 });
  }
}
