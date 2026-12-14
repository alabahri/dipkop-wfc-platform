export interface SqlQueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface DbDriver {
  readonly dialect: "sqlite" | "postgres";
  query<T = Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<SqlQueryResult<T>>;
  execute(sql: string, params?: unknown[]): Promise<{ changes: number }>;
  execBatch(sql: string): Promise<void>;
  transaction<T>(fn: (tx: DbDriver) => Promise<T>): Promise<T>;
}

export interface CafeSettingsRow {
  id: number;
  cafe_name: string;
  cafe_subtitle: string;
  whatsapp_number: string;
  whatsapp_template: string;
  timezone: string;
  open_hour: number;
  close_hour: number;
  default_reservation_hours: number;
  auto_reset_hour: number;
  last_reset_date: string | null;
  floor_plan_bg_url: string | null;
  ai_daily_cap_usd: number;
  ai_monthly_cap_usd: number;
  ai_default_duration_min: number;
  ai_default_unused_expiry_hours: number;
  ai_default_code_spend_cap_usd: number;
  ai_rate_limit_per_min: number;
  ai_max_input_tokens: number;
  ai_max_output_tokens: number;
  ai_max_file_size_mb: number;
  ai_max_files_per_session: number;
  ai_zdr_only: number | boolean;
  updated_at: string;
}

export type SeatZone =
  | "Outdoor Area"
  | "Indoor WFC Area"
  | "Premium Workstation"
  | "Casual Lounge";

export type SeatType = "outdoor" | "table" | "workstation" | "lounge";

export interface SeatRow {
  id: string;
  code: string;
  zone: string;
  seat_type: SeatType;
  capacity: number;
  x_pct: number;
  y_pct: number;
  width_pct: number;
  height_pct: number;
  manual_override: "occupied" | "unavailable" | null;
  override_note: string | null;
  override_until: string | null;
  sort_order: number;
  is_active: number | boolean;
  updated_at: string;
}

export type ReservationStatus = "reserved" | "checked_in" | "ended" | "cancelled";

export interface ReservationRow {
  id: string;
  seat_id: string;
  customer_name: string;
  customer_phone: string | null;
  notes: string | null;
  start_at: string;
  end_at: string;
  actual_end_at: string | null;
  status: ReservationStatus;
  created_at: string;
  updated_at: string;
}

export interface AiModelRow {
  id: string;
  provider: string;
  display_name: string;
  tier: "standard" | "premium";
  supports_vision: number | boolean;
  supports_docs: number | boolean;
  input_cost_per_1m: number;
  output_cost_per_1m: number;
  max_requests_per_session: number | null;
  is_enabled: number | boolean;
  sort_order: number;
}

export type VoucherStatus =
  | "unused"
  | "active"
  | "expired"
  | "revoked"
  | "unused_expired";

export interface VoucherRow {
  id: string;
  code: string;
  label: string | null;
  duration_minutes: number;
  max_spend_usd: number;
  status: VoucherStatus;
  unused_expires_at: string;
  activated_at: string | null;
  expires_at: string | null;
  session_token_hash: string | null;
  spent_usd: number;
  request_count: number;
  created_by: string;
  created_at: string;
  purged_at: string | null;
}

export interface AiConversationRow {
  id: string;
  voucher_id: string;
  title: string;
  model_id: string;
  created_at: string;
  updated_at: string;
}

export interface AiMessageRow {
  id: string;
  conversation_id: string;
  voucher_id: string;
  role: "user" | "assistant" | "system";
  content: string;
  model_id: string;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
  attachment_ids_json: string | null;
  created_at: string;
}

export interface AiAttachmentRow {
  id: string;
  voucher_id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  storage_path: string;
  extracted_text: string | null;
  file_base64?: string | null;
  created_at: string;
}

export interface AiUsageLogRow {
  id: string;
  voucher_code_prefix: string;
  voucher_id_ref: string;
  model_id: string;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
  created_at: string;
}

export interface StaffUserRow {
  id: string;
  username: string;
  display_name: string;
  role: "admin" | "barista";
  password_hash: string;
  created_at: string;
}

export interface StaffSessionRow {
  token_hash: string;
  user_id: string;
  expires_at: string;
  created_at: string;
}

export function asBool(v: number | boolean | null | undefined): boolean {
  return v === true || v === 1;
}
