# Nemotron Chat

A ChatGPT-style chatbot UI powered by **NVIDIA Nemotron** (`nvidia/nemotron-3-ultra-550b-a55b`)
served through NVIDIA's OpenAI-compatible API.

It replicates the core ChatGPT experience with a focus on the features you asked for:

- 💬 **Streaming responses** with a typing cursor, Markdown, tables, and syntax-highlighted code (with copy buttons).
- 🧠 **Reasoning / "thinking"** — the model's `reasoning_content` is streamed into a collapsible "Thought process" panel (toggleable).
- 📎 **File attachments** — attach text/code files, CSV/JSON, **PDFs** (text is extracted in the browser), and images. Extracted content is added to the prompt as grounding context.
- 🌐 **Web search** — toggle "Search" to fetch live results before answering; sources are listed under the reply and cited inline as `[n]`.
- 🕘 **Persistent chat history** — every conversation is saved locally and listed in the sidebar; revisit, rename, or delete past chats.
- ✏️ **Edit & re-run prompts** — edit any of your previous messages and re-submit; the conversation is truncated to that point and regenerated. You can also **regenerate** any assistant reply.
- ⏹️ **Stop generation** mid-stream, mobile-responsive layout, drag-and-drop file upload.

> The full visual + interaction reference for these decisions is in [`docs/FEATURES.md`](docs/FEATURES.md).

---

## ⚠️ Security first: rotate your key

The API key you shared was exposed in plain text. **Revoke/rotate it now** at
[build.nvidia.com → API Keys](https://build.nvidia.com). This app **never**
hardcodes a key — it is read from an environment variable on the server and is
never sent to the browser.

---

## Tech stack & why

| Concern | Choice | Why |
| --- | --- | --- |
| Framework | **Next.js 16 (App Router) + React + TypeScript** | One project for UI **and** a server proxy. The proxy keeps your API key server-side and enables streaming. |
| Styling | **Tailwind CSS** | Fast, consistent, ChatGPT-like dark UI without bespoke CSS sprawl. |
| Markdown | `react-markdown` + `remark-gfm` + `rehype-highlight` | GitHub-flavored Markdown, tables, and code highlighting. |
| PDF text | `pdfjs-dist` (client-side) | Extract text from PDFs in the browser; nothing is uploaded anywhere except the model. |
| Icons | `lucide-react` | Clean, lightweight icon set. |
| Persistence | **Browser `localStorage`** | Zero-setup, private to the user. Swap for a DB if you need cross-device sync (see below). |
| Web search | **Tavily** (if key set) → **DuckDuckGo** fallback | Tavily gives high-quality LLM-ready results; DuckDuckGo works with no signup. |

---

## Getting started

```bash
# 1. Install dependencies
npm install

# 2. Configure your key
cp .env.example .env.local
#   then edit .env.local and set NVIDIA_API_KEY=nvapi-...

# 3. Run the dev server
npm run dev
# open http://localhost:3000
```

Production build:

```bash
npm run build
npm run start
```

### Environment variables

| Variable | Required | Default | Notes |
| --- | --- | --- | --- |
| `NVIDIA_API_KEY` | ✅ | — | Your NVIDIA API key. |
| `NVIDIA_BASE_URL` | ❌ | `https://integrate.api.nvidia.com/v1` | OpenAI-compatible base URL. |
| `NVIDIA_MODEL` | ❌ | `nvidia/nemotron-3-ultra-550b-a55b` | Any model on the endpoint. |
| `NVIDIA_REASONING_EFFORT` | ❌ | `medium` | `medium` / `low` / `full`. |
| `NVIDIA_MAX_TOKENS` | ❌ | `16384` | Max output tokens (reasoning **+** answer). |
| `NVIDIA_REASONING_BUDGET` | ❌ | `6144` | Hard cap on thinking tokens in `full` mode; auto-clamped below `max_tokens`. |
| `TAVILY_API_KEY` | ❌ | — | Enables Tavily web search; otherwise DuckDuckGo is used. |

> **Reasoning settings explained.** Nemotron is a reasoning model and its
> "thinking" tokens are deducted from `max_tokens`. If thinking is unbounded (or
> the budget equals `max_tokens`), the model can spend the whole budget thinking
> and return an **empty answer** — you'd just see "Thinking…" forever. To prevent
> this the server, when thinking is on:
> - sets **`force_nonempty_content`** so the model must produce a final answer;
> - uses **`medium_effort`** by default (per NVIDIA's recommendation) for short,
>   fast reasoning — switch to `full` via `NVIDIA_REASONING_EFFORT` for max depth;
> - in `full` mode, caps `reasoning_budget` safely below `max_tokens`.
>
> You can also just turn off the **Think** toggle in the UI for instant answers.

---

## How it works

```
Browser (React)  ──▶  /api/chat   ──▶  NVIDIA OpenAI-compatible API (SSE)
                 ──▶  /api/search ──▶  Tavily / DuckDuckGo
```

- **`app/api/chat/route.ts`** — the only place your key is used. It calls the
  upstream with `stream: true` and `extra_body.chat_template_kwargs.enable_thinking`,
  parses the SSE stream, and re-emits a simple NDJSON stream of
  `{type: "reasoning" | "content" | "done" | "error", value}` events.
- **`app/api/search/route.ts`** — runs a web search and returns normalized results.
- **`lib/chat-client.ts`** — client helpers that consume the NDJSON stream and
  call search; supports `AbortController` for the Stop button.
- **`lib/attachments.ts`** — extracts text from files/PDFs and builds prompt context.
- **`components/ChatApp.tsx`** — all conversation state, edit/regenerate logic,
  and `localStorage` persistence.

---

## API integration tips (the ones that matter here)

1. **Never expose the key to the browser.** Always proxy through a server route
   (as done here). A leaked `nvapi-...` key can be used to spend your quota.
2. **Stream tokens.** Use `stream: true` and render deltas as they arrive for a
   responsive feel. Nemotron returns `delta.reasoning_content` (thinking) and
   `delta.content` (answer) separately — render them in different places.
3. **Send the full message history** each turn (the model is stateless). Keep a
   `system` prompt at the front and trim old turns if you approach the context limit.
4. **Make Stop real.** Pass an `AbortController.signal` to `fetch` so cancelling
   actually closes the upstream connection.
5. **Handle errors gracefully.** Surface upstream 4xx/5xx text to the user instead
   of failing silently (this app injects an error note into the reply).
6. **Cap attachment size.** Extracted text is truncated (100k chars/file) to avoid
   blowing the context window and racking up tokens.

---

## Extending it

- **Cross-device history / multi-user:** replace `lib/storage.ts` with a database
  (e.g. Postgres + Prisma, or Supabase) and add auth (NextAuth).
- **Multimodal images:** if you switch to a vision-capable model, send images as
  `image_url` content parts instead of the text placeholder used here.
- **Better search:** set `TAVILY_API_KEY` for cleaner, ranked results, or plug in
  Brave/SerpAPI in `app/api/search/route.ts`.

---

## Project structure

```
app/
  api/chat/route.ts      # streaming proxy to NVIDIA (key stays here)
  api/search/route.ts    # web search (Tavily / DuckDuckGo)
  layout.tsx, page.tsx, globals.css
components/
  ChatApp.tsx            # state, persistence, edit/regenerate
  Sidebar.tsx            # history list, rename, delete
  Composer.tsx           # input, attachments, toggles, send/stop
  MessageItem.tsx        # message, reasoning panel, sources, actions
  Markdown.tsx           # markdown + code copy
lib/
  types.ts utils.ts storage.ts attachments.ts chat-client.ts
```
