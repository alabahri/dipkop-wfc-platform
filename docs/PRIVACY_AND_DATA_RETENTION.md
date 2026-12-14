# API Data Retention & Privacy Architecture Disclosure

## 1. Platform-Level Privacy Guarantees (DIPKOP Portal)

Because the café's AI portal is shared by unrelated walk-in customers on public or personal devices without user accounts, **session isolation and automatic erasure** are enforced at the architecture level:

1. **Zero Personal Identifiers Required:** Customers never submit an email, phone number, password, or name to access `/ai`.
2. **Cryptographically Bound Session Cookie:** Activating a voucher generates a 256-bit random session token stored only as an `HttpOnly; SameSite=Lax` cookie (`dipkop_ai_session`), while the database stores only its SHA-256 hash. A second browser or device attempting to reuse the same code is rejected (`409 CODE_ALREADY_IN_USE`).
3. **Strict Backend Ownership Filtering:** Every conversation, message, and uploaded file query filters by `voucher_id = session.voucherId`. Cross-session access returns `404`.
4. **Automatic Post-Expiry & Revocation Purge:**
   - Triggered automatically by a background sweeper (every 60s), lazily whenever an expired session checks `/api/ai/*`, and immediately when staff clicks **Revoke & Purge**.
   - Hard-deletes all rows in `ai_messages`, `ai_conversations`, and `ai_attachments` for that voucher.
   - Recursively removes `data/uploads/<voucher_id>/` from disk.
   - Retains **only** anonymized aggregate cost rows (`voucher_code_prefix`, `model_id`, `input_tokens`, `output_tokens`, `cost_usd`, `created_at`) in `ai_usage_logs` with zero prompt text or file content.

---

## 2. Upstream AI Provider Data Retention Policies (Review & Disclosure)

When `OPENROUTER_API_KEY` is enabled in production, prompts travel from the DIPKOP server to OpenRouter and the selected upstream model provider. Before go-live, the café administrator should note each provider's **API (non-consumer)** retention policy:

| Provider / Gateway | Default API Retention Policy | Zero Data Retention (ZDR) / Training Opt-Out | Platform Enforcement |
|---|---|---|---|
| **OpenRouter** | Does not store prompt/completion text by default; logs only request metadata unless prompt logging is opted in | Supports `"provider": { "data_collection": "deny" }` on every request to restrict routing strictly to endpoints that do not retain or train on data | **Enabled by default** via `AI_ZDR_ONLY=true` (`ai_zdr_only` toggle in `/admin/ai-settings`) |
| **OpenAI (API)** | API inputs/outputs are **not used to train models** by default; retained up to 30 days for abuse monitoring unless ZDR is approved | Eligible accounts may request Zero Data Retention | Routed through OpenRouter API (never consumer ChatGPT) |
| **Anthropic Claude (API)** | Commercial API inputs/outputs are **not used to train models**; standard operational/safety logs retained briefly (typically up to 7–30 days depending on tier/agreement) | Enterprise / qualifying API tiers support Zero Data Retention | Routed through OpenRouter API with ZDR routing flag |
| **Google Gemini (Paid API)** | Paid Gemini API traffic is **not used to improve Google products or train models** (free-tier AI Studio keys *may* log data — **always use paid billing** in production) | Paid API / Vertex AI offers zero-prompt-logging controls | Use paid API / OpenRouter paid tier only |
| **DeepSeek (API)** | Standard DeepSeek API hosted in PRC servers may retain logs per DeepSeek's API privacy terms | For strict ZDR compliance, route DeepSeek models via **US/EU Zero-Data-Retention hosts on OpenRouter** (e.g., Fireworks / Together / Bedrock ZDR endpoints) | With `AI_ZDR_ONLY=true`, OpenRouter automatically filters out endpoints that log or train on prompts |

> **Administrator Recommendation:** Keep **`ZDR Only` (`ai_zdr_only = true`)** turned **ON** in `/admin/ai-settings` so OpenRouter refuses any upstream provider endpoint that logs prompts or trains on customer inputs.
