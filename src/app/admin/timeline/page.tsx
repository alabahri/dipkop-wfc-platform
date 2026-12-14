"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  FastForward,
  Plus,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import type { SeatRow } from "@/lib/db/types";
import { useRealtime } from "@/lib/realtime/useRealtime";
import type { TimelineBlock } from "@/lib/tables/availability";
import { zonedDateTimeToUtcIso } from "@/lib/tables/time";

interface TimelinePayload {
  date: string;
  todayYmd: string;
  isToday: boolean;
  timezone: string;
  openHour: number;
  closeHour: number;
  defaultReservationHours: number;
  nowMinutes: number | null;
  seats: SeatRow[];
  blocks: TimelineBlock[];
}

const BLOCK_STYLES: Record<TimelineBlock["blockStatus"], string> = {
  ended: "bg-[#6F7C8C] text-white",
  occupied: "bg-[#BF442C] text-white",
  upcoming: "bg-[#B88826] text-white",
};

function addDaysYmd(ymd: string, delta: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return dt.toISOString().slice(0, 10);
}

function formatReadableDate(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

export default function AdminTimelinePage() {
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [data, setData] = useState<TimelinePayload | null>(null);
  const [zoneFilter, setZoneFilter] = useState<string>("ALL");
  const [viewSpan, setViewSpan] = useState<"full" | "peak" | "24h">("full");
  const [userPickedSpan, setUserPickedSpan] = useState(false);

  // Modal state for existing block
  const [activeBlock, setActiveBlock] = useState<TimelineBlock | null>(null);

  // Modal state for new booking on empty slot
  const [newBookingSeat, setNewBookingSeat] = useState<SeatRow | null>(null);
  const [newCustomer, setNewCustomer] = useState("");
  const [newStartHour, setNewStartHour] = useState(12);
  const [newDurationHours, setNewDurationHours] = useState(6);
  const [newError, setNewError] = useState<string | null>(null);

  const loadTimeline = useCallback(async (dateOverride?: string) => {
    const target = dateOverride ?? selectedDate;
    const qs = target ? `?date=${target}` : "";
    const res = await fetch(`/api/tables/timeline${qs}`, { cache: "no-store" });
    if (!res.ok) return;
    const json: TimelinePayload = await res.json();
    setData(json);
    if (!userPickedSpan) {
      const openH = json.openHour ?? 10;
      const hasEarlyBlocks = json.blocks.some((b) => b.startMinutes < openH * 60);
      const isBeforeOpen =
        json.nowMinutes !== null && json.nowMinutes < openH * 60;
      if (hasEarlyBlocks || isBeforeOpen) {
        setViewSpan("24h");
      }
    }
    if (!selectedDate) {
      setSelectedDate(json.date);
    }
  }, [selectedDate, userPickedSpan]);

  useEffect(() => {
    loadTimeline();
  }, [loadTimeline]);

  useRealtime(["tables.updated"], () => {
    loadTimeline();
  });

  const startHour =
    viewSpan === "peak" ? 12 : viewSpan === "24h" ? 0 : (data?.openHour ?? 10);
  const endHour =
    viewSpan === "peak" ? 18 : viewSpan === "24h" ? 24 : (data?.closeHour ?? 24);
  const startMin = startHour * 60;
  const endMin = endHour * 60;
  const totalSpanMin = Math.max(60, endMin - startMin);

  const hourTicks = useMemo(() => {
    const arr: number[] = [];
    for (let h = startHour; h <= endHour; h++) {
      arr.push(h);
    }
    return arr;
  }, [startHour, endHour]);

  const zones = useMemo(() => {
    if (!data) return ["ALL"];
    return ["ALL", ...Array.from(new Set(data.seats.map((s) => s.zone)))];
  }, [data]);

  const filteredSeats = useMemo(() => {
    if (!data) return [];
    if (zoneFilter === "ALL") return data.seats;
    return data.seats.filter((s) => s.zone === zoneFilter);
  }, [data, zoneFilter]);

  const handleBlockAction = async (
    action: "check_in" | "end_early" | "extend" | "cancel",
    extraMinutes?: number
  ) => {
    if (!activeBlock) return;
    const res = await fetch(`/api/tables/reservations/${activeBlock.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, extraMinutes }),
    });
    if (res.ok) {
      setActiveBlock(null);
      await loadTimeline();
    }
  };

  const handleCreateSlotBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBookingSeat || !data || !newCustomer.trim()) return;
    setNewError(null);
    const startAtIso = zonedDateTimeToUtcIso(
      data.date,
      newStartHour,
      0,
      data.timezone
    );

    const res = await fetch("/api/tables/reservations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        seatId: newBookingSeat.id,
        customerName: newCustomer.trim(),
        startAt: startAtIso,
        durationMinutes: newDurationHours * 60,
        status: "reserved",
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setNewError(json.error || "Could not save booking");
      return;
    }
    setNewBookingSeat(null);
    setNewCustomer("");
    await loadTimeline();
  };

  const nowLeftPct =
    data?.nowMinutes !== null &&
    data?.nowMinutes !== undefined &&
    data.nowMinutes >= startMin &&
    data.nowMinutes <= endMin
      ? ((data.nowMinutes - startMin) / totalSpanMin) * 100
      : null;

  const nowLabel =
    data?.nowMinutes !== null && data?.nowMinutes !== undefined
      ? `${String(Math.floor(data.nowMinutes / 60)).padStart(2, "0")}:${String(
          data.nowMinutes % 60
        ).padStart(2, "0")}`
      : null;

  const headerRight = (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => {
            const d = addDaysYmd(data?.date ?? selectedDate, -1);
            setSelectedDate(d);
            loadTimeline(d);
          }}
          aria-label="Previous day"
          className="w-8 h-8 flex items-center justify-center rounded-xl bg-white border border-[#D8D5CB] hover:bg-[#EFECE2]"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <input
          type="date"
          value={data?.date ?? selectedDate}
          onChange={(e) => {
            setSelectedDate(e.target.value);
            loadTimeline(e.target.value);
          }}
          className="h-8 px-2.5 rounded-xl bg-white border border-[#D8D5CB] text-xs font-bold"
        />
        <button
          type="button"
          onClick={() => {
            const d = addDaysYmd(data?.date ?? selectedDate, 1);
            setSelectedDate(d);
            loadTimeline(d);
          }}
          aria-label="Next day"
          className="w-8 h-8 flex items-center justify-center rounded-xl bg-white border border-[#D8D5CB] hover:bg-[#EFECE2]"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
        {data && !data.isToday && (
          <button
            type="button"
            onClick={() => {
              setSelectedDate(data.todayYmd);
              loadTimeline(data.todayYmd);
            }}
            className="h-8 px-3 rounded-xl bg-[#1B3A2D] text-white text-xs font-bold"
          >
            Today
          </button>
        )}
      </div>

      <div className="inline-flex rounded-xl bg-[#FAF9F5] border border-[#D8D5CB] p-0.5">
        <button
          type="button"
          onClick={() => {
            setUserPickedSpan(true);
            setViewSpan("24h");
          }}
          className={`h-7 px-2.5 rounded-lg text-[11px] font-bold transition ${
            viewSpan === "24h" ? "bg-[#1B3A2D] text-white" : "text-[#4B5851]"
          }`}
        >
          00:00–24:00
        </button>
        <button
          type="button"
          onClick={() => {
            setUserPickedSpan(true);
            setViewSpan("full");
          }}
          className={`h-7 px-2.5 rounded-lg text-[11px] font-bold transition ${
            viewSpan === "full" ? "bg-[#1B3A2D] text-white" : "text-[#4B5851]"
          }`}
        >
          10:00–24:00
        </button>
        <button
          type="button"
          onClick={() => {
            setUserPickedSpan(true);
            setViewSpan("peak");
          }}
          className={`h-7 px-2.5 rounded-lg text-[11px] font-bold transition ${
            viewSpan === "peak" ? "bg-[#1B3A2D] text-white" : "text-[#4B5851]"
          }`}
        >
          12:00–18:00
        </button>
      </div>
    </div>
  );

  return (
    <AdminShell
      title="Daily & Multi-Day Reservation Schedule"
      subtitle="Inspect today and advance bookings — click empty tracks to book or click any block to manage."
      fitViewport
      headerRight={headerRight}
    >
      {/* Dark Gantt Timeline Card */}
      <div className="flex-1 min-h-0 rounded-2xl bg-[#1A1B1A] text-[#F3F4F6] border border-[#2C2E2C] px-4 py-3 sm:px-5 sm:py-3.5 shadow-xl flex flex-col">
        {/* Header + Dark Zone Filter Pills */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-white/10">
          <div>
            <h2 className="text-sm sm:text-base font-semibold text-white leading-tight">
              Daily reservation schedule
            </h2>
            <p className="text-[11px] text-[#9CA3AF] mt-0.5">
              {data ? formatReadableDate(data.date) : "Loading..."} ·{" "}
              {data?.blocks.length ?? 0} live booking(s)
              {data?.isToday && nowLeftPct === null
                ? ` · Outside ${String(startHour).padStart(2, "0")}:00–${String(endHour).padStart(2, "0")}:00`
                : ""}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {zones.map((z) => (
              <button
                key={z}
                type="button"
                onClick={() => setZoneFilter(z)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                  zoneFilter === z
                    ? "bg-[#439753] text-white shadow-sm"
                    : "bg-[#262926] text-[#D1D5DB] hover:bg-[#303430]"
                }`}
              >
                {z === "ALL" ? "All Tables" : z}
              </button>
            ))}
          </div>
        </div>

        {/* Gantt Body */}
        <div className="flex-1 min-h-0 mt-2.5 overflow-x-auto flex flex-col">
          <div className="min-w-[600px] w-full flex-1 min-h-0 flex flex-col">
            {/* Pinned Hour Header Row */}
            <div className="shrink-0 flex items-center mb-1.5">
              <div className="w-12 sm:w-16 shrink-0 sticky left-0 z-10 bg-[#1A1B1A]" />
              <div className="flex-1 relative h-5">
                {hourTicks.map((h, idx) => {
                  const step =
                    hourTicks.length > 18 ? 4 : hourTicks.length > 10 ? 2 : 1;
                  const showLabel =
                    idx % step === 0 || idx === hourTicks.length - 1;
                  if (!showLabel) return null;
                  const pct = ((h * 60 - startMin) / totalSpanMin) * 100;
                  const alignClass =
                    idx === 0
                      ? "translate-x-0"
                      : idx === hourTicks.length - 1
                      ? "-translate-x-full"
                      : "-translate-x-1/2";
                  return (
                    <div
                      key={h}
                      style={{ left: `${pct}%` }}
                      className={`absolute ${alignClass} text-[11px] sm:text-xs text-[#D1D5DB] font-medium whitespace-nowrap`}
                    >
                      {String(h).padStart(2, "0")}:00
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Adaptive Rows Container + Continuous Vertical Gridlines + Red Dashed "Now" Line */}
            <div className="flex-1 min-h-0 lg:overflow-y-auto relative flex flex-col gap-1 pr-0.5">
              {/* Continuous vertical gridlines spanning cleanly across rows */}
              <div className="absolute inset-0 flex pointer-events-none z-0">
                <div className="w-12 sm:w-16 shrink-0" />
                <div className="flex-1 relative">
                  {hourTicks.map((h) => {
                    const pct = ((h * 60 - startMin) / totalSpanMin) * 100;
                    return (
                      <div
                        key={h}
                        style={{ left: `${pct}%` }}
                        className="absolute inset-y-0 border-l border-white/10"
                      />
                    );
                  })}
                </div>
              </div>

              {nowLeftPct !== null && (
                <div className="absolute inset-0 flex pointer-events-none z-20">
                  <div className="w-12 sm:w-16 shrink-0" />
                  <div className="flex-1 relative">
                    <div
                      style={{ left: `${nowLeftPct}%` }}
                      className="absolute inset-y-0"
                    >
                      <div className="h-full border-l-[2px] border-dashed border-[#DF5645]" />
                    </div>
                  </div>
                </div>
              )}

              {filteredSeats.map((seat) => {
                const rowBlocks = (data?.blocks ?? []).filter(
                  (b) => b.seatId === seat.id
                );

                return (
                  <div
                    key={seat.id}
                    className="flex items-center relative z-10 h-9 lg:h-auto lg:flex-1 lg:min-h-[22px] lg:max-h-[44px]"
                  >
                    <div className="w-12 sm:w-16 shrink-0 sticky left-0 z-10 bg-[#1A1B1A] text-xs sm:text-sm font-semibold text-[#E5E7EB] pr-2">
                      {seat.code}
                    </div>

                    {/* Track */}
                    <div
                      onClick={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const ratio = (e.clientX - rect.left) / rect.width;
                        const clickedMin = startMin + ratio * totalSpanMin;
                        const clickedHr = Math.max(
                          startHour,
                          Math.min(endHour - 1, Math.floor(clickedMin / 60))
                        );
                        setNewStartHour(clickedHr);
                        setNewDurationHours(data?.defaultReservationHours ?? 6);
                        setNewBookingSeat(seat);
                      }}
                      className="flex-1 h-full rounded-md sm:rounded-lg bg-[#212921] relative overflow-hidden cursor-pointer hover:bg-[#273127] transition group"
                    >
                      {/* Hover hint */}
                      <span className="opacity-0 group-hover:opacity-100 absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-[#9CA3AF] flex items-center gap-1 pointer-events-none">
                        <Plus className="w-3 h-3" /> Book
                      </span>

                      {/* Flush Full-Height Rounded Reservation Blocks */}
                      {rowBlocks.map((b) => {
                        const clampedStart = Math.max(b.startMinutes, startMin);
                        const clampedEnd = Math.min(b.endMinutes, endMin);
                        if (clampedEnd <= clampedStart) return null;
                        const leftPct =
                          ((clampedStart - startMin) / totalSpanMin) * 100;
                        const widthPct = Math.max(
                          3,
                          ((clampedEnd - clampedStart) / totalSpanMin) * 100
                        );

                        return (
                          <button
                            key={b.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveBlock(b);
                            }}
                            style={{
                              left: `${leftPct}%`,
                              width: `${widthPct}%`,
                            }}
                            title={`${b.customerName} (${b.startLabel} - ${b.endLabel})`}
                            className={`absolute top-0 bottom-0 rounded-md sm:rounded-lg px-2.5 flex items-center justify-between text-xs font-medium shadow-sm overflow-hidden transition hover:brightness-110 z-10 ${
                              BLOCK_STYLES[b.blockStatus]
                            }`}
                          >
                            <span className="truncate">{b.customerName}</span>
                            {widthPct >= 18 && (
                              <span className="text-[10.5px] opacity-85 ml-2 hidden sm:inline shrink-0">
                                {b.startLabel}–{b.endLabel}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Dedicated Now Label Strip (never clipped by row scroll) */}
            {nowLeftPct !== null && nowLabel && (
              <div className="shrink-0 flex items-center h-5 mt-1">
                <div className="w-12 sm:w-16 shrink-0" />
                <div className="flex-1 relative h-full">
                  <div
                    style={{ left: `${nowLeftPct}%` }}
                    className="absolute top-0 -translate-x-1/2 text-xs font-semibold text-[#DF5645] whitespace-nowrap"
                  >
                    Now {nowLabel}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Pinned 4-Color Legend Bar */}
        <div className="shrink-0 mt-1.5 pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs text-[#D1D5DB]">
          <div className="flex flex-wrap items-center gap-4 sm:gap-5">
            <span className="inline-flex items-center gap-2">
              <span className="w-3 h-3 rounded-[3px] bg-[#439753]" />
              Available
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="w-3 h-3 rounded-[3px] bg-[#BF442C]" />
              Occupied
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="w-3 h-3 rounded-[3px] bg-[#B88826]" />
              Upcoming
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="w-3 h-3 rounded-[3px] bg-[#6F7C8C]" />
              Ended
            </span>
          </div>
          <span className="text-[11px] text-[#9CA3AF]">
            <span className="sm:hidden">Swipe timeline → · </span>
            Click any empty row to add a booking · Click any block to manage
          </span>
        </div>
      </div>

      {/* Block Management Modal */}
      {activeBlock && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setActiveBlock(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white border border-[#E6E4DC] p-5 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-extrabold">
                  {activeBlock.seatCode} · {activeBlock.customerName}
                </h3>
                <p className="text-xs text-[#54625A]">
                  {activeBlock.startLabel} – {activeBlock.endLabel} (
                  {activeBlock.blockStatus.toUpperCase()})
                </p>
              </div>
              <button type="button" onClick={() => setActiveBlock(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {activeBlock.rawStatus === "reserved" && (
                <button
                  type="button"
                  onClick={() => handleBlockAction("check_in")}
                  className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[#BD422D] text-white text-xs font-bold"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  Check In
                </button>
              )}
              {activeBlock.blockStatus !== "ended" && (
                <>
                  <button
                    type="button"
                    onClick={() => handleBlockAction("end_early")}
                    className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[#1B3A2D] text-white text-xs font-bold"
                  >
                    <FastForward className="w-3.5 h-3.5" />
                    End Early
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBlockAction("extend", 60)}
                    className="py-2 px-3 rounded-xl border border-[#D8D5CB] text-xs font-bold hover:bg-[#FAF9F5]"
                  >
                    +1 Hour
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => handleBlockAction("cancel")}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-red-200 text-red-600 text-xs font-bold hover:bg-red-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Slot Booking Modal */}
      {newBookingSeat && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setNewBookingSeat(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white border border-[#E6E4DC] p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-extrabold">
                Book {newBookingSeat.code} ({data?.date})
              </h3>
              <button type="button" onClick={() => setNewBookingSeat(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>

            {newError && (
              <div className="mb-3 rounded-lg bg-red-50 border border-red-200 p-2.5 text-xs text-red-700">
                {newError}
              </div>
            )}

            <form onSubmit={handleCreateSlotBooking} className="space-y-3">
              <input
                type="text"
                value={newCustomer}
                onChange={(e) => setNewCustomer(e.target.value)}
                placeholder="Customer name"
                required
                className="w-full px-3 py-2 rounded-xl border border-[#D8D5CB] text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-[#54625A] mb-1">
                    Start Hour
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={23}
                    value={newStartHour}
                    onChange={(e) => setNewStartHour(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-[#D8D5CB] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#54625A] mb-1">
                    Duration (h)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={newDurationHours}
                    onChange={(e) => setNewDurationHours(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-[#D8D5CB] text-xs"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-[#1B3A2D] text-white text-xs font-bold"
              >
                Confirm Booking
              </button>
            </form>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
