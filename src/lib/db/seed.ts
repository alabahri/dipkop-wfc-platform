import crypto from "node:crypto";
import { DEFAULT_TABLE_POSITIONS } from "@/lib/tables/floor-plan-positions";
import type { DbDriver } from "./types";

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function getLocalDateIsoInTz(date: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

function getTimeZoneOffsetMs(date: Date, timezone: string): number {
  const formatted = date.toLocaleString("en-US", { timeZone: timezone });
  const localAsUtc = new Date(formatted);
  const utc = new Date(date.toLocaleString("en-US", { timeZone: "UTC" }));
  return localAsUtc.getTime() - utc.getTime();
}

function zonedDateTimeIso(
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

export async function seedIfNeeded(db: DbDriver): Promise<void> {
  const now = new Date();
  const nowIso = now.toISOString();
  const tz = "Asia/Jakarta";
  const todayYmd = getLocalDateIsoInTz(now, tz);

  // 1. Cafe Settings
  const existingSettings = await db.query<{ id: number }>(
    "SELECT id FROM cafe_settings WHERE id = 1"
  );
  if (existingSettings.rowCount === 0) {
    await db.execute(
      `INSERT INTO cafe_settings (
        id, cafe_name, cafe_subtitle, whatsapp_number, whatsapp_template,
        timezone, open_hour, close_hour, default_reservation_hours, auto_reset_hour,
        last_reset_date, floor_plan_bg_url,
        ai_daily_cap_usd, ai_monthly_cap_usd, ai_default_duration_min,
        ai_default_unused_expiry_hours, ai_default_code_spend_cap_usd,
        ai_rate_limit_per_min, ai_max_input_tokens, ai_max_output_tokens,
        ai_max_file_size_mb, ai_max_files_per_session, ai_zdr_only, updated_at
      ) VALUES (
        $1, $2, $3, $4, $5,
        $6, $7, $8, $9, $10,
        $11, $12,
        $13, $14, $15,
        $16, $17,
        $18, $19, $20,
        $21, $22, $23, $24
      )`,
      [
        1,
        "DIPKOP.",
        "Coffee & Matcha",
        "6281234567890",
        "Hi DIPKOP! I would like to book seat {{seat}} ({{zone}}) {{window}}.",
        tz,
        10,
        24,
        6,
        24,
        todayYmd,
        null,
        15.0,
        300.0,
        120,
        48,
        0.75,
        12,
        6000,
        1500,
        5,
        5,
        true,
        nowIso,
      ]
    );
  }

  // 2. Staff Users
  const existingUsers = await db.query<{ id: string }>(
    "SELECT id FROM staff_users LIMIT 1"
  );
  if (existingUsers.rowCount === 0) {
    const adminPass = process.env.ADMIN_DEFAULT_PASSWORD || "dipkop2026";
    const baristaPass = process.env.BARISTA_DEFAULT_PASSWORD || "dipkop2026";
    await db.execute(
      `INSERT INTO staff_users (id, username, display_name, role, password_hash, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      ["staff-admin-1", "admin", "Cafe Admin", "admin", hashPassword(adminPass), nowIso]
    );
    await db.execute(
      `INSERT INTO staff_users (id, username, display_name, role, password_hash, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      ["staff-barista-1", "barista", "DIPKOP Barista", "barista", hashPassword(baristaPass), nowIso]
    );
  }

  // 3. Seats (exact 14 interactive tables aligned with 2048x2093 DIPKOP floor plan)
  const existingSeats = await db.query<{ id: string }>(
    "SELECT id FROM seats LIMIT 1"
  );
  if (existingSeats.rowCount === 0) {
    const seats = [
      // Outdoor Area (top row)
      { id: "seat-o1", code: "O1", zone: "Outdoor Area", type: "outdoor", cap: 4, ...DEFAULT_TABLE_POSITIONS.O1, order: 1 },
      { id: "seat-o2", code: "O2", zone: "Outdoor Area", type: "outdoor", cap: 4, ...DEFAULT_TABLE_POSITIONS.O2, order: 2 },
      { id: "seat-o3", code: "O3", zone: "Outdoor Area", type: "outdoor", cap: 4, ...DEFAULT_TABLE_POSITIONS.O3, order: 3 },
      { id: "seat-o4", code: "O4", zone: "Outdoor Area", type: "outdoor", cap: 4, ...DEFAULT_TABLE_POSITIONS.O4, order: 4 },
      // Indoor WFC Area (middle left 2x4 grid)
      { id: "seat-t1", code: "T1", zone: "Indoor WFC Area", type: "table", cap: 2, ...DEFAULT_TABLE_POSITIONS.T1, order: 5 },
      { id: "seat-t2", code: "T2", zone: "Indoor WFC Area", type: "table", cap: 2, ...DEFAULT_TABLE_POSITIONS.T2, order: 6 },
      { id: "seat-t3", code: "T3", zone: "Indoor WFC Area", type: "table", cap: 2, ...DEFAULT_TABLE_POSITIONS.T3, order: 7 },
      { id: "seat-t4", code: "T4", zone: "Indoor WFC Area", type: "table", cap: 2, ...DEFAULT_TABLE_POSITIONS.T4, order: 8 },
      { id: "seat-t5", code: "T5", zone: "Indoor WFC Area", type: "table", cap: 2, ...DEFAULT_TABLE_POSITIONS.T5, order: 9 },
      { id: "seat-t6", code: "T6", zone: "Indoor WFC Area", type: "table", cap: 2, ...DEFAULT_TABLE_POSITIONS.T6, order: 10 },
      { id: "seat-t7", code: "T7", zone: "Indoor WFC Area", type: "table", cap: 2, ...DEFAULT_TABLE_POSITIONS.T7, order: 11 },
      { id: "seat-t8", code: "T8", zone: "Indoor WFC Area", type: "table", cap: 2, ...DEFAULT_TABLE_POSITIONS.T8, order: 12 },
      // Premium Workstation (Monitor Setup - middle right)
      { id: "seat-p1", code: "P1", zone: "Premium Workstation", type: "workstation", cap: 1, ...DEFAULT_TABLE_POSITIONS.P1, order: 13 },
      { id: "seat-p2", code: "P2", zone: "Premium Workstation", type: "workstation", cap: 1, ...DEFAULT_TABLE_POSITIONS.P2, order: 14 },
    ];

    for (const s of seats) {
      await db.execute(
        `INSERT INTO seats (
          id, code, zone, seat_type, capacity,
          x_pct, y_pct, width_pct, height_pct,
          manual_override, override_note, override_until,
          sort_order, is_active, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
        [
          s.id, s.code, s.zone, s.type, s.cap,
          s.left, s.top, s.width, s.height,
          null, null, null,
          s.order, true, nowIso,
        ]
      );
    }

    // Seed realistic reservations relative to current server time so demo always shows live states:
    // - Ended (grey), Checked-In/Occupied (red), Reserved/Upcoming (amber), plus tomorrow's bookings
    const addHours = (h: number) => new Date(now.getTime() + h * 3600_000).toISOString();
    const tomorrowDate = new Date(now.getTime() + 24 * 3600_000);
    const tomorrowYmd = getLocalDateIsoInTz(tomorrowDate, tz);

    const demoReservations = [
      // Ended earlier today
      {
        id: "res-demo-1",
        seatId: "seat-t1",
        name: "Andi",
        phone: "628111000111",
        notes: "Morning WFC session",
        startAt: addHours(-4),
        endAt: addHours(-1),
        actualEndAt: addHours(-1),
        status: "ended",
      },
      // Upcoming later today on T1 -> T1 shows "Available till HH:MM" for walk-ins!
      {
        id: "res-demo-2",
        seatId: "seat-t1",
        name: "Rizky",
        phone: "628111000222",
        notes: "Afternoon focus block",
        startAt: addHours(2),
        endAt: addHours(6),
        actualEndAt: null,
        status: "reserved",
      },
      // Currently Occupied (Checked-In) on O2
      {
        id: "res-demo-3",
        seatId: "seat-o2",
        name: "Sarah",
        phone: "628111000333",
        notes: "6h standard WFC",
        startAt: addHours(-1.5),
        endAt: addHours(4.5),
        actualEndAt: null,
        status: "checked_in",
      },
      // Currently Occupied (Checked-In) on T3
      {
        id: "res-demo-4",
        seatId: "seat-t3",
        name: "Putri",
        phone: "628111000444",
        notes: "Thesis writing + AI voucher",
        startAt: addHours(-2),
        endAt: addHours(4),
        actualEndAt: null,
        status: "checked_in",
      },
      // Active Reserved now on O4 (customer hasn't arrived yet or booked slot active)
      {
        id: "res-demo-5",
        seatId: "seat-o4",
        name: "Fajar",
        phone: "628111000555",
        notes: "Reserved slot",
        startAt: addHours(-0.25),
        endAt: addHours(3.75),
        actualEndAt: null,
        status: "reserved",
      },
      // Currently Occupied on T7
      {
        id: "res-demo-6",
        seatId: "seat-t7",
        name: "Dimas",
        phone: "628111000666",
        notes: "Design sprint",
        startAt: addHours(-1),
        endAt: addHours(2),
        actualEndAt: null,
        status: "checked_in",
      },
      // Upcoming later today on T5 -> shows "Available till HH:MM"
      {
        id: "res-demo-7",
        seatId: "seat-t5",
        name: "Nadia",
        phone: "628111000777",
        notes: "Evening study group",
        startAt: addHours(2.5),
        endAt: addHours(6.5),
        actualEndAt: null,
        status: "reserved",
      },
      // Currently Occupied on P1 (Premium Monitor Setup)
      {
        id: "res-demo-8",
        seatId: "seat-p1",
        name: "Bima",
        phone: "628111000888",
        notes: "Dual monitor coding",
        startAt: addHours(-2),
        endAt: addHours(3),
        actualEndAt: null,
        status: "checked_in",
      },
      // Active Reserved on P2
      {
        id: "res-demo-9",
        seatId: "seat-p2",
        name: "Maya",
        phone: "628111000999",
        notes: "Premium monitor booking",
        startAt: addHours(-0.1),
        endAt: addHours(3.9),
        actualEndAt: null,
        status: "reserved",
      },
      // Tomorrow advance bookings (preserved by Closing-Time Reset!)
      {
        id: "res-demo-tmrw-1",
        seatId: "seat-p1",
        name: "Reza (Tomorrow)",
        phone: "628122000111",
        notes: "Advance tomorrow booking",
        startAt: zonedDateTimeIso(tomorrowYmd, 11, 0, tz),
        endAt: zonedDateTimeIso(tomorrowYmd, 17, 0, tz),
        actualEndAt: null,
        status: "reserved",
      },
      {
        id: "res-demo-tmrw-2",
        seatId: "seat-t2",
        name: "Sinta (Tomorrow)",
        phone: "628122000222",
        notes: "Advance tomorrow booking",
        startAt: zonedDateTimeIso(tomorrowYmd, 13, 0, tz),
        endAt: zonedDateTimeIso(tomorrowYmd, 19, 0, tz),
        actualEndAt: null,
        status: "reserved",
      },
    ];

    for (const r of demoReservations) {
      await db.execute(
        `INSERT INTO reservations (
          id, seat_id, customer_name, customer_phone, notes,
          start_at, end_at, actual_end_at, status, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          r.id, r.seatId, r.name, r.phone, r.notes,
          r.startAt, r.endAt, r.actualEndAt, r.status, nowIso, nowIso,
        ]
      );
    }
  }

  // 4. AI Models
  const existingModels = await db.query<{ id: string }>(
    "SELECT id FROM ai_models LIMIT 1"
  );
  if (existingModels.rowCount === 0) {
    const models = [
      { id: "openai/gpt-5-mini", provider: "OpenAI", name: "GPT-5 Mini", tier: "standard", vision: true, docs: true, inCost: 0.25, outCost: 2.0, maxReq: null, sort: 1 },
      { id: "google/gemini-2.5-flash", provider: "Google", name: "Gemini 2.5 Flash", tier: "standard", vision: true, docs: true, inCost: 0.15, outCost: 0.6, maxReq: null, sort: 2 },
      { id: "deepseek/deepseek-r1", provider: "DeepSeek", name: "DeepSeek R1", tier: "standard", vision: false, docs: true, inCost: 0.55, outCost: 2.19, maxReq: 25, sort: 3 },
      { id: "anthropic/claude-sonnet-4.6", provider: "Anthropic", name: "Claude Sonnet 4.6", tier: "premium", vision: true, docs: true, inCost: 3.0, outCost: 15.0, maxReq: 15, sort: 4 },
      { id: "anthropic/claude-opus-4.6", provider: "Anthropic", name: "Claude Opus 4.6", tier: "premium", vision: true, docs: true, inCost: 5.0, outCost: 25.0, maxReq: 10, sort: 5 },
      { id: "openai/gpt-5", provider: "OpenAI", name: "GPT-5", tier: "premium", vision: true, docs: true, inCost: 1.25, outCost: 10.0, maxReq: 15, sort: 6 },
      { id: "google/gemini-2.5-pro", provider: "Google", name: "Gemini 2.5 Pro", tier: "premium", vision: true, docs: true, inCost: 1.25, outCost: 10.0, maxReq: 15, sort: 7 },
    ];
    for (const m of models) {
      await db.execute(
        `INSERT INTO ai_models (
          id, provider, display_name, tier, supports_vision, supports_docs,
          input_cost_per_1m, output_cost_per_1m, max_requests_per_session, is_enabled, sort_order
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          m.id, m.provider, m.name, m.tier, m.vision, m.docs,
          m.inCost, m.outCost, m.maxReq, true, m.sort,
        ]
      );
    }
  }

  // 5. Demo Vouchers
  const existingVouchers = await db.query<{ id: string }>(
    "SELECT id FROM vouchers LIMIT 1"
  );
  if (existingVouchers.rowCount === 0) {
    const unusedExpiry = new Date(now.getTime() + 7 * 24 * 3600_000).toISOString();
    await db.execute(
      `INSERT INTO vouchers (
        id, code, label, duration_minutes, max_spend_usd, status,
        unused_expires_at, activated_at, expires_at, session_token_hash,
        spent_usd, request_count, created_by, created_at, purged_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
      [
        "voucher-demo-1",
        "DIP-DEMO-2026",
        "Demo Meal WFC Voucher (2h)",
        120,
        0.75,
        "unused",
        unusedExpiry,
        null,
        null,
        null,
        0,
        0,
        "system",
        nowIso,
        null,
      ]
    );
    await db.execute(
      `INSERT INTO vouchers (
        id, code, label, duration_minutes, max_spend_usd, status,
        unused_expires_at, activated_at, expires_at, session_token_hash,
        spent_usd, request_count, created_by, created_at, purged_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
      [
        "voucher-demo-2",
        "DIP-MATCHA-6H",
        "Premium Monitor Workstation Promo (6h)",
        360,
        1.5,
        "unused",
        unusedExpiry,
        null,
        null,
        null,
        0,
        0,
        "system",
        nowIso,
        null,
      ]
    );
  }
}
