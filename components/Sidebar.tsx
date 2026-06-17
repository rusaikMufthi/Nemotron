"use client";

import { Plus, MessageSquare, Trash2, Pencil, X, Check } from "lucide-react";
import { useState } from "react";
import type { Conversation } from "@/lib/types";
import { cn, relativeTime } from "@/lib/utils";

interface Props {
  conversations: Conversation[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
  onRename: (id: string, title: string) => void;
  open: boolean;
  onClose: () => void;
}

export function Sidebar({
  conversations,
  activeId,
  onSelect,
  onNew,
  onDelete,
  onRename,
  open,
  onClose,
}: Props) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  const startEdit = (c: Conversation) => {
    setEditingId(c.id);
    setDraft(c.title);
  };

  const commitEdit = () => {
    if (editingId) onRename(editingId, draft.trim() || "Untitled");
    setEditingId(null);
  };

  return (
    <>
      {/* Mobile backdrop */}
      {open && (
        <div
          className="fixed inset-0 z-20 bg-black/50 md:hidden"
          onClick={onClose}
        />
      )}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 flex w-72 flex-col bg-sidebar transition-transform md:static md:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="flex items-center gap-2 p-3">
          <button
            onClick={onNew}
            className="flex flex-1 items-center gap-2 rounded-lg border border-white/10 px-3 py-2.5 text-sm font-medium text-white transition hover:bg-sidebarHover"
          >
            <Plus size={18} />
            New chat
          </button>
          <button
            onClick={onClose}
            className="rounded-lg p-2 text-neutral-400 hover:bg-sidebarHover md:hidden"
            aria-label="Close sidebar"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-2 pb-4">
          {conversations.length === 0 && (
            <p className="px-3 py-6 text-center text-sm text-neutral-500">
              No conversations yet.
            </p>
          )}
          {conversations.map((c) => {
            const active = c.id === activeId;
            return (
              <div
                key={c.id}
                className={cn(
                  "group relative mb-0.5 flex items-center rounded-lg pr-1 text-sm transition",
                  active ? "bg-sidebarHover" : "hover:bg-sidebarHover"
                )}
              >
                {editingId === c.id ? (
                  <div className="flex w-full items-center gap-1 px-2 py-1.5">
                    <input
                      autoFocus
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") commitEdit();
                        if (e.key === "Escape") setEditingId(null);
                      }}
                      className="min-w-0 flex-1 rounded bg-black/30 px-2 py-1 text-sm outline-none"
                    />
                    <button
                      onClick={commitEdit}
                      className="rounded p-1 text-neutral-300 hover:text-white"
                      aria-label="Save title"
                    >
                      <Check size={15} />
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      onClick={() => onSelect(c.id)}
                      className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2.5 text-left"
                    >
                      <MessageSquare
                        size={16}
                        className="shrink-0 text-neutral-400"
                      />
                      <span className="truncate text-neutral-100">
                        {c.title}
                      </span>
                    </button>
                    <span className="mr-1 hidden shrink-0 text-[10px] text-neutral-500 group-hover:hidden lg:block">
                      {relativeTime(c.updatedAt)}
                    </span>
                    <div className="hidden shrink-0 items-center gap-0.5 pr-1 group-hover:flex">
                      <button
                        onClick={() => startEdit(c)}
                        className="rounded p-1.5 text-neutral-400 hover:bg-white/10 hover:text-white"
                        aria-label="Rename"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        onClick={() => onDelete(c.id)}
                        className="rounded p-1.5 text-neutral-400 hover:bg-white/10 hover:text-red-400"
                        aria-label="Delete"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-3 text-xs text-neutral-500">
          <p className="font-medium text-neutral-400">Nemotron Chat</p>
          <p className="mt-0.5">History is stored locally in your browser.</p>
        </div>
      </aside>
    </>
  );
}
