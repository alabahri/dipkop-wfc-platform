import type {
  AiModelRow,
  CafeSettingsRow,
  DbDriver,
  VoucherRow,
} from "@/lib/db/types";
import { asBool } from "@/lib/db/types";
import { getLocalYmd, zonedDayBoundsUtc } from "@/lib/tables/availability";
import { checkAndIncrementRateLimit } from "./voucher";

export interface GuardrailFailure {
  allowed: false;
  status: number;
  errorCode: string;
  message: string;
}

export interface GuardrailSuccess {
  allowed: true;
  model: AiModelRow;
  estimatedInputTokens: number;
  dailySpentUsd: number;
  monthlySpentUsd: number;
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

export async function getCafeSpendTotals(
  db: DbDriver,
  timezone: string,
  now: Date = new Date()
): Promise<{ dailySpentUsd: number; monthlySpentUsd: number }> {
  const todayYmd = getLocalYmd(now, timezone);
  const { startUtc: dayStartUtc } = zonedDayBoundsUtc(todayYmd, timezone);
  const monthStartYmd = `${todayYmd.slice(0, 7)}-01`;
  const { startUtc: monthStartUtc } = zonedDayBoundsUtc(monthStartYmd, timezone);

  const dayRes = await db.query<{ total: number | null }>(
    "SELECT COALESCE(SUM(cost_usd), 0) AS total FROM ai_usage_logs WHERE created_at >= $1",
    [dayStartUtc.toISOString()]
  );
  const monthRes = await db.query<{ total: number | null }>(
    "SELECT COALESCE(SUM(cost_usd), 0) AS total FROM ai_usage_logs WHERE created_at >= $1",
    [monthStartUtc.toISOString()]
  );

  return {
    dailySpentUsd: Number(dayRes.rows[0]?.total ?? 0),
    monthlySpentUsd: Number(monthRes.rows[0]?.total ?? 0),
  };
}

export async function enforceAiChatGuardrails(params: {
  db: DbDriver;
  voucher: VoucherRow;
  settings: CafeSettingsRow;
  modelId: string;
  promptText: string;
  attachmentCount: number;
}): Promise<GuardrailSuccess | GuardrailFailure> {
  const { db, voucher, settings, modelId, promptText, attachmentCount } = params;

  // 1. Model enabled check
  const modelRes = await db.query<AiModelRow>(
    "SELECT * FROM ai_models WHERE id = $1 LIMIT 1",
    [modelId]
  );
  const model = modelRes.rows[0];
  if (!model || !asBool(model.is_enabled)) {
    return {
      allowed: false,
      status: 400,
      errorCode: "MODEL_DISABLED",
      message: "The selected AI model is currently disabled by DIPKOP staff.",
    };
  }

  // 2. Per-session RPM rate limit
  const rl = await checkAndIncrementRateLimit(
    db,
    `ai_chat:${voucher.id}`,
    60_000,
    settings.ai_rate_limit_per_min
  );
  if (!rl.allowed) {
    return {
      allowed: false,
      status: 429,
      errorCode: "RATE_LIMIT_EXCEEDED",
      message: `Rate limit reached (${settings.ai_rate_limit_per_min}/min). Please wait ${rl.retryAfterSeconds}s.`,
    };
  }

  // 3. Per-voucher spend cap
  if (Number(voucher.spent_usd) >= Number(voucher.max_spend_usd)) {
    return {
      allowed: false,
      status: 402,
      errorCode: "VOUCHER_SPEND_CAP_REACHED",
      message: `Your complimentary voucher allowance ($${Number(
        voucher.max_spend_usd
      ).toFixed(2)}) has been reached. Ask a barista if you need an extension.`,
    };
  }

  // 4. Daily & Monthly café spend caps
  const { dailySpentUsd, monthlySpentUsd } = await getCafeSpendTotals(
    db,
    settings.timezone || "Asia/Jakarta"
  );
  if (dailySpentUsd >= Number(settings.ai_daily_cap_usd)) {
    return {
      allowed: false,
      status: 429,
      errorCode: "CAFE_DAILY_CAP_REACHED",
      message:
        "Café daily complimentary AI budget reached. Please try again tomorrow or check with staff.",
    };
  }
  if (monthlySpentUsd >= Number(settings.ai_monthly_cap_usd)) {
    return {
      allowed: false,
      status: 429,
      errorCode: "CAFE_MONTHLY_CAP_REACHED",
      message: "Café monthly AI budget reached. Please contact DIPKOP staff.",
    };
  }

  // 5. Per-model session usage cap (for expensive models)
  if (model.max_requests_per_session !== null && model.max_requests_per_session !== undefined) {
    const usedRes = await db.query<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM ai_messages
       WHERE voucher_id = $1 AND role = 'assistant' AND model_id = $2`,
      [voucher.id, model.id]
    );
    const used = Number(usedRes.rows[0]?.cnt ?? 0);
    if (used >= Number(model.max_requests_per_session)) {
      return {
        allowed: false,
        status: 429,
        errorCode: "MODEL_SESSION_LIMIT_REACHED",
        message: `You reached the ${model.max_requests_per_session}-message session cap for ${model.display_name}. Switch to a standard model like GPT-5 Mini or Gemini 2.5 Flash to continue!`,
      };
    }
  }

  // 6. Input token limit
  const estimatedInputTokens = estimateTokens(promptText) + attachmentCount * 350;
  if (estimatedInputTokens > settings.ai_max_input_tokens) {
    return {
      allowed: false,
      status: 400,
      errorCode: "INPUT_TOKEN_LIMIT_EXCEEDED",
      message: `Prompt too long (~${estimatedInputTokens} tokens). Maximum allowed is ${settings.ai_max_input_tokens} tokens.`,
    };
  }

  return {
    allowed: true,
    model,
    estimatedInputTokens,
    dailySpentUsd,
    monthlySpentUsd,
  };
}
