import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { enforceAiChatGuardrails } from "@/lib/ai/guardrails";
import { streamAiCompletion } from "@/lib/ai/openrouter";
import { getActiveVoucherFromCookies } from "@/lib/ai/voucher";
import { getDb } from "@/lib/db";
import type {
  AiAttachmentRow,
  AiConversationRow,
  AiMessageRow,
} from "@/lib/db/types";
import { publishRealtime } from "@/lib/realtime/bus";

export const dynamic = "force-dynamic";

const globalForInFlight = globalThis as unknown as {
  __dipkopInFlightVouchers?: Set<string>;
};

function getInFlightSet(): Set<string> {
  if (!globalForInFlight.__dipkopInFlightVouchers) {
    globalForInFlight.__dipkopInFlightVouchers = new Set();
  }
  return globalForInFlight.__dipkopInFlightVouchers;
}

const chatSchema = z.object({
  conversationId: z.string().min(1).optional(),
  modelId: z.string().min(1),
  message: z.string().min(1).max(40000),
  attachmentIds: z.array(z.string()).max(10).optional(),
});

export async function POST(request: Request) {
  const session = await getActiveVoucherFromCookies();
  if (!session.valid) {
    return NextResponse.json(
      { error: "Session expired or invalid.", errorCode: session.reason },
      { status: 401 }
    );
  }

  let parsedBody: z.infer<typeof chatSchema>;
  try {
    const raw = await request.json();
    const parsed = chatSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid chat request payload." },
        { status: 400 }
      );
    }
    parsedBody = parsed.data;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const db = await getDb();
  const attachmentIds = parsedBody.attachmentIds ?? [];

  // Load only attachments owned by THIS voucher
  const attachments: AiAttachmentRow[] = [];
  for (const aid of attachmentIds) {
    const attRes = await db.query<AiAttachmentRow>(
      "SELECT * FROM ai_attachments WHERE id = $1 AND voucher_id = $2 LIMIT 1",
      [aid, session.voucher.id]
    );
    if (attRes.rows[0]) {
      attachments.push(attRes.rows[0]);
    }
  }

  // Ensure or create conversation strictly owned by this voucher
  let conversationId = parsedBody.conversationId;
  if (conversationId) {
    const convCheck = await db.query<AiConversationRow>(
      "SELECT * FROM ai_conversations WHERE id = $1 AND voucher_id = $2 LIMIT 1",
      [conversationId, session.voucher.id]
    );
    if (convCheck.rowCount === 0) {
      return NextResponse.json(
        { error: "Conversation not found for this session." },
        { status: 404 }
      );
    }
  } else {
    conversationId = `conv-${crypto.randomUUID().slice(0, 12)}`;
    const nowIso = new Date().toISOString();
    const title = parsedBody.message.trim().slice(0, 48) || "New Chat";
    await db.execute(
      `INSERT INTO ai_conversations (id, voucher_id, title, model_id, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        conversationId,
        session.voucher.id,
        title,
        parsedBody.modelId,
        nowIso,
        nowIso,
      ]
    );
  }

  // Load conversation history
  const prevMsgs = await db.query<AiMessageRow>(
    `SELECT * FROM ai_messages
     WHERE conversation_id = $1 AND voucher_id = $2
     ORDER BY created_at ASC`,
    [conversationId, session.voucher.id]
  );

  const historyText = prevMsgs.rows.map((m) => m.content).join("\n");
  const guardrail = await enforceAiChatGuardrails({
    db,
    voucher: session.voucher,
    settings: session.settings,
    modelId: parsedBody.modelId,
    promptText: `${historyText}\n${parsedBody.message}`,
    attachmentCount: attachments.length,
  });

  if (!guardrail.allowed) {
    return NextResponse.json(
      { error: guardrail.message, errorCode: guardrail.errorCode },
      { status: guardrail.status }
    );
  }

  const inFlight = getInFlightSet();
  if (inFlight.has(session.voucher.id)) {
    return NextResponse.json(
      {
        error: "Another response is still streaming for this voucher. Please wait.",
        errorCode: "CONCURRENT_REQUEST",
      },
      { status: 429 }
    );
  }
  inFlight.add(session.voucher.id);

  // Save user message immediately
  const userMsgId = `msg-${crypto.randomUUID().slice(0, 12)}`;
  const nowIso = new Date().toISOString();
  await db.execute(
    `INSERT INTO ai_messages (
      id, conversation_id, voucher_id, role, content, model_id,
      input_tokens, output_tokens, cost_usd, attachment_ids_json, created_at
    ) VALUES ($1, $2, $3, 'user', $4, $5, $6, 0, 0, $7, $8)`,
    [
      userMsgId,
      conversationId,
      session.voucher.id,
      parsedBody.message,
      parsedBody.modelId,
      guardrail.estimatedInputTokens,
      attachments.length > 0 ? JSON.stringify(attachments.map((a) => a.id)) : null,
      nowIso,
    ]
  );

  // Update conversation title if still default "New Chat"
  if (prevMsgs.rowCount === 0) {
    await db.execute(
      `UPDATE ai_conversations SET title = $1, model_id = $2, updated_at = $3 WHERE id = $4`,
      [
        parsedBody.message.trim().slice(0, 50) || "New Chat",
        parsedBody.modelId,
        nowIso,
        conversationId,
      ]
    );
  }

  const historyTurns = [
    ...prevMsgs.rows.slice(-14).map((m) => ({
      role: m.role,
      content: m.content,
    })),
    { role: "user" as const, content: parsedBody.message },
  ];

  const encoder = new TextEncoder();
  const voucherId = session.voucher.id;
  const releaseLock = () => getInFlightSet().delete(voucherId);
  request.signal.addEventListener("abort", releaseLock);

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        } catch {
          // closed
        }
      };

      send("init", { conversationId, userMessageId: userMsgId });

      try {
        const result = await streamAiCompletion({
          model: guardrail.model,
          settings: session.settings,
          history: historyTurns,
          attachments,
          onToken: (delta) => {
            send("token", { delta });
          },
        });

        const assistantMsgId = `msg-${crypto.randomUUID().slice(0, 12)}`;
        const finishIso = new Date().toISOString();

        await db.execute(
          `INSERT INTO ai_messages (
            id, conversation_id, voucher_id, role, content, model_id,
            input_tokens, output_tokens, cost_usd, attachment_ids_json, created_at
          ) VALUES ($1, $2, $3, 'assistant', $4, $5, $6, $7, $8, NULL, $9)`,
          [
            assistantMsgId,
            conversationId,
            session.voucher.id,
            result.fullText,
            guardrail.model.id,
            result.inputTokens,
            result.outputTokens,
            result.costUsd,
            finishIso,
          ]
        );

        await db.execute(
          `UPDATE vouchers
           SET spent_usd = spent_usd + $1,
               request_count = request_count + 1
           WHERE id = $2`,
          [result.costUsd, session.voucher.id]
        );

        await db.execute(
          `UPDATE ai_conversations SET model_id = $1, updated_at = $2 WHERE id = $3`,
          [guardrail.model.id, finishIso, conversationId]
        );

        // Anonymized ledger row (survives privacy purge!)
        await db.execute(
          `INSERT INTO ai_usage_logs (
            id, voucher_code_prefix, voucher_id_ref, model_id,
            input_tokens, output_tokens, cost_usd, created_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            `log-${crypto.randomUUID().slice(0, 12)}`,
            session.voucher.code.slice(0, 8),
            session.voucher.id,
            guardrail.model.id,
            result.inputTokens,
            result.outputTokens,
            result.costUsd,
            finishIso,
          ]
        );

        const nextSpent = Number(session.voucher.spent_usd) + result.costUsd;
        publishRealtime("ai.updated", { voucherId: session.voucher.id });

        send("done", {
          conversationId,
          assistantMessageId: assistantMsgId,
          inputTokens: result.inputTokens,
          outputTokens: result.outputTokens,
          costUsd: result.costUsd,
          spentUsd: nextSpent,
          maxSpendUsd: Number(session.voucher.max_spend_usd),
          providerMode: result.providerMode,
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "AI generation failed.";
        send("error", { error: message });
      } finally {
        releaseLock();
        try {
          controller.close();
        } catch {
          // already closed
        }
      }
    },
    cancel() {
      releaseLock();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
