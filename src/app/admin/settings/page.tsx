"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Clock,
  Coffee,
  ExternalLink,
  MessageCircle,
  RotateCcw,
  Save,
  X,
} from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";

const SAMPLE_SCENARIOS = [
  {
    key: "available",
    label: "T1 · Available Now",
    seat: "T1",
    zone: "Indoor WFC Area",
    window: "starting now",
  },
  {
    key: "upcoming",
    label: "T5 · Available till 17:00",
    seat: "T5",
    zone: "Indoor WFC Area",
    window: "Available till 17:00",
  },
] as const;

export default function AdminSettingsPage() {
  const [form, setForm] = useState({
    cafe_name: "DIPKOP.",
    cafe_subtitle: "Coffee & Matcha",
    whatsapp_number: "6281234567890",
    whatsapp_template:
      "Hi DIPKOP! I would like to book seat {{seat}} ({{zone}}) {{window}}.",
    timezone: "Asia/Jakarta",
    open_hour: 10,
    close_hour: 24,
    default_reservation_hours: 6,
    auto_reset_hour: 24,
  });
  const [sampleKey, setSampleKey] = useState<"available" | "upcoming">("available");
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/settings", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (j.settings) {
          setForm((prev) => ({ ...prev, ...j.settings }));
        }
      });
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const res = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    if (res.ok) {
      setNotice("Saved café & WhatsApp settings.");
    }
  };

  const appendTemplateVar = (token: string) => {
    setForm((prev) => {
      const sep =
        prev.whatsapp_template.length === 0 ||
        prev.whatsapp_template.endsWith(" ")
          ? ""
          : " ";
      return {
        ...prev,
        whatsapp_template: `${prev.whatsapp_template}${sep}${token}`,
      };
    });
  };

  const activeSample =
    SAMPLE_SCENARIOS.find((s) => s.key === sampleKey) ?? SAMPLE_SCENARIOS[0];
  const cleanDigits = form.whatsapp_number.replace(/[^\d]/g, "");
  const renderedMessage = (
    form.whatsapp_template ||
    "Hi {{cafe}}! I would like to book seat {{seat}} ({{zone}}) {{window}}."
  )
    .replaceAll("{{cafe}}", form.cafe_name)
    .replaceAll("{{seat}}", activeSample.seat)
    .replaceAll("{{zone}}", activeSample.zone)
    .replaceAll("{{window}}", activeSample.window)
    .trim();
  const previewWaUrl = `https://wa.me/${cleanDigits}?text=${encodeURIComponent(
    renderedMessage
  )}`;

  const headerRight = (
    <button
      type="submit"
      form="cafe-settings-form"
      className="inline-flex items-center gap-1.5 px-4 py-1.5 min-h-[34px] rounded-xl bg-[#1B3A2D] hover:bg-[#142B21] text-white text-xs font-bold transition shadow-sm"
    >
      <Save className="w-3.5 h-3.5" /> Save Settings
    </button>
  );

  return (
    <AdminShell
      title="Café & Booking Settings"
      subtitle="Configure DIPKOP branding, operating schedule, closing-time reset, and WhatsApp booking links."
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

      <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* Left Column: Structured Configuration Form */}
        <form
          id="cafe-settings-form"
          onSubmit={handleSave}
          className="xl:col-span-7 min-h-0 flex flex-col justify-between gap-4 lg:overflow-y-auto rounded-2xl bg-white border border-[#E6E4DC] p-5 shadow-sm text-xs"
        >
          <div className="space-y-4">
            {/* Group 1: Cafe Identity */}
            <div className="space-y-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#54625A] flex items-center gap-1.5 border-b border-[#F0EEE6] pb-1.5">
                <Coffee className="w-3.5 h-3.5 text-[#1B3A2D]" />
                Café Identity &amp; Branding
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-bold text-[#54625A]">Café Name</span>
                  <input
                    type="text"
                    value={form.cafe_name}
                    onChange={(e) =>
                      setForm({ ...form, cafe_name: e.target.value })
                    }
                    className="w-full min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5] font-semibold"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-bold text-[#54625A]">Subtitle</span>
                  <input
                    type="text"
                    value={form.cafe_subtitle}
                    onChange={(e) =>
                      setForm({ ...form, cafe_subtitle: e.target.value })
                    }
                    className="w-full min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5]"
                  />
                </label>
              </div>
            </div>

            {/* Group 2: Operating Hours & Reservation Policy */}
            <div className="space-y-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#54625A] flex items-center gap-1.5 border-b border-[#F0EEE6] pb-1.5">
                <Clock className="w-3.5 h-3.5 text-[#1B3A2D]" />
                Operating Hours &amp; Reservation Policy
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-bold text-[#54625A]">Local Timezone</span>
                  <input
                    type="text"
                    list="dipkop-tz-presets"
                    value={form.timezone}
                    onChange={(e) =>
                      setForm({ ...form, timezone: e.target.value })
                    }
                    className="w-full min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5]"
                  />
                  <datalist id="dipkop-tz-presets">
                    <option value="Asia/Jakarta" />
                    <option value="Asia/Singapore" />
                    <option value="Asia/Kuala_Lumpur" />
                    <option value="UTC" />
                  </datalist>
                </label>
                <label className="space-y-1">
                  <span className="font-bold text-[#54625A]">
                    Default Reservation Hours
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    value={form.default_reservation_hours}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        default_reservation_hours: Number(e.target.value),
                      })
                    }
                    className="w-full min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5] font-bold"
                  />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="font-bold text-[#54625A]">
                      Open Hour (0–23)
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={23}
                      value={form.open_hour}
                      onChange={(e) =>
                        setForm({ ...form, open_hour: Number(e.target.value) })
                      }
                      className="w-full min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5] font-bold"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-bold text-[#54625A]">
                      Close Hour (1–24)
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={24}
                      value={form.close_hour}
                      onChange={(e) =>
                        setForm({ ...form, close_hour: Number(e.target.value) })
                      }
                      className="w-full min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5] font-bold"
                    />
                  </label>
                </div>
                <label className="space-y-1">
                  <span className="font-bold text-[#54625A]">
                    Auto-Reset Hour (0–24)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={24}
                    value={form.auto_reset_hour}
                    onChange={(e) =>
                      setForm({ ...form, auto_reset_hour: Number(e.target.value) })
                    }
                    className="w-full min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5] font-bold"
                  />
                </label>
              </div>
            </div>

            {/* Group 3: WhatsApp Direct Booking */}
            <div className="space-y-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#54625A] flex items-center gap-1.5 border-b border-[#F0EEE6] pb-1.5">
                <MessageCircle className="w-3.5 h-3.5 text-[#46A05A]" />
                WhatsApp Direct Booking
              </div>
              <label className="block space-y-1">
                <span className="font-bold text-[#54625A]">
                  WhatsApp Number (digits only with country code)
                </span>
                <input
                  type="text"
                  value={form.whatsapp_number}
                  onChange={(e) =>
                    setForm({ ...form, whatsapp_number: e.target.value })
                  }
                  className="w-full min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5] font-mono font-bold"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-bold text-[#54625A]">
                  WhatsApp Pre-Filled Message Template
                </span>
                <textarea
                  rows={3}
                  value={form.whatsapp_template}
                  onChange={(e) =>
                    setForm({ ...form, whatsapp_template: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5]"
                />
              </label>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-[#6B7280] mr-1">
                  Insert variable:
                </span>
                {["{{seat}}", "{{zone}}", "{{window}}", "{{cafe}}"].map(
                  (tok) => (
                    <button
                      key={tok}
                      type="button"
                      onClick={() => appendTemplateVar(tok)}
                      className="px-2 py-0.5 rounded-lg border border-[#D8D5CB] bg-[#FAF9F5] hover:bg-[#EFECE2] font-mono text-[11px] font-semibold text-[#1B3A2D]"
                    >
                      {tok}
                    </button>
                  )
                )}
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-[#F0EEE6] flex items-center justify-between gap-3">
            <span className="text-[11px] text-[#6B7280]">
              Updates apply immediately across the live customer map via SSE.
            </span>
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1B3A2D] hover:bg-[#142B21] text-white font-bold shrink-0"
            >
              <Save className="w-4 h-4" /> Save Settings
            </button>
          </div>
        </form>

        {/* Right Column: Live Previews & Schedule Summary */}
        <div className="xl:col-span-5 min-h-0 flex flex-col gap-3.5 lg:overflow-y-auto">
          {/* 1. Live WhatsApp Booking Preview */}
          <div className="rounded-2xl bg-white border border-[#E6E4DC] p-4 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold flex items-center gap-1.5">
                <MessageCircle className="w-4 h-4 text-[#46A05A]" />
                Live WhatsApp Booking Preview
              </h2>
              <div className="inline-flex rounded-lg bg-[#FAF9F5] border border-[#E6E4DC] p-0.5">
                {SAMPLE_SCENARIOS.map((sc) => (
                  <button
                    key={sc.key}
                    type="button"
                    onClick={() => setSampleKey(sc.key)}
                    className={`px-2 py-1 rounded-md text-[10.5px] font-bold transition ${
                      sampleKey === sc.key
                        ? "bg-[#1B3A2D] text-white"
                        : "text-[#54625A]"
                    }`}
                  >
                    {sc.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Mock WhatsApp Chat Bubble */}
            <div className="rounded-xl overflow-hidden border border-[#D8D5CB] bg-[#EFEAE2]">
              <div className="bg-[#075E54] text-white px-3.5 py-2 flex items-center justify-between text-xs">
                <span className="font-bold">{form.cafe_name || "DIPKOP."}</span>
                <span className="font-mono text-[11px] text-white/80">
                  +{cleanDigits || "—"}
                </span>
              </div>
              <div className="p-3.5 flex justify-end">
                <div className="max-w-[90%] rounded-xl rounded-tr-none bg-[#D9FDD3] border border-[#BEE5B8] px-3 py-2 text-xs text-[#111B21] shadow-sm">
                  {renderedMessage}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px] bg-[#FAF9F5] border border-[#E6E4DC] rounded-xl px-3 py-2">
              <span className="font-mono text-[#54625A] truncate">
                {previewWaUrl}
              </span>
              <a
                href={previewWaUrl}
                target="_blank"
                rel="noreferrer"
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#46A05A] text-white font-bold hover:bg-[#3A8448]"
              >
                Test Link <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          {/* 2. Schedule & Auto-Reset Policy Summary */}
          <div className="rounded-2xl bg-white border border-[#E6E4DC] p-4 shadow-sm space-y-2.5">
            <h2 className="text-sm font-extrabold flex items-center gap-1.5">
              <RotateCcw className="w-4 h-4 text-[#C84B42]" />
              Schedule &amp; Auto-Reset Summary
            </h2>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl bg-[#FAF9F5] border border-[#E6E4DC] p-2.5">
                <div className="text-[10px] uppercase font-bold text-[#6B7280]">
                  Operating Window
                </div>
                <div className="font-extrabold text-sm mt-0.5">
                  {String(form.open_hour).padStart(2, "0")}:00 –{" "}
                  {String(form.close_hour).padStart(2, "0")}:00
                </div>
              </div>
              <div className="rounded-xl bg-[#FAF9F5] border border-[#E6E4DC] p-2.5">
                <div className="text-[10px] uppercase font-bold text-[#6B7280]">
                  Default Booking
                </div>
                <div className="font-extrabold text-sm mt-0.5">
                  {form.default_reservation_hours} hour(s)
                </div>
              </div>
              <div className="rounded-xl bg-[#FAF9F5] border border-[#E6E4DC] p-2.5">
                <div className="text-[10px] uppercase font-bold text-[#6B7280]">
                  Timezone
                </div>
                <div className="font-bold mt-0.5 truncate">{form.timezone}</div>
              </div>
              <div className="rounded-xl bg-[#FAF9F5] border border-[#E6E4DC] p-2.5">
                <div className="text-[10px] uppercase font-bold text-[#6B7280]">
                  Daily Closing Reset
                </div>
                <div className="font-extrabold text-sm mt-0.5">
                  {String(form.auto_reset_hour).padStart(2, "0")}:00
                </div>
              </div>
            </div>
            <p className="text-[11px] text-[#54625A] leading-relaxed">
              At closing reset, manual walk-in overrides are cleared so seats
              return to Available while tomorrow &amp; future advance bookings remain
              intact.
            </p>
          </div>

          {/* 3. Live Header Brand Preview */}
          <div className="flex-1 rounded-2xl bg-[#EBF3EE]/75 border border-[#CFE2D5] p-4 flex flex-col justify-between gap-3">
            <div>
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#2D4B3C] mb-2">
                Customer Header Preview
              </div>
              <div className="rounded-xl bg-[#FAF9F5] border border-[#CFE2D5] px-4 py-2.5 flex items-center justify-between gap-3">
                <div>
                  <div className="text-lg font-black tracking-tight text-[#17231C] leading-none">
                    {form.cafe_name || "DIPKOP."}
                  </div>
                  <div className="text-[11px] font-medium text-[#54625A] mt-0.5">
                    {form.cafe_subtitle || "Coffee & Matcha"}
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#17231C]">
                  <span className="w-2 h-2 rounded-full bg-[#459754]" />
                  Live Table Availability
                </span>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 text-xs font-bold">
              <Link
                href="/"
                target="_blank"
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#CFE2D5] text-[#1B3A2D] hover:bg-[#FAF9F5]"
              >
                Customer Map <ExternalLink className="w-3.5 h-3.5" />
              </Link>
              <Link
                href="/ai"
                target="_blank"
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#1B3A2D] text-white hover:bg-[#142B21]"
              >
                AI Portal <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
