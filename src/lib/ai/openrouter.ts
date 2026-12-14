import fs from "node:fs";
import type { AiAttachmentRow, AiModelRow, CafeSettingsRow } from "@/lib/db/types";
import { asBool } from "@/lib/db/types";
import { estimateTokens } from "./guardrails";

export interface ChatTurnInput {
  role: "user" | "assistant" | "system";
  content: string;
}

export interface StreamCompletionOptions {
  model: AiModelRow;
  settings: CafeSettingsRow;
  history: ChatTurnInput[];
  attachments: AiAttachmentRow[];
  onToken: (delta: string) => void;
}

export type AiProviderMode = "openrouter" | "groq" | "simulator";

export function getActiveProviderMode(): AiProviderMode {
  if (process.env.OPENROUTER_API_KEY?.trim()) return "openrouter";
  if (process.env.GROQ_API_KEY?.trim()) return "groq";
  return "simulator";
}

export interface CompletionUsage {
  fullText: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  providerMode: AiProviderMode;
}

function calculateCostUsd(
  model: AiModelRow,
  inputTokens: number,
  outputTokens: number
): number {
  const inCost = (inputTokens / 1_000_000) * Number(model.input_cost_per_1m);
  const outCost = (outputTokens / 1_000_000) * Number(model.output_cost_per_1m);
  return Number((inCost + outCost).toFixed(6));
}

function buildSimulatedReply(
  model: AiModelRow,
  lastUserMsg: string,
  attachments: AiAttachmentRow[]
): string {
  const q = lastUserMsg.trim();
  const lower = q.toLowerCase();

  const attachSummary =
    attachments.length > 0
      ? `\n> **Attached context (${attachments.length}):** ${attachments
          .map((a) => `\`${a.filename}\``)
          .join(", ")}\n`
      : "";

  if (lower.includes("math") || lower.includes("equation") || lower.includes("latex") || lower.includes("integral") || lower.includes("quadratic")) {
    return `${attachSummary}Here is a step-by-step mathematical breakdown from **${model.display_name}** (${model.provider}):

For a quadratic equation $ax^2 + bx + c = 0$, the exact roots are given by:

$$
x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}
$$

And for a Gaussian integral:

$$
\\int_{-\\infty}^{\\infty} e^{-x^2}\\,dx = \\sqrt{\\pi}
$$

\`\`\`python
import math

def solve_quadratic(a: float, b: float, c: float):
    disc = b**2 - 4*a*c
    return ((-b + math.sqrt(disc)) / (2*a), (-b - math.sqrt(disc)) / (2*a))
\`\`\`

*Running in DIPKOP Local Simulator Mode — add \`OPENROUTER_API_KEY\` in \`.env\` to switch seamlessly to live OpenRouter inference.*`;
  }

  if (lower.includes("code") || lower.includes("typescript") || lower.includes("python") || lower.includes("react") || lower.includes("sql")) {
    return `${attachSummary}Here is a clean production example generated via **${model.display_name}**:

\`\`\`typescript
export async function checkSeatAvailability(seatCode: string) {
  const res = await fetch("/api/tables/live");
  const data = await res.json();
  return data.seats.find((s: { code: string }) => s.code === seatCode);
}
\`\`\`

| Check | Status | Notes |
|---|---|---|
| Session Isolation | Active | Scoped strictly to voucher ID |
| Zero Data Retention | Enabled | Auto-purged after timer expires |

Let me know if you want to refine this further!`;
  }

  return `${attachSummary}**${model.display_name}** (${model.provider}) received your prompt:

> "${q.slice(0, 180)}${q.length > 180 ? "..." : ""}"

Here is a structured response ready for your Work From Café session:

1. **Key Takeaway:** Your DIPKOP AI session is active, private, and enforcing backend spend/token caps automatically.
2. **Code & Math Ready:** Ask for \`code\` or \`math\` anytime to test syntax highlighting and LaTeX rendering ($E = mc^2$).
3. **Privacy Guarantee:** All messages and uploaded files in this session are isolated and automatically purged when your timer ends.

*Note: Currently running in zero-cost Local Simulator Mode (no \`OPENROUTER_API_KEY\` configured). Set \`OPENROUTER_API_KEY\` in \`.env\` for live upstream ${model.display_name} responses.*`;
}

