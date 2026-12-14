import { NextResponse } from "next/server";
import { getCafeSpendTotals } from "@/lib/ai/guardrails";
import { getActiveProviderMode } from "@/lib/ai/openrouter";
import { purgeExpiredAndRevokedSessions } from "@/lib/ai/purge";
import { requireStaff } from "@/lib/auth/staff";
import { getDb } from "@/lib/db";
import type { AiUsageLogRow, CafeSettingsRow } from "@/lib/db/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireStaff();
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDb();
  await purgeExpiredAndRevokedSessions(db);

  const settings = (
    await db.query<CafeSettingsRow>("SELECT * FROM cafe_settings WHERE id = 1")
  ).rows[0];
  const tz = settings?.timezone || "Asia/Jakarta";
  const spend = await getCafeSpendTotals(db, tz);

  const activeCountRes = await db.query<{ cnt: number }>(
    "SELECT COUNT(*) AS cnt FROM vouchers WHERE status = 'active'"
  );
  const unusedCountRes = await db.query<{ cnt: number }>(
    "SELECT COUNT(*) AS cnt FROM vouchers WHERE status = 'unused'"
  );
  const purgedCountRes = await db.query<{ cnt: number }>(
    "SELECT COUNT(*) AS cnt FROM vouchers WHERE purged_at IS NOT NULL"
  );
  const byModelRes = await db.query<{
    model_id: string;
    requests: number;
    cost_usd: number;
    tokens: number;
  }>(
    `SELECT model_id,
            COUNT(*) AS requests,
            COALESCE(SUM(cost_usd), 0) AS cost_usd,
            COALESCE(SUM(input_tokens + output_tokens), 0) AS tokens
     FROM ai_usage_logs
     GROUP BY model_id
     ORDER BY cost_usd DESC`
  );
  const recentLogs = await db.query<AiUsageLogRow>(
    "SELECT * FROM ai_usage_logs ORDER BY created_at DESC LIMIT 30"
  );

  return NextResponse.json({
    providerMode: getActiveProviderMode(),
    dailySpentUsd: spend.dailySpentUsd,
    monthlySpentUsd: spend.monthlySpentUsd,
    dailyCapUsd: settings?.ai_daily_cap_usd ?? 15,
    monthlyCapUsd: settings?.ai_monthly_cap_usd ?? 300,
    activeSessions: Number(activeCountRes.rows[0]?.cnt ?? 0),
    unusedVouchers: Number(unusedCountRes.rows[0]?.cnt ?? 0),
    purgedSessions: Number(purgedCountRes.rows[0]?.cnt ?? 0),
    byModel: byModelRes.rows.map((r) => ({
      modelId: r.model_id,
      requests: Number(r.requests),
      costUsd: Number(r.cost_usd),
      tokens: Number(r.tokens),
    })),
    recentLogs: recentLogs.rows,
  });
}
