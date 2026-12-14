import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

interface FloorPlanAssetRow {
  content_type: string;
  data_base64: string;
  updated_at: string;
}

const CACHE_HEADERS = {
  "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
};

export async function GET() {
  try {
    const publicDir = path.join(process.cwd(), "public");
    const diskCandidates: Array<{ file: string; contentType: string }> = [
      { file: path.join(publicDir, "floor-plan.webp"), contentType: "image/webp" },
      { file: path.join(publicDir, "floor-plan.png"), contentType: "image/png" },
      { file: path.join(publicDir, "floor-plan.jpg"), contentType: "image/jpeg" },
    ];

    for (const candidate of diskCandidates) {
      if (fs.existsSync(candidate.file)) {
        const bytes = fs.readFileSync(candidate.file);
        const etag = `"${crypto.createHash("sha1").update(bytes).digest("hex").slice(0, 16)}"`;
        return new NextResponse(bytes, {
          headers: {
            "Content-Type": candidate.contentType,
            ETag: etag,
            ...CACHE_HEADERS,
          },
        });
      }
    }

    const db = await getDb();
    const res = await db.query<FloorPlanAssetRow>(
      "SELECT content_type, data_base64, updated_at FROM floor_plan_assets WHERE key = $1 LIMIT 1",
      ["default"]
    );
    const row = res.rows[0];
    if (!row) {
      return NextResponse.json({ error: "Default floor plan asset not found" }, { status: 404 });
    }

    const bytes = Buffer.from(row.data_base64, "base64");
    const etag = `"${crypto.createHash("sha1").update(row.updated_at).digest("hex").slice(0, 16)}"`;
    return new NextResponse(bytes, {
      headers: {
        "Content-Type": row.content_type || "image/webp",
        ETag: etag,
        ...CACHE_HEADERS,
      },
    });
  } catch (err) {
    console.error("GET /api/tables/floor-plan/default error:", err);
    return NextResponse.json({ error: "Failed to load default floor plan" }, { status: 500 });
  }
}
