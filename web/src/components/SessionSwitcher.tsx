import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  History,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import type { AgentDriverId } from "@showme/shared";
import { useShowMeStore } from "../store/session-store";

export function NewSessionForm({
  onCreated,
  onCancel,
  compact = false,
}: {
  onCreated?: () => void;
  onCancel?: () => void;
  compact?: boolean;
}) {
  const createSession = useShowMeStore((s) => s.createSession);
  const [target, setTarget] = useState("");
  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState("");
  const [agent, setAgent] = useState<"" | AgentDriverId>("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTarget = target.trim();
    if (!trimmedTarget || submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await createSession({
        target: trimmedTarget,
        name: name.trim() || undefined,
        prompt: prompt.trim() || undefined,
        agent: agent || undefined,
      });
      if (!res.ok) {
        setError(res.error ?? "Unable to create session.");
        return;
      }
      setTarget("");
      setName("");
      setPrompt("");
      setAgent("");
      onCreated?.();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className={compact ? "space-y-2" : "space-y-3"}>
      <input
        type="text"
        autoFocus
        value={target}
        onChange={(e) => setTarget(e.target.value)}
        placeholder="GitHub PR URL, https:// web URL, local path, or topic..."
        className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-[13px] text-fg placeholder:text-fg-faint focus:border-line-strong focus:outline-none"
      />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Optional session name (defaults to ID)"
          className="w-full rounded-lg border border-line bg-canvas px-3 py-1.5 text-[13px] text-fg placeholder:text-fg-faint focus:border-line-strong focus:outline-none"
        />
        <select
          aria-label="Agent driver"
          value={agent}
          onChange={(e) => setAgent(e.target.value as "" | AgentDriverId)}
          className="w-full rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-[13px] text-fg focus:border-line-strong focus:outline-none"
        >
          <option value="">Agent: Auto</option>
          <option value="claude">Agent: Claude</option>
          <option value="codex">Agent: Codex</option>
        </select>
      </div>
      <input
        type="text"
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        placeholder="Optional focus prompt..."
        className="w-full rounded-lg border border-line bg-canvas px-3 py-1.5 text-[13px] text-fg placeholder:text-fg-faint focus:border-line-strong focus:outline-none"
      />

      {error && (
        <div className="rounded-md border border-bad/30 bg-bad-bg px-2.5 py-1.5 text-xs text-bad">
          {error}
        </div>
      )}

      <div className="flex items-center justify-end gap-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md px-2.5 py-1.5 text-xs text-fg-muted hover:bg-chip hover:text-fg-strong cursor-pointer"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={!target.trim() || submitting}
          className="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-on-accent hover:opacity-90 disabled:opacity-40 cursor-pointer"
        >
          {submitting ? "Starting..." : "Start session"}
        </button>
      </div>
    </form>
  );
}

export function SessionSwitcher() {
  const session = useShowMeStore((s) => s.session);
  const sessions = useShowMeStore((s) => s.sessions);
  const fetchSessions = useShowMeStore((s) => s.fetchSessions);
  const switchSession = useShowMeStore((s) => s.switchSession);
  const renameSession = useShowMeStore((s) => s.renameSession);
  const deleteSession = useShowMeStore((s) => s.deleteSession);

  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [renameError, setRenameError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (ev: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(ev.target as Node)) {
        setOpen(false);
        setCreating(false);
        setEditingId(null);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  const toggleOpen = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      void fetchSessions();
    } else {
      setCreating(false);
      setEditingId(null);
      setRenameError(null);
    }
  };

  const startRename = (id: string, currentName?: string) => {
    setEditingId(id);
    setRenameDraft(currentName ?? "");
    setRenameError(null);
  };

  const submitRename = async (id: string) => {
    const res = await renameSession(id, renameDraft.trim() || null);
    if (!res.ok) {
      setRenameError(res.error ?? "Rename failed.");
      return;
    }
    setEditingId(null);
    setRenameError(null);
  };

  const activeLabel = session ? session.name ?? session.id : "Sessions";

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={toggleOpen}
        aria-label="Session switcher"
        aria-expanded={open}
        className="inline-flex max-w-[175px] items-center gap-1.5 rounded-lg border border-line px-2.5 py-1 text-xs font-medium text-fg transition-colors hover:border-line-strong hover:bg-chip cursor-pointer sm:max-w-[210px]"
      >
        <History className="h-3.5 w-3.5 shrink-0 text-fg-muted" />
        <span className="truncate">{activeLabel}</span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-fg-faint" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Saved sessions"
          className="fixed inset-x-3 top-12 z-50 max-h-[calc(100dvh-4.5rem)] overflow-y-auto rounded-xl border border-line bg-panel shadow-2xl shadow-black/20 dark:shadow-black/60 sm:absolute sm:inset-x-auto sm:left-0 sm:top-full sm:mt-2 sm:max-h-none sm:w-96 sm:overflow-hidden"
        >
          <div className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
            <span className="text-[13px] font-semibold text-fg-strong">
              Saved sessions ({sessions.length})
            </span>
            <button
              type="button"
              onClick={() => {
                setCreating((v) => !v);
                setEditingId(null);
              }}
              className="inline-flex items-center gap-1 rounded-md border border-line-strong px-2 py-1 text-xs font-medium text-fg-strong hover:bg-chip cursor-pointer"
            >
              <Plus className="h-3 w-3" />
              <span>New session</span>
            </button>
          </div>

          {creating && (
            <div className="border-b border-line bg-card p-3">
              <NewSessionForm
                compact
                onCreated={() => {
                  setCreating(false);
                  setOpen(false);
                }}
                onCancel={() => setCreating(false)}
              />
            </div>
          )}

          {renameError && (
            <div className="border-b border-bad/30 bg-bad-bg px-3.5 py-2 text-xs text-bad">
              {renameError}
            </div>
          )}

          <div className="max-h-80 overflow-y-auto p-1.5 space-y-1">
            {sessions.length === 0 && (
              <div className="px-3 py-5 text-center text-xs text-fg-faint">
                No saved sessions yet. Click <strong>New session</strong> to start one.
              </div>
            )}

            {sessions.map((item) => {
              const isActive = session?.id === item.id;
              const isEditing = editingId === item.id;
              const display = item.name ?? item.id;

              return (
                <div
                  key={item.id}
                  className={`group rounded-lg px-2.5 py-2 transition-colors ${
                    isActive ? "bg-selected" : "hover:bg-chip"
                  }`}
                >
                  {isEditing ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        autoFocus
                        aria-label="Session name"
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void submitRename(item.id);
                          } else if (e.key === "Escape") {
                            setEditingId(null);
                            setRenameError(null);
                          }
                        }}
                        placeholder={item.id}
                        className="flex-1 rounded border border-line-strong bg-canvas px-2 py-1 text-xs text-fg focus:outline-none"
                      />
                      <button
                        type="button"
                        aria-label="Save name"
                        onClick={() => void submitRename(item.id)}
                        className="rounded p-1 text-fg-strong hover:bg-chip cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Cancel rename"
                        onClick={() => {
                          setEditingId(null);
                          setRenameError(null);
                        }}
                        className="rounded p-1 text-fg-muted hover:bg-chip cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (!isActive) switchSession(item.id);
                          setOpen(false);
                        }}
                        className="min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-[13px] font-semibold text-fg-strong">
                            {display}
                          </span>
                          {item.name && (
                            <span className="truncate font-mono text-[11px] text-fg-faint">
                              {item.id}
                            </span>
                          )}
                          <span className="ml-auto shrink-0 rounded bg-chip px-1.5 py-0.5 text-[11px] uppercase text-fg-muted">
                            {item.driver}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-xs text-fg-muted">
                          {item.title}
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-0.5 pt-0.5">
                        <button
                          type="button"
                          title="Rename session"
                          aria-label={`Rename ${display}`}
                          onClick={() => startRename(item.id, item.name)}
                          className="rounded p-1 text-fg-faint hover:bg-selected hover:text-fg-strong cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Delete session"
                          aria-label={`Delete ${display}`}
                          onClick={() => void deleteSession(item.id)}
                          className="rounded p-1 text-fg-faint hover:bg-selected hover:text-bad cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
