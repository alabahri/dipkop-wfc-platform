"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarPlus,
  CheckCircle2,
  Clock,
  FastForward,
  RotateCcw,
  UserX,
  Wrench,
  X,
} from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { DipkopFloorPlan } from "@/components/tables/DipkopFloorPlan";
import { useRealtime } from "@/lib/realtime/useRealtime";
import type { SeatLiveState } from "@/lib/tables/availability";
import { getLocalYmd, zonedDateTimeToUtcIso } from "@/lib/tables/time";

interface LiveResponse {
  cafe: {
    timezone: string;
    defaultReservationHours: number;
    floorPlanBgUrl: string | null;
  };
  summary: {
    availableCount: number;
    occupiedCount: number;
    reservedCount: number;
    unavailableCount: number;
    totalCount: number;
  };
  seats: SeatLiveState[];
}

export default function AdminTablesPage() {
  const [data, setData] = useState<LiveResponse | null>(null);
  const [selectedSeatId, setSelectedSeatId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  // Quick booking form
  const [customerName, setCustomerName] = useState("");
  const [durationHours, setDurationHours] = useState(6);
  const [startMode, setStartMode] = useState<"now" | "later">("now");
  const [laterTime, setLaterTime] = useState("18:00");
  const [initialStatus, setInitialStatus] = useState<"reserved" | "checked_in">(
    "reserved"
  );

  const fetchLive = useCallback(async () => {
    const res = await fetch("/api/tables/live", { cache: "no-store" });
    if (!res.ok) return;
    const json: LiveResponse = await res.json();
    setData(json);
    setSelectedSeatId((prev) => prev ?? json.seats[0]?.id ?? null);
  }, []);

  useEffect(() => {
    fetchLive();
  }, [fetchLive]);

  useRealtime(["tables.updated", "settings.updated"], () => {
    fetchLive();
  });

  const selectedSeat = useMemo(
    () => data?.seats.find((s) => s.id === selectedSeatId) ?? null,
    [data, selectedSeatId]
  );

  const setManualStatus = async (
    override: "occupied" | "unavailable" | null,
    note?: string
  ) => {
    if (!selectedSeat) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/tables/seats/${selectedSeat.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          manualOverride: override,
          overrideNote: note ?? null,
          overrideUntil: null,
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        setMessage(err.error || "Update failed");
      } else {
        setMessage(
          `Updated ${selectedSeat.code} → ${
            override ? override.toUpperCase() : "AVAILABLE"
          }`
        );
        await fetchLive();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleEndEarly = async (reservationId: string) => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/tables/reservations/${reservationId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "end_early" }),
      });
      if (res.ok) {
        setMessage("Booking ended early — seat is now available!");
        await fetchLive();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCheckIn = async (reservationId: string) => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/tables/reservations/${reservationId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "check_in" }),
      });
      if (res.ok) {
        setMessage("Customer checked in (Occupied).");
        await fetchLive();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCreateReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSeat || !customerName.trim()) return;
    setBusy(true);
    setMessage(null);
    try {
      let startAtIso: string | undefined = undefined;
      if (startMode === "later" && laterTime) {
        const [hh, mm] = laterTime.split(":").map(Number);
        const tz = data?.cafe.timezone || "Asia/Jakarta";
        const todayYmd = getLocalYmd(new Date(), tz);
        startAtIso = zonedDateTimeToUtcIso(todayYmd, hh, mm, tz);
      }

      const res = await fetch("/api/tables/reservations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seatId: selectedSeat.id,
          customerName: customerName.trim(),
          startAt: startAtIso,
          durationMinutes: durationHours * 60,
          status: startMode === "now" ? initialStatus : "reserved",
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setMessage(json.error || "Could not create reservation");
        return;
      }
      setCustomerName("");
      setMessage(
        `Created ${durationHours}h booking on ${selectedSeat.code} (${json.reservation.customer_name}).`
      );
      await fetchLive();
    } finally {
      setBusy(false);
    }
  };

  const handleClosingReset = async () => {
    if (
      !confirm(
        "Reset all tables for closing time? Tomorrow and future advance bookings will be preserved."
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/tables/reset", { method: "POST" });
      if (res.ok) {
        const j = await res.json();
        setMessage(
          `Closing Reset complete (${j.clearedOverridesCount} overrides cleared, ${j.preservedFutureReservationsCount} future bookings preserved).`
        );
        await fetchLive();
      }
    } finally {
      setBusy(false);
    }
  };

  const headerRight = (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
        <span className="px-2.5 py-1 rounded-xl bg-[#EBF3EE] text-[#2E723E] border border-[#CFE2D5]">
          Available: <strong>{data?.summary.availableCount ?? 0}</strong>
        </span>
        <span className="px-2.5 py-1 rounded-xl bg-[#FDF2F1] text-[#9E342D] border border-[#F2CFCB]">
          Occupied: <strong>{data?.summary.occupiedCount ?? 0}</strong>
        </span>
        <span className="px-2.5 py-1 rounded-xl bg-[#FEF8EC] text-[#9A6E1B] border border-[#F1DCB2]">
          Reserved: <strong>{data?.summary.reservedCount ?? 0}</strong>
        </span>
      </div>

      <button
        type="button"
        onClick={handleClosingReset}
        disabled={busy}
        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 min-h-[34px] rounded-xl bg-white border border-[#D8D5CB] hover:bg-[#EFECE2] text-xs font-bold transition shadow-sm"
      >
        <RotateCcw className="w-3.5 h-3.5 text-[#C84B42]" />
        Closing-Time Reset
      </button>
    </div>
  );

  return (
    <AdminShell
      title="Live Table & Seat Control"
      subtitle="Click any table to toggle availability, create a 6h reservation, overwrite early checkouts, or run closing reset."
      fitViewport
      headerRight={headerRight}
    >
      {message && (
        <div className="fixed bottom-4 right-4 z-40 max-w-sm rounded-xl bg-[#1B3A2D] text-white px-4 py-2.5 text-xs font-semibold shadow-lg flex items-center gap-3">
          <span>{message}</span>
          <button
            type="button"
            onClick={() => setMessage(null)}
            aria-label="Dismiss notification"
            className="text-white/75 hover:text-white shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-7 xl:col-span-8 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 rounded-2xl bg-white border border-[#E6E3DA] p-3 shadow-sm flex flex-col overflow-hidden">
            {data ? (
              <DipkopFloorPlan
                seats={data.seats}
                selectedSeatId={selectedSeatId}
                onSelectSeat={(s) => setSelectedSeatId(s.id)}
                floorPlanBgUrl={data.cafe.floorPlanBgUrl}
                fitMode="contain"
              />
            ) : (
              <div className="h-96 lg:h-full animate-pulse bg-[#F3F1E8] rounded-xl" />
            )}
          </div>
        </div>

        {/* Right Side: Seat Control Panel */}
        <div className="lg:col-span-5 xl:col-span-4 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 lg:overflow-y-auto rounded-2xl bg-white border border-[#E6E3DA] p-4 shadow-sm space-y-3.5">
            {selectedSeat ? (
              <>
                <div className="flex items-start justify-between border-b border-[#F0EEE6] pb-2.5">
                  <div>
                    <h2 className="text-lg font-extrabold leading-tight">
                      Table {selectedSeat.code}
                    </h2>
                    <div className="text-xs text-[#54625A] mt-0.5">
                      {selectedSeat.zone} · {selectedSeat.primaryLabel}
                      {selectedSeat.timingLabel
                        ? ` (${selectedSeat.timingLabel})`
                        : ""}
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-[#FAF9F5] border border-[#E6E4DC] text-xs font-bold shrink-0">
                    {selectedSeat.capacity} seats
                  </span>
                </div>

                {/* 1-Tap Quick Overrides */}
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#54625A] mb-1.5">
                    Quick Status Toggle
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setManualStatus(null)}
                      className="flex flex-col items-center gap-1 py-2 px-2 rounded-xl border border-[#46A05A] bg-[#46A05A]/10 text-[#2E723E] hover:bg-[#46A05A]/20 text-xs font-bold transition"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Available
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setManualStatus("occupied", "Walk-in customer")}
                      className="flex flex-col items-center gap-1 py-2 px-2 rounded-xl border border-[#C84B42] bg-[#C84B42]/10 text-[#9E342D] hover:bg-[#C84B42]/20 text-xs font-bold transition"
                    >
                      <UserX className="w-4 h-4" />
                      Occupied
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        setManualStatus("unavailable", "Temporarily unavailable")
                      }
                      className="flex flex-col items-center gap-1 py-2 px-2 rounded-xl border border-[#9CA3AF] bg-[#9CA3AF]/15 text-[#4B5563] hover:bg-[#9CA3AF]/25 text-xs font-bold transition"
                    >
                      <Wrench className="w-4 h-4" />
                      Unavailable
                    </button>
                  </div>
                </div>

                {/* Active Booking Overwrite (if currently reserved/checked in) */}
                {selectedSeat.activeReservation && (
                  <div className="rounded-xl bg-[#FAF9F5] border border-[#E6E4DC] p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[#17231C]">
                        Active: {selectedSeat.activeReservation.customer_name}
                      </span>
                      <span className="text-[#54625A] font-medium">
                        {selectedSeat.timingLabel}
                      </span>
                    </div>
                    <div className="flex gap-2">
                      {selectedSeat.activeReservation.status === "reserved" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            handleCheckIn(selectedSeat.activeReservation!.id)
                          }
                          className="flex-1 py-2 rounded-lg bg-[#C84B42] text-white text-xs font-bold hover:bg-[#B23E36]"
                        >
                          Check In (Occupied)
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          handleEndEarly(selectedSeat.activeReservation!.id)
                        }
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-[#1B3A2D] text-white text-xs font-bold hover:bg-[#142B21]"
                      >
                        <FastForward className="w-3.5 h-3.5" />
                        End Early / Free Seat
                      </button>
                    </div>
                  </div>
                )}

                {/* Upcoming Today Summary */}
                {selectedSeat.upcomingToday.length > 0 && (
                  <div className="rounded-xl bg-[#FAF9F5] border border-[#E6E4DC] p-3 space-y-1.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#54625A]">
                      Upcoming Today ({selectedSeat.upcomingToday.length})
                    </div>
                    <div className="space-y-1">
                      {selectedSeat.upcomingToday.map((r) => {
                        const tz = data?.cafe.timezone || "Asia/Jakarta";
                        const fmt = (iso: string) =>
                          new Intl.DateTimeFormat("en-GB", {
                            timeZone: tz,
                            hour: "2-digit",
                            minute: "2-digit",
                            hour12: false,
                          }).format(new Date(iso));
                        return (
                          <div
                            key={r.id}
                            className="flex items-center justify-between text-xs"
                          >
                            <span className="font-semibold text-[#17231C]">
                              {r.customer_name}
                            </span>
                            <span className="font-bold text-[#B37E1E]">
                              {fmt(r.start_at)} – {fmt(r.actual_end_at ?? r.end_at)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Create Reservation Form (default 6 hours) */}
                <form
                  onSubmit={handleCreateReservation}
                  className="border-t border-[#F0EEE6] pt-3 space-y-2.5"
                >
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#54625A] flex items-center gap-1.5">
                    <CalendarPlus className="w-3.5 h-3.5" />
                    New Reservation (Default 6h)
                  </div>

                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Customer name (e.g. Andi)"
                    required
                    className="w-full px-3 py-2 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5] text-xs font-medium"
                  />

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#54625A] mb-1">
                        Start
                      </label>
                      <select
                        value={startMode}
                        onChange={(e) =>
                          setStartMode(e.target.value as "now" | "later")
                        }
                        className="w-full px-2.5 py-2 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5] text-xs"
                      >
                        <option value="now">Starting Now</option>
                        <option value="later">Later Today</option>
                      </select>
                    </div>

                    {startMode === "later" ? (
                      <div>
                        <label className="block text-[11px] font-semibold text-[#54625A] mb-1">
                          Time
                        </label>
                        <input
                          type="time"
                          value={laterTime}
                          onChange={(e) => setLaterTime(e.target.value)}
                          className="w-full px-2.5 py-2 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5] text-xs"
                        />
                      </div>
                    ) : (
                      <div>
                        <label className="block text-[11px] font-semibold text-[#54625A] mb-1">
                          Initial Status
                        </label>
                        <select
                          value={initialStatus}
                          onChange={(e) =>
                            setInitialStatus(
                              e.target.value as "reserved" | "checked_in"
                            )
                          }
                          className="w-full px-2.5 py-2 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5] text-xs"
                        >
                          <option value="reserved">Reserved (Amber)</option>
                          <option value="checked_in">Occupied (Red)</option>
                        </select>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#54625A] mb-1 flex items-center gap-1">
                      <Clock className="w-3 h-3" /> Duration (Hours)
                    </label>
                    <div className="flex gap-1.5">
                      {[2, 4, 6, 8].map((h) => (
                        <button
                          key={h}
                          type="button"
                          onClick={() => setDurationHours(h)}
                          className={`flex-1 py-1.5 min-h-[34px] rounded-lg text-xs font-bold border ${
                            durationHours === h
                              ? "bg-[#1B3A2D] text-white border-[#1B3A2D]"
                              : "bg-[#FAF9F5] border-[#D8D5CB] text-[#3F4D45]"
                          }`}
                        >
                          {h}h
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2.5 rounded-xl bg-[#1B3A2D] hover:bg-[#142B21] text-white text-xs font-bold transition"
                  >
                    Book Table {selectedSeat.code} ({durationHours}h)
                  </button>
                </form>
              </>
            ) : (
              <div className="text-xs text-[#6B7280]">
                Select a table on the floor plan to manage its status.
              </div>
            )}
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
