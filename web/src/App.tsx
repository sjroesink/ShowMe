import { useEffect, useState } from "react";
import { Renderer, type ActionEvent } from "@openuidev/react-lang";
import type { AgentDriverId } from "@showme/shared";
import {
  AlertCircle,
  BookOpen,
  ChevronRight,
  ExternalLink,
  FolderTree,
  Globe,
  Loader2,
  MessageSquare,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { ChatSidebar } from "./components/ChatSidebar";
import { ExplorationTree } from "./components/ExplorationTree";
import { HeaderBreadcrumbs } from "./components/HeaderBreadcrumbs";
import { NodeSnapshotBar } from "./components/NodeSnapshotBar";
import { NewSessionForm } from "./components/SessionSwitcher";
import { showMeReactLibrary } from "./openui/library";
import {
  clearConfirmUrlFromUrl,
  getActiveRootNode,
  getBreadcrumbTrail,
  readConfirmUrlFromUrl,
  readNodeIdFromUrl,
  readSessionIdFromUrl,
  useShowMeStore,
  type PendingConfirmUrl,
} from "./store/session-store";

function ConfirmWebUrlCard({
  pending,
  onConfirmed,
  onCancel,
}: {
  pending: PendingConfirmUrl;
  onConfirmed: () => void;
  onCancel: () => void;
}) {
  const createSession = useShowMeStore((s) => s.createSession);
  const [prompt, setPrompt] = useState("");
  const [agent, setAgent] = useState<"" | AgentDriverId>(pending.agent ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await createSession({
        target: pending.url,
        prompt: prompt.trim() || undefined,
        agent: agent || undefined,
      });
      if (!res.ok) {
        setError(res.error ?? "Unable to open this web page.");
        return;
      }
      onConfirmed();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      data-testid="confirm-web-url-card"
      onSubmit={(e) => void handleConfirm(e)}
      className="mx-auto max-w-2xl space-y-5 rounded-2xl border border-line bg-card p-7 sm:p-8"
    >
      <div className="flex items-start gap-3.5">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line bg-chip text-fg-strong">
          <Globe className="h-4 w-4" />
        </div>
        <div className="min-w-0 space-y-1.5">
          <h1 className="font-heading text-xl font-bold text-fg-strong">Open web page in ShowMe?</h1>
          <p className="text-[15px] leading-relaxed text-fg-muted">
            Confirm before ShowMe fetches <strong className="text-fg">{pending.hostname}</strong>{" "}
            and starts an interactive explanation session.
          </p>
        </div>
      </div>

      <div className="rounded-lg border border-line bg-canvas px-3 py-2 font-mono text-xs text-fg break-all">
        <a
          href={pending.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 hover:underline"
        >
          <span>{pending.url}</span>
          <ExternalLink className="h-3 w-3 shrink-0 text-fg-faint" />
        </a>
      </div>

      <div className="flex items-start gap-2 rounded-lg border border-line-soft bg-panel px-3 py-2 text-xs text-fg-muted">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ok" />
        <span>
          Page content is treated as untrusted data and explained in an isolated sandbox directory
          with no access to your local repositories.
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Optional focus prompt..."
          className="sm:col-span-2 w-full rounded-lg border border-line bg-canvas px-3 py-1.5 text-[13px] text-fg placeholder:text-fg-faint focus:border-line-strong focus:outline-none"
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

      {error && (
        <div className="rounded-md border border-bad/30 bg-bad-bg px-3 py-2 text-xs text-bad">
          {error}
        </div>
      )}

      <div className="flex items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md border border-line px-3 py-1.5 text-xs font-medium text-fg-muted hover:bg-chip hover:text-fg-strong cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={submitting}
          className="rounded-md bg-accent px-3.5 py-1.5 text-xs font-medium text-on-accent hover:opacity-90 disabled:opacity-40 cursor-pointer"
        >
          {submitting ? "Opening..." : "Open & explain"}
        </button>
      </div>
    </form>
  );
}

export interface AppProps {
  autoConnect?: boolean;
}

export function App({ autoConnect = true }: AppProps) {
  const session = useShowMeStore((s) => s.session);
  const emptyServerState = useShowMeStore((s) => s.emptyServerState);
  const activeNodeId = useShowMeStore((s) => s.activeNodeId);
  const mobilePane = useShowMeStore((s) => s.mobilePane);
  const setMobilePane = useShowMeStore((s) => s.setMobilePane);
  const draftReferences = useShowMeStore((s) => s.draftReferences);
  const pendingApprovals = useShowMeStore((s) => s.pendingApprovals);
  const connectionStatus = useShowMeStore((s) => s.connectionStatus);
  const connectionError = useShowMeStore((s) => s.connectionError);
  const bootstrap = useShowMeStore((s) => s.bootstrap);
  const selectNode = useShowMeStore((s) => s.selectNode);
  const switchSession = useShowMeStore((s) => s.switchSession);
  const triggerDrilldown = useShowMeStore((s) => s.triggerDrilldown);
  const retryNode = useShowMeStore((s) => s.retryNode);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmUrl | null>(() =>
    readConfirmUrlFromUrl(),
  );

  useEffect(() => {
    if (!autoConnect) return;
    return bootstrap();
  }, [autoConnect, bootstrap]);

  useEffect(() => {
    if (session && pendingConfirm) {
      setPendingConfirm(null);
    }
  }, [session, pendingConfirm]);

  useEffect(() => {
    const handlePopState = () => {
      const nextConfirm = readConfirmUrlFromUrl();
      setPendingConfirm(nextConfirm);
      if (nextConfirm) return;

      const currentSession = useShowMeStore.getState().session;
      const urlSessionId = readSessionIdFromUrl();
      if (urlSessionId && currentSession && urlSessionId !== currentSession.id) {
        switchSession(urlSessionId, { syncHistory: "none" });
        return;
      }
      if (!currentSession) return;
      const urlNodeId = readNodeIdFromUrl();
      const targetId =
        urlNodeId && currentSession.nodes[urlNodeId]
          ? urlNodeId
          : currentSession.rootNodeId;
      selectNode(targetId, { syncHistory: "none" });
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [selectNode, switchSession]);

  const handleCancelConfirm = () => {
    clearConfirmUrlFromUrl();
    setPendingConfirm(null);
    if (autoConnect) {
      void bootstrap();
    }
  };

  const activeNode = session?.nodes[activeNodeId];
  const activeRoot = getActiveRootNode(session, activeNodeId);
  const activeSource = activeRoot?.source ?? session?.source;
  const activeSourceError = activeRoot?.sourceError ?? session?.sourceError;
  const trail = session ? getBreadcrumbTrail(session.nodes, activeNodeId) : [];
  const nodeCount = session ? Object.keys(session.nodes).length : 0;
  const chatBadgeCount =
    pendingApprovals.length > 0
      ? pendingApprovals.length
      : draftReferences.length > 0
        ? draftReferences.length
        : (session?.messages.length ?? 0);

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

  return (
    <div className="flex h-[100dvh] w-screen flex-col overflow-hidden bg-canvas text-fg">
      <HeaderBreadcrumbs />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <ExplorationTree />

        <main
          className={`${
            mobilePane === "view" ? "block" : "hidden lg:block"
          } min-w-0 flex-1 overflow-y-auto overflow-x-hidden px-5 py-8 sm:px-10 sm:py-12 lg:px-14 lg:py-14 xl:px-20 xl:py-16`}
        >
          <div className="mx-auto max-w-[54rem] space-y-8 pb-16 lg:space-y-10 lg:pb-24">
            {trail.length > 1 && (
              <nav
                aria-label="Mobile breadcrumb"
                className="flex items-center gap-1 overflow-x-auto pb-1 text-xs md:hidden"
              >
                {trail.map((node, idx) => {
                  const isLast = idx === trail.length - 1;
                  return (
                    <div key={node.id} className="flex shrink-0 items-center gap-1">
                      {idx > 0 && <ChevronRight className="h-3 w-3 text-fg-faint" />}
                      <button
                        type="button"
                        onClick={() => selectNode(node.id)}
                        className={`max-w-[180px] truncate rounded-md px-2 py-0.5 cursor-pointer ${
                          isLast ? "bg-chip font-medium text-fg-strong" : "text-fg-muted"
                        }`}
                      >
                        {node.title}
                      </button>
                    </div>
                  );
                })}
              </nav>
            )}
            {connectionError && !session && (
              <div className="flex items-start gap-3 rounded-xl border border-bad/30 bg-bad-bg p-4 text-sm text-fg">
                <AlertCircle className="mt-1 h-4 w-4 shrink-0 text-bad" />
                <div>{connectionError}</div>
              </div>
            )}

            {activeSourceError &&
              (!activeNode || activeNode.status !== "error" || activeNode.error !== activeSourceError) && (
                <div className="flex items-start justify-between gap-3 rounded-xl border border-bad/30 bg-bad-bg p-4 text-sm text-fg">
                  <div className="flex items-start gap-3">
                    <AlertCircle className="mt-1 h-4 w-4 shrink-0 text-bad" />
                    <div>
                      <div className="font-semibold">Source loading error</div>
                      <div className="mt-1 text-xs opacity-90">{activeSourceError}</div>
                    </div>
                  </div>
                  {activeRoot && (
                    <button
                      type="button"
                      onClick={() => void retryNode(activeRoot.id)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-bad/40 bg-card px-3 py-1.5 text-xs font-medium text-fg-strong transition-colors hover:bg-chip cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Retry</span>
                    </button>
                  )}
                </div>
              )}

            {pendingConfirm && !session && (
              <ConfirmWebUrlCard
                pending={pendingConfirm}
                onConfirmed={() => setPendingConfirm(null)}
                onCancel={handleCancelConfirm}
              />
            )}

            {emptyServerState && !session && !pendingConfirm && (
              <div
                data-testid="empty-sessions-card"
                className="mx-auto max-w-2xl space-y-5 rounded-2xl border border-line bg-card p-7 sm:p-8"
              >
                <div className="space-y-2">
                  <h1 className="font-heading text-xl font-bold text-fg-strong">
                    Start a new ShowMe session
                  </h1>
                  <p className="text-[15px] leading-relaxed text-fg-muted">
                    Paste a GitHub PR URL, any public https:// web page, a local file or folder
                    path, or any technical question to explore it interactively with OpenUI.
                  </p>
                </div>
                <NewSessionForm />
              </div>
            )}

            {!activeNode && !connectionError && !emptyServerState && !pendingConfirm && (
              <div className="flex items-center gap-3 rounded-2xl border border-line bg-card p-7 text-base text-fg-muted">
                <Loader2 className="h-4 w-4 animate-spin text-fg-muted" />
                <span>
                  {connectionStatus === "connecting"
                    ? "Connecting to ShowMe session..."
                    : "Preparing exploration view..."}
                </span>
              </div>
            )}

            {activeNode && (
              <>
                {activeNode.status === "error" && activeNode.error && (
                  <div className="flex items-start justify-between gap-3 rounded-xl border border-bad/30 bg-bad-bg p-5 text-[15px] text-fg">
                    <div className="flex items-start gap-3">
                      <AlertCircle className="mt-1 h-4 w-4 shrink-0 text-bad" />
                      <div>
                        <div className="font-heading font-semibold">
                          {activeNode.sourceError && activeNode.sourceError === activeNode.error
                            ? "Source loading error"
                            : "Generation error"}
                        </div>
                        <div className="mt-1 text-sm opacity-90">{activeNode.error}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void retryNode(activeNode.id)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-bad/40 bg-card px-3.5 py-2 text-xs font-medium text-fg-strong transition-colors hover:bg-chip cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Retry</span>
                    </button>
                  </div>
                )}

                {!activeNode.openUiSource.trim() &&
                  (activeNode.status === "pending" || activeNode.status === "streaming") && (
                    <div
                      data-testid="initial-loading-card"
                      className="space-y-3 rounded-2xl border border-line bg-card p-7 sm:p-8"
                    >
                      <div className="font-heading flex items-center gap-2.5 text-lg font-bold text-fg-strong">
                        <Loader2 className="h-4 w-4 animate-spin text-fg-muted" />
                        <span>{activeNode.title}</span>
                      </div>
                      <p className="text-[15px] leading-relaxed text-fg-muted">
                        {activeSource?.kind === "github-pr" && activeSource.changedFiles !== undefined
                          ? `Loaded PR metadata (${activeSource.changedFiles} changed files). Streaming OpenUI explanation...`
                          : "Streaming OpenUI explanation..."}
                      </p>
                    </div>
                  )}

                {activeNode.openUiSource.trim() && (
                  <div data-testid="openui-stage" className="space-y-6">
                    <NodeSnapshotBar node={activeNode} />
                    {activeNode.status === "streaming" && (
                      <div className="inline-flex items-center gap-2 rounded-full border border-line bg-chip px-3.5 py-1 text-xs text-fg-muted">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        <span>Streaming live OpenUI...</span>
                      </div>
                    )}
                    <div className="showme-article">
                      <Renderer
                        key={`${activeNode.id}:${activeNode.activeSnapshotId ?? "live"}`}
                        library={showMeReactLibrary}
                        response={activeNode.openUiSource}
                        isStreaming={activeNode.status === "streaming"}
                        onAction={handleOpenUiAction}
                      />
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </main>

        <ChatSidebar />
      </div>

      <nav
        aria-label="Mobile navigation"
        className="grid shrink-0 grid-cols-3 border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <button
          type="button"
          onClick={() => setMobilePane("tree")}
          aria-pressed={mobilePane === "tree"}
          className={`relative flex min-h-12 items-center justify-center gap-1.5 text-xs font-medium transition-colors cursor-pointer ${
            mobilePane === "tree" ? "text-fg-strong" : "text-fg-muted"
          }`}
        >
          {mobilePane === "tree" && (
            <span className="absolute inset-x-4 top-0 h-0.5 rounded-full bg-fg-strong" />
          )}
          <FolderTree className="h-4 w-4" />
          <span>Tree</span>
          {nodeCount > 1 && (
            <span className="rounded-full bg-chip px-1.5 py-0.5 text-[10px] leading-none text-fg-muted">
              {nodeCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setMobilePane("view")}
          aria-pressed={mobilePane === "view"}
          className={`relative flex min-h-12 items-center justify-center gap-1.5 text-xs font-medium transition-colors cursor-pointer ${
            mobilePane === "view" ? "text-fg-strong" : "text-fg-muted"
          }`}
        >
          {mobilePane === "view" && (
            <span className="absolute inset-x-4 top-0 h-0.5 rounded-full bg-fg-strong" />
          )}
          <BookOpen className="h-4 w-4" />
          <span>View</span>
        </button>

        <button
          type="button"
          onClick={() => setMobilePane("chat")}
          aria-pressed={mobilePane === "chat"}
          className={`relative flex min-h-12 items-center justify-center gap-1.5 text-xs font-medium transition-colors cursor-pointer ${
            mobilePane === "chat" ? "text-fg-strong" : "text-fg-muted"
          }`}
        >
          {mobilePane === "chat" && (
            <span className="absolute inset-x-4 top-0 h-0.5 rounded-full bg-fg-strong" />
          )}
          <MessageSquare className="h-4 w-4" />
          <span>Chat</span>
          {chatBadgeCount > 0 && (
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none ${
                pendingApprovals.length > 0 || draftReferences.length > 0
                  ? "bg-accent text-on-accent"
                  : "bg-chip text-fg-muted"
              }`}
            >
              {chatBadgeCount}
            </span>
          )}
        </button>
      </nav>
    </div>
  );
}
