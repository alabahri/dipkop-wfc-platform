"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Bot,
  ExternalLink,
  MessageCircle,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { DipkopFloorPlan } from "@/components/tables/DipkopFloorPlan";
import { useRealtime } from "@/lib/realtime/useRealtime";
import type { SeatLiveState } from "@/lib/tables/availability";

interface LivePayload {
  serverNow: string;
  cafe: {
    name: string;
    subtitle: string;
    timezone: string;
    whatsappNumber: string;
    openHour: number;
    closeHour: number;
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

const STATUS_TEXT_COLOR: Record<SeatLiveState["status"], string> = {
  available: "text-[#2D8A3E]",
  occupied: "text-[#C24234]",
  reserved: "text-[#B87814]",
  unavailable: "text-[#7F8480]",
};

const DOT_CLASSES: Record<SeatLiveState["status"], string> = {
  available: "bg-[#3D994B]",
  occupied: "bg-[#C24A3C]",
  reserved: "bg-[#DAA035]",
  unavailable: "bg-[#B2B6B3]",
};

function BenchStatusIcon({ strokeColor }: { strokeColor: string }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 20 20"
      fill="none"
      stroke={strokeColor}
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M 4,13 L 4,9.5 C 4,8.2 5,7.2 6.3,7.2 L 13.7,7.2 C 15,7.2 16,8.2 16,9.5 L 16,13" />
      <rect x="3" y="12.5" width="14" height="3.2" rx="1.2" />
      <line x1="5" y1="15.7" x2="5" y2="17" />
      <line x1="15" y1="15.7" x2="15" y2="17" />
    </svg>
  );
}

export default function CustomerLiveTablesPage() {
  const [data, setData] = useState<LivePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<"floor" | "list">("floor");
  const [selectedSeatId, setSelectedSeatId] = useState<string | null>(null);
  const [hoveredSeatId, setHoveredSeatId] = useState<string | null>(null);
  const [lastUpdatedTick, setLastUpdatedTick] = useState<number>(Date.now());

  const fetchLive = useCallback(async () => {
    try {
      const res = await fetch("/api/tables/live", { cache: "no-store" });
      if (!res.ok) return;
      const json: LivePayload = await res.json();
      setData(json);
      setLastUpdatedTick(Date.now());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLive();
    const poll = setInterval(fetchLive, 30000);
    return () => clearInterval(poll);
  }, [fetchLive]);

  useEffect(() => {
    if (!selectedSeatId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedSeatId(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedSeatId]);

  useRealtime(["tables.updated", "settings.updated"], () => {
    fetchLive();
  });

  const selectedSeat = useMemo(() => {
    if (!data || !selectedSeatId) return null;
    return data.seats.find((s) => s.id === selectedSeatId) ?? null;
  }, [data, selectedSeatId]);

  const statusPanelSeats = useMemo(() => {
    if (!data) return [];
    const indoorAndPremium = data.seats.filter(
      (s) => s.zone !== "Outdoor Area"
    );
    return indoorAndPremium.length > 0 ? indoorAndPremium : data.seats;
  }, [data]);

  const zoneGroups = useMemo(() => {
    if (!data) return [];
    const order: string[] = [];
    const map = new Map<string, SeatLiveState[]>();
    for (const seat of data.seats) {
      if (!map.has(seat.zone)) {
        order.push(seat.zone);
        map.set(seat.zone, []);
      }
      map.get(seat.zone)!.push(seat);
    }
    return order.map((zone) => ({ zone, seats: map.get(zone)! }));
  }, [data]);

  const updatedText = useMemo(() => {
    if (!lastUpdatedTick) return "Updated just now";
    return "Updated just now";
  }, [lastUpdatedTick]);

  return (
    <div className="dipkop-shell min-h-screen lg:h-screen lg:w-screen lg:overflow-hidden lg:flex lg:flex-col px-4 py-3 sm:px-6 sm:py-4 bg-[#FAF9F6] text-[#182C21]">
      {/* Top Header Bar aligned with 3-column desktop proportions */}
      <header className="dipkop-topbar shrink-0 mb-3 grid grid-cols-1 lg:grid-cols-[20%_1fr_27%] gap-2.5 lg:gap-5 items-center lg:h-[60px]">
        <div className="flex flex-col justify-center">
          <div className="text-[28px] lg:text-[32px] font-extrabold leading-[0.95] tracking-[-0.025em] text-[#1D3C2D]">
            {data?.cafe.name ?? "DIPKOP."}
          </div>
          <div className="mt-1 text-[13px] font-medium tracking-[0.14em] text-[#1F2722]">
            {data?.cafe.subtitle ?? "Coffee & Matcha"}
          </div>
        </div>

        <div className="lg:pl-10 flex items-center gap-2.5">
          <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#3D9A4B] opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#3D9A4B]" />
          </span>
          <h1 className="text-[18px] lg:text-[20px] font-bold tracking-[-0.015em] text-[#182C21]">
            Live Table Availability
          </h1>
        </div>

        <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2">
          <span className="text-[13px] lg:text-[14px] font-normal text-[#373E3A] mr-1">
            {updatedText}
          </span>
          <Link
            href="/ai"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[32px] rounded-lg border border-[#DCDCD7] bg-white text-[#1D3C2D] text-xs font-semibold hover:bg-[#F3F4F2] transition"
          >
            <Bot className="w-3.5 h-3.5 text-[#3D9A4B]" />
            <span>AI Portal</span>
          </Link>
          <Link
            href="/admin/tables"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[32px] rounded-lg border border-[#DCDCD7] bg-white text-[#182C21] text-xs font-semibold hover:bg-[#F3F4F2] transition"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[#1D3C2D]" />
            <span>Staff Console</span>
          </Link>
        </div>
      </header>

      {/* Main 3-Column Body */}
      <main className="lg:flex-1 lg:min-h-0 lg:overflow-hidden">
        {loading && !data ? (
          <div className="h-full grid grid-cols-1 lg:grid-cols-[20%_1fr_27%] gap-4 lg:gap-5 animate-pulse">
            <div className="h-64 rounded-2xl bg-white border border-[#EAE8E3]" />
            <div className="h-[520px] lg:h-full rounded-2xl bg-white border border-[#EAE8E3]" />
            <div className="h-[520px] lg:h-full rounded-2xl bg-white border border-[#EAE8E3]" />
          </div>
        ) : data ? (
          <div className="lg:h-full lg:min-h-0 grid grid-cols-1 lg:grid-cols-[20%_1fr_27%] gap-4 lg:gap-5 lg:overflow-hidden">
            {/* Column 1 — Left Sidebar Summary Card */}
            <aside className="min-h-0 flex flex-col">
              <section
                aria-label="Table availability summary"
                className="dipkop-summary-card h-fit p-5 lg:p-6 bg-white rounded-2xl border border-[#EAE8E3] shadow-[0_2px_8px_rgba(0,0,0,0.03)]"
              >
                <p className="text-[clamp(34px,2.8vw,42px)] font-extrabold leading-[1.05] tracking-[-0.03em] text-[#183829] m-0">
                  {data.summary.availableCount} / {data.summary.totalCount}
                </p>
                <div className="mt-1 text-[16px] font-medium text-[#1F2622]">
                  Tables Available
                </div>

                <hr className="dipkop-summary-divider border-0 border-t border-[#EFECE6] my-5" />

                <div className="dipkop-legend-list grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-1 gap-3 lg:gap-[14px]">
                  <div className="flex items-center gap-3 text-[14px] font-medium text-[#1F2622]">
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0"
                      style={{ backgroundColor: "#3D994B" }}
                    />
                    <span>Available</span>
                  </div>
                  <div className="flex items-center gap-3 text-[14px] font-medium text-[#1F2622]">
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0"
                      style={{ backgroundColor: "#C24A3C" }}
                    />
                    <span>Occupied (In Use)</span>
                  </div>
                  <div className="flex items-center gap-3 text-[14px] font-medium text-[#1F2622]">
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0"
                      style={{ backgroundColor: "#DAA035" }}
                    />
                    <span>Reserved (Booked)</span>
                  </div>
                  <div className="flex items-center gap-3 text-[14px] font-medium text-[#1F2622]">
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0"
                      style={{ backgroundColor: "#B2B6B3" }}
                    />
                    <span>Unavailable</span>
                  </div>
                </div>
              </section>
            </aside>

            {/* Column 2 — Center Floor Plan / List View Card */}
            <section
              aria-label="Interactive Floor Plan"
              className="dipkop-center-card lg:h-full lg:min-h-0 flex flex-col p-4 lg:p-5 bg-white rounded-2xl border border-[#EAE8E3] shadow-[0_2px_8px_rgba(0,0,0,0.03)] overflow-hidden relative"
            >
              <div
                role="tablist"
                aria-label="Availability view mode"
                className="dipkop-toggle w-full sm:w-[60%] max-w-[360px] h-[40px] shrink-0 mb-3 bg-[#F3F4F2] border border-[#DCDCD7] rounded-lg p-[2px] flex"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === "floor"}
                  onClick={() => setViewMode("floor")}
                  className={`w-1/2 rounded-[7px] text-sm font-medium transition-colors ${
                    viewMode === "floor"
                      ? "bg-[#214233] text-white"
                      : "bg-transparent text-[#1C221F] hover:text-[#214233]"
                  }`}
                >
                  Floor Plan
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === "list"}
                  onClick={() => setViewMode("list")}
                  className={`w-1/2 rounded-[7px] text-sm font-medium transition-colors ${
                    viewMode === "list"
                      ? "bg-[#214233] text-white"
                      : "bg-transparent text-[#1C221F] hover:text-[#214233]"
                  }`}
                >
                  List View
                </button>
              </div>

              {viewMode === "floor" ? (
                <DipkopFloorPlan
                  seats={data.seats}
                  selectedSeatId={selectedSeatId}
                  hoveredSeatId={hoveredSeatId}
                  onHoverSeat={setHoveredSeatId}
                  onSelectSeat={(seat) => setSelectedSeatId(seat.id)}
                  floorPlanBgUrl={data.cafe.floorPlanBgUrl}
                  fitMode="contain"
                />
              ) : (
                <div
                  aria-label="List of all cafe tables"
                  className="flex-1 min-h-0 flex flex-col overflow-y-auto pr-1 gap-3"
                >
                  {zoneGroups.map((group) => (
                    <div key={group.zone}>
                      <div className="text-[12px] font-bold uppercase tracking-[0.08em] text-[#55615A] mt-1 mb-1.5">
                        {group.zone}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
                        {group.seats.map((seat) => {
                          const showTiming =
                            Boolean(seat.timingLabel) &&
                            seat.timingLabel !== "Open for booking";
                          const isHighlighted = hoveredSeatId === seat.id;
                          return (
                            <div
                              key={seat.id}
                              onClick={() => setSelectedSeatId(seat.id)}
                              onMouseEnter={() => setHoveredSeatId(seat.id)}
                              onMouseLeave={() => setHoveredSeatId(null)}
                              className={`cursor-pointer rounded-xl border p-2.5 flex items-center justify-between gap-2 transition ${
                                isHighlighted
                                  ? "border-[#214233] bg-[#F2ECE1]"
                                  : "border-[#EAE8E3] bg-[#FAF9F6] hover:border-[#214233] hover:bg-[#F2ECE1]"
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="text-sm font-bold text-[#182C21]">
                                  {seat.code}
                                </div>
                                <div className="text-[11px] text-[#5C6560] mt-0.5 truncate">
                                  {seat.capacity} seat(s) · {seat.seatType}
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <div className="text-right">
                                  <div
                                    className={`text-xs font-semibold ${
                                      STATUS_TEXT_COLOR[seat.status]
                                    }`}
                                  >
                                    {seat.primaryLabel}
                                  </div>
                                  {showTiming && (
                                    <div className="text-[10px] text-[#3D4440] font-medium mt-0.5 whitespace-nowrap">
                                      {seat.timingLabel}
                                    </div>
                                  )}
                                </div>
                                {seat.whatsappUrl && (
                                  <a
                                    href={seat.whatsappUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    onClick={(e) => e.stopPropagation()}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#47964C] hover:bg-[#3B8040] text-white text-[11px] font-semibold"
                                  >
                                    <MessageCircle className="w-3 h-3" />
                                    Book
                                  </a>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Column 3 — Right Sidebar Table Status & Planning Card */}
            <aside className="dipkop-right-col lg:h-full lg:min-h-0 flex flex-col justify-between gap-3.5">
              <section
                aria-label="Indoor and Premium Table Status"
                className="dipkop-status-card flex-1 min-h-0 px-5 py-3.5 bg-white rounded-2xl border border-[#EAE8E3] shadow-[0_2px_8px_rgba(0,0,0,0.03)] flex flex-col"
              >
                <h2 className="dipkop-status-heading text-[18px] font-bold text-[#1A221E] m-0 mb-1.5 shrink-0">
                  Table Status
                </h2>
                <div
                  className={`flex-1 min-h-0 flex flex-col ${
                    statusPanelSeats.length <= 10
                      ? "justify-between"
                      : "overflow-y-auto pr-0.5"
                  }`}
                >
                  {statusPanelSeats.map((seat, idx) => {
                    const showTiming =
                      Boolean(seat.timingLabel) &&
                      seat.timingLabel !== "Open for booking";
                    const isHighlighted = hoveredSeatId === seat.id;
                    const iconColor =
                      seat.seatType === "workstation" &&
                      seat.status === "occupied"
                        ? "#9E3E33"
                        : "#38403B";

                    return (
                      <button
                        key={seat.id}
                        type="button"
                        data-table-id={seat.code}
                        onClick={() => setSelectedSeatId(seat.id)}
                        onMouseEnter={() => setHoveredSeatId(seat.id)}
                        onMouseLeave={() => setHoveredSeatId(null)}
                        className={`w-full text-left flex items-center justify-between px-1.5 -mx-1.5 py-1 rounded-lg transition-colors ${
                          statusPanelSeats.length <= 10
                            ? "flex-1 min-h-0"
                            : "shrink-0 py-1.5"
                        } ${idx > 0 ? "border-t border-[#F0EFEA]" : ""} ${
                          isHighlighted
                            ? "bg-[#F4F5F2]"
                            : "hover:bg-[#F4F5F2]"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-[26px] h-[26px] rounded-md bg-[#F4F4F2] flex items-center justify-center shrink-0">
                            <BenchStatusIcon strokeColor={iconColor} />
                          </div>
                          <span className="text-[14px] font-bold text-[#1A221E]">
                            {seat.code}
                          </span>
                        </div>

                        <div className="text-right leading-[1.2] shrink-0">
                          <div
                            className={`text-[13px] font-semibold ${
                              STATUS_TEXT_COLOR[seat.status]
                            }`}
                          >
                            {seat.primaryLabel}
                          </div>
                          {showTiming && (
                            <div className="text-[11px] font-medium text-[#3D4440] mt-[1px] whitespace-nowrap">
                              {seat.timingLabel}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              <section
                aria-label="Booking information"
                className="dipkop-info-card shrink-0 bg-[#E5EFE4] rounded-2xl px-[18px] py-3.5"
              >
                <div className="flex items-center gap-2.5 mb-1.5">
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#16201A"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="12" r="9.5" />
                    <polyline points="12 7 12 12 16 12" />
                  </svg>
                  <h3 className="text-[16px] font-bold text-[#16201A] m-0">
                    Planning a visit?
                  </h3>
                </div>
                <p className="dipkop-info-text m-0 text-[13px] leading-[1.38] text-[#242D28]">
                  Tables are updated in real time. Reserved tables will be
                  automatically released after their booking time ends.
                </p>
              </section>
            </aside>
          </div>
        ) : (
          <div className="rounded-xl bg-white border border-[#EAE8E3] p-6 text-center text-sm text-red-600">
            Could not load live table status.
          </div>
        )}
      </main>

      {/* Seat Detail & WhatsApp Booking Modal */}
      {selectedSeat && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedSeatId(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white border border-[#EAE8E3] shadow-xl p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-2">
                  <span
                    className={`w-3 h-3 rounded-full ${
                      DOT_CLASSES[selectedSeat.status]
                    }`}
                  />
                  <h3 className="text-xl font-extrabold text-[#182C21]">
                    Table {selectedSeat.code}
                  </h3>
                </div>
                <p className="text-xs text-[#54625A] mt-0.5">
                  {selectedSeat.zone} · Capacity {selectedSeat.capacity}{" "}
                  person(s)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSeatId(null)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg hover:bg-[#F3F4F2] text-[#54625A]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 rounded-xl bg-[#FAF9F6] border border-[#EAE8E3] p-4">
              <div className="text-xs uppercase tracking-wider font-bold text-[#54625A]">
                Current Status
              </div>
              <div
                className={`text-lg font-extrabold mt-0.5 ${
                  STATUS_TEXT_COLOR[selectedSeat.status]
                }`}
              >
                {selectedSeat.primaryLabel}
              </div>
              {selectedSeat.timingLabel && (
                <div className="text-sm text-[#2D4B3C] mt-1 font-medium">
                  {selectedSeat.timingLabel}
                </div>
              )}
            </div>

            <div className="mt-4">
              <div className="text-xs font-bold uppercase tracking-wider text-[#54625A] mb-2">
                Upcoming Reservations Today
              </div>
              {selectedSeat.upcomingToday.length === 0 ? (
                <p className="text-xs text-[#6B7280] bg-[#FAF9F6] rounded-lg px-3 py-2 border border-[#EAE8E3]">
                  No upcoming bookings scheduled later today.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {selectedSeat.upcomingToday.map((r) => {
                    const tz = data?.cafe.timezone ?? "Asia/Jakarta";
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
                        className="flex items-center justify-between text-xs bg-[#FAF9F6] border border-[#EAE8E3] rounded-lg px-3 py-2"
                      >
                        <span className="font-semibold text-[#182C21]">
                          Reserved Window
                        </span>
                        <span className="text-[#B87814] font-bold">
                          {fmt(r.start_at)} – {fmt(r.actual_end_at ?? r.end_at)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="mt-6 flex items-center gap-3">
              {selectedSeat.whatsappUrl ? (
                <a
                  href={selectedSeat.whatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#47964C] hover:bg-[#3B8040] text-white text-sm font-bold shadow-sm transition"
                >
                  <MessageCircle className="w-4 h-4" />
                  Book via WhatsApp
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              ) : (
                <div className="flex-1 text-center py-2.5 px-4 rounded-xl bg-[#F3F4F2] text-xs font-semibold text-[#54625A]">
                  Currently {selectedSeat.primaryLabel} — check back at{" "}
                  {selectedSeat.timingLabel ?? "next slot"}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
