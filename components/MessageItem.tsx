"use client";

import { useState } from "react";
import {
  Brain,
  ChevronDown,
  ChevronRight,
  Copy,
  Check,
  Pencil,
  RefreshCw,
  FileText,
  ImageIcon,
  Globe,
} from "lucide-react";
import type { Message } from "@/lib/types";
import { cn, formatBytes } from "@/lib/utils";
import { Markdown } from "./Markdown";

interface Props {
  message: Message;
  isStreaming: boolean;
  onEdit: (id: string, newContent: string) => void;
  onRegenerate: (id: string) => void;
}

export function MessageItem({
  message,
  isStreaming,
  onEdit,
  onRegenerate,
}: Props) {
  const isUser = message.role === "user";
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const [copied, setCopied] = useState(false);
  const [showReasoning, setShowReasoning] = useState(false);

  const copy = () => {
    navigator.clipboard?.writeText(message.content).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  const submitEdit = () => {
    setEditing(false);
    if (draft.trim() && draft !== message.content) onEdit(message.id, draft);
    else setDraft(message.content);
  };

  return (
    <div className="group animate-fade-in py-5">
      <div className="mx-auto flex max-w-3xl gap-4 px-4">
        {/* Avatar */}
        <div
          className={cn(
            "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold",
            isUser ? "bg-blue-600 text-white" : "bg-accent text-white"
          )}
        >
          {isUser ? "You" : "N"}
        </div>

        <div className="min-w-0 flex-1">
          {/* Reasoning / thinking */}
          {!isUser && (message.reasoning || (isStreaming && !message.content)) && (
            <div className="mb-3 rounded-lg border border-white/10 bg-black/20">
              <button
                onClick={() => setShowReasoning((s) => !s)}
                className="flex w-full items-center gap-2 px-3 py-2 text-sm text-neutral-300"
              >
                <Brain size={15} className="text-purple-400" />
                <span className="font-medium">
                  {isStreaming && !message.content
                    ? "Thinking…"
                    : "Thought process"}
                </span>
                {showReasoning ? (
                  <ChevronDown size={15} className="ml-auto" />
                ) : (
                  <ChevronRight size={15} className="ml-auto" />
                )}
              </button>
              {showReasoning && message.reasoning && (
                <div className="border-t border-white/10 px-3 py-2 text-sm text-neutral-400 whitespace-pre-wrap">
                  {message.reasoning}
                </div>
              )}
            </div>
          )}

          {/* Attachments (user) */}
          {message.attachments && message.attachments.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-2">
              {message.attachments.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center gap-2 rounded-lg border border-white/10 bg-black/20 px-2.5 py-1.5 text-xs"
                >
                  {a.kind === "image" && a.dataUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={a.dataUrl}
                      alt={a.name}
                      className="h-10 w-10 rounded object-cover"
                    />
                  ) : a.kind === "image" ? (
                    <ImageIcon size={16} className="text-neutral-400" />
                  ) : (
                    <FileText size={16} className="text-neutral-400" />
                  )}
                  <div className="min-w-0">
                    <div className="max-w-[160px] truncate text-neutral-200">
                      {a.name}
                    </div>
                    <div className="text-neutral-500">{formatBytes(a.size)}</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Content */}
          {editing ? (
            <div className="rounded-2xl bg-surfaceAlt p-3">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey))
                    submitEdit();
                  if (e.key === "Escape") {
                    setEditing(false);
                    setDraft(message.content);
                  }
                }}
                rows={Math.min(10, Math.max(2, draft.split("\n").length))}
                className="w-full resize-none bg-transparent text-[15px] text-neutral-100 outline-none"
                autoFocus
              />
              <div className="mt-2 flex justify-end gap-2 text-sm">
                <button
                  onClick={() => {
                    setEditing(false);
                    setDraft(message.content);
                  }}
                  className="rounded-full px-4 py-1.5 text-neutral-300 hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  onClick={submitEdit}
                  className="rounded-full bg-white px-4 py-1.5 font-medium text-black hover:bg-neutral-200"
                >
                  Save &amp; submit
                </button>
              </div>
            </div>
          ) : isUser ? (
            <div className="inline-block max-w-full whitespace-pre-wrap break-words rounded-2xl bg-bubble px-4 py-2.5 text-[15px] text-neutral-100">
              {message.content}
            </div>
          ) : (
            <div className="text-[15px] text-neutral-100">
              <Markdown content={message.content} />
              {isStreaming && (
                <span className="ml-0.5 inline-block h-4 w-2 translate-y-0.5 animate-blink bg-neutral-300" />
              )}
            </div>
          )}

          {/* Sources */}
          {message.sources && message.sources.length > 0 && (
            <div className="mt-3 rounded-lg border border-white/10 bg-black/20 p-3">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-neutral-400">
                <Globe size={13} /> Sources
              </div>
              <ol className="space-y-1 text-sm">
                {message.sources.map((s, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="text-neutral-500">[{i + 1}]</span>
                    <a
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="truncate text-[#7ab8ff] hover:underline"
                    >
                      {s.title || s.url}
                    </a>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {/* Action bar */}
          {!editing && !isStreaming && (
            <div className="mt-2 flex items-center gap-1 opacity-0 transition group-hover:opacity-100">
              <button
                onClick={copy}
                className="rounded-md p-1.5 text-neutral-400 hover:bg-white/10 hover:text-white"
                aria-label="Copy"
                title="Copy"
              >
                {copied ? <Check size={15} /> : <Copy size={15} />}
              </button>
              {isUser ? (
                <button
                  onClick={() => {
                    setDraft(message.content);
                    setEditing(true);
                  }}
                  className="rounded-md p-1.5 text-neutral-400 hover:bg-white/10 hover:text-white"
                  aria-label="Edit"
                  title="Edit message"
                >
                  <Pencil size={15} />
                </button>
              ) : (
                <button
                  onClick={() => onRegenerate(message.id)}
                  className="rounded-md p-1.5 text-neutral-400 hover:bg-white/10 hover:text-white"
                  aria-label="Regenerate"
                  title="Regenerate response"
                >
                  <RefreshCw size={15} />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
