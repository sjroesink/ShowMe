import React, { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, FileCode2, Folder, FolderOpen } from "lucide-react";
import type { FileTreeEntry, FileTreeProps } from "@showme/shared";
import { CommentableBlock } from "./CommentableBlock";
import { InlineRichText } from "./InlineRichText";

interface TreeFolderNode {
  kind: "folder";
  name: string;
  fullPath: string;
  children: TreeNode[];
}

interface TreeFileNode {
  kind: "file";
  name: string;
  fullPath: string;
  entry: FileTreeEntry;
}

type TreeNode = TreeFolderNode | TreeFileNode;

function buildFileTree(entries: FileTreeEntry[]): TreeNode[] {
  const root: TreeFolderNode = { kind: "folder", name: "", fullPath: "", children: [] };

  for (const entry of entries) {
    const cleaned = (entry.path ?? "").replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
    if (!cleaned) continue;
    const parts = cleaned.split("/").filter(Boolean);
    let current = root;
    let prefix = "";

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i]!;
      prefix = prefix ? `${prefix}/${part}` : part;
      const isFile = i === parts.length - 1;
      if (isFile) {
        current.children.push({
          kind: "file",
          name: part,
          fullPath: prefix,
          entry,
        });
      } else {
        let folder = current.children.find(
          (c): c is TreeFolderNode => c.kind === "folder" && c.name === part,
        );
        if (!folder) {
          folder = { kind: "folder", name: part, fullPath: prefix, children: [] };
          current.children.push(folder);
        }
        current = folder;
      }
    }
  }

  const sortNodes = (nodes: TreeNode[]): TreeNode[] => {
    nodes.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === "folder" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const node of nodes) {
      if (node.kind === "folder") {
        sortNodes(node.children);
      }
    }
    return nodes;
  };

  return sortNodes(root.children);
}

const STATUS_BADGE: Record<
  NonNullable<FileTreeEntry["status"]>,
  { label: string; cls: string }
> = {
  added: { label: "A", cls: "bg-ok-bg text-ok border-ok/30" },
  modified: { label: "M", cls: "bg-warn-bg text-warn border-warn/30" },
  deleted: { label: "D", cls: "bg-bad-bg text-bad border-bad/30" },
  renamed: { label: "R", cls: "bg-chip text-fg-muted border-line-strong" },
  unchanged: { label: "•", cls: "bg-chip text-fg-faint border-line" },
};

export function FileTreeView({
  props,
  statementId,
}: {
  props: FileTreeProps;
  statementId?: string;
}) {
  const entries = props.entries ?? [];
  const tree = useMemo(() => buildFileTree(entries), [entries]);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());

  const toggleFolder = (folderPath: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(folderPath)) next.delete(folderPath);
      else next.add(folderPath);
      return next;
    });
  };

  const renderNodes = (nodes: TreeNode[], depth: number): React.ReactNode => {
    return (
      <ul className="space-y-0.5" role={depth === 0 ? "tree" : "group"}>
        {nodes.map((node) => {
          if (node.kind === "folder") {
            const isCollapsed = collapsed.has(node.fullPath);
            return (
              <li key={node.fullPath} role="treeitem" aria-expanded={!isCollapsed}>
                <button
                  type="button"
                  onClick={() => toggleFolder(node.fullPath)}
                  style={{ paddingLeft: `${depth * 16 + 8}px` }}
                  className="flex w-full items-center gap-1.5 rounded-md py-1.5 pr-2 text-left text-[0.86em] font-medium text-fg-strong transition-colors hover:bg-chip cursor-pointer"
                >
                  {isCollapsed ? (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-fg-faint" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-fg-faint" />
                  )}
                  {isCollapsed ? (
                    <Folder className="h-3.5 w-3.5 shrink-0 text-fg-muted" />
                  ) : (
                    <FolderOpen className="h-3.5 w-3.5 shrink-0 text-fg-muted" />
                  )}
                  <span className="font-mono text-[0.92em]">{node.name}</span>
                </button>
                {!isCollapsed && renderNodes(node.children, depth + 1)}
              </li>
            );
          }

          const status = node.entry.status;
          const badge = status ? STATUS_BADGE[status] : null;
          return (
            <li
              key={node.fullPath}
              role="treeitem"
              style={{ paddingLeft: `${depth * 16 + 26}px` }}
              className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-md py-1.5 pr-3 text-[0.86em] hover:bg-panel/80"
            >
              <div className="flex min-w-0 items-center gap-2">
                <FileCode2 className="h-3.5 w-3.5 shrink-0 text-fg-faint" />
                <span className="truncate font-mono text-[0.92em] text-fg-strong">
                  {node.name}
                </span>
                {badge && (
                  <span
                    title={status}
                    className={`inline-flex h-4 min-w-[1.1rem] items-center justify-center rounded border px-1 font-mono text-[10px] font-semibold leading-none ${badge.cls}`}
                  >
                    {badge.label}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2.5 text-xs">
                {(node.entry.additions !== undefined || node.entry.deletions !== undefined) && (
                  <span className="font-mono tabular-nums">
                    {node.entry.additions !== undefined && (
                      <span className="text-ok">+{node.entry.additions}</span>
                    )}
                    {node.entry.additions !== undefined && node.entry.deletions !== undefined && (
                      <span className="mx-1 text-fg-faint">/</span>
                    )}
                    {node.entry.deletions !== undefined && (
                      <span className="text-bad">-{node.entry.deletions}</span>
                    )}
                  </span>
                )}
                {node.entry.annotation && (
                  <span className="text-fg-muted">
                    <InlineRichText text={node.entry.annotation} />
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    );
  };

  return (
    <CommentableBlock
      blockType="FileTree"
      label={props.title ?? "Files"}
      excerpt={`${entries.length} paths`}
      statementId={statementId}
    >
      <div className="overflow-hidden rounded-xl border border-line bg-card">
        {props.title && (
          <div className="border-b border-line-soft bg-panel px-4 py-3 pr-12 sm:px-5">
            <h4 className="font-heading text-[length:var(--reading-h4)] font-semibold text-fg-strong">
              <InlineRichText text={props.title} />
            </h4>
          </div>
        )}
        <div className="p-3 sm:p-4">
          {tree.length === 0 ? (
            <div className="px-2 py-3 text-sm text-fg-muted">No files listed.</div>
          ) : (
            renderNodes(tree, 0)
          )}
        </div>
        {props.caption && (
          <div className="border-t border-line-soft bg-panel/40 px-4 py-2.5 text-[0.82em] text-fg-muted sm:px-5">
            <InlineRichText text={props.caption} />
          </div>
        )}
      </div>
    </CommentableBlock>
  );
}