export async function streamAiCompletion(
  opts: StreamCompletionOptions
): Promise<CompletionUsage> {
  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();
  const groqKey = process.env.GROQ_API_KEY?.trim();
  const providerMode = getActiveProviderMode();
  const lastMsg = opts.history[opts.history.length - 1]?.content ?? "";

  if (providerMode === "simulator") {
    // Realistic streaming local simulator fallback
    const fullText = buildSimulatedReply(opts.model, lastMsg, opts.attachments);
    const chunks = fullText.match(/\S+\s*/g) ?? [fullText];
    for (const chunk of chunks) {
      opts.onToken(chunk);
      await new Promise((r) => setTimeout(r, 14));
    }
    const inputTokens =
      opts.history.reduce((sum, m) => sum + estimateTokens(m.content), 0) +
      opts.attachments.length * 250;
    const outputTokens = estimateTokens(fullText);
    const costUsd = Math.max(
      0.0005,
      calculateCostUsd(opts.model, inputTokens, outputTokens)
    );
    return {
      fullText,
      inputTokens,
      outputTokens,
      costUsd,
      providerMode: "simulator",
    };
  }

  // Real OpenRouter or Groq API streaming call
  const isGroq = providerMode === "groq";
  const messagesPayload = opts.history.map((m, idx) => {
    const isLastUser = idx === opts.history.length - 1 && m.role === "user";
    if (!isLastUser || opts.attachments.length === 0) {
      return { role: m.role, content: m.content };
    }

    let textBundle = m.content;
    for (const att of opts.attachments) {
      if (att.extracted_text) {
        textBundle += `\n\n[Attached document: ${att.filename}]\n${att.extracted_text.slice(0, 6000)}`;
      }
    }

    if (isGroq) {
      return { role: m.role, content: textBundle };
    }

    const contentParts: Array<Record<string, unknown>> = [
      { type: "text", text: textBundle },
    ];

    if (asBool(opts.model.supports_vision)) {
      for (const att of opts.attachments) {
        if (att.mime_type.startsWith("image/")) {
          const b64 =
            att.file_base64 ||
            (fs.existsSync(att.storage_path)
              ? fs.readFileSync(att.storage_path).toString("base64")
              : null);
          if (b64) {
            contentParts.push({
              type: "image_url",
              image_url: { url: `data:${att.mime_type};base64,${b64}` },
            });
          }
        }
      }
    }
    return { role: m.role, content: contentParts };
  });

  const targetModelId = isGroq
    ? process.env.GROQ_TEST_MODEL?.trim() || "openai/gpt-oss-120b"
    : opts.model.id;

  const body: Record<string, unknown> = {
    model: targetModelId,
    messages: [
      {
        role: "system",
        content:
          "You are a helpful AI assistant provided via DIPKOP Coffee & Matcha's Work From Café portal. Use clean Markdown, code fences, and KaTeX ($...$ / $$...$$) when helpful.",
      },
      ...messagesPayload,
    ],
    stream: true,
    max_tokens: opts.settings.ai_max_output_tokens,
  };

  if (isGroq) {
    if (targetModelId.includes("gpt-oss")) {
      body.reasoning_effort = "low";
    }
  } else if (asBool(opts.settings.ai_zdr_only)) {
    body.provider = { data_collection: "deny" };
  }

  const endpoint = isGroq
    ? "https://api.groq.com/openai/v1/chat/completions"
    : "https://openrouter.ai/api/v1/chat/completions";

  const headers: Record<string, string> = {
    Authorization: `Bearer ${isGroq ? groqKey : openRouterKey}`,
    "Content-Type": "application/json",
  };

  if (!isGroq) {
    headers["HTTP-Referer"] =
      process.env.OPENROUTER_SITE_URL || "http://localhost:3000";
    headers["X-Title"] =
      process.env.OPENROUTER_APP_NAME || "DIPKOP WFC AI Portal";
  }

  const response = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });

  if (!response.ok || !response.body) {
    const errText = await response.text().catch(() => "Unknown upstream error");
    throw new Error(
      `${isGroq ? "Groq" : "OpenRouter"} API error (${response.status}): ${errText}`
    );
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let fullText = "";
  let promptTokens = opts.history.reduce(
    (sum, m) => sum + estimateTokens(m.content),
    0
  );
  let completionTokens = 0;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (payload === "[DONE]") continue;
      try {
        const parsed = JSON.parse(payload);
        const delta = parsed?.choices?.[0]?.delta?.content;
        if (typeof delta === "string" && delta.length > 0) {
          fullText += delta;
          opts.onToken(delta);
        }
        if (parsed?.usage) {
          promptTokens = Number(parsed.usage.prompt_tokens ?? promptTokens);
          completionTokens = Number(
            parsed.usage.completion_tokens ?? completionTokens
          );
        }
      } catch {
        // ignore partial JSON chunks
      }
    }
  }

  if (completionTokens === 0) {
    completionTokens = estimateTokens(fullText);
  }

  const costUsd = calculateCostUsd(opts.model, promptTokens, completionTokens);
  return {
    fullText,
    inputTokens: promptTokens,
    outputTokens: completionTokens,
    costUsd,
    providerMode,
  };
}
