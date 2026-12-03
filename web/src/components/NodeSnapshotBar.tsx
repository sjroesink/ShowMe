import { useEffect, useRef, useState } from "react";
import type { ExplorationNode } from "@showme/shared";
import { Check, ChevronDown, ChevronLeft, ChevronRight, History } from "lucide-react";
import { useShowMeStore } from "../store/session-store";

function formatSnapshotTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function NodeSnapshotBar({ node }: { node: ExplorationNode }) {
  const restoreSnapshot = useShowMeStore((s) => s.restoreSnapshot);
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const snapshots = node.snapshots ?? [];
  const activeIdx = (() => {
    if (snapshots.length === 0) return -1;
    if (node.activeSnapshotId) {
      const idx = snapshots.findIndex((s) => s.id === node.activeSnapshotId);
      if (idx !== -1) return idx;
    }
    return snapshots.length - 1;
  })();

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  if (snapshots.length <= 1 || activeIdx === -1) return null;

  const isStreaming = node.status === "streaming" || node.status === "pending";
  const current = snapshots[activeIdx]!;
  const hasPrev = activeIdx > 0;
  const hasNext = activeIdx < snapshots.length - 1;
  const isOlder = activeIdx < snapshots.length - 1;
  const latest = snapshots[snapshots.length - 1]!;

  return (
    <div
      data-testid="snapshot-bar"
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-panel px-3 py-2 text-xs text-fg-muted"
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <History className="h-3.5 w-3.5 shrink-0 text-fg-faint" />
        <button
          type="button"
          aria-label="Previous version"
          disabled={!hasPrev || isStreaming}
          onClick={() => hasPrev && void restoreSnapshot(node.id, snapshots[activeIdx - 1]!.id)}
          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-line bg-card text-fg-strong transition-colors hover:bg-chip disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>

        <div ref={menuRef} className="relative min-w-0">
          <button
            type="button"
            disabled={isStreaming}
            aria-expanded={open}
            aria-haspopup="listbox"
            onClick={() => setOpen((v) => !v)}
            className="inline-flex max-w-[18rem] items-center gap-1.5 rounded-md border border-line bg-card px-2.5 py-1 text-xs font-medium text-fg-strong transition-colors hover:bg-chip disabled:opacity-45 cursor-pointer sm:max-w-[26rem]"
          >
            <span className="shrink-0 font-mono text-[11px] text-fg-muted">
              v{activeIdx + 1}/{snapshots.length}
            </span>
            <span className="truncate">{current.label}</span>
            <ChevronDown className="h-3 w-3 shrink-0 text-fg-faint" />
          </button>

          {open && (
            <div
              role="listbox"
              aria-label="UI version snapshots"
              className="absolute left-0 top-full z-30 mt-1.5 max-h-72 w-72 overflow-y-auto rounded-xl border border-line bg-card p-1.5 shadow-lg sm:w-80"
            >
              {[...snapshots].reverse().map((snap, revIdx) => {
                const versionNum = snapshots.length - revIdx;
                const isSelected = snap.id === current.id;
                const time = formatSnapshotTime(snap.createdAt);
                return (
                  <button
                    key={snap.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      setOpen(false);
                      if (!isSelected) {
                        void restoreSnapshot(node.id, snap.id);
                      }
                    }}
                    className={`flex w-full items-start justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-selected font-medium text-fg-strong"
                        : "text-fg hover:bg-chip"
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] text-fg-muted">v{versionNum}</span>
                        <span className="truncate">{snap.label}</span>
                      </div>
                      {time && <div className="text-[11px] text-fg-faint">{time}</div>}
                    </div>
                    {isSelected && <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-fg-strong" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <button
          type="button"
          aria-label="Next version"
          disabled={!hasNext || isStreaming}
          onClick={() => hasNext && void restoreSnapshot(node.id, snapshots[activeIdx + 1]!.id)}
          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-line bg-card text-fg-strong transition-colors hover:bg-chip disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {isOlder && (
        <button
          type="button"
          disabled={isStreaming}
          onClick={() => void restoreSnapshot(node.id, latest.id)}
          className="rounded-md border border-line-strong bg-card px-2.5 py-1 text-xs font-medium text-fg-strong transition-colors hover:bg-chip disabled:opacity-40 cursor-pointer"
        >
          Back to latest (v{snapshots.length})
        </button>
      )}
    </div>
  );
}
