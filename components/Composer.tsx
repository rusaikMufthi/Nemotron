"use client";

import { useRef, useState, useEffect } from "react";
import {
  ArrowUp,
  Square,
  Paperclip,
  Globe,
  Brain,
  X,
  FileText,
  Loader2,
} from "lucide-react";
import type { Attachment } from "@/lib/types";
import { processFile } from "@/lib/attachments";
import { cn, formatBytes } from "@/lib/utils";

interface Props {
  onSend: (text: string, attachments: Attachment[]) => void;
  onStop: () => void;
  isStreaming: boolean;
  webSearch: boolean;
  onToggleWebSearch: () => void;
  thinking: boolean;
  onToggleThinking: () => void;
}

export function Composer({
  onSend,
  onStop,
  isStreaming,
  webSearch,
  onToggleWebSearch,
  thinking,
  onToggleThinking,
}: Props) {
  const [text, setText] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [processing, setProcessing] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 240) + "px";
  }, [text]);

  const addFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setProcessing(true);
    try {
      const processed = await Promise.all(
        Array.from(files).map((f) => processFile(f))
      );
      setAttachments((prev) => [...prev, ...processed]);
    } finally {
      setProcessing(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const removeAttachment = (id: string) =>
    setAttachments((prev) => prev.filter((a) => a.id !== id));

  const send = () => {
    if (isStreaming || processing) return;
    const trimmed = text.trim();
    if (!trimmed && attachments.length === 0) return;
    onSend(trimmed, attachments);
    setText("");
    setAttachments([]);
  };

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-4">
      <div
        className="rounded-3xl border border-white/10 bg-surfaceAlt p-2 shadow-lg"
        onDrop={(e) => {
          e.preventDefault();
          addFiles(e.dataTransfer.files);
        }}
        onDragOver={(e) => e.preventDefault()}
      >
        {/* Attachment chips */}
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 px-2 pb-2 pt-1">
            {attachments.map((a) => (
              <div
                key={a.id}
                className="group/chip flex items-center gap-2 rounded-lg border border-white/10 bg-black/30 px-2.5 py-1.5 text-xs"
              >
                {a.kind === "image" && a.dataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={a.dataUrl}
                    alt={a.name}
                    className="h-8 w-8 rounded object-cover"
                  />
                ) : (
                  <FileText size={16} className="text-neutral-400" />
                )}
                <div className="min-w-0">
                  <div className="max-w-[140px] truncate text-neutral-200">
                    {a.name}
                  </div>
                  <div className="text-neutral-500">{formatBytes(a.size)}</div>
                </div>
                <button
                  onClick={() => removeAttachment(a.id)}
                  className="rounded p-0.5 text-neutral-400 hover:text-white"
                  aria-label="Remove attachment"
                >
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        )}

        <textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          rows={1}
          placeholder="Message Nemotron…"
          className="max-h-60 w-full resize-none bg-transparent px-3 py-2.5 text-[15px] text-neutral-100 placeholder-neutral-500 outline-none"
        />

        <div className="flex items-center gap-1.5 px-1 pt-1">
          <input
            ref={fileRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => addFiles(e.target.files)}
          />
          <button
            onClick={() => fileRef.current?.click()}
            className="rounded-full p-2 text-neutral-300 transition hover:bg-white/10"
            aria-label="Attach files"
            title="Attach files"
          >
            {processing ? (
              <Loader2 size={18} className="animate-spin" />
            ) : (
              <Paperclip size={18} />
            )}
          </button>

          <button
            onClick={onToggleWebSearch}
            className={cn(
              "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition",
              webSearch
                ? "border-accent/50 bg-accent/15 text-accent"
                : "border-white/10 text-neutral-300 hover:bg-white/10"
            )}
            title="Search the web before answering"
          >
            <Globe size={16} />
            <span className="hidden sm:inline">Search</span>
          </button>

          <button
            onClick={onToggleThinking}
            className={cn(
              "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition",
              thinking
                ? "border-purple-400/50 bg-purple-400/15 text-purple-300"
                : "border-white/10 text-neutral-300 hover:bg-white/10"
            )}
            title="Enable model reasoning / thinking"
          >
            <Brain size={16} />
            <span className="hidden sm:inline">Think</span>
          </button>

          <div className="flex-1" />

          {isStreaming ? (
            <button
              onClick={onStop}
              className="rounded-full bg-white p-2 text-black transition hover:bg-neutral-200"
              aria-label="Stop generating"
              title="Stop"
            >
              <Square size={18} fill="currentColor" />
            </button>
          ) : (
            <button
              onClick={send}
              disabled={(!text.trim() && attachments.length === 0) || processing}
              className="rounded-full bg-white p-2 text-black transition hover:bg-neutral-200 disabled:cursor-not-allowed disabled:opacity-30"
              aria-label="Send"
              title="Send"
            >
              <ArrowUp size={18} />
            </button>
          )}
        </div>
      </div>
      <p className="mt-2 text-center text-xs text-neutral-500">
        Nemotron can make mistakes. Verify important information.
      </p>
    </div>
  );
}
