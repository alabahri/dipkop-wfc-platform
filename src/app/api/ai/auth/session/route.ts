import { NextResponse } from "next/server";
import { getActiveProviderMode } from "@/lib/ai/openrouter";
import { AI_COOKIE_NAME, getActiveVoucherFromCookies } from "@/lib/ai/voucher";
import { getDb } from "@/lib/db";
import type { AiModelRow } from "@/lib/db/types";
import { asBool } from "@/lib/db/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getActiveVoucherFromCookies();
  if (!session.valid) {
    const res = NextResponse.json(
      { authenticated: false, reason: session.reason },
      { status: 401 }
    );
    if (session.reason !== "MISSING_TOKEN") {
      res.cookies.set(AI_COOKIE_NAME, "", { path: "/", maxAge: 0 });
    }
    return res;
  }

  const db = await getDb();
  const modelsRes = await db.query<AiModelRow>(
    "SELECT * FROM ai_models WHERE is_enabled = $1 ORDER BY sort_order ASC",
    [true]
  );
  const usageByModelRes = await db.query<{ model_id: string; cnt: number }>(
    `SELECT model_id, COUNT(*) AS cnt
     FROM ai_messages
     WHERE voucher_id = $1 AND role = 'assistant'
     GROUP BY model_id`,
    [session.voucher.id]
  );
  const usedMap = new Map(
    usageByModelRes.rows.map((r) => [r.model_id, Number(r.cnt)])
  );

  return NextResponse.json({
    authenticated: true,
    providerMode: getActiveProviderMode(),
    zdrOnly: asBool(session.settings.ai_zdr_only),
    cafeName: session.settings.cafe_name,
    cafeSubtitle: session.settings.cafe_subtitle,
    limits: {
      maxFileSizeMb: session.settings.ai_max_file_size_mb,
      maxFilesPerSession: session.settings.ai_max_files_per_session,
      rateLimitPerMin: session.settings.ai_rate_limit_per_min,
      maxInputTokens: session.settings.ai_max_input_tokens,
      maxOutputTokens: session.settings.ai_max_output_tokens,
    },
    voucher: {
      id: session.voucher.id,
      code: session.voucher.code,
      label: session.voucher.label,
      durationMinutes: session.voucher.duration_minutes,
      activatedAt: session.voucher.activated_at,
      expiresAt: session.voucher.expires_at,
      remainingSeconds: session.remainingSeconds,
      spentUsd: Number(session.voucher.spent_usd),
      maxSpendUsd: Number(session.voucher.max_spend_usd),
      requestCount: Number(session.voucher.request_count),
    },
    models: modelsRes.rows.map((m) => ({
      id: m.id,
      provider: m.provider,
      displayName: m.display_name,
      tier: m.tier,
      supportsVision: asBool(m.supports_vision),
      supportsDocs: asBool(m.supports_docs),
      maxRequestsPerSession: m.max_requests_per_session,
      usedInSession: usedMap.get(m.id) ?? 0,
    })),
  });
}
