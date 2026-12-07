import React, { useEffect, useRef, useState } from "react";
import { Renderer, type ActionEvent } from "@openuidev/react-lang";
import {
  GitBranchPlus,
  Loader2,
  MapPin,
  MessageSquare,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { showMeReactLibrary } from "../openui/library";
import { useShowMeStore } from "../store/session-store";
import { ChatMarkdown } from "./ChatMarkdown";

const SECONDARY_BUTTON =
  "inline-flex min-h-9 items-center gap-2 rounded-lg border border-line-strong px-3 py-1 text-[13px] font-medium text-fg-strong transition-colors hover:bg-chip cursor-pointer";

export function ChatSidebar() {
  const session = useShowMeStore((s) => s.session);
  const activeNodeId = useShowMeStore((s) => s.activeNodeId);
  const mobilePane = useShowMeStore((s) => s.mobilePane);
  const draftReferences = useShowMeStore((s) => s.draftReferences);
  const pendingApprovals = useShowMeStore((s) => s.pendingApprovals);
  const chatFocusNonce = useShowMeStore((s) => s.chatFocusNonce);
  const removeDraftReference = useShowMeStore((s) => s.removeDraftReference);
  const jumpToReference = useShowMeStore((s) => s.jumpToReference);
  const sendChat = useShowMeStore((s) => s.sendChat);
  const promoteChat = useShowMeStore((s) => s.promoteChat);
  const retryChat = useShowMeStore((s) => s.retryChat);
  const resolveApproval = useShowMeStore((s) => s.resolveApproval);
  const selectNode = useShowMeStore((s) => s.selectNode);
  const triggerDrilldown = useShowMeStore((s) => s.triggerDrilldown);

  const [input, setInput] = useState("");
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const messages = session?.messages ?? [];

  const handleOpenUiAction = (event: ActionEvent) => {
    if (event.type === "explore_drilldown") {
      const p = event.params ?? {};
      const triggerKey = String(p.triggerKey ?? p.title ?? "subtopic");
      const title = String(p.title ?? triggerKey);
      const focusHint = typeof p.focusHint === "string" ? p.focusHint : undefined;
      const filePaths = Array.isArray(p.filePaths)
        ? p.filePaths.filter((x): x is string => typeof x === "string")
        : undefined;

      void triggerDrilldown({
        parentNodeId: activeNodeId,
        triggerKey,
        title,
        focusHint,
        filePaths,
      });
    }
  };

  useEffect(() => {
    if (chatFocusNonce > 0) {
      inputRef.current?.focus();
    }
  }, [chatFocusNonce]);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ behavior: "smooth" });
  }, [messages.length]);

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = input.trim();
    if (!text) return;
    setInput("");
    await sendChat(text);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  return (
    <aside
      aria-label="Chat and Comments"
      className={`${
        mobilePane === "chat" ? "flex w-full" : "hidden"
      } h-full shrink-0 flex-col border-l border-line bg-panel lg:flex lg:w-[22rem] xl:w-[24rem]`}
    >
      <div className="flex items-center gap-2 px-5 pb-2.5 pt-4">
        <MessageSquare className="h-4 w-4 text-fg-muted" />
        <span className="font-heading text-[13px] font-semibold text-fg-strong">
          Chat &amp; comments
        </span>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-2.5">
        {messages.length === 0 && (
          <div className="rounded-xl border border-dashed border-line-strong p-5 text-[14px] leading-relaxed text-fg-muted">
            Ask a question below, or click <strong className="text-fg-strong">Comment</strong> on
            any rendered block in the middle pane to attach a clickable reference here.
          </div>
        )}

        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`space-y-2.5 rounded-xl border px-4 py-3.5 text-[15px] leading-[1.68] ${
              msg.role === "user"
                ? "border-line bg-mine text-fg"
                : "border-line-soft bg-card text-fg"
            }`}
          >
            <div className="flex items-center justify-between text-xs font-semibold text-fg-muted">
              <span>{msg.role === "user" ? "You" : "ShowMe Agent"}</span>
              {msg.status === "streaming" && (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-fg-muted" />
              )}
            </div>

            {msg.references.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {msg.references.map((ref) => (
                  <button
                    key={`${msg.id}-${ref.blockId}`}
                    type="button"
                    onClick={() => jumpToReference(ref)}
                    className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-line-soft bg-chip px-2 py-0.5 text-xs font-medium text-fg-muted transition-colors hover:border-line-strong hover:text-fg-strong cursor-pointer"
                    title={`Jump to ${ref.nodeTitle} > ${ref.label}`}
                  >
                    <MapPin className="h-3 w-3 shrink-0" />
                    <span className="truncate">
                      {ref.nodeTitle} &gt; {ref.label}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {(msg.content || (msg.status === "streaming" && !msg.openUiSource?.trim())) && (
              <div>
                {msg.content ? (
                  <ChatMarkdown
                    content={msg.content}
                    isStreaming={msg.status === "streaming"}
                  />
                ) : (
                  <span className="text-fg-muted">Thinking...</span>
                )}
              </div>
            )}

            {msg.openUiSource?.trim() && (
              <div data-testid="chat-openui" className="showme-chat-openui pt-1">
                <Renderer
                  key={`chat-ui-${msg.id}`}
                  library={showMeReactLibrary}
                  response={msg.openUiSource}
                  isStreaming={msg.status === "streaming"}
                  onAction={handleOpenUiAction}
                />
              </div>
            )}

            {msg.error && (
              <div className="flex items-center justify-between gap-2 rounded-md border border-bad/30 bg-bad-bg px-2.5 py-1.5 text-xs text-bad">
                <span className="min-w-0 break-words">{msg.error}</span>
                {msg.role === "assistant" && msg.status === "error" && (
                  <button
                    type="button"
                    onClick={() => void retryChat(msg.id)}
                    aria-label="Retry chat reply"
                    className="inline-flex shrink-0 items-center gap-1 rounded border border-bad/40 bg-card px-2 py-0.5 text-[11px] font-medium text-fg-strong transition-colors hover:bg-chip cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Retry</span>
                  </button>
                )}
              </div>
            )}

            {msg.role === "assistant" && msg.status === "ready" && (
              <div className="pt-1">
                {msg.promotedNodeId ? (
                  <button
                    type="button"
                    onClick={() => selectNode(msg.promotedNodeId!)}
                    className={SECONDARY_BUTTON}
                  >
                    <GitBranchPlus className="h-3.5 w-3.5" />
                    <span>Open branch</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void promoteChat(msg.id)}
                    className={SECONDARY_BUTTON}
                  >
                    <GitBranchPlus className="h-3.5 w-3.5" />
                    <span>Explore as branch</span>
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      {pendingApprovals.length > 0 && (
        <div
          data-testid="approval-queue"
          className="max-h-72 space-y-2 overflow-y-auto border-t border-line bg-canvas/60 px-3 py-2.5"
        >
          {pendingApprovals.map((approval) => (
            <div
              key={approval.id}
              data-testid={`approval-card-${approval.id}`}
              className={`space-y-2 rounded-xl border p-3 text-xs ${
                approval.isMutation
                  ? "border-warn/40 bg-warn-bg"
                  : "border-line-strong bg-card"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5 font-semibold text-fg-strong">
                  {approval.isMutation ? (
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-warn" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-ok" />
                  )}
                  <span className="truncate">{approval.title}</span>
                </div>
                <span
                  className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium uppercase ${
                    approval.isMutation
                      ? "bg-card/80 text-warn"
                      : "bg-chip text-fg-muted"
                  }`}
                >
                  {approval.isMutation ? `${approval.toolName} · mutation` : approval.toolName}
                </span>
              </div>

              <pre className="max-h-24 overflow-auto rounded-md border border-line bg-code px-2 py-1.5 font-mono text-[11px] leading-snug text-fg whitespace-pre-wrap break-all">
                {approval.detail}
              </pre>

              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => void resolveApproval(approval.id, "allow_once")}
                  className="rounded-md bg-accent px-2.5 py-1 text-[11px] font-medium text-on-accent hover:opacity-90 cursor-pointer"
                >
                  Allow once
                </button>
                <button
                  type="button"
                  onClick={() => void resolveApproval(approval.id, "allow_session")}
                  className="rounded-md border border-line-strong bg-card px-2.5 py-1 text-[11px] font-medium text-fg-strong hover:bg-chip cursor-pointer"
                >
                  Allow for session
                </button>
                <button
                  type="button"
                  onClick={() => void resolveApproval(approval.id, "deny")}
                  className="ml-auto rounded-md border border-bad/30 bg-card px-2.5 py-1 text-[11px] font-medium text-bad hover:bg-bad-bg cursor-pointer"
                >
                  Deny
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-2 border-t border-line p-3">
        {draftReferences.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {draftReferences.map((ref) => (
              <span
                key={ref.blockId}
                className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-line-soft bg-chip px-2 py-0.5 text-xs text-fg-muted"
              >
                <MapPin className="h-3 w-3 shrink-0" />
                <span className="max-w-[230px] truncate">
                  {ref.nodeTitle} &gt; {ref.label}
                </span>
                <button
                  type="button"
                  aria-label={`Remove reference ${ref.label}`}
                  onClick={() => removeDraftReference(ref.blockId)}
                  className="ml-0.5 rounded p-0.5 hover:bg-selected hover:text-fg-strong cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={2}
            placeholder="Ask a question or comment on a block..."
            className="flex-1 resize-none rounded-lg border border-line bg-card px-3 py-2 text-sm text-fg placeholder:text-fg-faint focus:border-line-strong focus:outline-none"
          />
          <button
            type="submit"
            aria-label="Send message"
            disabled={!input.trim()}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-accent text-on-accent transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </form>
    </aside>
  );
}
