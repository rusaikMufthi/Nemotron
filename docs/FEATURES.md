# Features & UX notes

This document explains each feature, where it lives in the code, and the UX
best practices applied so you can extend the app confidently.

## 1. Streaming chat

- **Where:** `lib/chat-client.ts` (`streamChat`), `app/api/chat/route.ts`.
- **UX:** tokens render as they arrive with a blinking cursor; the page
  auto-scrolls to the bottom while streaming. A **Stop** button cancels the
  request via `AbortController`.
- **Why NDJSON:** the upstream sends SSE; we normalize it to line-delimited JSON
  so the client parser is trivial and robust to partial chunks.

## 2. Reasoning / "thinking"

- **Where:** the `enableThinking` flag → `extra_body.chat_template_kwargs.enable_thinking`.
- **UX:** `reasoning_content` streams into a collapsible **"Thought process"**
  panel that shows "Thinking…" until the answer starts. Keeps the main answer clean
  while still exposing the chain of thought for users who want it.

## 3. File attachments

- **Where:** `lib/attachments.ts`, `components/Composer.tsx`.
- **Supported:** text/code/CSV/JSON/YAML/etc. (read as text), **PDF** (text
  extracted with `pdfjs-dist` in the browser), and **images** (preview shown).
- **UX:** click the paperclip **or drag-and-drop** onto the composer; chips show
  name + size with a remove button; a spinner shows while extracting.
- **Best practice:** per-file text is capped at 100k chars to protect the context
  window and token spend. For a vision model, send images as `image_url` parts.

## 4. Web search

- **Where:** `app/api/search/route.ts`, `lib/chat-client.ts`.
- **UX:** toggle **Search**; the app shows "Searching the web…", fetches results,
  injects them into the prompt, and lists clickable **Sources** under the reply.
  The system prompt instructs the model to cite them as `[n]`.
- **Best practice:** Tavily (set `TAVILY_API_KEY`) returns cleaner, ranked,
  LLM-ready content; DuckDuckGo is the no-signup fallback.

## 5. Persistent chat history

- **Where:** `lib/storage.ts`, `components/Sidebar.tsx`, `components/ChatApp.tsx`.
- **UX:** conversations persist in `localStorage`, sorted by most recent, with
  relative timestamps. Rename inline, delete, and start new chats. Auto-titled
  from the first message.
- **Upgrade path:** swap `storage.ts` for a DB + auth for cross-device sync.

## 6. Edit & regenerate

- **Where:** `handleEdit` / `handleRegenerate` in `components/ChatApp.tsx`.
- **UX:** hover any of **your** messages → **Edit** (Cmd/Ctrl+Enter to submit);
  the conversation truncates to that point and re-runs. Hover any **assistant**
  reply → **Regenerate** to retry from the preceding prompt.

## General UX best practices applied

- **Keyboard:** Enter to send, Shift+Enter for newline, Esc to cancel edits.
- **Responsive:** off-canvas sidebar with backdrop on mobile; centered, readable
  max-width column on desktop.
- **Affordances:** hover-revealed action bars (copy/edit/regenerate), copy
  buttons on code blocks, disabled send button when empty.
- **Feedback:** streaming cursor, "Thinking…"/"Searching…" status, graceful inline
  error messages instead of silent failures.
- **Accessibility:** `aria-label`s on icon buttons, semantic headings, focus on
  inputs when editing.
- **Privacy:** API key stays server-side; chat data stays in the user's browser.
```
