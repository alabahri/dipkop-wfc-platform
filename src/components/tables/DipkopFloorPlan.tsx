"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import type { SeatLiveState } from "@/lib/tables/availability";
import { DEFAULT_FLOOR_PLAN_ASPECT } from "@/lib/tables/floor-plan-positions";

interface DipkopFloorPlanProps {
  seats: SeatLiveState[];
  selectedSeatId?: string | null;
  hoveredSeatId?: string | null;
  onHoverSeat?: (seatId: string | null) => void;
  onSelectSeat?: (seat: SeatLiveState) => void;
  floorPlanBgUrl?: string | null;
  editMode?: boolean;
  onMoveSeat?: (seatId: string, xPct: number, yPct: number) => void;
  activeZoneFilter?: string;
  fitMode?: "contain" | "width";
}

const TILE_GRADIENT: Record<SeatLiveState["status"], string> = {
  available:
    "bg-gradient-to-b from-[#55A95A] to-[#47964C] border border-[#3B8040] text-white",
  occupied:
    "bg-gradient-to-b from-[#CA5545] to-[#B84536] border border-[#9C382B] text-white",
  reserved:
    "bg-gradient-to-b from-[#DB9E31] to-[#C88B23] border border-[#A8721A] text-white",
  unavailable:
    "bg-gradient-to-b from-[#B7BBB8] to-[#9FA4A0] border border-[#888D89] text-white",
};

interface TooltipState {
  seat: SeatLiveState;
  left: number;
  top: number;
}

