# DIPKOP WFC Platform — Real-Time Table Management & Multi-Model AI Portal

[![CI](https://github.com/alabahri/dipkop-wfc-platform/actions/workflows/ci.yml/badge.svg)](https://github.com/alabahri/dipkop-wfc-platform/actions/workflows/ci.yml)
![Next.js 15](https://img.shields.io/badge/Next.js-15-000000?style=flat-square&logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![PostgreSQL / Supabase](https://img.shields.io/badge/PostgreSQL_%2F_Supabase-Dual_Driver-3ECF8E?style=flat-square&logo=supabase&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-1B3A2D?style=flat-square)
[![Live Demo](https://img.shields.io/badge/Live_Demo-Vercel-1D3C2D?style=flat-square&logo=vercel)](https://dipkop-wfc-platform.vercel.app/)

A unified, production-deployed **Next.js 15 + TypeScript** hospitality & AI workspace platform built for **DIPKOP Coffee & Matcha**'s Work From Café (WFC) experience.

It combines two customer-facing applications and a role-gated staff operations console on one shared codebase and database layer:
1. **Real-Time Table & Workstation Management** (`/`, `/admin/tables`, `/admin/timeline`, `/admin/floor-plan`)
2. **Voucher-Gated Multi-Model AI Web Portal** (`/ai`, `/admin/vouchers`, `/admin/ai-settings`)

---

## Live Demo

> **Hosted on Vercel + Supabase:** [https://dipkop-wfc-platform.vercel.app/](https://dipkop-wfc-platform.vercel.app/)

| Surface | Live URL | Access / Demo Credentials |
|---|---|---|
| **Customer Live Table Map** | [`https://dipkop-wfc-platform.vercel.app/`](https://dipkop-wfc-platform.vercel.app/) | Public (Floor Plan + List View + WhatsApp booking) |
| **Customer Multi-Model AI Portal** | [`https://dipkop-wfc-platform.vercel.app/ai`](https://dipkop-wfc-platform.vercel.app/ai) | Voucher pass: generate a fresh 2h pass in `/admin/vouchers` (or try `DIP-DEMO-2026` if unused) |
| **Staff Operations Console** | [`https://dipkop-wfc-platform.vercel.app/admin/login`](https://dipkop-wfc-platform.vercel.app/admin/login) | Admin: `admin` / `dipkop2026` · Barista: `barista` / `dipkop2026` |

> **AI Provider Routing:** The live hosted demo runs against a server-side testing API key (`Groq Live`) protected by per-voucher USD spend caps, request rate limits, and daily/monthly spend guardrails. In local mode with no API keys set, the platform automatically uses its built-in **Streaming AI Simulator** so every flow works offline with zero external dependencies.

---

## Screenshots

### 1. Customer Live Table Availability (Hybrid 2048×2093 Architectural Floor Plan)
![Live Table Availability](docs/screenshots/live-table-availability.png)

### 2. Voucher-Gated Multi-Model AI Portal (Streaming Markdown & Code + Live Countdown)
![Multi-Model AI Portal](docs/screenshots/ai-portal-chat.png)

### 3. Staff Daily & Multi-Day Reservation Timeline (Dark Gantt Schedule)
![Staff Multi-Day Reservation Timeline](docs/screenshots/staff-timeline.png)

---

## Key Features & Engineering Highlights

### System 1 — Real-Time Table & Workstation Management
- **Precision Hybrid Floor Plan:** Renders a high-resolution `2048×2093` architectural café illustration (`public/floor-plan.webp`) locked to exact aspect ratio with percentage-calibrated interactive seat overlays (`O1–O4`, `T1–T8`, `P1–P2`) and a zero-scroll desktop viewport lock.
- **Floor Plan + List View & Live Status Sync:** Instant switching between spatial map and tabular list view synchronized via Server-Sent Events (`/api/realtime/stream`).
- **Smart Walk-In Windows & WhatsApp Booking:** Automatically computes mid-day availability gaps (*"Available till 16:35"*, *"From 16:05"*) and pre-fills `https://wa.me/...` booking links with seat code, zone, and available hours.
- **Staff Controls & Dark Gantt Timeline:** Baristas can mark walk-ins occupied, create bookings (default 6h), release tables early (`End Early`) when guests leave ahead of schedule, run closing-time resets preserving next-day reservations, and drag/resize or add seats in `/admin/floor-plan` without touching code.

### System 2 — Zero-Signup Multi-Model AI Web Portal
- **Voucher-Only Authentication:** Meal customers scan a QR code or enter a randomized pass (`DIP-XXXX-XX`) with no email, password, or account registration required.
- **Multi-Model Catalog:** Clean ChatGPT-style UI with DIPKOP branding, light/dark toggle, multi-chat sessions, image/document uploads, syntax-highlighted code blocks, KaTeX math rendering, and model switching across:
  - `GPT-5 Mini` · `Gemini 2.5 Flash` · `DeepSeek R1`
  - `Claude Sonnet 4.6` · `Claude Opus 4.6` · `GPT-5` · `Gemini 2.5 Pro`
- **Server-Enforced Session & Budget Guardrails:**
  - Single-active-device session binding (`HttpOnly` SHA-256 cookie; refreshing/closing the browser never resets the countdown timer).
  - Staff can extend (`+30m` / `+1h` / `+2h`) or revoke sessions instantly from `/admin/vouchers`.
  - Backend-only API keys with per-voucher spend caps, per-model message limits, requests-per-minute throttling, input/output token limits, daily/monthly café spend caps, and brute-force IP lockout.
- **Session Isolation & Auto-Purge Privacy:** Every query is scoped to the active voucher; expired or revoked sessions automatically hard-delete all conversation rows and uploaded files while retaining only anonymized token/spend ledger totals. Supports OpenRouter Zero Data Retention (`AI_ZDR_ONLY=true`).

---

## Architecture & Tech Stack

- **Framework:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS
- **Dual-Driver Database Layer (`src/lib/db/index.ts`):**
  - **Local Zero-Config:** Node.js built-in `node:sqlite` (`./data/dipkop.db`) — starts cleanly with zero external setup.
  - **Cloud Production:** Parameterized PostgreSQL (`pg.Pool`) or HTTPS Edge SQL Gateway (`dipkop-sql-gateway` on Supabase Edge Functions).
- **Documentation:**
  - [Architecture & Database Schema](docs/ARCHITECTURE.md)
  - [API Data Retention & Privacy Architecture](docs/PRIVACY_AND_DATA_RETENTION.md)
  - [Staff & Administrator Operations Guide](docs/OPERATIONS_GUIDE.md)

---

## Quick Start (Zero-Config Local Mode)

```bash
git clone https://github.com/alabahri/dipkop-wfc-platform.git
cd dipkop-wfc-platform
npm install
npm run dev
```

Open `http://localhost:3000`:
- **Customer Floor Plan:** `http://localhost:3000/`
- **Customer AI Portal:** `http://localhost:3000/ai` (demo voucher: `DIP-DEMO-2026`)
- **Staff Console:** `http://localhost:3000/admin/login` (`admin` / `dipkop2026` or `barista` / `dipkop2026`)

---

## Cloud & Docker Deployment

1. Copy `.env.example` to `.env` and configure `APP_SECRET`, staff passwords, optional `DATABASE_URL` (run `supabase/migrations/001_initial_schema.sql` on Supabase/Postgres), and optional `OPENROUTER_API_KEY` (or `GROQ_API_KEY`).
2. Deploy on Docker Compose (`docker compose up -d --build`) for stateful local-disk SSE + purge hosting, or deploy to Vercel backed by PostgreSQL / Supabase.

---

## Verification & Test Suite

```bash
npx tsc --noEmit
npm run test:db
npm run test:tables
npm run test:ai
npm run build
```

---

## Author & License

Built by **Ala Bahri** · [GitHub](https://github.com/alabahri) · Released under the [MIT License](LICENSE).
