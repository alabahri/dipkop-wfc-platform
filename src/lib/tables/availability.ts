import type {
  CafeSettingsRow,
  DbDriver,
  ReservationRow,
  SeatRow,
} from "@/lib/db/types";
import { asBool } from "@/lib/db/types";
import {
  formatLocalTimeHm,
  getLocalMinutesOfDay,
  getLocalYmd,
  getTimeZoneOffsetMs,
  zonedDateTimeToUtcIso,
  zonedDayBoundsUtc,
} from "./time";

export {
  formatLocalTimeHm,
  getLocalMinutesOfDay,
  getLocalYmd,
  getTimeZoneOffsetMs,
  zonedDateTimeToUtcIso,
  zonedDayBoundsUtc,
};

export type LiveSeatStatus =
  | "available"
  | "occupied"
  | "reserved"
  | "unavailable";

export interface SeatLiveState {
  id: string;
  code: string;
  zone: string;
  seatType: SeatRow["seat_type"];
  capacity: number;
  xPct: number;
  yPct: number;
  widthPct: number;
  heightPct: number;
  manualOverride: "occupied" | "unavailable" | null;
  overrideNote: string | null;
  overrideUntil: string | null;
  sortOrder: number;
  status: LiveSeatStatus;
  primaryLabel: string;
  timingLabel: string | null;
  floorChipSubLabel: string | null;
  activeReservation: ReservationRow | null;
  nextReservationToday: ReservationRow | null;
  upcomingToday: ReservationRow[];
  whatsappUrl: string | null;
}

export type TimelineBlockStatus = "ended" | "occupied" | "upcoming";

export interface TimelineBlock {
  id: string;
  seatId: string;
  seatCode: string;
  customerName: string;
  customerPhone: string | null;
  notes: string | null;
  startAt: string;
  endAt: string;
  actualEndAt: string | null;
  effectiveEndAt: string;
  rawStatus: ReservationRow["status"];
  blockStatus: TimelineBlockStatus;
  startMinutes: number;
  endMinutes: number;
  startLabel: string;
  endLabel: string;
}

export function getEffectiveEndMs(res: ReservationRow): number {
  return new Date(res.actual_end_at ?? res.end_at).getTime();
}

export function buildWhatsappUrl(
  settings: CafeSettingsRow,
  seat: SeatRow,
  windowText: string
): string {
  const cleanPhone = settings.whatsapp_number.replace(/[^\d]/g, "");
  const template =
    settings.whatsapp_template ||
    "Hi {{cafe}}! I would like to book seat {{seat}} ({{zone}}) {{window}}.";
  const message = template
    .replaceAll("{{cafe}}", settings.cafe_name)
    .replaceAll("{{seat}}", seat.code)
    .replaceAll("{{zone}}", seat.zone)
    .replaceAll("{{window}}", windowText)
    .trim();
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
}

