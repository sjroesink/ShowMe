import React, { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  FolderTree,
  Loader2,
  Plus,
  X,
} from "lucide-react";
import type { ExplorationNode } from "@showme/shared";
import {
  getActiveRootNode,
  getRootNodeIds,
  useShowMeStore,
} from "../store/session-store";

const INPUT_CLASS =
  "w-full rounded-md border border-line bg-canvas px-2.5 py-1.5 text-xs text-fg placeholder:text-fg-faint focus:border-line-strong focus:outline-none";

function StatusDot({ status }: { status: ExplorationNode["status"] }) {
  if (status === "streaming" || status === "pending") {
    return <Loader2 className="h-4 w-4 shrink-0 animate-spin text-fg-muted" />;
  }
  if (status === "error") {
    return <AlertCircle className="h-4 w-4 shrink-0 text-bad" />;
  }
  return <CheckCircle2 className="h-4 w-4 shrink-0 text-fg-muted" />;
}

function TreeNodeItem({
  nodeId,
  depth,
}: {
  nodeId: string;
  depth: number;
}) {
  const node = useShowMeStore((s) => s.session?.nodes[nodeId]);
  const activeNodeId = useShowMeStore((s) => s.activeNodeId);
  const selectNode = useShowMeStore((s) => s.selectNode);

  if (!node) return null;
  const isActive = activeNodeId === node.id;

  return (
    <li>
      <button
        type="button"
        onClick={() => selectNode(node.id)}
        aria-current={isActive ? "page" : undefined}
        style={{ paddingLeft: `${8 + depth * 18}px` }}
        className={`flex min-h-10 w-full items-center gap-2.5 rounded-lg py-2 pr-3 text-left text-[14px] transition-colors cursor-pointer ${
          isActive
            ? "bg-selected font-semibold text-fg-strong"
            : "text-fg hover:bg-chip hover:text-fg-strong"
        }`}
      >
        {node.childIds.length > 0 ? (
          <ChevronRight className="h-3.5 w-3.5 shrink-0 rotate-90 text-fg-faint" />
        ) : (
          <span className="w-3.5 shrink-0" />
        )}
        <StatusDot status={node.status} />
        <span className="flex-1 truncate">{node.title}</span>
      </button>
      {node.childIds.length > 0 && (
        <ul className="mt-0.5 space-y-0.5">
          {node.childIds.map((childId) => (
            <TreeNodeItem key={childId} nodeId={childId} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  );
}

export function ExplorationTree() {
  const session = useShowMeStore((s) => s.session);
  const activeNodeId = useShowMeStore((s) => s.activeNodeId);
  const mobilePane = useShowMeStore((s) => s.mobilePane);
  const addRoot = useShowMeStore((s) => s.addRoot);

  const [adding, setAdding] = useState(false);
  const [targetInput, setTargetInput] = useState("");
  const [promptInput, setPromptInput] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const rootIds = session ? getRootNodeIds(session) : [];
  const activeRoot = getActiveRootNode(session, activeNodeId);
  const activeSource = activeRoot?.source ?? session?.source;
  const activeStage2 = activeRoot?.stage2Status ?? session?.stage2Status;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = targetInput.trim();
    if (!target || submitting) return;
    setSubmitting(true);
    try {
      await addRoot(target, promptInput.trim() || undefined);
      setTargetInput("");
      setPromptInput("");
      setAdding(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <aside
      aria-label="Exploration Tree"
      className={`${
        mobilePane === "tree" ? "flex w-full" : "hidden"
      } h-full shrink-0 flex-col border-r border-line bg-panel lg:flex lg:w-60 xl:w-64`}
    >
      <div className="flex items-center justify-between gap-2 px-4 pb-2.5 pt-4">
        <div className="flex items-center gap-2">
          <FolderTree className="h-4 w-4 text-fg-muted" />
          <span className="font-heading text-[13px] font-semibold text-fg-strong">
            Exploration tree
          </span>
        </div>
        {session && (
          <button
            type="button"
            onClick={() => setAdding((v) => !v)}
            title="Add PR, local path, or topic"
            aria-label="Add root item"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-fg-muted transition-colors hover:bg-chip hover:text-fg-strong cursor-pointer"
          >
            {adding ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          </button>
        )}
      </div>

      {adding && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="mx-3 mb-2 space-y-2 rounded-lg border border-line bg-card p-2.5"
        >
          <input
            type="text"
            autoFocus
            value={targetInput}
            onChange={(e) => setTargetInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setAdding(false);
            }}
            placeholder="PR URL, https:// URL, local path, or topic..."
            className={INPUT_CLASS}
          />
          <input
            type="text"
            value={promptInput}
            onChange={(e) => setPromptInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setAdding(false);
            }}
            placeholder="Optional focus prompt..."
            className={INPUT_CLASS}
          />
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setAdding(false)}
              className="rounded-md px-2.5 py-1 text-xs text-fg-muted hover:bg-chip hover:text-fg-strong cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!targetInput.trim() || submitting}
              className="rounded-md bg-accent px-3 py-1 text-xs font-medium text-on-accent hover:opacity-90 disabled:opacity-40 cursor-pointer"
            >
              {submitting ? "Adding..." : "Add"}
            </button>
          </div>
        </form>
      )}

      <nav className="flex-1 overflow-y-auto px-3 py-1">
        {session ? (
          <ul className="space-y-2">
            {rootIds.map((rootId, idx) => (
              <div
                key={rootId}
                className={idx > 0 ? "border-t border-line-soft pt-2" : undefined}
              >
                <TreeNodeItem nodeId={rootId} depth={0} />
              </div>
            ))}
          </ul>
        ) : (
          <div className="px-2 py-4 text-xs text-fg-faint">Connecting...</div>
        )}
      </nav>

      {session && (
        <div className="flex items-center justify-between border-t border-line px-4 py-2.5 text-xs text-fg-muted">
          <span>
            Driver:{" "}
            <strong className="font-medium uppercase text-fg">{session.driver}</strong>
          </span>
          {activeSource?.kind === "github-pr" && activeStage2 && (
            <span className="rounded-md bg-chip px-1.5 py-0.5 text-[11px]">
              Diff: {activeStage2}
            </span>
          )}
        </div>
      )}
    </aside>
  );
}
