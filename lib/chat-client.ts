import type { ChatRequestMessage, SearchResult } from "./types";

export interface StreamCallbacks {
  onReasoning?: (chunk: string) => void;
  onContent?: (chunk: string) => void;
  onError?: (message: string) => void;
  onDone?: () => void;
}

/**
 * Calls /api/chat and consumes the NDJSON stream, invoking callbacks as
 * reasoning/content tokens arrive. Pass an AbortSignal to support "Stop".
 */
export async function streamChat(
  messages: ChatRequestMessage[],
  enableThinking: boolean,
  callbacks: StreamCallbacks,
  signal?: AbortSignal
): Promise<void> {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ messages, enableThinking }),
    signal,
  });

  if (!res.ok || !res.body) {
    let msg = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.error) msg = data.error;
    } catch {
      /* ignore */
    }
    callbacks.onError?.(msg);
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const evt = JSON.parse(trimmed);
        switch (evt.type) {
          case "reasoning":
            callbacks.onReasoning?.(evt.value);
            break;
          case "content":
            callbacks.onContent?.(evt.value);
            break;
          case "error":
            callbacks.onError?.(evt.value);
            break;
          case "done":
            callbacks.onDone?.();
            break;
        }
      } catch {
        /* partial / non-JSON line — ignore */
      }
    }
  }
  callbacks.onDone?.();
}

export async function webSearch(query: string): Promise<SearchResult[]> {
  try {
    const res = await fetch("/api/search", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query }),
    });
    const data = await res.json();
    return Array.isArray(data.results) ? data.results : [];
  } catch {
    return [];
  }
}

export function searchResultsToPromptText(results: SearchResult[]): string {
  if (!results.length) return "";
  const blocks = results
    .map(
      (r, i) =>
        `[${i + 1}] ${r.title}\nURL: ${r.url}\n${r.snippet}`
    )
    .join("\n\n");
  return `\n\n[Web search results — use these to answer and cite sources with [n] where relevant]\n${blocks}`;
}
