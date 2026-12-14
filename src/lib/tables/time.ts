export function getLocalYmd(date: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${d}`;
}

export function formatLocalTimeHm(
  isoOrDate: string | Date,
  timezone: string
): string {
  const d = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

export function getLocalMinutesOfDay(date: Date, timezone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return (h === 24 ? 0 : h) * 60 + m;
}

export function getTimeZoneOffsetMs(date: Date, timezone: string): number {
  const localStr = date.toLocaleString("en-US", { timeZone: timezone });
  const utcStr = date.toLocaleString("en-US", { timeZone: "UTC" });
  return new Date(localStr).getTime() - new Date(utcStr).getTime();
}

export function zonedDateTimeToUtcIso(
  dateYmd: string,
  hour: number,
  minute: number,
  timezone: string
): string {
  const [y, m, d] = dateYmd.split("-").map(Number);
  const approxUtc = new Date(Date.UTC(y, m - 1, d, hour, minute, 0, 0));
  const offset = getTimeZoneOffsetMs(approxUtc, timezone);
  return new Date(approxUtc.getTime() - offset).toISOString();
}

export function zonedDayBoundsUtc(
  ymd: string,
  timezone: string
): { startUtc: Date; endUtc: Date } {
  const [y, m, d] = ymd.split("-").map(Number);
  const approxStart = new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
  const offsetStart = getTimeZoneOffsetMs(approxStart, timezone);
  const startUtc = new Date(approxStart.getTime() - offsetStart);
  const endUtc = new Date(startUtc.getTime() + 24 * 3600_000);
  return { startUtc, endUtc };
}
