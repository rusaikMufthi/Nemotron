import { NextRequest } from "next/server";
import type { SearchResult } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function tavilySearch(
  query: string,
  apiKey: string
): Promise<SearchResult[]> {
  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      api_key: apiKey,
      query,
      search_depth: "basic",
      max_results: 5,
      include_answer: false,
    }),
  });
  if (!res.ok) throw new Error(`Tavily error ${res.status}`);
  const data = await res.json();
  return (data.results ?? []).map(
    (r: { title?: string; url?: string; content?: string }) => ({
      title: r.title ?? r.url ?? "Untitled",
      url: r.url ?? "",
      snippet: r.content ?? "",
    })
  );
}

/** Best-effort free fallback using DuckDuckGo's Instant Answer API. */
async function duckDuckGoSearch(query: string): Promise<SearchResult[]> {
  const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(
    query
  )}&format=json&no_html=1&no_redirect=1`;
  const res = await fetch(url, {
    headers: { "user-agent": "nemotron-chat/1.0" },
  });
  if (!res.ok) throw new Error(`DuckDuckGo error ${res.status}`);
  const data = await res.json();
  const results: SearchResult[] = [];

  if (data.AbstractText && data.AbstractURL) {
    results.push({
      title: data.Heading || query,
      url: data.AbstractURL,
      snippet: data.AbstractText,
    });
  }

  const topics = Array.isArray(data.RelatedTopics) ? data.RelatedTopics : [];
  for (const t of topics) {
    if (t.Text && t.FirstURL) {
      results.push({ title: t.Text, url: t.FirstURL, snippet: t.Text });
    } else if (Array.isArray(t.Topics)) {
      for (const sub of t.Topics) {
        if (sub.Text && sub.FirstURL) {
          results.push({
            title: sub.Text,
            url: sub.FirstURL,
            snippet: sub.Text,
          });
        }
      }
    }
    if (results.length >= 6) break;
  }

  return results.slice(0, 6);
}

export async function POST(req: NextRequest) {
  let query = "";
  try {
    const body = await req.json();
    query = String(body.query ?? "").trim();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!query) {
    return Response.json({ error: "query is required" }, { status: 400 });
  }

  try {
    const tavilyKey = process.env.TAVILY_API_KEY;
    const results = tavilyKey
      ? await tavilySearch(query, tavilyKey)
      : await duckDuckGoSearch(query);
    return Response.json({ results });
  } catch (err) {
    return Response.json(
      {
        results: [] as SearchResult[],
        error: err instanceof Error ? err.message : "Search failed",
      },
      { status: 200 }
    );
  }
}
