"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Ban,
  Clock,
  Copy,
  KeyRound,
  Plus,
  QrCode,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import type { VoucherRow } from "@/lib/db/types";
import { useRealtime } from "@/lib/realtime/useRealtime";

interface VoucherWithQr extends VoucherRow {
  qrDataUrl: string | null;
}

const STATUS_BADGE: Record<VoucherRow["status"], string> = {
  unused: "bg-blue-50 text-blue-700 border-blue-200",
  active: "bg-emerald-50 text-emerald-700 border-emerald-200",
  expired: "bg-stone-100 text-stone-600 border-stone-200",
  unused_expired: "bg-stone-100 text-stone-500 border-stone-200",
  revoked: "bg-red-50 text-red-700 border-red-200",
};

const VOUCHER_PRESETS = [
  { label: "2h Meal ($0.75)", duration: 120, spend: 0.75, text: "Meal WFC 2h Pass" },
  { label: "4h WFC ($1.25)", duration: 240, spend: 1.25, text: "Extended WFC 4h Pass" },
  { label: "6h Premium ($1.50)", duration: 360, spend: 1.5, text: "Premium Workstation 6h Pass" },
];

export default function AdminVouchersPage() {
  const [vouchers, setVouchers] = useState<VoucherWithQr[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [count, setCount] = useState(1);
  const [durationMinutes, setDurationMinutes] = useState(120);
  const [unusedExpiryHours, setUnusedExpiryHours] = useState(48);
  const [maxSpendUsd, setMaxSpendUsd] = useState(0.75);
  const [label, setLabel] = useState("Meal WFC 2h Pass");
  const [creating, setCreating] = useState(false);
  const [latestGenerated, setLatestGenerated] = useState<VoucherWithQr | null>(
    null
  );
  const [qrModal, setQrModal] = useState<VoucherWithQr | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadVouchers = useCallback(async () => {
    const res = await fetch("/api/admin/vouchers", { cache: "no-store" });
    if (!res.ok) return;
    const json = await res.json();
    setVouchers(json.vouchers ?? []);
  }, []);

  useEffect(() => {
    loadVouchers();
  }, [loadVouchers]);

  useRealtime(["vouchers.updated"], () => {
    loadVouchers();
  });

  const counts = useMemo(() => {
    let active = 0;
    let unused = 0;
    let expired = 0;
    let revoked = 0;
    for (const v of vouchers) {
      if (v.status === "active") active++;
      else if (v.status === "unused") unused++;
      else if (v.status === "expired" || v.status === "unused_expired") expired++;
      else if (v.status === "revoked") revoked++;
    }
    return {
      ALL: vouchers.length,
      active,
      unused,
      expired,
      revoked,
    };
  }, [vouchers]);

  const filteredVouchers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return vouchers.filter((v) => {
      if (statusFilter === "expired") {
        if (v.status !== "expired" && v.status !== "unused_expired") return false;
      } else if (statusFilter !== "ALL" && v.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        v.code.toLowerCase().includes(q) ||
        (v.label ?? "").toLowerCase().includes(q)
      );
    });
  }, [vouchers, statusFilter, searchQuery]);

  const previewVoucher = latestGenerated ?? vouchers[0] ?? null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/vouchers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          count,
          durationMinutes,
          unusedExpiryHours,
          maxSpendUsd,
          label,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setNotice(json.error || "Failed to generate voucher(s)");
        return;
      }
      const created: VoucherWithQr[] = json.vouchers ?? [];
      if (created.length > 0) {
        setLatestGenerated(created[0]);
        setNotice(
          created.length === 1
            ? `Generated ${created[0].code} (${created[0].duration_minutes}m).`
            : `Generated ${created.length} voucher codes.`
        );
      }
      await loadVouchers();
    } finally {
      setCreating(false);
    }
  };

  const handleExtend = async (id: string, extraMinutes: number) => {
    const res = await fetch(`/api/admin/vouchers/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "extend", extraMinutes }),
    });
    if (res.ok) {
      setNotice(`Extended voucher by +${extraMinutes} minutes.`);
      await loadVouchers();
    }
  };

  const handleRevoke = async (v: VoucherWithQr) => {
    if (
      !confirm(
        `Revoke ${v.code}? This immediately logs out any active user and purges all their chat history and uploaded files.`
      )
    ) {
      return;
    }
    const res = await fetch(`/api/admin/vouchers/${v.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "revoke" }),
    });
    if (res.ok) {
      setNotice(`Revoked ${v.code} and purged session data.`);
      await loadVouchers();
    }
  };

  const headerRight = (
    <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
      <span className="px-2.5 py-1 rounded-xl bg-[#EBF3EE] text-[#2E723E] border border-[#CFE2D5]">
        Active: <strong>{counts.active}</strong>
      </span>
      <span className="px-2.5 py-1 rounded-xl bg-blue-50 text-blue-700 border border-blue-200">
        Unused: <strong>{counts.unused}</strong>
      </span>
      <span className="px-2.5 py-1 rounded-xl bg-[#FAF9F5] text-[#54625A] border border-[#E6E4DC]">
        Total: <strong>{counts.ALL}</strong>
      </span>
    </div>
  );

  return (
    <AdminShell
      title="AI Access Code Manager"
      subtitle="Generate single or batch meal vouchers, inspect live spend, extend active sessions, or revoke & purge immediately."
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

      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left Section: ONE unified generator + pass preview panel matching AI Spend & Limits */}
        <div className="lg:col-span-4 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 lg:overflow-y-auto rounded-2xl bg-white border border-[#E6E4DC] p-5 shadow-sm flex flex-col justify-between gap-4">
            <form onSubmit={handleCreate} className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-[#46A05A]" />
                  Generate Access Codes
                </h2>
              </div>

              {/* 1-Click Presets */}
              <div className="flex flex-wrap gap-1.5">
                {VOUCHER_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => {
                      setDurationMinutes(p.duration);
                      setMaxSpendUsd(p.spend);
                      setLabel(p.text);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                      durationMinutes === p.duration && maxSpendUsd === p.spend
                        ? "bg-[#1B3A2D] text-white border-[#1B3A2D]"
                        : "bg-[#FAF9F5] border-[#D8D5CB] text-[#4B5851] hover:bg-[#EFECE2]"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="font-semibold text-[#54625A]">Count (1–50)</span>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={count}
                    onChange={(e) => setCount(Number(e.target.value))}
                    className="w-full min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5] font-bold"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[#54625A]">
                    Duration (mins)
                  </span>
                  <input
                    type="number"
                    min={10}
                    max={1440}
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Number(e.target.value))}
                    className="w-full min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5] font-bold"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[#54625A]">
                    Unused Expiry (h)
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={720}
                    value={unusedExpiryHours}
                    onChange={(e) => setUnusedExpiryHours(Number(e.target.value))}
                    className="w-full min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5] font-bold"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[#54625A]">Max Spend ($)</span>
                  <input
                    type="number"
                    step="0.05"
                    min={0.05}
                    max={50}
                    value={maxSpendUsd}
                    onChange={(e) => setMaxSpendUsd(Number(e.target.value))}
                    className="w-full min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5] font-bold"
                  />
                </label>
                <label className="col-span-2 space-y-1">
                  <span className="font-semibold text-[#54625A]">
                    Campaign / Label
                  </span>
                  <input
                    type="text"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    className="w-full min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5]"
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={creating}
                className="w-full inline-flex items-center justify-center gap-1.5 min-h-[38px] py-2 px-4 rounded-xl bg-[#1B3A2D] hover:bg-[#142B21] text-white text-xs font-bold transition shadow-sm"
              >
                <Plus className="w-4 h-4" />
                Generate Code{count > 1 ? `s (${count})` : ""}
              </button>
            </form>

            {/* Bottom Integrated Pass Preview / Session Rules inside the same left card */}
            <div className="border-t border-[#F0EEE6] pt-3.5 space-y-2.5">
              {previewVoucher ? (
                <div className="rounded-xl bg-[#FAF9F5] border border-[#E6E4DC] p-3 flex items-center gap-3">
                  {previewVoucher.qrDataUrl && (
                    <button
                      type="button"
                      onClick={() => setQrModal(previewVoucher)}
                      className="shrink-0 rounded-lg border border-[#E6E4DC] bg-white p-1 hover:border-[#1B3A2D] transition"
                      title="Expand QR"
                    >
                      <img
                        src={previewVoucher.qrDataUrl}
                        alt={previewVoucher.code}
                        className="w-16 h-16"
                      />
                    </button>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#46A05A]">
                      {latestGenerated ? "Latest Generated Pass" : "Quick Pass Preview"}
                    </div>
                    <div className="font-mono font-extrabold text-sm text-[#17231C] truncate">
                      {previewVoucher.code}
                    </div>
                    <div className="text-[11px] text-[#54625A] truncate">
                      {previewVoucher.duration_minutes}m · Cap $
                      {Number(previewVoucher.max_spend_usd).toFixed(2)}
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(previewVoucher.code);
                          setNotice(`Copied ${previewVoucher.code} to clipboard.`);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#1B3A2D] text-white text-[10.5px] font-bold"
                      >
                        <Copy className="w-3 h-3" /> Copy
                      </button>
                      {previewVoucher.qrDataUrl && (
                        <button
                          type="button"
                          onClick={() => setQrModal(previewVoucher)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#D8D5CB] bg-white text-[10.5px] font-bold"
                        >
                          <QrCode className="w-3 h-3" /> Expand QR
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ) : null}

              <div className="rounded-xl bg-[#EBF3EE]/70 border border-[#CFE2D5] px-3 py-2.5 text-[11px] text-[#2D4B3C] space-y-1">
                <div className="font-bold text-[#1B3A2D] flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#46A05A]" />
                  Voucher Isolation Guarantees
                </div>
                <p className="leading-relaxed">
                  Single-use activation, one active browser session per code,
                  server-enforced countdown, and automatic chat &amp; file wipe on expiry.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Section: Covers the entire right screen */}
        <div className="lg:col-span-8 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 rounded-2xl bg-white border border-[#E6E4DC] shadow-sm flex flex-col overflow-hidden">
            {/* Toolbar: Filter Tabs + Search */}
            <div className="shrink-0 px-4 py-3 border-b border-[#E6E4DC] bg-[#FAF9F5]/80 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ["ALL", "All", counts.ALL],
                    ["unused", "Unused", counts.unused],
                    ["active", "Active", counts.active],
                    ["expired", "Expired", counts.expired],
                    ["revoked", "Revoked", counts.revoked],
                  ] as const
                ).map(([key, labelText, cnt]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setStatusFilter(key)}
                    className={`min-h-[32px] px-3 py-1 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
                      statusFilter === key
                        ? "bg-[#1B3A2D] text-white"
                        : "bg-white border border-[#D8D5CB] text-[#4B5851] hover:bg-[#EFECE2]"
                    }`}
                  >
                    <span>{labelText}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                        statusFilter === key
                          ? "bg-white/20 text-white"
                          : "bg-[#FAF9F5] text-[#6B7280]"
                      }`}
                    >
                      {cnt}
                    </span>
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-56">
                <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search code or label..."
                  className="w-full min-h-[32px] pl-8 pr-3 py-1 rounded-xl border border-[#D8D5CB] bg-white text-xs"
                />
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 min-h-0 overflow-y-auto">
              {filteredVouchers.length === 0 ? (
                <div className="h-full min-h-[220px] flex flex-col items-center justify-center p-8 text-center text-xs text-[#6B7280]">
                  <KeyRound className="w-7 h-7 text-[#9CA3AF] mb-2" />
                  No access codes match this filter.
                </div>
              ) : (
                <>
                  {/* Mobile Cards (< md) */}
                  <div className="md:hidden p-3 space-y-3">
                    {filteredVouchers.map((v) => {
                      const remMin = v.expires_at
                        ? Math.max(
                            0,
                            Math.round(
                              (new Date(v.expires_at).getTime() - Date.now()) / 60_000
                            )
                          )
                        : null;
                      return (
                        <div
                          key={v.id}
                          className="rounded-2xl bg-[#FAF9F5] border border-[#E6E4DC] p-3.5 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="font-mono font-extrabold text-sm text-[#17231C] flex items-center gap-1.5">
                                <KeyRound className="w-3.5 h-3.5 text-[#1B3A2D]" />
                                {v.code}
                              </div>
                              <div className="text-[11px] text-[#6B7280] mt-0.5">
                                {v.label || "Standard Voucher"}
                              </div>
                            </div>
                            <span
                              className={`inline-block px-2.5 py-0.5 rounded-full border text-[11px] font-bold uppercase ${
                                STATUS_BADGE[v.status]
                              }`}
                            >
                              {v.status}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-2 text-xs bg-white rounded-xl p-2.5 border border-[#E6E4DC]">
                            <div>
                              <div className="text-[10px] uppercase text-[#6B7280] font-semibold">
                                Duration
                              </div>
                              <div className="font-bold">{v.duration_minutes} mins</div>
                              {v.status === "active" && remMin !== null && (
                                <div className="text-[11px] text-[#46A05A] font-bold">
                                  {remMin}m left
                                </div>
                              )}
                            </div>
                            <div>
                              <div className="text-[10px] uppercase text-[#6B7280] font-semibold">
                                Spend Used
                              </div>
                              <div className="font-mono font-bold">
                                ${Number(v.spent_usd).toFixed(4)} / $
                                {Number(v.max_spend_usd).toFixed(2)}
                              </div>
                              <div className="text-[11px] text-[#6B7280]">
                                {v.request_count} reqs
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-2">
                            {v.qrDataUrl && (
                              <button
                                type="button"
                                onClick={() => setQrModal(v)}
                                className="flex-1 min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 rounded-xl border border-[#D8D5CB] bg-white hover:bg-[#EFECE2] text-xs font-bold"
                              >
                                <QrCode className="w-3.5 h-3.5" /> QR
                              </button>
                            )}
                            {(v.status === "unused" || v.status === "active") && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleExtend(v.id, 60)}
                                  className="flex-1 min-h-[36px] px-3 rounded-xl bg-[#EBF3EE] text-[#1B3A2D] text-xs font-bold hover:bg-[#DCEBE1]"
                                >
                                  +1h
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRevoke(v)}
                                  className="flex-1 min-h-[36px] inline-flex items-center justify-center gap-1 px-3 rounded-xl bg-red-50 text-red-700 text-xs font-bold hover:bg-red-100"
                                >
                                  <Ban className="w-3.5 h-3.5" /> Revoke
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop Table (>= md) with Sticky Header */}
                  <table className="hidden md:table w-full text-left text-xs">
                    <thead className="sticky top-0 z-10 bg-[#FAF9F5] border-b border-[#E6E4DC] text-[#54625A] uppercase text-[10px]">
                      <tr>
                        <th className="pl-3.5 pr-2 py-2.5">Code &amp; Label</th>
                        <th className="px-2 py-2.5">Status</th>
                        <th className="px-2 py-2.5">Duration</th>
                        <th className="px-2 py-2.5">Spend</th>
                        <th className="pl-2 pr-3.5 py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0EEE6]">
                      {filteredVouchers.map((v) => {
                        const remMin = v.expires_at
                          ? Math.max(
                              0,
                              Math.round(
                                (new Date(v.expires_at).getTime() - Date.now()) /
                                  60_000
                              )
                            )
                          : null;
                        const cap = Math.max(0.01, Number(v.max_spend_usd));
                        const pct = Math.min(
                          100,
                          Math.round((Number(v.spent_usd) / cap) * 100)
                        );
                        return (
                          <tr key={v.id} className="hover:bg-[#FAF9F5]">
                            <td className="pl-3.5 pr-2 py-2.5">
                              <div className="font-mono font-extrabold text-[12.5px] text-[#17231C] flex items-center gap-1 whitespace-nowrap">
                                <KeyRound className="w-3.5 h-3.5 text-[#1B3A2D] shrink-0" />
                                <span>{v.code}</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard.writeText(v.code);
                                    setNotice(`Copied ${v.code} to clipboard.`);
                                  }}
                                  title="Copy code"
                                  aria-label={`Copy ${v.code}`}
                                  className="p-1 rounded-md text-[#6B7280] hover:text-[#1B3A2D] hover:bg-[#EFECE2] transition"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                              </div>
                              <div className="text-[10.5px] text-[#6B7280] truncate max-w-[150px] xl:max-w-[210px]">
                                {v.label || "Standard Voucher"}
                              </div>
                            </td>
                            <td className="px-2 py-2.5 whitespace-nowrap">
                              <span
                                className={`inline-block px-2 py-0.5 rounded-full border text-[9.5px] font-bold uppercase ${
                                  STATUS_BADGE[v.status]
                                }`}
                              >
                                {v.status}
                              </span>
                              {v.purged_at && (
                                <div className="text-[10px] text-[#6B7280] mt-0.5">
                                  Purged ✓
                                </div>
                              )}
                            </td>
                            <td className="px-2 py-2.5 whitespace-nowrap">
                              <div className="font-semibold text-[11.5px]">
                                {v.duration_minutes}m
                              </div>
                              {v.status === "active" && remMin !== null && (
                                <div className="text-[10px] text-[#46A05A] font-bold flex items-center gap-0.5">
                                  <Clock className="w-2.5 h-2.5" /> {remMin}m
                                </div>
                              )}
                            </td>
                            <td className="px-2 py-2.5 whitespace-nowrap">
                              <div className="font-mono font-bold text-[11px]">
                                ${Number(v.spent_usd).toFixed(2)} / $
                                {Number(v.max_spend_usd).toFixed(2)}
                              </div>
                              <div className="mt-1 h-1.5 w-20 rounded-full bg-[#EFECE2] overflow-hidden">
                                <div
                                  className="h-full bg-[#46A05A] rounded-full"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <div className="text-[10px] text-[#6B7280] mt-0.5">
                                {v.request_count} reqs
                              </div>
                            </td>
                            <td className="pl-2 pr-3.5 py-2.5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center justify-end gap-1 text-[11px]">
                                {v.qrDataUrl && (
                                  <button
                                    type="button"
                                    onClick={() => setQrModal(v)}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#D8D5CB] hover:bg-[#EFECE2] font-semibold"
                                  >
                                    <QrCode className="w-3 h-3" /> QR
                                  </button>
                                )}
                                {(v.status === "unused" || v.status === "active") && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleExtend(v.id, 60)}
                                      className="px-2 py-1 rounded-lg bg-[#EBF3EE] text-[#1B3A2D] font-bold hover:bg-[#DCEBE1]"
                                    >
                                      +1h
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleRevoke(v)}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-red-50 text-red-700 font-bold hover:bg-red-100"
                                    >
                                      <Ban className="w-3 h-3" /> Revoke
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* QR Code Modal */}
      {qrModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setQrModal(null)}
        >
          <div
            className="w-full max-w-xs rounded-2xl bg-white border border-[#E6E4DC] p-6 text-center shadow-xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center">
              <span className="text-xs font-bold uppercase text-[#54625A]">
                Customer AI Pass
              </span>
              <button type="button" onClick={() => setQrModal(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            {qrModal.qrDataUrl && (
              <img
                src={qrModal.qrDataUrl}
                alt={qrModal.code}
                className="w-44 h-44 mx-auto rounded-xl border border-[#E6E4DC]"
              />
            )}
            <div className="text-xl font-mono font-extrabold tracking-wider">
              {qrModal.code}
            </div>
            <p className="text-xs text-[#54625A]">
              {qrModal.duration_minutes} mins · Cap $
              {Number(qrModal.max_spend_usd).toFixed(2)}
            </p>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(qrModal.code);
                setNotice(`Copied ${qrModal.code} to clipboard.`);
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#1B3A2D] text-white text-xs font-bold"
            >
              <Copy className="w-3.5 h-3.5" /> Copy Code
            </button>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
