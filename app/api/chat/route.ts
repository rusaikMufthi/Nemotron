import { NextRequest } from "next/server";
import type { ChatRequest } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BASE_URL =
  process.env.NVIDIA_BASE_URL ?? "https://integrate.api.nvidia.com/v1";
const MODEL = process.env.NVIDIA_MODEL ?? "nvidia/nemotron-3-ultra-550b-a55b";

const MAX_TOKENS = Number(process.env.NVIDIA_MAX_TOKENS ?? 16384);
const REASONING_BUDGET = Number(process.env.NVIDIA_REASONING_BUDGET ?? 6144);
// "medium" reasoning is the model-recommended default: far fewer thinking
// tokens (much faster, reliably produces an answer). Use "full" for max depth.
const REASONING_EFFORT = (
  process.env.NVIDIA_REASONING_EFFORT ?? "medium"
).toLowerCase();

/**
 * NVIDIA reasoning models count reasoning tokens against `max_tokens`. If
 * `reasoning_budget` is >= `max_tokens`, the model can spend its entire budget
 * thinking and return an EMPTY `content` field. We therefore force the reasoning
 * budget to leave a healthy margin for the final answer.
 * See: https://docs.nvidia.com/nim/large-language-models/latest/thinking-budget-control.html
 */
function resolveReasoningBudget(): number {
  const margin = Math.max(2048, Math.floor(MAX_TOKENS / 2));
  const ceiling = MAX_TOKENS - margin;
  return Math.max(512, Math.min(REASONING_BUDGET, ceiling));
}

/**
 * Streams a chat completion from NVIDIA's OpenAI-compatible endpoint.
 *
 * The upstream returns Server-Sent Events. We parse those and re-emit a
 * simpler NDJSON stream where each line is one of:
 *   {"type":"reasoning","value":"..."}
 *   {"type":"content","value":"..."}
 *   {"type":"error","value":"..."}
 *   {"type":"done"}
 */
export async function POST(req: NextRequest) {
  const apiKey = process.env.NVIDIA_API_KEY;
  if (!apiKey) {
    return new Response(
      JSON.stringify({
        error:
          "NVIDIA_API_KEY is not set. Copy .env.example to .env.local and add your key.",
      }),
      { status: 500, headers: { "content-type": "application/json" } }
    );
  }

  let body: ChatRequest;
  try {
    body = (await req.json()) as ChatRequest;
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON body" }), {
      status: 400,
      headers: { "content-type": "application/json" },
    });
  }

  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return new Response(JSON.stringify({ error: "messages[] is required" }), {
      status: 400,
      headers: { "content-type": "application/json" },
    });
  }

  const enableThinking = body.enableThinking !== false;

  // Build the request body. When thinking is on we:
  //  - force a non-empty answer (force_nonempty_content), so the model never
  //    returns reasoning-only with an empty `content`;
  //  - default to "medium" effort to keep thinking short and responses fast;
  //  - cap the reasoning budget below max_tokens to guarantee answer headroom.
  const chatTemplateKwargs: Record<string, unknown> = {
    enable_thinking: enableThinking,
  };
  if (enableThinking) {
    chatTemplateKwargs.force_nonempty_content = true;
    if (REASONING_EFFORT === "medium") chatTemplateKwargs.medium_effort = true;
    if (REASONING_EFFORT === "low") chatTemplateKwargs.low_effort = true;
  }

  const payload: Record<string, unknown> = {
    model: MODEL,
    messages: body.messages,
    temperature: 1,
    top_p: 0.95,
    max_tokens: MAX_TOKENS,
    stream: true,
    chat_template_kwargs: chatTemplateKwargs,
  };
  if (enableThinking && REASONING_EFFORT === "full") {
    payload.reasoning_budget = resolveReasoningBudget();
  }

  const upstream = await fetch(`${BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${apiKey}`,
      accept: "text/event-stream",
    },
    body: JSON.stringify(payload),
  });

  if (!upstream.ok || !upstream.body) {
    const detail = await upstream.text().catch(() => "");
    return new Response(
      JSON.stringify({
        error: `Upstream error ${upstream.status}: ${detail.slice(0, 500)}`,
      }),
      { status: 502, headers: { "content-type": "application/json" } }
    );
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (obj: unknown) =>
        controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));

      const reader = upstream.body!.getReader();
      let buffer = "";

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          // SSE events are separated by blank lines.
          const events = buffer.split("\n");
          // keep the last (possibly partial) line in the buffer
          buffer = events.pop() ?? "";

          for (const line of events) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;
            const data = trimmed.slice(5).trim();
            if (!data) continue;
            if (data === "[DONE]") {
              emit({ type: "done" });
              continue;
            }
            try {
              const json = JSON.parse(data);
              const delta = json?.choices?.[0]?.delta ?? {};
              if (delta.reasoning_content) {
                emit({ type: "reasoning", value: delta.reasoning_content });
              }
              if (delta.content) {
                emit({ type: "content", value: delta.content });
              }
            } catch {
              // ignore keep-alive / non-JSON lines
            }
          }
        }
        emit({ type: "done" });
      } catch (err) {
        emit({
          type: "error",
          value: err instanceof Error ? err.message : "Stream failed",
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
    },
  });
}
