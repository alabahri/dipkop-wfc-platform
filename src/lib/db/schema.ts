import type { DbDriver } from "./types";

export const SQLITE_SCHEMA = `
CREATE TABLE IF NOT EXISTS cafe_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  cafe_name TEXT NOT NULL DEFAULT 'DIPKOP.',
  cafe_subtitle TEXT NOT NULL DEFAULT 'Coffee & Matcha',
  whatsapp_number TEXT NOT NULL DEFAULT '6281234567890',
  whatsapp_template TEXT NOT NULL DEFAULT 'Hi DIPKOP! I would like to reserve table {{seat}} ({{zone}}) {{window}}.',
  timezone TEXT NOT NULL DEFAULT 'Asia/Jakarta',
  open_hour INTEGER NOT NULL DEFAULT 10,
  close_hour INTEGER NOT NULL DEFAULT 24,
  default_reservation_hours INTEGER NOT NULL DEFAULT 6,
  auto_reset_hour INTEGER NOT NULL DEFAULT 24,
  last_reset_date TEXT,
  floor_plan_bg_url TEXT,
  ai_daily_cap_usd REAL NOT NULL DEFAULT 15.0,
  ai_monthly_cap_usd REAL NOT NULL DEFAULT 300.0,
  ai_default_duration_min INTEGER NOT NULL DEFAULT 120,
  ai_default_unused_expiry_hours INTEGER NOT NULL DEFAULT 48,
  ai_default_code_spend_cap_usd REAL NOT NULL DEFAULT 0.75,
  ai_rate_limit_per_min INTEGER NOT NULL DEFAULT 12,
  ai_max_input_tokens INTEGER NOT NULL DEFAULT 6000,
  ai_max_output_tokens INTEGER NOT NULL DEFAULT 1500,
  ai_max_file_size_mb INTEGER NOT NULL DEFAULT 5,
  ai_max_files_per_session INTEGER NOT NULL DEFAULT 5,
  ai_zdr_only INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS seats (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  zone TEXT NOT NULL,
  seat_type TEXT NOT NULL,
  capacity INTEGER NOT NULL DEFAULT 2,
  x_pct REAL NOT NULL,
  y_pct REAL NOT NULL,
  width_pct REAL NOT NULL DEFAULT 11,
  height_pct REAL NOT NULL DEFAULT 10,
  manual_override TEXT CHECK (manual_override IN ('occupied', 'unavailable')),
  override_note TEXT,
  override_until TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reservations (
  id TEXT PRIMARY KEY,
  seat_id TEXT NOT NULL REFERENCES seats(id) ON DELETE CASCADE,
  customer_name TEXT NOT NULL,
  customer_phone TEXT,
  notes TEXT,
  start_at TEXT NOT NULL,
  end_at TEXT NOT NULL,
  actual_end_at TEXT,
  status TEXT NOT NULL CHECK (status IN ('reserved', 'checked_in', 'ended', 'cancelled')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reservations_seat_time ON reservations(seat_id, start_at, end_at);

CREATE TABLE IF NOT EXISTS ai_models (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  display_name TEXT NOT NULL,
  tier TEXT NOT NULL CHECK (tier IN ('standard', 'premium')),
  supports_vision INTEGER NOT NULL DEFAULT 0,
  supports_docs INTEGER NOT NULL DEFAULT 1,
  input_cost_per_1m REAL NOT NULL DEFAULT 0.5,
  output_cost_per_1m REAL NOT NULL DEFAULT 1.5,
  max_requests_per_session INTEGER,
  is_enabled INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS vouchers (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  label TEXT,
  duration_minutes INTEGER NOT NULL DEFAULT 120,
  max_spend_usd REAL NOT NULL DEFAULT 0.75,
  status TEXT NOT NULL CHECK (status IN ('unused', 'active', 'expired', 'revoked', 'unused_expired')),
  unused_expires_at TEXT NOT NULL,
  activated_at TEXT,
  expires_at TEXT,
  session_token_hash TEXT UNIQUE,
  spent_usd REAL NOT NULL DEFAULT 0,
  request_count INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  purged_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_vouchers_status ON vouchers(status, expires_at);

CREATE TABLE IF NOT EXISTS ai_conversations (
  id TEXT PRIMARY KEY,
  voucher_id TEXT NOT NULL REFERENCES vouchers(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  model_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
  voucher_id TEXT NOT NULL REFERENCES vouchers(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL,
  model_id TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cost_usd REAL NOT NULL DEFAULT 0,
  attachment_ids_json TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_attachments (
  id TEXT PRIMARY KEY,
  voucher_id TEXT NOT NULL REFERENCES vouchers(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  storage_path TEXT NOT NULL,
  extracted_text TEXT,
  file_base64 TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_usage_logs (
  id TEXT PRIMARY KEY,
  voucher_code_prefix TEXT NOT NULL,
  voucher_id_ref TEXT NOT NULL,
  model_id TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cost_usd REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_usage_logs_created_at ON ai_usage_logs(created_at);

CREATE TABLE IF NOT EXISTS staff_users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'barista')),
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS staff_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES staff_users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS floor_plan_assets (
  key TEXT PRIMARY KEY,
  content_type TEXT NOT NULL,
  data_base64 TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`;

