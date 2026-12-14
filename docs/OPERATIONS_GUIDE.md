# Staff & Administrator Operations Guide

## 1. Logging Into the Staff Console
1. Open `/admin/login`.
2. Sign in with your staff credentials:
   - **Admin:** `admin` / `dipkop2026` (full access: tables, timeline, floor plan editor, vouchers, AI spend caps, café settings)
   - **Barista:** `barista` / `dipkop2026` (daily operations: table controls, timeline, generating/extending/revoking vouchers)

---

## 2. Daily Table & Workstation Management (`/admin/tables` & `/admin/timeline`)

### Quick Seat Status Changes
- Click any seat on the floor plan or table list in `/admin/tables`:
  - **Mark Available:** Clears walk-in occupancy/unavailable overrides immediately.
  - **Mark Occupied (Walk-in):** Turns the seat red immediately on the customer floor plan.
  - **Create Reservation (Default 6h):** Enter customer name, start time, and duration (defaults to 6 hours, configurable). Turns seat amber (`Reserved`) or red (`Checked In`) and automatically computes *"Available till HH:MM"* for earlier walk-ins.
  - **Mark Unavailable:** Marks the seat grey (e.g., maintenance or reserved equipment).

### Early Checkout / Status Overwrite
- If a customer booked for 6 hours but leaves after 5 hours:
  1. Click the seat in `/admin/tables` or click their booking block in `/admin/timeline`.
  2. Click **End Early / Free Seat**.
  3. The reservation immediately ends at the current time (`Ended` grey block on timeline) and the seat turns green (`Available`) on the customer app.

### Using the Multi-Day Timeline (`/admin/timeline`)
- Use the date switcher (`< Prev`, `Today`, `Next >`, or date picker) to inspect today and upcoming days.
- The **red dashed vertical line (`Now HH:MM`)** tracks current café local time.
- **Colors:** Dark slot = Available · Red = Occupied · Amber = Upcoming · Grey = Ended.
- Click any empty slot to create a booking at that exact table and hour; click any block to check in, extend (+1h/+2h), end early, or cancel.

### Closing-Time Reset
- At closing time, click **Closing-Time Reset** in `/admin/tables` (or `/admin`).
- This clears all manual walk-in overrides/unavailable flags and closes out bookings that have already started while **strictly preserving all upcoming reservations later today, tomorrow, and on future dates**.

### Updating the Floor Plan (`/admin/floor-plan`) — Admin Only
- Drag and drop any seat tile to reposition it on the layout.
- Click the **pencil icon** on any active seat to rename its code, change zone/capacity, or resize its dimensions (`widthPct` / `heightPct`).
- Click **+ Add Seat / Workstation** to add new tables without touching code.
- Upload a new SVG/PNG floor plan image anytime or click **Save Layout**.

---

## 3. Managing 2-Hour AI Portal Vouchers (`/admin/vouchers` & `/admin/ai-settings`)

### Issuing a Code to a Customer
1. Open `/admin/vouchers`.
2. Click **Generate 2h Code** (for immediate meal purchase) or **Batch Generate** (to pre-print 5–50 codes for rush hours).
3. Hand the customer the printed code (e.g., `DIP-7K4M-9P`) or let them scan the QR code to open `/ai`.
4. Their 2-hour timer begins **only when they enter the code**, cannot be reset by refreshing, and locks out a second device.

### Extending or Revoking Access
- **Extend (+30m / +1h / +2h):** Adds time immediately to an active session's server timer.
- **Revoke & Purge:** Immediately terminates the customer's session and deletes all their conversation history and uploaded files.

### Controlling AI API Spend (`/admin/ai-settings`) — Admin Only
- Set **Daily Café Cap ($)** and **Monthly Café Cap ($)**, default **Per-Code Cap ($)**, **Requests/Min**, **Max Input/Output Tokens**, and **File Upload Limits**.
- Toggle expensive models (e.g., `Claude Opus 4.6`, `Claude Sonnet 4.6`, `GPT-5`, `Gemini 2.5 Pro`) on/off or set **Max Messages per Session** per model so complimentary users can't burn expensive token budgets.
