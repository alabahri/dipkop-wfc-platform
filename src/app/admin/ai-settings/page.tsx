"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, Bot, Save, ShieldCheck, Trash2, X } from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";

interface ModelRow {
  id: string;
  provider: string;
  display_name: string;
  tier: "standard" | "premium";
  input_cost_per_1m: number;
  output_cost_per_1m: number;
  max_requests_per_session: number | null;
  is_enabled: boolean;
}

interface AiStatsPayload {
  dailySpentUsd: number;
  monthlySpentUsd: number;
  dailyCapUsd: number;
  monthlyCapUsd: number;
  activeSessions: number;
  unusedVouchers: number;
  purgedSessions: number;
  providerMode: string;
  byModel: Array<{
    modelId: string;
    requests: number;
    costUsd: number;
    tokens: number;
  }>;
  recentLogs: Array<{
    id: string;
    voucher_code_prefix: string;
    model_id: string;
    input_tokens: number;
    output_tokens: number;
    cost_usd: number;
    created_at: string;
  }>;
}

export default function AdminAiSettingsPage() {
  const [stats, setStats] = useState<AiStatsPayload | null>(null);
  const [models, setModels] = useState<ModelRow[]>([]);
  const [caps, setCaps] = useState({
    ai_daily_cap_usd: 15,
    ai_monthly_cap_usd: 300,
    ai_default_code_spend_cap_usd: 0.75,
    ai_rate_limit_per_min: 12,
    ai_max_input_tokens: 6000,
    ai_max_output_tokens: 1500,
    ai_max_file_size_mb: 5,
    ai_max_files_per_session: 5,
    ai_zdr_only: true,
  });
  const [notice, setNotice] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const [sRes, mRes, cfgRes] = await Promise.all([
      fetch("/api/admin/ai/stats", { cache: "no-store" }),
      fetch("/api/admin/ai/models", { cache: "no-store" }),
      fetch("/api/settings", { cache: "no-store" }),
    ]);
    if (sRes.ok) setStats(await sRes.json());
    if (mRes.ok) {
      const mj = await mRes.json();
      setModels(mj.models ?? []);
    }
    if (cfgRes.ok) {
      const cj = await cfgRes.json();
      if (cj.settings) {
        setCaps((prev) => ({ ...prev, ...cj.settings }));
      }
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const modelUsageMap = useMemo(() => {
    const map = new Map<
      string,
      { requests: number; costUsd: number; tokens: number }
    >();
    for (const row of stats?.byModel ?? []) {
      map.set(row.modelId, row);
    }
    return map;
  }, [stats]);

  const handleSaveCaps = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(caps),
    });
    if (res.ok) {
      setNotice("Saved AI spend caps and security guardrails.");
      await loadAll();
    }
  };

  const handleUpdateModel = async (
    id: string,
    isEnabled: boolean,
    maxRequestsPerSession: number | null
  ) => {
    const res = await fetch("/api/admin/ai/models", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, isEnabled, maxRequestsPerSession }),
    });
    if (res.ok) {
      setNotice(`Updated model settings for ${id}.`);
      await loadAll();
    }
  };

  const handleRunPurge = async () => {
    const res = await fetch("/api/admin/ai/purge", { method: "POST" });
    if (res.ok) {
      const j = await res.json();
      setNotice(
        `Privacy purge completed: expired ${j.expiredActiveCount} active, purged ${j.purgedVouchersCount} session(s).`
      );
      await loadAll();
    }
  };

  const dailyPct = Math.min(
    100,
    Math.round(
      ((stats?.dailySpentUsd ?? 0) / Math.max(0.01, stats?.dailyCapUsd ?? 15)) *
        100
    )
  );
  const monthlyPct = Math.min(
    100,
    Math.round(
      ((stats?.monthlySpentUsd ?? 0) /
        Math.max(1, stats?.monthlyCapUsd ?? 300)) *
        100
    )
  );
  const enabledCount = models.filter((m) => m.is_enabled).length;

  const headerRight = (
    <div className="flex flex-wrap items-center gap-2">
      <span
        className={`px-2.5 py-1 rounded-xl text-xs font-bold border ${
          stats?.providerMode === "openrouter" || stats?.providerMode === "groq"
            ? "bg-[#EBF3EE] text-[#2E723E] border-[#CFE2D5]"
            : "bg-[#FEF8EC] text-[#9A6E1B] border-[#F1DCB2]"
        }`}
      >
        {stats?.providerMode === "openrouter"
          ? "OpenRouter Live"
          : stats?.providerMode === "groq"
            ? "Groq Live (Test)"
            : "Simulator Mode"}
      </span>
      <button
        type="button"
        onClick={handleRunPurge}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-xl bg-[#1B3A2D] hover:bg-[#142B21] text-white text-xs font-bold transition"
      >
        <Trash2 className="w-3.5 h-3.5" /> Purge Expired Now
      </button>
    </div>
  );

  return (
    <AdminShell
      title="AI Spend Caps, Model Quotas & Privacy"
      subtitle="Control complimentary OpenRouter expenditure, per-model session quotas, file guardrails, and Zero Data Retention."
      fitViewport
      headerRight={headerRight}
    >
      {notice && (
        <div className="fixed bottom-4 right-4 z-40 max-w-sm rounded-xl bg-[#1B3A2D] text-white px-4 py-2.5 text-xs font-semibold shadow-lg flex items-center gap-3">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notification"
            className="text-white/75 hover:text-white shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Top 4-Card KPI Strip */}
      <div className="shrink-0 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 mb-3.5">
        <div className="rounded-2xl bg-white border border-[#E6E4DC] p-3.5 shadow-sm">
          <div className="flex items-center justify-between text-[11px] font-bold text-[#54625A]">
            <span>DAILY SPEND</span>
            <span className="text-[#46A05A]">{dailyPct}%</span>
          </div>
          <div className="text-xl font-extrabold mt-0.5">
            ${(stats?.dailySpentUsd ?? 0).toFixed(4)}{" "}
            <span className="text-xs font-normal text-[#6B7280]">
              / ${(stats?.dailyCapUsd ?? 15).toFixed(2)}
            </span>
          </div>
          <div className="mt-2 h-1.5 rounded-full bg-[#EFECE2] overflow-hidden">
            <div
              className="h-full bg-[#46A05A] rounded-full"
              style={{ width: `${dailyPct}%` }}
            />
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-[#E6E4DC] p-3.5 shadow-sm">
          <div className="flex items-center justify-between text-[11px] font-bold text-[#54625A]">
            <span>MONTHLY SPEND</span>
            <span className="text-[#D49B35]">{monthlyPct}%</span>
          </div>
          <div className="text-xl font-extrabold mt-0.5">
            ${(stats?.monthlySpentUsd ?? 0).toFixed(4)}{" "}
            <span className="text-xs font-normal text-[#6B7280]">
              / ${(stats?.monthlyCapUsd ?? 300).toFixed(2)}
            </span>
          </div>
          <div className="mt-2 h-1.5 rounded-full bg-[#EFECE2] overflow-hidden">
            <div
              className="h-full bg-[#D49B35] rounded-full"
              style={{ width: `${monthlyPct}%` }}
            />
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-[#E6E4DC] p-3.5 shadow-sm flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-[#54625A]">
              PASSES &amp; SESSIONS
            </div>
            <div className="text-xl font-extrabold mt-0.5">
              {stats?.activeSessions ?? 0} active
            </div>
            <div className="text-[11px] text-[#6B7280]">
              {stats?.unusedVouchers ?? 0} unused passes ready
            </div>
          </div>
          <Bot className="w-5 h-5 text-[#1B3A2D] shrink-0" />
        </div>

        <div className="rounded-2xl bg-white border border-[#E6E4DC] p-3.5 shadow-sm flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-[#54625A]">
              PRIVACY &amp; ZDR
            </div>
            <div className="text-xl font-extrabold mt-0.5">
              {stats?.purgedSessions ?? 0} purged
            </div>
            <div className="text-[11px] font-semibold text-[#46A05A]">
              {caps.ai_zdr_only
                ? "ZDR Enforced (deny collection)"
                : "Standard Routing"}
            </div>
          </div>
          <ShieldCheck className="w-5 h-5 text-[#46A05A] shrink-0" />
        </div>
      </div>

      {/* Main Full-Height 12-Col Workspace */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left Column: Global Cost, Rate & Upload Guardrails + Privacy Box */}
        <div className="lg:col-span-5 min-h-0 flex flex-col">
          <form
            onSubmit={handleSaveCaps}
            className="flex-1 min-h-0 lg:overflow-y-auto rounded-2xl bg-white border border-[#E6E4DC] p-5 shadow-sm flex flex-col justify-between gap-4"
          >
            <div className="space-y-3">
              <h2 className="text-sm font-extrabold flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#46A05A]" />
                Global Cost, Rate &amp; Upload Guardrails
              </h2>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="font-semibold text-[#54625A]">
                    Daily Cap ($)
                  </span>
                  <input
                    type="number"
                    step="0.5"
                    value={caps.ai_daily_cap_usd}
                    onChange={(e) =>
                      setCaps({
                        ...caps,
                        ai_daily_cap_usd: Number(e.target.value),
                      })
                    }
                    className="w-full min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5] font-bold"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[#54625A]">
                    Monthly Cap ($)
                  </span>
                  <input
                    type="number"
                    step="5"
                    value={caps.ai_monthly_cap_usd}
                    onChange={(e) =>
                      setCaps({
                        ...caps,
                        ai_monthly_cap_usd: Number(e.target.value),
                      })
                    }
                    className="w-full min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5] font-bold"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[#54625A]">
                    Default Code Cap ($)
                  </span>
                  <input
                    type="number"
                    step="0.05"
                    value={caps.ai_default_code_spend_cap_usd}
                    onChange={(e) =>
                      setCaps({
                        ...caps,
                        ai_default_code_spend_cap_usd: Number(e.target.value),
                      })
                    }
                    className="w-full min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5] font-bold"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[#54625A]">
                    Rate Limit (req/min)
                  </span>
                  <input
                    type="number"
                    value={caps.ai_rate_limit_per_min}
                    onChange={(e) =>
                      setCaps({
                        ...caps,
                        ai_rate_limit_per_min: Number(e.target.value),
                      })
                    }
                    className="w-full min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5] font-bold"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[#54625A]">
                    Max Input Tokens
                  </span>
                  <input
                    type="number"
                    value={caps.ai_max_input_tokens}
                    onChange={(e) =>
                      setCaps({
                        ...caps,
                        ai_max_input_tokens: Number(e.target.value),
                      })
                    }
                    className="w-full min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[#54625A]">
                    Max Output Tokens
                  </span>
                  <input
                    type="number"
                    value={caps.ai_max_output_tokens}
                    onChange={(e) =>
                      setCaps({
                        ...caps,
                        ai_max_output_tokens: Number(e.target.value),
                      })
                    }
                    className="w-full min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[#54625A]">
                    Max File Size (MB)
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={25}
                    value={caps.ai_max_file_size_mb}
                    onChange={(e) =>
                      setCaps({
                        ...caps,
                        ai_max_file_size_mb: Number(e.target.value),
                      })
                    }
                    className="w-full min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[#54625A]">
                    Max Files / Session
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={25}
                    value={caps.ai_max_files_per_session}
                    onChange={(e) =>
                      setCaps({
                        ...caps,
                        ai_max_files_per_session: Number(e.target.value),
                      })
                    }
                    className="w-full min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5]"
                  />
                </label>
              </div>
            </div>

            <div className="space-y-3">
              <div className="rounded-xl bg-[#FAF9F5] border border-[#E6E4DC] p-3.5 space-y-2 text-xs">
                <label className="flex items-start gap-2 font-bold text-[#17231C] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={caps.ai_zdr_only}
                    onChange={(e) =>
                      setCaps({ ...caps, ai_zdr_only: e.target.checked })
                    }
                    className="mt-0.5"
                  />
                  <span>
                    Enforce OpenRouter Zero Data Retention (data_collection: deny)
                  </span>
                </label>
                <ul className="text-[11px] text-[#54625A] space-y-0.5 pl-5 list-disc">
                  <li>No customer account, email, or password stored.</li>
                  <li>Voucher sessions are strictly isolated per token cookie.</li>
                  <li>
                    Chats &amp; uploaded files purge automatically upon expiry or
                    staff revoke.
                  </li>
                </ul>
              </div>

              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 min-h-[38px] py-2 rounded-xl bg-[#1B3A2D] hover:bg-[#142B21] text-white text-xs font-bold transition"
              >
                <Save className="w-3.5 h-3.5" /> Save Guardrails
              </button>
            </div>
          </form>
        </div>

        {/* Right Column: Per-Model Quotas + Recent Anonymized Usage Ledger */}
        <div className="lg:col-span-7 min-h-0 flex flex-col gap-3.5">
          {/* Model Access & Per-Session Limits */}
          <div className="flex-1 min-h-0 flex flex-col rounded-2xl bg-white border border-[#E6E4DC] p-4 shadow-sm overflow-hidden">
            <div className="shrink-0 flex items-center justify-between gap-2 pb-2.5 border-b border-[#F0EEE6]">
              <h2 className="text-sm font-extrabold">
                Model Access &amp; Per-Session Limits
              </h2>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#EBF3EE] text-[#1B3A2D]">
                {enabledCount} / {models.length} enabled
              </span>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#F0EEE6] text-xs pr-0.5">
              {models.map((m) => {
                const usage = modelUsageMap.get(m.id);
                return (
                  <div
                    key={m.id}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="font-bold flex flex-wrap items-center gap-1.5">
                        <span>
                          {m.provider} · {m.display_name}
                        </span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#FAF9F5] border border-[#E6E4DC] uppercase">
                          {m.tier}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#6B7280] mt-0.5">
                        ${m.input_cost_per_1m}/1M in · ${m.output_cost_per_1m}/1M
                        out
                        {usage
                          ? ` · Usage: ${usage.requests} reqs ($${usage.costUsd.toFixed(
                              4
                            )})`
                          : " · 0 reqs logged"}
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <label className="flex items-center gap-1.5 text-[11px]">
                        <span className="text-[#54625A]">Max msgs:</span>
                        <input
                          type="number"
                          placeholder="∞"
                          value={m.max_requests_per_session ?? ""}
                          onChange={(e) =>
                            handleUpdateModel(
                              m.id,
                              m.is_enabled,
                              e.target.value ? Number(e.target.value) : null
                            )
                          }
                          className="w-16 px-2 py-1 rounded-lg border border-[#D8D5CB] bg-[#FAF9F5] text-center font-bold"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateModel(
                            m.id,
                            !m.is_enabled,
                            m.max_requests_per_session
                          )
                        }
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                          m.is_enabled
                            ? "bg-[#46A05A] text-white"
                            : "bg-stone-200 text-stone-600"
                        }`}
                      >
                        {m.is_enabled ? "Enabled" : "Disabled"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Recent Anonymized Usage Ledger */}
          <div className="shrink-0 lg:h-[210px] xl:h-[235px] flex flex-col rounded-2xl bg-white border border-[#E6E4DC] p-4 shadow-sm overflow-hidden">
            <div className="shrink-0 flex items-center justify-between gap-2 pb-2 border-b border-[#F0EEE6]">
              <h2 className="text-sm font-extrabold flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-[#1B3A2D]" />
                Recent Anonymized Usage Ledger
              </h2>
              <span className="text-[10.5px] font-bold px-2.5 py-0.5 rounded-full bg-[#FAF9F5] border border-[#E6E4DC] text-[#54625A]">
                Zero PII · Prompts Never Logged
              </span>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto mt-1">
              {!stats || stats.recentLogs.length === 0 ? (
                <div className="h-full min-h-[110px] flex items-center justify-center text-center text-xs text-[#6B7280] bg-[#FAF9F5] rounded-xl border border-dashed border-[#D8D5CB] px-4">
                  No AI token usage recorded yet. Only voucher code prefixes, model
                  IDs, token counts, and USD cost are stored here — never customer
                  prompts or files.
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-white text-[10.5px] uppercase text-[#54625A] border-b border-[#F0EEE6]">
                    <tr>
                      <th className="py-1.5 pr-2">Code Prefix</th>
                      <th className="py-1.5 pr-2">Model</th>
                      <th className="py-1.5 pr-2">Tokens (In / Out)</th>
                      <th className="py-1.5 pr-2">Cost</th>
                      <th className="py-1.5 text-right">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0EEE6]">
                    {stats.recentLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-[#FAF9F5]">
                        <td className="py-1.5 pr-2 font-mono font-bold text-[#17231C]">
                          {log.voucher_code_prefix}***
                        </td>
                        <td className="py-1.5 pr-2 text-[#54625A] truncate max-w-[160px]">
                          {log.model_id}
                        </td>
                        <td className="py-1.5 pr-2 font-mono">
                          {log.input_tokens} / {log.output_tokens}
                        </td>
                        <td className="py-1.5 pr-2 font-mono font-bold text-[#1B3A2D]">
                          ${Number(log.cost_usd).toFixed(5)}
                        </td>
                        <td className="py-1.5 text-right text-[#6B7280] whitespace-nowrap">
                          {new Date(log.created_at).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
