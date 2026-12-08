import React, { useEffect, useMemo, useState } from "react";
import { CheckSquare, RotateCcw } from "lucide-react";
import type { ChecklistProps } from "@showme/shared";
import { useShowMeStore } from "../store/session-store";
import { CommentableBlock } from "./CommentableBlock";
import { InlineRichText } from "./InlineRichText";

const SEVERITY_PILL: Record<string, string> = {
  low: "bg-ok-bg text-ok border-ok/30",
  medium: "bg-warn-bg text-warn border-warn/30",
  high: "bg-bad-bg text-bad border-bad/30",
  critical: "bg-bad-bg text-bad border-bad/60 font-semibold",
};

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

function readStoredOverrides(storageKey: string): Record<string, boolean> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const result: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === "boolean") result[k] = v;
    }
    return result;
  } catch {
    return {};
  }
}

function writeStoredOverrides(storageKey: string, value: Record<string, boolean>): void {
  if (typeof window === "undefined") return;
  try {
    if (Object.keys(value).length === 0) {
      window.localStorage.removeItem(storageKey);
    } else {
      window.localStorage.setItem(storageKey, JSON.stringify(value));
    }
  } catch {
    // Ignore storage quota or private-mode failures
  }
}

export function ChecklistView({
  props,
  statementId,
}: {
  props: ChecklistProps;
  statementId?: string;
}) {
  const sessionId = useShowMeStore((s) => s.session?.id ?? "anon");
  const activeNodeId = useShowMeStore((s) => s.activeNodeId ?? "root");
  const blockKey = statementId || slugify(props.title || "checklist");
  const storageKey = `showme:checklist:${sessionId}:${activeNodeId}:${blockKey}`;

  const [overrides, setOverrides] = useState<Record<string, boolean>>(() =>
    readStoredOverrides(storageKey),
  );

  useEffect(() => {
    setOverrides(readStoredOverrides(storageKey));
  }, [storageKey]);

  const items = props.items ?? [];

  const isItemChecked = (id: string, defaultChecked?: boolean) =>
    id in overrides ? overrides[id]! : Boolean(defaultChecked);

  const toggleItem = (id: string, defaultChecked?: boolean) => {
    setOverrides((prev) => {
      const current = id in prev ? prev[id]! : Boolean(defaultChecked);
      const next = { ...prev, [id]: !current };
      if (next[id] === Boolean(defaultChecked)) {
        delete next[id];
      }
      writeStoredOverrides(storageKey, next);
      return next;
    });
  };

  const resetAll = () => {
    setOverrides({});
    writeStoredOverrides(storageKey, {});
  };

  const completedCount = useMemo(
    () => items.filter((item) => isItemChecked(item.id, item.checked)).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, overrides],
  );
  const progressPct = items.length > 0 ? Math.round((completedCount / items.length) * 100) : 0;
  const hasOverrides = Object.keys(overrides).length > 0;

  return (
    <CommentableBlock
      blockType="Checklist"
      label={props.title}
      excerpt={`${completedCount}/${items.length} checked`}
      statementId={statementId}
    >
      <div className="overflow-hidden rounded-xl border border-line bg-card">
        <div className="border-b border-line-soft bg-panel px-4 py-3 pr-12 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckSquare className="h-4 w-4 shrink-0 text-fg-muted" />
              <h4 className="font-heading text-[length:var(--reading-h4)] font-semibold text-fg-strong">
                <InlineRichText text={props.title} />
              </h4>
            </div>
            <div className="flex items-center gap-2">
              <span
                data-testid="checklist-progress"
                className="font-mono text-xs font-medium text-fg-muted"
              >
                {completedCount} / {items.length}
              </span>
              {hasOverrides && (
                <button
                  type="button"
                  onClick={resetAll}
                  aria-label="Reset checklist"
                  className="inline-flex items-center gap-1 rounded-md border border-line bg-card px-2 py-0.5 text-[11px] font-medium text-fg-muted transition-colors hover:bg-chip hover:text-fg-strong cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Reset</span>
                </button>
              )}
            </div>
          </div>

          <div
            aria-hidden="true"
            className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-chip"
          >
            <div
              className="h-full rounded-full bg-ok transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <ul className="divide-y divide-line-soft">
          {items.map((item) => {
            const checked = isItemChecked(item.id, item.checked);
            return (
              <li key={item.id} className="px-4 py-3 sm:px-5">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleItem(item.id, item.checked)}
                    className="mt-1 h-4 w-4 shrink-0 rounded border-line-strong accent-fg-strong cursor-pointer"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-[0.92em] font-medium leading-snug ${
                          checked ? "line-through text-fg-faint" : "text-fg-strong"
                        }`}
                      >
                        <InlineRichText text={item.label} />
                      </span>
                      {item.severity && (
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-medium leading-none ${
                            SEVERITY_PILL[item.severity] ?? "border-line bg-chip text-fg-muted"
                          }`}
                        >
                          {item.severity}
                        </span>
                      )}
                    </div>
                    {item.detail && (
                      <p className="text-[0.84em] leading-relaxed text-fg-muted">
                        <InlineRichText text={item.detail} />
                      </p>
                    )}
                  </div>
                </label>
              </li>
            );
          })}
        </ul>

        {props.caption && (
          <div className="border-t border-line-soft bg-panel/40 px-4 py-2.5 text-[0.82em] text-fg-muted sm:px-5">
            <InlineRichText text={props.caption} />
          </div>
        )}
      </div>
    </CommentableBlock>
  );
}
