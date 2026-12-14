import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/staff";
import { getDb } from "@/lib/db";
import { publishRealtime } from "@/lib/realtime/bus";

const ALLOWED_EXTENSIONS: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "image/svg+xml": ".svg",
};

export async function POST(request: Request) {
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
    const formData = await request.formData();
    const action = formData.get("action");

    const db = await getDb();
    const nowIso = new Date().toISOString();

    if (action === "reset") {
      await db.execute(
        "UPDATE cafe_settings SET floor_plan_bg_url = NULL, updated_at = $1 WHERE id = 1",
        [nowIso]
      );
      publishRealtime("settings.updated", { floorPlanBgUrl: null });
      return NextResponse.json({ floorPlanBgUrl: null });
    }

    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No image file provided." }, { status: 400 });
    }

    const ext = ALLOWED_EXTENSIONS[file.type];
    if (!ext) {
      return NextResponse.json(
        { error: "Only PNG, JPG, WebP, or SVG floor plans are allowed." },
        { status: 400 }
      );
    }

    if (file.size > 5 * 1024 * 1024) {
      return NextResponse.json(
        { error: "Floor plan image must be 5 MB or smaller." },
        { status: 400 }
      );
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const target = formData.get("target");

    if (target === "default") {
      const b64 = bytes.toString("base64");
      await db.execute(
        `INSERT INTO floor_plan_assets (key, content_type, data_base64, updated_at)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (key) DO UPDATE
         SET content_type = EXCLUDED.content_type,
             data_base64 = EXCLUDED.data_base64,
             updated_at = EXCLUDED.updated_at`,
        ["default", file.type, b64, nowIso]
      );
      await db.execute(
        "UPDATE cafe_settings SET floor_plan_bg_url = NULL, updated_at = $1 WHERE id = 1",
        [nowIso]
      );
      publishRealtime("settings.updated", { floorPlanBgUrl: null });
      return NextResponse.json({
        ok: true,
        target: "default",
        contentType: file.type,
        size: file.size,
      });
    }

    let url: string;
    if (process.env.VERCEL === "1") {
      if (file.size > 2 * 1024 * 1024) {
        return NextResponse.json(
          { error: "Floor plan image must be 2 MB or smaller on serverless hosting." },
          { status: 400 }
        );
      }
      url = `data:${file.type};base64,${bytes.toString("base64")}`;
    } else {
      const dir = path.join(process.cwd(), "data", "floorplans");
      fs.mkdirSync(dir, { recursive: true });
      const filename = `floorplan-${crypto.randomUUID().slice(0, 8)}${ext}`;
      fs.writeFileSync(path.join(dir, filename), bytes);
      url = `/api/tables/floor-plan/image/${filename}`;
    }
    await db.execute(
      "UPDATE cafe_settings SET floor_plan_bg_url = $1, updated_at = $2 WHERE id = 1",
      [url, nowIso]
    );
    publishRealtime("settings.updated", { floorPlanBgUrl: url });
    return NextResponse.json({ floorPlanBgUrl: url });
  } catch (err) {
    console.error("Floor plan upload error:", err);
    return NextResponse.json(
      { error: "Failed to upload floor plan image." },
      { status: 500 }
    );
  }
}
