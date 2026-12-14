# Scalable Architecture & Database Schema

## 1. System Architecture

```text
+-------------------------------------------------------------------+
|                   Next.js 15 App Router (Full Stack)              |
|                                                                   |
|  Customer Surfaces                   Unified Staff Console        |
|  ├── /          (Live Floor Plan)    ├── /admin/login             |
|  ├── /ai        (AI Portal)          ├── /admin (Overview)        |
|                                      ├── /admin/tables            |
|  Realtime SSE Hook (useRealtime)     ├── /admin/timeline          |
|  └── /api/realtime/stream            ├── /admin/floor-plan        |
|                                      ├── /admin/vouchers          |
|  Backend Domain & Security Layer     ├── /admin/ai-settings       |
|  ├── src/lib/tables/availability.ts  └── /admin/settings          |
|  ├── src/lib/ai/voucher.ts                                        |
|  ├── src/lib/ai/guardrails.ts                                     |
|  ├── src/lib/ai/openrouter.ts                                     |
|  ├── src/lib/ai/purge.ts                                          |
|  └── src/lib/auth/staff.ts                                        |
+------------------------------+------------------------------------+
                               |
          +--------------------+--------------------+
          | Dual DB Driver (src/lib/db/index.ts)    |
          |  - Default: node:sqlite (./data/dipkop) |
          |  - Cloud:   pg (Supabase / PostgreSQL)  |
          +-----------------------------------------+
```

---

## 2. Dual-Driver Database Design (Zero-Config Local → Supabase Cloud)

All SQL queries across the application use standard PostgreSQL `$1, $2, ...` positional parameters and parameterized boolean values (`true`/`false`).
- When `DATABASE_URL` is **not set**, `src/lib/db/sqlite-driver.ts` uses Node 24's built-in `node:sqlite` (`DatabaseSync`), automatically translates `$1..$n` placeholders to SQLite `?1..?n` (converting booleans to `1`/`0`), enables `WAL` journal mode, and enforces `PRAGMA foreign_keys = ON`.
- When `DATABASE_URL` **is set** (e.g., Supabase Postgres or Docker Postgres), `src/lib/db/pg-driver.ts` connects using a singleton `pg.Pool` (tested locally on SQLite; run a smoke check against Postgres when configuring `DATABASE_URL`).
- Real-time browser updates run over the built-in SSE stream (`/api/realtime/stream` + `useRealtime`), requiring a single persistent Node instance (`docker compose up -d --build` or a Node container host). A ready-to-apply PostgreSQL schema (`supabase/migrations/001_initial_schema.sql`) also includes `CREATE PUBLICATION supabase_realtime` and Row Level Security policies for future multi-instance scaling.

---

## 3. Core Tables & Relationships

| Table | Purpose | Key Constraints / Notes |
|---|---|---|
| `cafe_settings` | Singleton café & AI configuration | Stores timezone (`Asia/Jakarta`), hours, WhatsApp template, daily/monthly AI caps, ZDR flag |
| `seats` | Floor-plan workstations & tables | Percentage coordinates (`x_pct`, `y_pct`, `width_pct`, `height_pct`), `manual_override`, soft-delete `is_active` |
| `reservations` | Scheduled & walk-in bookings | `seat_id` FK, UTC ISO timestamps (`start_at`, `end_at`, `actual_end_at`), `status` (`reserved`/`checked_in`/`ended`/`cancelled`) |
| `ai_models` | Catalog & per-session quotas | OpenRouter model IDs, vision/docs support, per-1M token prices, `max_requests_per_session` |
| `vouchers` | Time-limited AI access codes | Unique `code`, `status`, `expires_at`, `session_token_hash` (SHA-256), `spent_usd`, `max_spend_usd`, `purged_at` |
| `ai_conversations` | Customer chat threads | `voucher_id` FK `ON DELETE CASCADE` |
| `ai_messages` | Chat messages + token usage | `conversation_id` & `voucher_id` FK `ON DELETE CASCADE` |
| `ai_attachments` | Uploaded files & extracted text | `voucher_id` FK `ON DELETE CASCADE`; disk files isolated in `data/uploads/<voucher_id>/` |
| `ai_usage_logs` | Anonymized billing ledger | Retained after privacy purge so daily/monthly spend caps remain accurate without storing customer content |
| `staff_users` & `staff_sessions` | Barista & admin authentication | `scrypt` salted password hashes + `HttpOnly` SHA-256 session cookies |
| `rate_limits` | Sliding-window abuse protection | Guards voucher guessing (`8 attempts / 15 min`) and per-session chat RPM |

---

## 4. Seat Availability State-Derivation Rules

Every seat's live state is derived deterministically from `(seat, reservations, now, settings)` in the café's configured `timezone`:

1. **Manual `unavailable` override:** Seat is grey (`Unavailable`) with optional note (e.g., maintenance).
2. **Active reservation (`start_at <= now < effectiveEnd`):**
   - `status === 'checked_in'` → **Occupied** (red), shows `Available from HH:MM`.
   - `status === 'reserved'` → **Reserved** (amber), shows `From HH:MM` / `Available from HH:MM`.
   - Note: `effectiveEnd = actual_end_at ?? end_at`. When staff triggers **End Early**, `actual_end_at = now` and `status = 'ended'`, so the seat immediately exits this branch!
3. **Manual `occupied` override (walk-in without booking):** Seat is **Occupied** (red), shows `Occupied (Walk-in)` (or `Until HH:MM` if `override_until` is set).
4. **Otherwise → Available (green):**
   - If there is an upcoming `reserved` booking later **today** (`nextStart > now`): shows **`Available till HH:MM`** so walk-ins know exactly how long they can sit.
   - WhatsApp booking link pre-fills seat code, zone, and available window.

---

## 5. Voucher Security & Privacy Auto-Purge Model

1. **Activation Lock:** Voucher transitions atomically `unused -> active` only when `status = 'unused'` and `unused_expires_at > now`. A 256-bit random token is returned in an `HttpOnly; SameSite=Lax` cookie while only its SHA-256 digest is stored in `vouchers.session_token_hash`.
2. **Timer Integrity:** Countdown computes `remainingSeconds = max(0, floor((expires_at - serverNow) / 1000))`. Refreshing or closing the browser cannot reset `expires_at`.
3. **Backend Guardrails:** Before opening any OpenRouter/AI stream, the server enforces:
   - Session active & unexpired
   - Session RPM rate limit
   - Per-voucher spend cap (`spent_usd < max_spend_usd`)
   - Daily & monthly café spend caps
   - Model enabled & per-model session request limit
   - Input token ceiling & strict `max_tokens` output cap
4. **Automated Purge:** A background sweeper + lazy session check purges expired/revoked sessions by deleting `ai_messages`, `ai_conversations`, `ai_attachments`, and recursively removing `data/uploads/<voucher_id>/` from disk while preserving anonymized cost totals in `ai_usage_logs`.

---

## 6. Future Multi-Branch SaaS Scalability Path

Adding a `branches` table (`branch_id` FK on `seats`, `reservations`, `vouchers`, `cafe_settings`, `staff_users`) turns this codebase into a multi-café SaaS platform without rewriting the core domain engines.