export const POSTGRES_SCHEMA = `
CREATE TABLE IF NOT EXISTS cafe_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  cafe_name TEXT NOT NULL DEFAULT 'DIPKOP.',
  cafe_subtitle TEXT NOT NULL DEFAULT 'Coffee & Matcha',
  whatsapp_number TEXT NOT NULL DEFAULT '6281234567890',
  whatsapp_template TEXT NOT NULL DEFAULT 'Hi DIPKOP! I would like to reserve table {{seat}} ({{zone}}) {{window}}.',
  timezone TEXT NOT NULL DEFAULT 'Asia/Jakarta',
  open_hour INTEGER NOT NULL DEFAULT 10,
  close_hour INTEGER NOT NULL DEFAULT 24,
  default_reservation_hours INTEGER NOT NULL DEFAULT 6,
  auto_reset_hour INTEGER NOT NULL DEFAULT 24,
  last_reset_date TEXT,
  floor_plan_bg_url TEXT,
  ai_daily_cap_usd DOUBLE PRECISION NOT NULL DEFAULT 15.0,
  ai_monthly_cap_usd DOUBLE PRECISION NOT NULL DEFAULT 300.0,
  ai_default_duration_min INTEGER NOT NULL DEFAULT 120,
  ai_default_unused_expiry_hours INTEGER NOT NULL DEFAULT 48,
  ai_default_code_spend_cap_usd DOUBLE PRECISION NOT NULL DEFAULT 0.75,
  ai_rate_limit_per_min INTEGER NOT NULL DEFAULT 12,
  ai_max_input_tokens INTEGER NOT NULL DEFAULT 6000,
  ai_max_output_tokens INTEGER NOT NULL DEFAULT 1500,
  ai_max_file_size_mb INTEGER NOT NULL DEFAULT 5,
  ai_max_files_per_session INTEGER NOT NULL DEFAULT 5,
  ai_zdr_only BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS seats (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  zone TEXT NOT NULL,
  seat_type TEXT NOT NULL,
  capacity INTEGER NOT NULL DEFAULT 2,
  x_pct DOUBLE PRECISION NOT NULL,
  y_pct DOUBLE PRECISION NOT NULL,
  width_pct DOUBLE PRECISION NOT NULL DEFAULT 11,
  height_pct DOUBLE PRECISION NOT NULL DEFAULT 10,
  manual_override TEXT CHECK (manual_override IN ('occupied', 'unavailable')),
  override_note TEXT,
  override_until TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reservations (
  id TEXT PRIMARY KEY,
  seat_id TEXT NOT NULL REFERENCES seats(id) ON DELETE CASCADE,
  customer_name TEXT NOT NULL,
  customer_phone TEXT,
  notes TEXT,
  start_at TEXT NOT NULL,
  end_at TEXT NOT NULL,
  actual_end_at TEXT,
  status TEXT NOT NULL CHECK (status IN ('reserved', 'checked_in', 'ended', 'cancelled')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reservations_seat_time ON reservations(seat_id, start_at, end_at);

CREATE TABLE IF NOT EXISTS ai_models (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  display_name TEXT NOT NULL,
  tier TEXT NOT NULL CHECK (tier IN ('standard', 'premium')),
  supports_vision BOOLEAN NOT NULL DEFAULT FALSE,
  supports_docs BOOLEAN NOT NULL DEFAULT TRUE,
  input_cost_per_1m DOUBLE PRECISION NOT NULL DEFAULT 0.5,
  output_cost_per_1m DOUBLE PRECISION NOT NULL DEFAULT 1.5,
  max_requests_per_session INTEGER,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS vouchers (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  label TEXT,
  duration_minutes INTEGER NOT NULL DEFAULT 120,
  max_spend_usd DOUBLE PRECISION NOT NULL DEFAULT 0.75,
  status TEXT NOT NULL CHECK (status IN ('unused', 'active', 'expired', 'revoked', 'unused_expired')),
  unused_expires_at TEXT NOT NULL,
  activated_at TEXT,
  expires_at TEXT,
  session_token_hash TEXT UNIQUE,
  spent_usd DOUBLE PRECISION NOT NULL DEFAULT 0,
  request_count INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  purged_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_vouchers_status ON vouchers(status, expires_at);

CREATE TABLE IF NOT EXISTS ai_conversations (
  id TEXT PRIMARY KEY,
  voucher_id TEXT NOT NULL REFERENCES vouchers(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  model_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
  voucher_id TEXT NOT NULL REFERENCES vouchers(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL,
  model_id TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cost_usd DOUBLE PRECISION NOT NULL DEFAULT 0,
  attachment_ids_json TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_attachments (
  id TEXT PRIMARY KEY,
  voucher_id TEXT NOT NULL REFERENCES vouchers(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  storage_path TEXT NOT NULL,
  extracted_text TEXT,
  file_base64 TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_usage_logs (
  id TEXT PRIMARY KEY,
  voucher_code_prefix TEXT NOT NULL,
  voucher_id_ref TEXT NOT NULL,
  model_id TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cost_usd DOUBLE PRECISION NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_usage_logs_created_at ON ai_usage_logs(created_at);

CREATE TABLE IF NOT EXISTS staff_users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'barista')),
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS staff_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES staff_users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  window_start BIGINT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS floor_plan_assets (
  key TEXT PRIMARY KEY,
  content_type TEXT NOT NULL,
  data_base64 TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`;

export async function ensureSchema(db: DbDriver): Promise<void> {
  await db.execBatch(db.dialect === "postgres" ? POSTGRES_SCHEMA : SQLITE_SCHEMA);
}
