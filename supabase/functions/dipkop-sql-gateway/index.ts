import postgres from "npm:postgres@3.4.3";

const dbUrl = Deno.env.get("SUPABASE_DB_URL");
if (!dbUrl) {
  throw new Error("SUPABASE_DB_URL is not configured");
}

const sql = postgres(dbUrl, {
  prepare: false,
  max: 5,
  idle_timeout: 20,
});

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function jsonResponse(payload: unknown, status = 200): Response {
  const body = JSON.stringify(payload, (_k, v) =>
    typeof v === "bigint" ? Number(v) : v
  );
  return new Response(body, {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    const providedKey = req.headers.get("x-dipkop-gateway-key");
    if (!providedKey) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    const providedHash = await sha256Hex(providedKey);
    const authRows = await sql<{ token_hash: string }[]>`
      SELECT token_hash FROM private.gateway_auth WHERE id = 1 LIMIT 1
    `;
    const expectedHash = authRows[0]?.token_hash;
    if (!expectedHash || !constantTimeEqual(providedHash, expectedHash)) {
      return jsonResponse({ error: "Forbidden" }, 403);
    }

    const body = await req.json();
    const op = body?.op as string;
    const queryText = body?.sql as string;
    const rawParams = Array.isArray(body?.params) ? body.params : [];
    const params = rawParams.map((v: unknown) => (v === undefined ? null : v));

    if (!queryText || typeof queryText !== "string") {
      return jsonResponse({ error: "Missing SQL" }, 400);
    }

    if (op === "execBatch") {
      await sql.unsafe(queryText);
      return jsonResponse({ ok: true });
    }

    if (op === "query") {
      const rows = await sql.unsafe(queryText, params);
      return jsonResponse({
        rows: Array.from(rows),
        rowCount: rows.length,
      });
    }

    if (op === "execute") {
      const res = await sql.unsafe(queryText, params);
      return jsonResponse({
        changes: Number(res.count ?? 0),
      });
    }

    return jsonResponse({ error: "Unsupported op" }, 400);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gateway SQL error";
    console.error("dipkop-sql-gateway error:", msg);
    return jsonResponse({ error: msg }, 500);
  }
});