export function DipkopFloorPlan({
  seats,
  selectedSeatId = null,
  hoveredSeatId = null,
  onHoverSeat,
  onSelectSeat,
  floorPlanBgUrl,
  editMode = false,
  onMoveSeat,
  activeZoneFilter = "ALL",
  fitMode = "contain",
}: DipkopFloorPlanProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const dragOffset = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const [aspectRatio, setAspectRatio] = useState<number>(
    DEFAULT_FLOOR_PLAN_ASPECT
  );
  const [containSize, setContainSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  const bgSrc = floorPlanBgUrl || "/api/tables/floor-plan/default";

  const syncLayout = useCallback(() => {
    const img = imgRef.current;
    const natW = img && img.naturalWidth > 0 ? img.naturalWidth : 2048;
    const natH = img && img.naturalHeight > 0 ? img.naturalHeight : 2093;
    const ratio = natW / natH;
    setAspectRatio(ratio);

    const isDesktop =
      typeof window !== "undefined" ? window.innerWidth >= 1024 : true;
    if (fitMode !== "contain" || !isDesktop) {
      setContainSize(null);
      return;
    }

    const stage = stageRef.current;
    if (!stage) return;
    const stageW = stage.clientWidth;
    const stageH = stage.clientHeight;
    if (stageW <= 0 || stageH <= 0) return;

    if (stageW / stageH > ratio) {
      const height = Math.floor(stageH);
      const width = Math.floor(height * ratio);
      setContainSize({ width, height });
    } else {
      const width = Math.floor(stageW);
      const height = Math.floor(width / ratio);
      setContainSize({ width, height });
    }
  }, [fitMode]);

  useEffect(() => {
    syncLayout();
    const stage = stageRef.current;
    let observer: ResizeObserver | null = null;
    if (stage && typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(() => syncLayout());
      observer.observe(stage);
    }
    window.addEventListener("resize", syncLayout);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", syncLayout);
    };
  }, [syncLayout]);

  const handlePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    seat: SeatLiveState
  ) => {
    if (!editMode || !containerRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = containerRef.current.getBoundingClientRect();
    const pointerXPct = ((e.clientX - rect.left) / rect.width) * 100;
    const pointerYPct = ((e.clientY - rect.top) / rect.height) * 100;
    dragOffset.current = {
      dx: pointerXPct - seat.xPct,
      dy: pointerYPct - seat.yPct,
    };
    setDraggingId(seat.id);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (
    e: React.PointerEvent<HTMLButtonElement>,
    seat: SeatLiveState
  ) => {
    if (
      !editMode ||
      draggingId !== seat.id ||
      !containerRef.current ||
      !onMoveSeat
    ) {
      return;
    }
    const rect = containerRef.current.getBoundingClientRect();
    const rawX =
      ((e.clientX - rect.left) / rect.width) * 100 - dragOffset.current.dx;
    const rawY =
      ((e.clientY - rect.top) / rect.height) * 100 - dragOffset.current.dy;
    const clampedX = Math.max(
      0,
      Math.min(100 - seat.widthPct, Math.round(rawX * 10) / 10)
    );
    const clampedY = Math.max(
      0,
      Math.min(100 - seat.heightPct, Math.round(rawY * 10) / 10)
    );
    onMoveSeat(seat.id, clampedX, clampedY);
  };

  const handlePointerUp = (
    e: React.PointerEvent<HTMLButtonElement>,
    seat: SeatLiveState
  ) => {
    if (!editMode || draggingId !== seat.id) return;
    setDraggingId(null);
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // ignore release failure if pointer already lifted
    }
  };

  const showTooltipForSeat = (seat: SeatLiveState, el: HTMLElement) => {
    if (editMode || typeof window === "undefined") return;
    const rect = el.getBoundingClientRect();
    const left = Math.min(
      Math.max(rect.left + rect.width / 2, 110),
      window.innerWidth - 110
    );
    const top = Math.max(rect.top, 60);
    setTooltip({ seat, left, top });
  };

  const canvasStyle: React.CSSProperties =
    fitMode === "contain" && containSize
      ? {
          width: `${containSize.width}px`,
          height: `${containSize.height}px`,
          aspectRatio: String(aspectRatio),
        }
      : {
          width: "100%",
          maxWidth: fitMode === "width" ? "680px" : "100%",
          aspectRatio: String(aspectRatio),
        };

  return (
    <div
      ref={stageRef}
      className={
        fitMode === "contain"
          ? "relative w-full lg:flex-1 lg:min-h-0 flex items-center justify-center overflow-hidden"
          : "relative w-full flex items-center justify-center overflow-hidden"
      }
    >
      <div
        ref={containerRef}
        style={canvasStyle}
        className="relative mx-auto shrink-0 select-none"
      >
        {/* High-res static DIPKOP floor plan artwork */}
        <img
          ref={imgRef}
          src={bgSrc}
          alt="DIPKOP Cafe Floor Plan"
          onLoad={syncLayout}
          className="w-full h-full block select-none pointer-events-none"
          draggable={false}
        />

        {/* Opaque percentage-positioned interactive table overlay layer */}
        <div className="absolute inset-0">
          {seats.map((seat) => {
            const tileStyle = TILE_GRADIENT[seat.status];
            const isSelected = selectedSeatId === seat.id;
            const isHovered = hoveredSeatId === seat.id;
            const isDimmed =
              activeZoneFilter !== "ALL" && seat.zone !== activeZoneFilter;

            return (
              <button
                key={seat.id}
                type="button"
                data-table-id={seat.code}
                onClick={() => !editMode && onSelectSeat?.(seat)}
                onMouseEnter={(e) => {
                  onHoverSeat?.(seat.id);
                  showTooltipForSeat(seat, e.currentTarget);
                }}
                onMouseLeave={() => {
                  onHoverSeat?.(null);
                  setTooltip(null);
                }}
                onPointerDown={(e) => handlePointerDown(e, seat)}
                onPointerMove={(e) => handlePointerMove(e, seat)}
                onPointerUp={(e) => handlePointerUp(e, seat)}
                aria-label={`${seat.code} (${seat.zone}) — ${seat.primaryLabel}${
                  seat.timingLabel ? `, ${seat.timingLabel}` : ""
                }`}
                style={{
                  left: `${seat.xPct}%`,
                  top: `${seat.yPct}%`,
                  width: `${seat.widthPct}%`,
                  height: `${seat.heightPct}%`,
                }}
                className={`absolute flex flex-col items-center justify-center px-0.5 rounded-[8px] shadow-[0_2px_6px_rgba(0,0,0,0.18)] leading-[1.1] transition-transform duration-150 focus:outline-none ${tileStyle} ${
                  isDimmed ? "opacity-30" : "opacity-100"
                } ${
                  isSelected
                    ? "ring-2 ring-offset-2 ring-[#1D3C2D] scale-[1.04] z-30"
                    : isHovered
                      ? "brightness-105 scale-[1.03] z-20"
                      : "hover:brightness-105 hover:scale-[1.03] z-10"
                } ${editMode ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"}`}
              >
                <span className="font-bold text-[clamp(11px,1.15vw,16px)] leading-[1.1]">
                  {seat.code}
                </span>
                {seat.floorChipSubLabel && (
                  <span className="text-[clamp(8px,0.7vw,11px)] font-medium opacity-95 mt-[1px] whitespace-nowrap">
                    {seat.floorChipSubLabel}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Floating Tooltip */}
      {tooltip && !editMode && (
        <div
          role="tooltip"
          style={{ left: `${tooltip.left}px`, top: `${tooltip.top}px` }}
          className="fixed z-50 pointer-events-none bg-[#1D3C2D] text-white px-3 py-1.5 rounded-lg text-xs leading-snug shadow-[0_8px_20px_rgba(24,44,33,0.25)] -translate-x-1/2 -translate-y-[calc(100%+10px)] whitespace-nowrap"
        >
          <div className="font-bold text-[12.5px]">
            {tooltip.seat.code} — {tooltip.seat.zone}
          </div>
          <div className="text-[#DCE9DD] text-[11.5px]">
            {tooltip.seat.primaryLabel}
            {tooltip.seat.timingLabel ? ` • ${tooltip.seat.timingLabel}` : ""}
          </div>
        </div>
      )}
    </div>
  );
}
