"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Menu, Sparkles } from "lucide-react";
import type {
  Attachment,
  ChatRequestMessage,
  Conversation,
  Message,
  SearchResult,
} from "@/lib/types";
import { loadConversations, saveConversations } from "@/lib/storage";
import { deriveTitle, uid } from "@/lib/utils";
import { attachmentsToPromptText } from "@/lib/attachments";
import {
  searchResultsToPromptText,
  streamChat,
  webSearch,
} from "@/lib/chat-client";
import { Sidebar } from "./Sidebar";
import { Composer } from "./Composer";
import { MessageItem } from "./MessageItem";

const SYSTEM_PROMPT =
  "You are Nemotron, a helpful, knowledgeable assistant. Answer clearly and " +
  "use Markdown for formatting (headings, lists, tables, and fenced code " +
  "blocks with language tags). When web search results are provided, ground " +
  "your answer in them and cite sources inline as [n].";

const SUGGESTIONS = [
  "Explain quantum computing in simple terms",
  "Write a Python script to rename files in a folder",
  "Draft a polite email asking for a deadline extension",
  "Summarize the pros and cons of remote work",
];

export function ChatApp() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [statusText, setStatusText] = useState<string | null>(null);
  const [webSearchOn, setWebSearchOn] = useState(false);
  const [thinkingOn, setThinkingOn] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // ---- Persistence ----
  useEffect(() => {
    const loaded = loadConversations();
    setConversations(loaded);
    setActiveId(loaded[0]?.id ?? null);
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (hydrated) saveConversations(conversations);
  }, [conversations, hydrated]);

  const active = conversations.find((c) => c.id === activeId) ?? null;

  // Auto-scroll to bottom as messages grow / stream.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [active?.messages, statusText]);

  // ---- Mutators ----
  const updateConversation = useCallback(
    (id: string, updater: (c: Conversation) => Conversation) => {
      setConversations((prev) =>
        prev
          .map((c) => (c.id === id ? updater(c) : c))
          .sort((a, b) => b.updatedAt - a.updatedAt)
      );
    },
    []
  );

  const updateMessage = useCallback(
    (convId: string, msgId: string, updater: (m: Message) => Message) => {
      updateConversation(convId, (c) => ({
        ...c,
        updatedAt: Date.now(),
        messages: c.messages.map((m) => (m.id === msgId ? updater(m) : m)),
      }));
    },
    [updateConversation]
  );

  const newConversation = useCallback((): string => {
    const id = uid();
    const now = Date.now();
    const conv: Conversation = {
      id,
      title: "New chat",
      messages: [],
      createdAt: now,
      updatedAt: now,
    };
    setConversations((prev) => [conv, ...prev]);
    setActiveId(id);
    return id;
  }, []);

  const deleteConversation = useCallback(
    (id: string) => {
      setConversations((prev) => {
        const next = prev.filter((c) => c.id !== id);
        if (id === activeId) setActiveId(next[0]?.id ?? null);
        return next;
      });
    },
    [activeId]
  );

  const renameConversation = useCallback(
    (id: string, title: string) =>
      updateConversation(id, (c) => ({ ...c, title, updatedAt: Date.now() })),
    [updateConversation]
  );

  // ---- Build API payload from stored messages ----
  const buildApiMessages = (
    messages: Message[],
    searchText: string
  ): ChatRequestMessage[] => {
    const api: ChatRequestMessage[] = [
      { role: "system", content: SYSTEM_PROMPT },
    ];
    messages.forEach((m, idx) => {
      let content = m.content;
      if (m.attachments?.length) {
        content += attachmentsToPromptText(m.attachments);
      }
      // Inject search context into the final user message only.
      if (searchText && idx === messages.length - 1 && m.role === "user") {
        content += searchText;
      }
      api.push({ role: m.role, content });
    });
    return api;
  };

  /**
   * Runs a completion for the given conversation using `history` (which must
   * end with a user message). Appends a fresh assistant message and streams.
   */
  const runCompletion = useCallback(
    async (convId: string, history: Message[]) => {
      const lastUser = [...history].reverse().find((m) => m.role === "user");
      let sources: SearchResult[] = [];
      let searchText = "";

      const controller = new AbortController();
      abortRef.current = controller;
      setIsStreaming(true);

      try {
        if (webSearchOn && lastUser) {
          setStatusText("Searching the web…");
          sources = await webSearch(lastUser.content);
          searchText = searchResultsToPromptText(sources);
        }

        setStatusText(null);
        const assistantId = uid();
        updateConversation(convId, (c) => ({
          ...c,
          updatedAt: Date.now(),
          messages: [
            ...c.messages,
            {
              id: assistantId,
              role: "assistant",
              content: "",
              reasoning: "",
              sources: sources.length ? sources : undefined,
              createdAt: Date.now(),
            },
          ],
        }));

        const apiMessages = buildApiMessages(history, searchText);

        await streamChat(
          apiMessages,
          thinkingOn,
          {
            onReasoning: (chunk) =>
              updateMessage(convId, assistantId, (m) => ({
                ...m,
                reasoning: (m.reasoning ?? "") + chunk,
              })),
            onContent: (chunk) =>
              updateMessage(convId, assistantId, (m) => ({
                ...m,
                content: m.content + chunk,
              })),
            onError: (msg) =>
              updateMessage(convId, assistantId, (m) => ({
                ...m,
                content:
                  m.content +
                  `\n\n> ⚠️ **Error:** ${msg}`,
              })),
          },
          controller.signal
        );

        // If the model used its whole budget on reasoning and returned no
        // answer, surface a helpful note instead of an empty bubble.
        updateMessage(convId, assistantId, (m) => {
          if (m.content.trim() !== "") return m;
          const note = m.reasoning?.trim()
            ? "_The model spent its entire token budget on reasoning without producing a final answer. Try turning off **Think**, asking a more specific question, or attaching a smaller file._"
            : "_No response was generated. Please try again._";
          return { ...m, content: note };
        });
      } catch (err) {
        if (!(err instanceof DOMException && err.name === "AbortError")) {
          // surface unexpected errors
          console.error(err);
        }
      } finally {
        setIsStreaming(false);
        setStatusText(null);
        abortRef.current = null;
      }
    },
    [webSearchOn, thinkingOn, updateConversation, updateMessage]
  );

  // ---- Send a new message ----
  const handleSend = useCallback(
    (text: string, attachments: Attachment[]) => {
      if (isStreaming) return;
      const convId = activeId ?? newConversation();
      const userMsg: Message = {
        id: uid(),
        role: "user",
        content: text,
        attachments: attachments.length ? attachments : undefined,
        createdAt: Date.now(),
      };

      let history: Message[] = [];
      setConversations((prev) =>
        prev
          .map((c) => {
            if (c.id !== convId) return c;
            const messages = [...c.messages, userMsg];
            history = messages;
            const isFirst = c.messages.length === 0;
            return {
              ...c,
              title: isFirst ? deriveTitle(text || "New chat") : c.title,
              updatedAt: Date.now(),
              messages,
            };
          })
          .sort((a, b) => b.updatedAt - a.updatedAt)
      );

      // history is populated synchronously inside the updater above.
      setTimeout(() => runCompletion(convId, history), 0);
    },
    [activeId, isStreaming, newConversation, runCompletion]
  );

  // ---- Edit a user message and re-run ----
  const handleEdit = useCallback(
    (messageId: string, newContent: string) => {
      if (!active || isStreaming) return;
      const convId = active.id;
      const idx = active.messages.findIndex((m) => m.id === messageId);
      if (idx < 0) return;

      const edited: Message = {
        ...active.messages[idx],
        content: newContent,
        createdAt: Date.now(),
      };
      const history = [...active.messages.slice(0, idx), edited];

      updateConversation(convId, (c) => ({
        ...c,
        updatedAt: Date.now(),
        messages: history,
      }));
      setTimeout(() => runCompletion(convId, history), 0);
    },
    [active, isStreaming, updateConversation, runCompletion]
  );

  // ---- Regenerate an assistant message ----
  const handleRegenerate = useCallback(
    (assistantId: string) => {
      if (!active || isStreaming) return;
      const convId = active.id;
      const idx = active.messages.findIndex((m) => m.id === assistantId);
      if (idx < 0) return;
      const history = active.messages.slice(0, idx); // up to (not incl) assistant
      if (history.length === 0) return;

      updateConversation(convId, (c) => ({
        ...c,
        updatedAt: Date.now(),
        messages: history,
      }));
      setTimeout(() => runCompletion(convId, history), 0);
    },
    [active, isStreaming, updateConversation, runCompletion]
  );

  const stop = useCallback(() => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setStatusText(null);
  }, []);

  const lastMessageId = active?.messages[active.messages.length - 1]?.id;

  return (
    <div className="flex h-screen overflow-hidden bg-surface">
      <Sidebar
        conversations={conversations}
        activeId={activeId}
        onSelect={(id) => {
          setActiveId(id);
          setSidebarOpen(false);
        }}
        onNew={() => {
          newConversation();
          setSidebarOpen(false);
        }}
        onDelete={deleteConversation}
        onRename={renameConversation}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="flex h-12 items-center gap-2 border-b border-white/5 px-3">
          <button
            onClick={() => setSidebarOpen(true)}
            className="rounded-lg p-2 text-neutral-300 hover:bg-white/10 md:hidden"
            aria-label="Open sidebar"
          >
            <Menu size={20} />
          </button>
          <span className="text-sm font-medium text-neutral-200">
            {active?.title ?? "Nemotron Chat"}
          </span>
        </header>

        {/* Messages */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto">
          {!active || active.messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center px-4">
              <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/15 text-accent">
                <Sparkles size={28} />
              </div>
              <h1 className="mb-1 text-2xl font-semibold text-neutral-100">
                How can I help you today?
              </h1>
              <p className="mb-8 text-sm text-neutral-500">
                Powered by NVIDIA Nemotron
              </p>
              <div className="grid w-full max-w-2xl grid-cols-1 gap-3 sm:grid-cols-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => handleSend(s, [])}
                    className="rounded-xl border border-white/10 bg-surfaceAlt/50 p-4 text-left text-sm text-neutral-200 transition hover:bg-surfaceAlt"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="pb-6">
              {active.messages.map((m) => (
                <MessageItem
                  key={m.id}
                  message={m}
                  isStreaming={
                    isStreaming &&
                    m.id === lastMessageId &&
                    m.role === "assistant"
                  }
                  onEdit={handleEdit}
                  onRegenerate={handleRegenerate}
                />
              ))}
              {statusText && (
                <div className="mx-auto max-w-3xl px-4 pb-4 text-sm text-neutral-400">
                  {statusText}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Composer */}
        <Composer
          onSend={handleSend}
          onStop={stop}
          isStreaming={isStreaming}
          webSearch={webSearchOn}
          onToggleWebSearch={() => setWebSearchOn((v) => !v)}
          thinking={thinkingOn}
          onToggleThinking={() => setThinkingOn((v) => !v)}
        />
      </div>
    </div>
  );
}
