import React, { useEffect, useMemo, useRef } from "react";
import { MessageSquarePlus } from "lucide-react";
import { getBlockCommentCounts, useShowMeStore } from "../store/session-store";
import { useRevealScope } from "./RevealContext";

interface CommentableBlockProps {
  blockType: string;
  label: string;
  excerpt: string;
  statementId?: string;
  children: React.ReactNode;
  className?: string;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

export function CommentableBlock({
  blockType,
  label,
  excerpt,
  statementId,
  children,
  className = "",
}: CommentableBlockProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const activeNodeId = useShowMeStore((s) => s.activeNodeId);
  const activeNode = useShowMeStore((s) => s.session?.nodes[s.activeNodeId]);
  const messages = useShowMeStore((s) => s.session?.messages ?? []);
  const highlightedBlockId = useShowMeStore((s) => s.highlightedBlockId);
  const addDraftReference = useShowMeStore((s) => s.addDraftReference);

  const blockId = useMemo(() => {
    const suffix = statementId || `${slugify(blockType)}-${slugify(label || "block")}`;
    return `${activeNodeId}:${suffix}`;
  }, [activeNodeId, statementId, blockType, label]);

  const commentCount = useMemo(
    () => getBlockCommentCounts(messages).get(blockId) ?? 0,
    [messages, blockId],
  );

  const isHighlighted = highlightedBlockId === blockId;
  const revealScope = useRevealScope();

  useEffect(() => {
    if (!isHighlighted) return;
    revealScope?.requestReveal();
    const scrollTarget = () => {
      containerRef.current?.scrollIntoView?.({ behavior: "smooth", block: "center" });
    };
    if (revealScope && typeof requestAnimationFrame === "function") {
      const frame = requestAnimationFrame(scrollTarget);
      return () => cancelAnimationFrame(frame);
    }
    scrollTarget();
  }, [isHighlighted, revealScope]);

  const handleComment = () => {
    addDraftReference({
      nodeId: activeNodeId,
      nodeTitle: activeNode?.title ?? activeNodeId,
      blockId,
      blockType,
      label: label || blockType,
      excerpt: excerpt.slice(0, 320),
    });
  };

  return (
    <div
      ref={containerRef}
      data-block-id={blockId}
      data-highlighted={isHighlighted ? "true" : "false"}
      className={`relative rounded-xl transition-all duration-300 ${
        isHighlighted
          ? "ring-2 ring-fg-faint ring-offset-4 ring-offset-canvas"
          : ""
      } ${className}`}
    >
      <div
        data-block-actions
        className="absolute right-2.5 top-2.5 z-10 flex items-center gap-1.5"
      >
        {commentCount > 0 && (
          <span
            data-testid={`comment-badge-${blockId}`}
            className="inline-flex items-center rounded-full border border-line bg-chip px-2 text-xs font-medium text-fg-muted"
          >
            {commentCount}
          </span>
        )}
        <button
          type="button"
          data-block-comment-btn
          onClick={handleComment}
          title={`Comment on ${label || blockType}`}
          aria-label={`Comment on ${label || blockType}`}
          className="group/comment-btn relative inline-flex items-center justify-center rounded-md border border-line bg-card p-1.5 text-fg-muted opacity-0 pointer-events-none transition-all duration-150 focus-visible:opacity-100 focus-visible:pointer-events-auto hover:border-line-strong hover:bg-chip hover:text-fg-strong cursor-pointer"
        >
          <MessageSquarePlus className="h-3.5 w-3.5" />
          <span
            role="tooltip"
            className="pointer-events-none absolute right-full top-1/2 mr-1.5 -translate-y-1/2 whitespace-nowrap rounded-md border border-line bg-card px-2 py-0.5 text-xs font-medium text-fg-strong opacity-0 shadow-md transition-opacity duration-150 group-hover/comment-btn:opacity-100 group-focus-visible/comment-btn:opacity-100"
          >
            Comment
          </span>
        </button>
      </div>
      {children}
    </div>
  );
}