export function computeSeatLiveState(
  seat: SeatRow,
  seatReservations: ReservationRow[],
  now: Date,
  settings: CafeSettingsRow
): SeatLiveState {
  const nowMs = now.getTime();
  const tz = settings.timezone || "Asia/Jakarta";
  const todayYmd = getLocalYmd(now, tz);
  const { endUtc: todayEndUtc } = zonedDayBoundsUtc(todayYmd, tz);
  const todayEndMs = todayEndUtc.getTime();

  const validReservations = seatReservations
    .filter((r) => r.status !== "cancelled" && r.status !== "ended")
    .sort((a, b) => new Date(a.start_at).getTime() - new Date(b.start_at).getTime());

  const activeReservation =
    validReservations.find((r) => {
      const startMs = new Date(r.start_at).getTime();
      const endMs = getEffectiveEndMs(r);
      return startMs <= nowMs && endMs > nowMs;
    }) ?? null;

  const upcomingToday = validReservations.filter((r) => {
    const startMs = new Date(r.start_at).getTime();
    return startMs > nowMs && startMs < todayEndMs;
  });

  const nextReservationToday = upcomingToday[0] ?? null;

  let status: LiveSeatStatus = "available";
  let primaryLabel = "Available";
  let timingLabel: string | null = null;
  let floorChipSubLabel: string | null = null;

  if (seat.manual_override === "unavailable") {
    status = "unavailable";
    primaryLabel = "Unavailable";
    timingLabel = seat.override_note || "Temporarily closed";
    floorChipSubLabel = "Closed";
  } else if (activeReservation) {
    const endLabel = formatLocalTimeHm(
      activeReservation.actual_end_at ?? activeReservation.end_at,
      tz
    );
    if (activeReservation.status === "checked_in") {
      status = "occupied";
      primaryLabel = "Occupied";
      timingLabel = `Available from ${endLabel}`;
      floorChipSubLabel = `Till ${endLabel}`;
    } else {
      status = "reserved";
      primaryLabel = "Reserved";
      timingLabel = `Available from ${endLabel}`;
      floorChipSubLabel = `From ${endLabel}`;
    }
  } else if (seat.manual_override === "occupied") {
    status = "occupied";
    primaryLabel = "Occupied";
    if (seat.override_until && new Date(seat.override_until).getTime() > nowMs) {
      const untilLabel = formatLocalTimeHm(seat.override_until, tz);
      timingLabel = `Available from ${untilLabel}`;
      floorChipSubLabel = `Till ${untilLabel}`;
    } else {
      timingLabel = seat.override_note || "Walk-in in use";
      floorChipSubLabel = "In use";
    }
  } else {
    status = "available";
    primaryLabel = "Available";
    if (nextReservationToday) {
      const nextStartLabel = formatLocalTimeHm(nextReservationToday.start_at, tz);
      timingLabel = `Available till ${nextStartLabel}`;
      floorChipSubLabel = `Till ${nextStartLabel}`;
    } else {
      timingLabel = "Open for booking";
      floorChipSubLabel = null;
    }
  }

  const whatsappUrl =
    status === "available"
      ? buildWhatsappUrl(
          settings,
          seat,
          nextReservationToday
            ? `(available till ${formatLocalTimeHm(nextReservationToday.start_at, tz)})`
            : "right now"
        )
      : null;

  return {
    id: seat.id,
    code: seat.code,
    zone: seat.zone,
    seatType: seat.seat_type,
    capacity: seat.capacity,
    xPct: seat.x_pct,
    yPct: seat.y_pct,
    widthPct: seat.width_pct,
    heightPct: seat.height_pct,
    manualOverride: seat.manual_override,
    overrideNote: seat.override_note,
    overrideUntil: seat.override_until,
    sortOrder: seat.sort_order,
    status,
    primaryLabel,
    timingLabel,
    floorChipSubLabel,
    activeReservation,
    nextReservationToday,
    upcomingToday,
    whatsappUrl,
  };
}

export function computeTimelineBlockStatus(
  res: ReservationRow,
  now: Date
): TimelineBlockStatus {
  const nowMs = now.getTime();
  const startMs = new Date(res.start_at).getTime();
  const effectiveEndMs = getEffectiveEndMs(res);

  if (res.status === "ended" || effectiveEndMs <= nowMs) {
    return "ended";
  }
  if (startMs <= nowMs && effectiveEndMs > nowMs) {
    return "occupied";
  }
  return "upcoming";
}

export function buildTimelineBlocksForDate(
  seats: SeatRow[],
  reservations: ReservationRow[],
  dateYmd: string,
  timezone: string,
  now: Date
): TimelineBlock[] {
  const { startUtc, endUtc } = zonedDayBoundsUtc(dateYmd, timezone);
  const dayStartMs = startUtc.getTime();
  const dayEndMs = endUtc.getTime();
  const seatMap = new Map(seats.map((s) => [s.id, s]));

  const blocks: TimelineBlock[] = [];
  for (const res of reservations) {
    if (res.status === "cancelled") continue;
    const seat = seatMap.get(res.seat_id);
    if (!seat) continue;

    const rStartMs = new Date(res.start_at).getTime();
    const rEndMs = getEffectiveEndMs(res);
    if (rEndMs <= dayStartMs || rStartMs >= dayEndMs) continue;

    const clampedStart = Math.max(rStartMs, dayStartMs);
    const clampedEnd = Math.min(rEndMs, dayEndMs);
    const startMinutes = Math.max(
      0,
      Math.round((clampedStart - dayStartMs) / 60_000)
    );
    const endMinutes = Math.min(
      1440,
      Math.max(startMinutes + 15, Math.round((clampedEnd - dayStartMs) / 60_000))
    );

    blocks.push({
      id: res.id,
      seatId: res.seat_id,
      seatCode: seat.code,
      customerName: res.customer_name,
      customerPhone: res.customer_phone,
      notes: res.notes,
      startAt: res.start_at,
      endAt: res.end_at,
      actualEndAt: res.actual_end_at,
      effectiveEndAt: res.actual_end_at ?? res.end_at,
      rawStatus: res.status,
      blockStatus: computeTimelineBlockStatus(res, now),
      startMinutes,
      endMinutes,
      startLabel: formatLocalTimeHm(clampedStart.toString() === "NaN" ? res.start_at : new Date(clampedStart), timezone),
      endLabel:
        endMinutes >= 1440
          ? "24:00"
          : formatLocalTimeHm(new Date(clampedEnd), timezone),
    });
  }

  return blocks;
}

