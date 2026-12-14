"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Armchair,
  ArrowRight,
  Bot,
  CalendarClock,
  Copy,
  DollarSign,
  KeyRound,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { useRealtime } from "@/lib/realtime/useRealtime";
import type { SeatLiveState } from "@/lib/tables/availability";

export default function AdminOverviewPage() {
  const [tableSummary, setTableSummary] = useState<{
    availableCount: number;
    occupiedCount: number;
    reservedCount: number;
    totalCount: number;
  } | null>(null);
  const [seats, setSeats] = useState<SeatLiveState[]>([]);

  const [aiStats, setAiStats] = useState<{
    dailySpentUsd: number;
    dailyCapUsd: number;
    activeSessions: number;
    unusedVouchers: number;
    purgedSessions: number;
    providerMode: string;
  } | null>(null);

  const [quickVoucher, setQuickVoucher] = useState<{
    code: string;
    qrDataUrl: string;
  } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const [tRes, aRes] = await Promise.all([
      fetch("/api/tables/live", { cache: "no-store" }),
      fetch("/api/admin/ai/stats", { cache: "no-store" }),
    ]);
    if (tRes.ok) {
      const tj = await tRes.json();
      setTableSummary(tj.summary);
      setSeats(tj.seats ?? []);
    }
    if (aRes.ok) {
      const aj = await aRes.json();
      setAiStats(aj);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useRealtime(["tables.updated", "vouchers.updated", "ai.updated"], () => {
    loadAll();
  });

  const zoneBreakdown = useMemo(() => {
    const map = new Map<string, { available: number; total: number }>();
    for (const s of seats) {
      const entry = map.get(s.zone) ?? { available: 0, total: 0 };
      entry.total += 1;
      if (s.status === "available") entry.available += 1;
      map.set(s.zone, entry);
    }
    return Array.from(map.entries()).map(([zone, counts]) => ({
      zone,
      ...counts,
    }));
  }, [seats]);

  const handleQuickVoucher = async () => {
    setNotice(null);
    const res = await fetch("/api/admin/vouchers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ count: 1 }),
    });
    if (res.ok) {
      const json = await res.json();
      const v = json.vouchers?.[0];
      if (v) {
        setQuickVoucher({ code: v.code, qrDataUrl: v.qrDataUrl });
        loadAll();
      }
    }
  };

  const handleClosingReset = async () => {
    if (
      !confirm(
        "Run Closing-Time Reset now? This clears today's walk-in overrides while preserving all tomorrow & future advance reservations."
      )
    ) {
      return;
    }
    const res = await fetch("/api/tables/reset", { method: "POST" });
    if (res.ok) {
      const j = await res.json();
      setNotice(
        `Reset complete: cleared ${j.clearedOverridesCount} override(s), ended ${j.endedStaleReservationsCount} today slot(s), preserved ${j.preservedFutureReservationsCount} future booking(s).`
      );
      loadAll();
    }
  };

  return (
    <AdminShell
      title="Unified Operations Overview"
      subtitle="Control DIPKOP's live WFC workstations and complimentary AI vouchers from one dashboard."
      fitViewport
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

      {/* KPI Cards */}
      <div className="shrink-0 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 mb-4">
        <div className="rounded-2xl bg-white border border-[#E6E4DC] p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-[#54625A]">
            <span>AVAILABLE TABLES</span>
            <Armchair className="w-4 h-4 text-[#46A05A]" />
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold mt-1.5">
            {tableSummary
              ? `${tableSummary.availableCount} / ${tableSummary.totalCount}`
              : "—"}
          </div>
          <div className="text-xs text-[#6B7280] mt-1">
            {tableSummary
              ? `${tableSummary.occupiedCount} occupied · ${tableSummary.reservedCount} reserved`
              : "Loading..."}
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-[#E6E4DC] p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-[#54625A]">
            <span>ACTIVE AI SESSIONS</span>
            <Bot className="w-4 h-4 text-[#1B3A2D]" />
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold mt-1.5">
            {aiStats ? aiStats.activeSessions : "—"}
          </div>
          <div className="text-xs text-[#6B7280] mt-1">
            {aiStats ? `${aiStats.unusedVouchers} unused ready codes` : "..."}
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-[#E6E4DC] p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-[#54625A]">
            <span>TODAY AI SPEND</span>
            <DollarSign className="w-4 h-4 text-[#D49B35]" />
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold mt-1.5">
            {aiStats ? `$${aiStats.dailySpentUsd.toFixed(3)}` : "—"}
          </div>
          <div className="text-xs text-[#6B7280] mt-1">
            {aiStats
              ? `Cap: $${aiStats.dailyCapUsd.toFixed(2)}/day (${aiStats.providerMode})`
              : "..."}
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-[#E6E4DC] p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-[#54625A]">
            <span>PRIVACY PURGES</span>
            <Sparkles className="w-4 h-4 text-[#46A05A]" />
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold mt-1.5">
            {aiStats ? aiStats.purgedSessions : "—"}
          </div>
          <div className="text-xs text-[#6B7280] mt-1">
            Chats &amp; files auto-deleted on expiry
          </div>
        </div>
      </div>

      {/* Main 12-Col Split filling remaining viewport */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-6 min-h-0 flex flex-col rounded-2xl bg-white border border-[#E6E4DC] p-5 shadow-sm justify-between gap-4 lg:overflow-y-auto">
          <div className="space-y-3">
            <h2 className="text-base font-extrabold">Barista Quick Actions</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleQuickVoucher}
                className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#1B3A2D] hover:bg-[#142B21] text-white text-xs font-bold transition shadow-sm"
              >
                <KeyRound className="w-4 h-4" />
                Generate 2h AI Code
              </button>
              <button
                type="button"
                onClick={handleClosingReset}
                className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5] hover:bg-[#EFECE2] text-xs font-bold transition"
              >
                <RotateCcw className="w-4 h-4 text-[#C84B42]" />
                Closing-Time Reset
              </button>
              <Link
                href="/admin/tables"
                className="flex items-center justify-between px-4 py-2.5 rounded-xl border border-[#E6E4DC] hover:border-[#1B3A2D] text-xs font-bold transition"
              >
                <span>Manage Live Seats</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/admin/timeline"
                className="flex items-center justify-between px-4 py-2.5 rounded-xl border border-[#E6E4DC] hover:border-[#1B3A2D] text-xs font-bold transition"
              >
                <span className="flex items-center gap-1.5">
                  <CalendarClock className="w-4 h-4" /> Open Timeline View
                </span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>

          {/* Live Zone Breakdown */}
          <div className="border-t border-[#F0EEE6] pt-3.5 space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wider text-[#54625A]">
              Live Zone Availability
            </div>
            <div className="space-y-2">
              {zoneBreakdown.map((z) => {
                const pct =
                  z.total > 0 ? Math.round((z.available / z.total) * 100) : 0;
                return (
                  <div key={z.zone} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#17231C]">
                        {z.zone}
                      </span>
                      <span className="font-bold text-[#46A05A]">
                        {z.available} / {z.total} open
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[#EFECE2] overflow-hidden">
                      <div
                        className="h-full bg-[#46A05A] rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Instant 2-Hour Voucher & QR Desk */}
        <div className="lg:col-span-6 min-h-0 flex flex-col justify-between rounded-2xl bg-white border border-[#E6E4DC] p-5 shadow-sm gap-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold">
                Instant 2-Hour Voucher &amp; QR Desk
              </h2>
              <p className="text-xs text-[#54625A] mt-0.5">
                Issue single-use meal vouchers without opening a separate screen.
              </p>
            </div>
            <Link
              href="/admin/vouchers"
              className="text-xs font-bold text-[#1B3A2D] hover:underline shrink-0"
            >
              Manage All →
            </Link>
          </div>

          {quickVoucher ? (
            <div className="rounded-2xl bg-[#FAF9F5] border border-[#E6E4DC] p-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-[#46A05A]">
                  New 2-Hour Voucher Ready
                </div>
                <div className="text-2xl font-mono font-extrabold tracking-wider mt-1">
                  {quickVoucher.code}
                </div>
                <p className="text-xs text-[#54625A] mt-1">
                  Hand this code or QR to the customer to activate on{" "}
                  <Link href="/ai" target="_blank" className="underline font-semibold">
                    /ai
                  </Link>
                  .
                </p>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(quickVoucher.code);
                    setNotice(`Copied ${quickVoucher.code} to clipboard.`);
                  }}
                  className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1B3A2D] text-white text-xs font-bold"
                >
                  <Copy className="w-3.5 h-3.5" /> Copy Code
                </button>
              </div>
              <img
                src={quickVoucher.qrDataUrl}
                alt="Voucher QR"
                className="w-28 h-28 rounded-xl border border-[#E6E4DC] bg-white p-1"
              />
            </div>
          ) : (
            <div className="flex-1 min-h-[120px] rounded-2xl bg-[#FAF9F5] border border-dashed border-[#D8D5CB] p-5 flex flex-col items-center justify-center text-center text-xs text-[#54625A] gap-2">
              <KeyRound className="w-6 h-6 text-[#1B3A2D]" />
              <span>
                Click <strong>Generate 2h AI Code</strong> on the left to issue an
                instant voucher with a scannable QR code for your customer.
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs font-bold">
            <Link
              href="/ai"
              target="_blank"
              className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#EBF3EE] text-[#1B3A2D] hover:bg-[#DCEBE1] transition"
            >
              <span>Customer AI Portal</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              href="/admin/vouchers"
              className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-[#E6E4DC] hover:border-[#1B3A2D] transition"
            >
              <span>All Vouchers</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              href="/admin/ai-settings"
              className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-[#E6E4DC] hover:border-[#1B3A2D] transition"
            >
              <span>Spend Guardrails</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
