"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, RotateCcw, Save, Trash2, Upload, X } from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { DipkopFloorPlan } from "@/components/tables/DipkopFloorPlan";
import type { SeatLiveState } from "@/lib/tables/availability";

export default function AdminFloorPlanEditorPage() {
  const [seats, setSeats] = useState<SeatLiveState[]>([]);
  const [floorPlanBgUrl, setFloorPlanBgUrl] = useState<string | null>(null);
  const [dirtyIds, setDirtyIds] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Add seat modal/form
  const [newCode, setNewCode] = useState("");
  const [newZone, setNewZone] = useState("Indoor WFC Area");
  const [newType, setNewType] = useState<SeatLiveState["seatType"]>("table");
  const [newCap, setNewCap] = useState(2);

  // Edit existing seat form (rename / resize / zone)
  const [editingSeatId, setEditingSeatId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
    code: "",
    zone: "Indoor WFC Area",
    capacity: 2,
    widthPct: 11,
    heightPct: 11,
  });

  const loadData = useCallback(async () => {
    const res = await fetch("/api/tables/live", { cache: "no-store" });
    if (!res.ok) return;
    const json = await res.json();
    setSeats(json.seats ?? []);
    setFloorPlanBgUrl(json.cafe?.floorPlanBgUrl ?? null);
    setDirtyIds(new Set());
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleMoveSeat = (seatId: string, xPct: number, yPct: number) => {
    setSeats((prev) =>
      prev.map((s) => (s.id === seatId ? { ...s, xPct, yPct } : s))
    );
    setDirtyIds((prev) => new Set(prev).add(seatId));
  };

  const handleSaveLayout = async () => {
    setSaving(true);
    setNotice(null);
    try {
      for (const id of dirtyIds) {
        const seat = seats.find((s) => s.id === id);
        if (!seat) continue;
        await fetch(`/api/tables/seats/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ xPct: seat.xPct, yPct: seat.yPct }),
        });
      }
      setNotice(`Saved positions for ${dirtyIds.size} updated seat(s).`);
      setDirtyIds(new Set());
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  const handleAddSeat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCode.trim()) return;
    setNotice(null);
    const res = await fetch("/api/tables/seats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: newCode.trim().toUpperCase(),
        zone: newZone,
        seatType: newType,
        capacity: newCap,
        xPct: 45,
        yPct: 80,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setNotice(json.error || "Failed to add seat.");
      return;
    }
    setNewCode("");
    setNotice(`Added seat ${json.seat.code} — drag it anywhere on the floor plan and click Save Layout!`);
    await loadData();
  };

  const handleDeleteSeat = async (seat: SeatLiveState) => {
    if (
      !confirm(
        `Deactivate seat ${seat.code}? Historical reservations will be preserved.`
      )
    ) {
      return;
    }
    const res = await fetch(`/api/tables/seats/${seat.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setNotice(`Removed seat ${seat.code} from active floor plan.`);
      await loadData();
    }
  };

  const handleUploadBg = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/tables/floor-plan/upload", {
      method: "POST",
      body: fd,
    });
    const json = await res.json();
    if (!res.ok) {
      setNotice(json.error || "Upload failed");
      return;
    }
    setFloorPlanBgUrl(json.floorPlanBgUrl);
    setNotice("Uploaded custom floor plan background!");
  };

  const handleResetBg = async () => {
    const fd = new FormData();
    fd.append("action", "reset");
    const res = await fetch("/api/tables/floor-plan/upload", {
      method: "POST",
      body: fd,
    });
    if (res.ok) {
      setFloorPlanBgUrl(null);
      setNotice("Restored built-in DIPKOP architectural floor plan.");
    }
  };

  const openEditSeat = (seat: SeatLiveState) => {
    setEditingSeatId(seat.id);
    setEditForm({
      code: seat.code,
      zone: seat.zone,
      capacity: seat.capacity,
      widthPct: seat.widthPct,
      heightPct: seat.heightPct,
    });
  };

  const handleSaveSeatEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSeatId) return;
    setNotice(null);
    const res = await fetch(`/api/tables/seats/${editingSeatId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: editForm.code.trim().toUpperCase(),
        zone: editForm.zone,
        capacity: editForm.capacity,
        widthPct: editForm.widthPct,
        heightPct: editForm.heightPct,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setNotice(json.error || "Failed to update seat.");
      return;
    }
    setNotice(`Updated seat ${json.seat.code}.`);
    setEditingSeatId(null);
    await loadData();
  };

  const headerRight = (
    <div className="flex flex-wrap items-center gap-2">
      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-xl border border-[#D8D5CB] bg-[#FAF9F5] hover:bg-[#EFECE2] text-xs font-bold cursor-pointer">
        <Upload className="w-3.5 h-3.5" />
        Upload Floor Plan (SVG/PNG)
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          onChange={handleUploadBg}
          className="hidden"
        />
      </label>
      {floorPlanBgUrl && (
        <button
          type="button"
          onClick={handleResetBg}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-xl border border-[#D8D5CB] text-xs font-bold hover:bg-[#FAF9F5]"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Default Floor Plan
        </button>
      )}
      <button
        type="button"
        onClick={handleSaveLayout}
        disabled={dirtyIds.size === 0 || saving}
        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 min-h-[34px] rounded-xl bg-[#1B3A2D] hover:bg-[#142B21] text-white text-xs font-bold disabled:opacity-40 transition"
      >
        <Save className="w-3.5 h-3.5" />
        Save Layout ({dirtyIds.size})
      </button>
    </div>
  );

  return (
    <AdminShell
      title="Floor Plan & Seat Layout Editor"
      subtitle="Drag seats to reposition them, add or edit workstations without breaking bookings, or upload a custom SVG/PNG floor plan."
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
        <div className="lg:col-span-8 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 rounded-2xl bg-white border border-[#E6E4DC] p-3 shadow-sm flex flex-col overflow-hidden">
            <DipkopFloorPlan
              seats={seats}
              floorPlanBgUrl={floorPlanBgUrl}
              editMode={true}
              onMoveSeat={handleMoveSeat}
              fitMode="contain"
            />
          </div>
        </div>

        <div className="lg:col-span-4 min-h-0 flex flex-col gap-3">
          {/* Top Card: Swap cleanly between Add Seat & Edit Selected Seat */}
          {editingSeatId ? (
            <form
              onSubmit={handleSaveSeatEdit}
              className="shrink-0 rounded-2xl bg-white border-2 border-[#1B3A2D] p-4 shadow-sm space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold flex items-center gap-1.5">
                  <Pencil className="w-3.5 h-3.5 text-[#1B3A2D]" />
                  Edit Seat Properties
                </h2>
                <button
                  type="button"
                  onClick={() => setEditingSeatId(null)}
                  aria-label="Close edit seat panel"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[#6B7280] hover:bg-[#F3F1E8] hover:text-[#17231C]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="space-y-1">
                  <span className="font-semibold text-[#54625A]">Code</span>
                  <input
                    type="text"
                    value={editForm.code}
                    onChange={(e) =>
                      setEditForm({ ...editForm, code: e.target.value })
                    }
                    required
                    className="w-full min-h-[34px] px-2.5 py-1.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5] font-bold uppercase"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[#54625A]">Capacity</span>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={editForm.capacity}
                    onChange={(e) =>
                      setEditForm({ ...editForm, capacity: Number(e.target.value) })
                    }
                    className="w-full min-h-[34px] px-2.5 py-1.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5]"
                  />
                </label>
                <label className="col-span-2 space-y-1">
                  <span className="font-semibold text-[#54625A]">Zone</span>
                  <select
                    value={editForm.zone}
                    onChange={(e) =>
                      setEditForm({ ...editForm, zone: e.target.value })
                    }
                    className="w-full min-h-[34px] px-2.5 py-1.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5]"
                  >
                    <option value="Outdoor Area">Outdoor Area</option>
                    <option value="Indoor WFC Area">Indoor WFC Area</option>
                    <option value="Premium Workstation">Premium Workstation</option>
                    <option value="Casual Lounge">Casual Lounge</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[#54625A]">Width (%)</span>
                  <input
                    type="number"
                    min={5}
                    max={40}
                    step={0.1}
                    value={editForm.widthPct}
                    onChange={(e) =>
                      setEditForm({ ...editForm, widthPct: Number(e.target.value) })
                    }
                    className="w-full min-h-[34px] px-2.5 py-1.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[#54625A]">Height (%)</span>
                  <input
                    type="number"
                    min={5}
                    max={40}
                    step={0.1}
                    value={editForm.heightPct}
                    onChange={(e) =>
                      setEditForm({ ...editForm, heightPct: Number(e.target.value) })
                    }
                    className="w-full min-h-[34px] px-2.5 py-1.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5]"
                  />
                </label>
              </div>
              <button
                type="submit"
                className="w-full min-h-[36px] py-2 rounded-xl bg-[#1B3A2D] text-white text-xs font-bold hover:bg-[#142B21]"
              >
                Save Seat Properties
              </button>
            </form>
          ) : (
            <form
              onSubmit={handleAddSeat}
              className="shrink-0 rounded-2xl bg-white border border-[#E6E4DC] p-4 shadow-sm space-y-2.5"
            >
              <h2 className="text-sm font-extrabold flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-[#1B3A2D]" />
                Add New Seat / Workstation
              </h2>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  placeholder="Code (e.g. P3)"
                  required
                  className="w-full min-h-[34px] px-2.5 py-1.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5] text-xs font-semibold uppercase"
                />
                <input
                  type="number"
                  min={1}
                  max={16}
                  value={newCap}
                  onChange={(e) => setNewCap(Number(e.target.value))}
                  aria-label="Seat capacity"
                  className="w-full min-h-[34px] px-2.5 py-1.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5] text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={newZone}
                  onChange={(e) => setNewZone(e.target.value)}
                  className="min-h-[34px] px-2.5 py-1.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5] text-xs"
                >
                  <option value="Outdoor Area">Outdoor Area</option>
                  <option value="Indoor WFC Area">Indoor WFC Area</option>
                  <option value="Premium Workstation">Premium Workstation</option>
                  <option value="Casual Lounge">Casual Lounge</option>
                </select>
                <select
                  value={newType}
                  onChange={(e) =>
                    setNewType(e.target.value as SeatLiveState["seatType"])
                  }
                  className="min-h-[34px] px-2.5 py-1.5 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5] text-xs"
                >
                  <option value="table">Standard Table</option>
                  <option value="workstation">Monitor Setup</option>
                  <option value="outdoor">Outdoor Table</option>
                  <option value="lounge">Lounge</option>
                </select>
              </div>
              <button
                type="submit"
                className="w-full min-h-[36px] py-2 rounded-xl bg-[#1B3A2D] text-white text-xs font-bold hover:bg-[#142B21]"
              >
                Add Seat to Floor Plan
              </button>
            </form>
          )}

          {/* Active Seat List filling remaining viewport height */}
          <div className="flex-1 min-h-0 flex flex-col rounded-2xl bg-white border border-[#E6E4DC] p-3.5 shadow-sm overflow-hidden">
            <h3 className="shrink-0 text-xs font-bold uppercase tracking-wider text-[#54625A] mb-2">
              Active Seats ({seats.length}) · Drag on map
            </h3>
            <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#F0EEE6] pr-0.5">
              {seats.map((s) => (
                <div
                  key={s.id}
                  className="py-1.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-bold">{s.code}</span>{" "}
                    <span className="text-[#6B7280]">
                      ({s.zone} · {s.xPct.toFixed(1)}%, {s.yPct.toFixed(1)}%)
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditSeat(s)}
                      className="w-8 h-8 rounded-lg border border-[#E6E4DC] flex items-center justify-center text-[#54625A] hover:bg-[#FAF9F5] hover:text-[#1B3A2D]"
                      title="Edit seat"
                      aria-label={`Edit seat ${s.code}`}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSeat(s)}
                      className="w-8 h-8 rounded-lg border border-[#E6E4DC] flex items-center justify-center text-[#54625A] hover:bg-red-50 hover:text-red-600"
                      title="Deactivate seat"
                      aria-label={`Deactivate seat ${s.code}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