export function hasTimeOverlap(
  existing: ReservationRow[],
  startAtIso: string,
  endAtIso: string,
  excludeReservationId?: string
): ReservationRow | null {
  const newStart = new Date(startAtIso).getTime();
  const newEnd = new Date(endAtIso).getTime();
  for (const r of existing) {
    if (r.id === excludeReservationId) continue;
    if (r.status === "cancelled" || r.status === "ended") continue;
    const rStart = new Date(r.start_at).getTime();
    const rEnd = getEffectiveEndMs(r);
    if (rStart < newEnd && rEnd > newStart) {
      return r;
    }
  }
  return null;
}

export async function performClosingReset(
  db: DbDriver,
  settings: CafeSettingsRow,
  now: Date = new Date(),
  mode: "manual" | "auto" = "manual"
): Promise<{
  clearedOverridesCount: number;
  endedStaleReservationsCount: number;
  preservedFutureReservationsCount: number;
  resetDate: string;
}> {
  const tz = settings.timezone || "Asia/Jakarta";
  const todayYmd = getLocalYmd(now, tz);
  const { startUtc: todayStartUtc } = zonedDayBoundsUtc(todayYmd, tz);
  const todayStartIso = todayStartUtc.toISOString();
  const nowIso = now.toISOString();

  // 1. Clear manual overrides (occupied/unavailable) on all seats
  const overrideRes = await db.execute(
    `UPDATE seats
     SET manual_override = NULL, override_note = NULL, override_until = NULL, updated_at = $1
     WHERE manual_override IS NOT NULL`,
    [nowIso]
  );

  // 2. End stale/started reservations while strictly preserving future advance bookings:
  //    - auto (day rollover): end only already-finished reservations or bookings from prior days (< todayStartIso)
  //    - manual (closing reset): end only bookings that already started (<= nowIso); future slots today/tomorrow stay intact
  const endedRes =
    mode === "auto"
      ? await db.execute(
          `UPDATE reservations
           SET status = 'ended', actual_end_at = COALESCE(actual_end_at, $1), updated_at = $1
           WHERE status IN ('reserved', 'checked_in')
             AND (COALESCE(actual_end_at, end_at) <= $1 OR start_at < $2)`,
          [nowIso, todayStartIso]
        )
      : await db.execute(
          `UPDATE reservations
           SET status = 'ended', actual_end_at = COALESCE(actual_end_at, $1), updated_at = $1
           WHERE status IN ('reserved', 'checked_in')
             AND start_at <= $1`,
          [nowIso]
        );

  // 3. Count preserved future reservations (starting after now)
  const futureCountRes = await db.query<{ cnt: number | string }>(
    `SELECT COUNT(*) AS cnt
     FROM reservations
     WHERE status IN ('reserved', 'checked_in')
       AND start_at > $1`,
    [nowIso]
  );

  await db.execute(
    `UPDATE cafe_settings SET last_reset_date = $1, updated_at = $2 WHERE id = 1`,
    [todayYmd, nowIso]
  );

  return {
    clearedOverridesCount: overrideRes.changes,
    endedStaleReservationsCount: endedRes.changes,
    preservedFutureReservationsCount: Number(futureCountRes.rows[0]?.cnt ?? 0),
    resetDate: todayYmd,
  };
}

export async function maybeAutoClosingReset(
  db: DbDriver,
  settings: CafeSettingsRow,
  now: Date = new Date()
): Promise<boolean> {
  const tz = settings.timezone || "Asia/Jakarta";
  const todayYmd = getLocalYmd(now, tz);
  if (settings.last_reset_date === todayYmd) {
    return false;
  }
  const currentHour = Math.floor(getLocalMinutesOfDay(now, tz) / 60);
  // Trigger auto-reset only when calendar date has moved forward
  if (!settings.last_reset_date || settings.last_reset_date < todayYmd) {
    if (settings.auto_reset_hour >= 24) {
      await performClosingReset(db, settings, now, "auto");
      return true;
    }
    if (currentHour >= settings.auto_reset_hour) {
      await performClosingReset(db, settings, now, "manual");
      return true;
    }
    const yesterdayYmd = getLocalYmd(
      new Date(now.getTime() - 24 * 3600_000),
      tz
    );
    if (!settings.last_reset_date || settings.last_reset_date < yesterdayYmd) {
      await performClosingReset(db, settings, now, "auto");
      return true;
    }
  }
  return false;
}

export function sanitizeSeatActiveFilter(seats: SeatRow[]): SeatRow[] {
  return seats
    .filter((s) => asBool(s.is_active))
    .sort((a, b) => a.sort_order - b.sort_order || a.code.localeCompare(b.code));
}
