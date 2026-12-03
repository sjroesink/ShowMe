import { create } from "zustand";
import {
  AgentDriverIdSchema,
  ServerEventSchema,
  type AgentDriverId,
  type ApprovalDecision,
  type ApprovalRequest,
  type BlockReference,
  type ChatMessage,
  type CreateSessionRequest,
  type DrilldownRequest,
  type ExplorationNode,
  type ServerEvent,
  type SessionState,
  type SessionSummary,
} from "@showme/shared";

let highlightTimer: ReturnType<typeof setTimeout> | null = null;
let activeEventSource: EventSource | null = null;

export function readSessionIdFromUrl(): string | null {
  if (typeof window === "undefined") return null;
  const val = new URLSearchParams(window.location.search).get("session");
  return val && val.trim() ? val.trim() : null;
}

export function readNodeIdFromUrl(): string | null {
  if (typeof window === "undefined") return null;
  const val = new URLSearchParams(window.location.search).get("node");
  return val && val.trim() ? val.trim() : null;
}

export interface PendingConfirmUrl {
  url: string;
  hostname: string;
  agent?: AgentDriverId;
}

export function readConfirmUrlFromUrl(): PendingConfirmUrl | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const raw = params.get("confirmUrl")?.trim();
  if (!raw || !/^https:\/\//i.test(raw)) return null;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  const rawAgent = params.get("agent")?.trim();
  const agentCheck = rawAgent ? AgentDriverIdSchema.safeParse(rawAgent) : null;
  return {
    url: parsed.toString(),
    hostname: parsed.hostname.toLowerCase(),
    ...(agentCheck?.success ? { agent: agentCheck.data } : {}),
  };
}

export function clearConfirmUrlFromUrl(): void {
  if (typeof window === "undefined" || !window.history) return;
  const url = new URL(window.location.href);
  url.searchParams.delete("confirmUrl");
  url.searchParams.delete("agent");
  url.searchParams.delete("new");
  const next = `${url.pathname}${url.search}${url.hash}`;
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (next !== current) {
    window.history.replaceState(null, "", next);
  }
}

export function syncNodeIdToUrl(
  nodeId: string,
  mode: "push" | "replace" = "push",
): void {
  if (typeof window === "undefined" || !window.history) return;
  const url = new URL(window.location.href);
  if (url.searchParams.get("node") === nodeId) return;
  url.searchParams.set("node", nodeId);
  const next = `${url.pathname}${url.search}${url.hash}`;
  if (mode === "replace") {
    window.history.replaceState(null, "", next);
  } else {
    window.history.pushState(null, "", next);
  }
}

export function syncSessionAndNodeToUrl(
  sessionId: string | null,
  nodeId: string | null,
  mode: "push" | "replace" = "push",
): void {
  if (typeof window === "undefined" || !window.history) return;
  const url = new URL(window.location.href);
  if (sessionId) {
    url.searchParams.set("session", sessionId);
    url.searchParams.delete("confirmUrl");
    url.searchParams.delete("agent");
    url.searchParams.delete("new");
  } else {
    url.searchParams.delete("session");
  }
  if (nodeId) {
    url.searchParams.set("node", nodeId);
  } else {
    url.searchParams.delete("node");
  }
  const next = `${url.pathname}${url.search}${url.hash}`;
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (next === current) return;
  if (mode === "replace") {
    window.history.replaceState(null, "", next);
  } else {
    window.history.pushState(null, "", next);
  }
}

function closeActiveEventSource(): void {
  if (activeEventSource) {
    activeEventSource.close();
    activeEventSource = null;
  }
}

function summaryFromSession(session: SessionState): SessionSummary {
  return {
    id: session.id,
    name: session.name,
    title: session.title,
    driver: session.driver,
    source: session.source,
    nodeCount: Object.keys(session.nodes).length,
    messageCount: session.messages.length,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt ?? session.createdAt,
  };
}

function upsertSummary(list: SessionSummary[], summary: SessionSummary): SessionSummary[] {
  const filtered = list.filter((s) => s.id !== summary.id);
  return [summary, ...filtered].sort(
    (a, b) =>
      b.updatedAt.localeCompare(a.updatedAt) || b.createdAt.localeCompare(a.createdAt),
  );
}

export interface ActionResult<T = void> {
  ok: boolean;
  data?: T;
  error?: string;
}

export type MobilePane = "view" | "tree" | "chat";

export interface ShowMeStore {
  session: SessionState | null;
  sessions: SessionSummary[];
  sessionsLoaded: boolean;
  emptyServerState: boolean;
  activeNodeId: string;
  mobilePane: MobilePane;
  connectionStatus: "idle" | "connecting" | "connected" | "error";
  connectionError: string | null;
  draftReferences: BlockReference[];
  pendingApprovals: ApprovalRequest[];
  highlightedBlockId: string | null;
  chatFocusNonce: number;

  setMobilePane: (pane: MobilePane) => void;
  setSessionSnapshot: (session: SessionState) => void;
  setSessions: (sessions: SessionSummary[]) => void;
  applyEvent: (event: ServerEvent) => void;
  bootstrap: () => () => void;
  fetchSessions: () => Promise<{ defaultSessionId: string | null; sessions: SessionSummary[] }>;
  connect: (sessionId?: string) => () => void;
  switchSession: (sessionId: string, options?: { syncHistory?: "push" | "replace" | "none" }) => void;
  createSession: (req: CreateSessionRequest) => Promise<ActionResult<SessionState>>;
  renameSession: (sessionId: string, name: string | null) => Promise<ActionResult<SessionState>>;
  deleteSession: (sessionId: string) => Promise<ActionResult>;
  selectNode: (nodeId: string, options?: { syncHistory?: "push" | "replace" | "none" }) => void;
  addDraftReference: (ref: BlockReference) => void;
  removeDraftReference: (blockId: string) => void;
  clearDraftReferences: () => void;
  jumpToReference: (ref: BlockReference) => void;
  addRoot: (target: string, prompt?: string) => Promise<void>;
  triggerDrilldown: (req: Omit<DrilldownRequest, "parentNodeId"> & { parentNodeId?: string }) => Promise<void>;
  sendChat: (message: string) => Promise<void>;
  promoteChat: (messageId: string) => Promise<void>;
  retryNode: (nodeId: string) => Promise<void>;
  retryChat: (messageId: string) => Promise<void>;
  restoreSnapshot: (nodeId: string, snapshotId: string) => Promise<void>;
  resolveApproval: (approvalId: string, decision: ApprovalDecision) => Promise<void>;
  cancelRequest: (requestId: string) => Promise<void>;
  reset: () => void;
}

const INITIAL_STATE = {
  session: null as SessionState | null,
  sessions: [] as SessionSummary[],
  sessionsLoaded: false,
  emptyServerState: false,
  activeNodeId: "root",
  mobilePane: "view" as MobilePane,
  connectionStatus: "idle" as const,
  connectionError: null as string | null,
  draftReferences: [] as BlockReference[],
  pendingApprovals: [] as ApprovalRequest[],
  highlightedBlockId: null as string | null,
  chatFocusNonce: 0,
};

export const useShowMeStore = create<ShowMeStore>((set, get) => ({
  ...INITIAL_STATE,

  setMobilePane(pane) {
    set({ mobilePane: pane });
  },

  setSessionSnapshot(session) {
    let resolvedNodeId = session.rootNodeId;
    set((state) => {
      const sameSession = state.session?.id === session.id;
      const urlNodeId = readNodeIdFromUrl();
      if (sameSession && session.nodes[state.activeNodeId]) {
        resolvedNodeId = state.activeNodeId;
      } else if (urlNodeId && session.nodes[urlNodeId]) {
        resolvedNodeId = urlNodeId;
      } else if (sameSession && session.nodes[state.activeNodeId]) {
        resolvedNodeId = state.activeNodeId;
      } else {
        resolvedNodeId = session.rootNodeId;
      }
      return {
        session,
        sessions: upsertSummary(state.sessions, summaryFromSession(session)),
        pendingApprovals: (session.pendingApprovals ?? []).filter((a) => a.status === "pending"),
        emptyServerState: false,
        activeNodeId: resolvedNodeId,
        connectionStatus: "connected",
        connectionError: null,
      };
    });
    syncSessionAndNodeToUrl(session.id, resolvedNodeId, "replace");
  },

  setSessions(sessions) {
    set({ sessions, sessionsLoaded: true });
  },

  applyEvent(event) {
    if (event.type === "session.snapshot") {
      get().setSessionSnapshot(event.session);
      return;
    }

    set((state) => {
      const session = state.session;
      if (!session) return state;

      switch (event.type) {
        case "session.updated": {
          const nextName = event.name ?? undefined;
          const nextSession: SessionState = {
            ...session,
            name: nextName,
            updatedAt: event.updatedAt,
          };
          return {
            session: nextSession,
            sessions: upsertSummary(state.sessions, summaryFromSession(nextSession)),
          };
        }

        case "source.ready": {
          const targetId = event.nodeId ?? session.rootNodeId;
          const target = session.nodes[targetId];
          const updatedNodes = target
            ? {
                ...session.nodes,
                [target.id]: {
                  ...target,
                  title: event.title,
                  source: event.source,
                  sourceError: undefined,
                },
              }
            : session.nodes;
          const isPrimary = targetId === session.rootNodeId;
          const nextSession: SessionState = {
            ...session,
            title: isPrimary ? event.title : session.title,
            source: isPrimary ? event.source : session.source,
            sourceError: isPrimary ? undefined : session.sourceError,
            nodes: updatedNodes,
          };
          return {
            session: nextSession,
            sessions: upsertSummary(state.sessions, summaryFromSession(nextSession)),
          };
        }

        case "source.stage2": {
          const targetId = event.nodeId ?? session.rootNodeId;
          const target = session.nodes[targetId];
          const updatedNodes = target
            ? {
                ...session.nodes,
                [target.id]: {
                  ...target,
                  stage2Status: event.status,
                },
              }
            : session.nodes;
          return {
            session: {
              ...session,
              stage2Status:
                targetId === session.rootNodeId ? event.status : session.stage2Status,
              nodes: updatedNodes,
            },
          };
        }

        case "source.error": {
          const targetId = event.nodeId ?? session.rootNodeId;
          const target = session.nodes[targetId];
          const updatedNodes = target
            ? {
                ...session.nodes,
                [target.id]: {
                  ...target,
                  sourceError: event.error,
                },
              }
            : session.nodes;
          return {
            session: {
              ...session,
              sourceError:
                targetId === session.rootNodeId ? event.error : session.sourceError,
              nodes: updatedNodes,
            },
          };
        }

        case "node.created": {
          const parent = event.node.parentId ? session.nodes[event.node.parentId] : undefined;
          const nextNodes: Record<string, ExplorationNode> = {
            ...session.nodes,
            [event.node.id]: event.node,
          };
          if (parent && !parent.childIds.includes(event.node.id)) {
            nextNodes[parent.id] = {
              ...parent,
              childIds: [...parent.childIds, event.node.id],
            };
          }
          const existingRoots = session.rootNodeIds ?? [session.rootNodeId];
          const nextRoots =
            event.node.parentId === null && !existingRoots.includes(event.node.id)
              ? [...existingRoots, event.node.id]
              : existingRoots;
          const nextSession: SessionState = {
            ...session,
            rootNodeIds: nextRoots,
            nodes: nextNodes,
          };
          return {
            session: nextSession,
            sessions: upsertSummary(state.sessions, summaryFromSession(nextSession)),
          };
        }

        case "node.delta": {
          const target = session.nodes[event.nodeId];
          if (!target) return state;
          return {
            session: {
              ...session,
              nodes: {
                ...session.nodes,
                [target.id]: {
                  ...target,
                  status: target.status === "pending" ? "streaming" : target.status,
                  openUiSource: target.openUiSource + event.delta,
                },
              },
            },
          };
        }

        case "node.status": {
          const target = session.nodes[event.nodeId];
          if (!target) return state;
          const clearingErrors = event.status === "pending" || event.status === "streaming";
          return {
            session: {
              ...session,
              ...(clearingErrors && event.nodeId === session.rootNodeId
                ? { sourceError: undefined }
                : {}),
              nodes: {
                ...session.nodes,
                [target.id]: {
                  ...target,
                  status: event.status,
                  error: event.error,
                  ...(clearingErrors ? { sourceError: undefined } : {}),
                  openUiSource: event.openUiSource ?? target.openUiSource,
                  snapshots: event.snapshots ?? target.snapshots,
                  activeSnapshotId: event.activeSnapshotId ?? target.activeSnapshotId,
                },
              },
            },
          };
        }

        case "chat.created": {
          if (session.messages.some((m) => m.id === event.message.id)) {
            return state;
          }
          const nextSession: SessionState = {
            ...session,
            messages: [...session.messages, event.message],
          };
          return {
            session: nextSession,
            sessions: upsertSummary(state.sessions, summaryFromSession(nextSession)),
          };
        }

        case "chat.delta": {
          return {
            session: {
              ...session,
              messages: session.messages.map((m) =>
                m.id === event.messageId ? { ...m, content: m.content + event.delta } : m,
              ),
            },
          };
        }

        case "chat.openui.delta": {
          return {
            session: {
              ...session,
              messages: session.messages.map((m) =>
                m.id === event.messageId
                  ? { ...m, openUiSource: (m.openUiSource ?? "") + event.delta }
                  : m,
              ),
            },
          };
        }

        case "chat.status": {
          return {
            session: {
              ...session,
              messages: session.messages.map((m) =>
                m.id === event.messageId
                  ? {
                      ...m,
                      status: event.status,
                      content: event.content ?? m.content,
                      openUiSource:
                        event.openUiSource !== undefined
                          ? event.openUiSource || undefined
                          : m.openUiSource,
                      error: event.error,
                      suggestedBranch: event.suggestedBranch ?? m.suggestedBranch,
                    }
                  : m,
              ),
            },
          };
        }

        case "chat.promoted": {
          return {
            session: {
              ...session,
              messages: session.messages.map((m) =>
                m.id === event.messageId ? { ...m, promotedNodeId: event.nodeId } : m,
              ),
            },
          };
        }

        case "approval.requested": {
          if (state.pendingApprovals.some((a) => a.id === event.approval.id)) {
            return state;
          }
          return {
            pendingApprovals: [...state.pendingApprovals, event.approval],
          };
        }

        case "approval.resolved": {
          return {
            pendingApprovals: state.pendingApprovals.filter((a) => a.id !== event.approvalId),
          };
        }

        default:
          return state;
      }
    });
  },

  async fetchSessions() {
    try {
      const res = await fetch("/api/sessions");
      if (!res.ok) {
        set({ sessionsLoaded: true });
        return { defaultSessionId: null, sessions: [] };
      }
      const data = (await res.json()) as {
        defaultSessionId?: string | null;
        sessions?: SessionSummary[];
      };
      const sessions = data.sessions ?? [];
      set({ sessions, sessionsLoaded: true });
      return {
        defaultSessionId: data.defaultSessionId ?? sessions[0]?.id ?? null,
        sessions,
      };
    } catch {
      set({ sessionsLoaded: true });
      return { defaultSessionId: null, sessions: [] };
    }
  },

  bootstrap() {
    let cancelled = false;
    set({ connectionStatus: "connecting", connectionError: null });

    void (async () => {
      const { defaultSessionId, sessions } = await get().fetchSessions();
      if (cancelled) return;
      if (readConfirmUrlFromUrl()) {
        set({
          session: null,
          emptyServerState: false,
          connectionStatus: "connected",
          connectionError: null,
        });
        return;
      }
      const urlSession = readSessionIdFromUrl();
      const targetId = urlSession || defaultSessionId || sessions[0]?.id || null;
      if (targetId) {
        get().connect(targetId);
      } else {
        set({
          session: null,
          emptyServerState: true,
          connectionStatus: "connected",
          connectionError: null,
        });
      }
    })();

    return () => {
      cancelled = true;
      closeActiveEventSource();
    };
  },

  connect(sessionId = "default") {
    closeActiveEventSource();
    set({ connectionStatus: "connecting", connectionError: null, emptyServerState: false });
    if (typeof EventSource === "undefined") {
      return () => {};
    }
    const es = new EventSource(`/api/sessions/${encodeURIComponent(sessionId)}/events`);
    activeEventSource = es;

    es.onopen = () => {
      set({ connectionStatus: "connected", connectionError: null });
    };

    es.onmessage = (msg) => {
      try {
        const raw = JSON.parse(msg.data);
        const parsed = ServerEventSchema.safeParse(raw);
        if (parsed.success) {
          get().applyEvent(parsed.data);
        }
      } catch {
        // Ignore malformed frames
      }
    };

    es.onerror = () => {
      set((s) => ({
        connectionStatus: s.session ? "connected" : "error",
        connectionError: s.session ? null : "Unable to connect to local ShowMe server.",
      }));
    };

    return () => {
      if (activeEventSource === es) {
        activeEventSource = null;
      }
      es.close();
    };
  },

  switchSession(sessionId, options) {
    const mode = options?.syncHistory ?? "push";
    closeActiveEventSource();
    set({
      draftReferences: [],
      pendingApprovals: [],
      highlightedBlockId: null,
      emptyServerState: false,
      activeNodeId: "root",
      mobilePane: "view",
    });
    if (mode !== "none") {
      syncSessionAndNodeToUrl(sessionId, "root", mode);
    }
    if (typeof EventSource !== "undefined") {
      get().connect(sessionId);
    } else {
      // Fallback for jsdom/test environments without EventSource
      void fetch(`/api/sessions/${encodeURIComponent(sessionId)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((st: SessionState | null) => {
          if (st) get().setSessionSnapshot(st);
        });
    }
  },

  async createSession(req) {
    const res = await fetch("/api/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
    });
    const body = (await res.json().catch(() => ({}))) as {
      session?: SessionState;
      error?: string;
    };
    if (!res.ok || !body.session) {
      return { ok: false, error: body.error ?? "Failed to create session." };
    }

    const created = body.session;
    closeActiveEventSource();
    set((state) => ({
      session: created,
      sessions: upsertSummary(state.sessions, summaryFromSession(created)),
      emptyServerState: false,
      activeNodeId: created.rootNodeId,
      mobilePane: "view",
      draftReferences: [],
      pendingApprovals: created.pendingApprovals ?? [],
      highlightedBlockId: null,
      connectionStatus: "connected",
      connectionError: null,
    }));
    syncSessionAndNodeToUrl(created.id, created.rootNodeId, "push");
    if (typeof EventSource !== "undefined") {
      get().connect(created.id);
    }
    return { ok: true, data: created };
  },

  async renameSession(sessionId, name) {
    const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const body = (await res.json().catch(() => ({}))) as {
      session?: SessionState;
      error?: string;
    };
    if (!res.ok || !body.session) {
      return { ok: false, error: body.error ?? "Failed to rename session." };
    }

    const updated = body.session;
    set((state) => ({
      session:
        state.session?.id === updated.id
          ? { ...state.session, name: updated.name, updatedAt: updated.updatedAt }
          : state.session,
      sessions: upsertSummary(state.sessions, summaryFromSession(updated)),
    }));
    return { ok: true, data: updated };
  },

  async deleteSession(sessionId) {
    const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}`, {
      method: "DELETE",
    });
    const body = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      defaultSessionId?: string | null;
      error?: string;
    };
    if (!res.ok) {
      return { ok: false, error: body.error ?? "Failed to delete session." };
    }

    const wasActive = get().session?.id === sessionId;
    const remaining = get().sessions.filter((s) => s.id !== sessionId);
    set({ sessions: remaining });

    if (wasActive) {
      const nextId = body.defaultSessionId ?? remaining[0]?.id ?? null;
      if (nextId) {
        get().switchSession(nextId, { syncHistory: "replace" });
      } else {
        closeActiveEventSource();
        set({
          session: null,
          emptyServerState: true,
          draftReferences: [],
          pendingApprovals: [],
          highlightedBlockId: null,
          connectionStatus: "connected",
          connectionError: null,
        });
        syncSessionAndNodeToUrl(null, null, "replace");
      }
    }

    return { ok: true };
  },

  selectNode(nodeId, options) {
    const mode = options?.syncHistory ?? "push";
    let switched = false;
    set((state) => {
      if (!state.session?.nodes[nodeId]) return state;
      switched = true;
      return { activeNodeId: nodeId, mobilePane: "view" };
    });
    if (switched && mode !== "none") {
      syncNodeIdToUrl(nodeId, mode);
    }
  },

  addDraftReference(ref) {
    set((state) => {
      const exists = state.draftReferences.some((r) => r.blockId === ref.blockId);
      return {
        draftReferences: exists ? state.draftReferences : [...state.draftReferences, ref],
        chatFocusNonce: state.chatFocusNonce + 1,
        mobilePane: "chat",
      };
    });
  },

  removeDraftReference(blockId) {
    set((state) => ({
      draftReferences: state.draftReferences.filter((r) => r.blockId !== blockId),
    }));
  },

  clearDraftReferences() {
    set({ draftReferences: [] });
  },

  jumpToReference(ref) {
    if (highlightTimer) clearTimeout(highlightTimer);
    set({
      activeNodeId: ref.nodeId,
      highlightedBlockId: ref.blockId,
      mobilePane: "view",
    });
    syncNodeIdToUrl(ref.nodeId, "push");
    highlightTimer = setTimeout(() => {
      set((state) =>
        state.highlightedBlockId === ref.blockId ? { highlightedBlockId: null } : state,
      );
    }, 2400);
  },

  async addRoot(target, prompt) {
    const session = get().session;
    const trimmedTarget = target.trim();
    if (!session || !trimmedTarget) return;

    const res = await fetch(`/api/sessions/${encodeURIComponent(session.id)}/roots`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        target: trimmedTarget,
        prompt: prompt?.trim() || undefined,
      }),
    });

    if (!res.ok) return;
    const data = (await res.json()) as { node: ExplorationNode };
    if (data.node) {
      get().applyEvent({ type: "node.created", node: data.node });
      set({ activeNodeId: data.node.id, mobilePane: "view" });
      syncNodeIdToUrl(data.node.id, "push");
    }
  },

  async triggerDrilldown(req) {
    const state = get();
    const session = state.session;
    if (!session) return;

    const parentNodeId = req.parentNodeId ?? state.activeNodeId;
    const res = await fetch(`/api/sessions/${encodeURIComponent(session.id)}/drilldown`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        parentNodeId,
        triggerKey: req.triggerKey,
        title: req.title,
        focusHint: req.focusHint,
        filePaths: req.filePaths,
      }),
    });

    if (!res.ok) return;
    const data = (await res.json()) as { node: ExplorationNode; created: boolean };
    if (data.node) {
      get().applyEvent({ type: "node.created", node: data.node });
      set({ activeNodeId: data.node.id, mobilePane: "view" });
      syncNodeIdToUrl(data.node.id, "push");
    }
  },

  async sendChat(message) {
    const state = get();
    const session = state.session;
    const trimmed = message.trim();
    if (!session || !trimmed) return;

    const references = [...state.draftReferences];
    set({ draftReferences: [] });

    const res = await fetch(`/api/sessions/${encodeURIComponent(session.id)}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        activeNodeId: state.activeNodeId,
        message: trimmed,
        references,
      }),
    });

    if (!res.ok) return;
    const data = (await res.json()) as {
      userMessage?: ChatMessage;
      assistantMessage?: ChatMessage;
    };
    if (data.userMessage) {
      get().applyEvent({ type: "chat.created", message: data.userMessage });
    }
    if (data.assistantMessage) {
      get().applyEvent({ type: "chat.created", message: data.assistantMessage });
    }
  },

  async promoteChat(messageId) {
    const state = get();
    const session = state.session;
    if (!session) return;

    const res = await fetch(`/api/sessions/${encodeURIComponent(session.id)}/promote`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messageId }),
    });
    if (!res.ok) return;
    const data = (await res.json()) as { node: ExplorationNode };
    if (data.node) {
      get().applyEvent({ type: "node.created", node: data.node });
      get().applyEvent({ type: "chat.promoted", messageId, nodeId: data.node.id });
      set({ activeNodeId: data.node.id, mobilePane: "view" });
      syncNodeIdToUrl(data.node.id, "push");
    }
  },

  async retryNode(nodeId) {
    const session = get().session;
    if (!session) return;
    const target = session.nodes[nodeId];
    if (!target) return;

    const nextStatus = target.parentId === null ? "pending" : "streaming";
    get().applyEvent({
      type: "node.status",
      nodeId,
      status: nextStatus,
      openUiSource: "",
    });

    const res = await fetch(`/api/sessions/${encodeURIComponent(session.id)}/retry-node`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nodeId }),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      get().applyEvent({
        type: "node.status",
        nodeId,
        status: "error",
        error: body.error ?? "Retry failed.",
      });
    }
  },

  async retryChat(messageId) {
    const state = get();
    const session = state.session;
    if (!session) return;

    get().applyEvent({
      type: "chat.status",
      messageId,
      status: "streaming",
      content: "",
      openUiSource: "",
    });

    const res = await fetch(`/api/sessions/${encodeURIComponent(session.id)}/retry-chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messageId, activeNodeId: state.activeNodeId }),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      get().applyEvent({
        type: "chat.status",
        messageId,
        status: "error",
        error: body.error ?? "Retry failed.",
      });
    }
  },

  async restoreSnapshot(nodeId, snapshotId) {
    const session = get().session;
    if (!session) return;
    const target = session.nodes[nodeId];
    const snap = target?.snapshots?.find((s) => s.id === snapshotId);
    if (!target || !snap || target.status === "streaming") return;

    get().applyEvent({
      type: "node.status",
      nodeId,
      status: "ready",
      openUiSource: snap.openUiSource,
      snapshots: target.snapshots,
      activeSnapshotId: snap.id,
    });

    await fetch(`/api/sessions/${encodeURIComponent(session.id)}/restore-snapshot`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nodeId, snapshotId }),
    });
  },

  async resolveApproval(approvalId, decision) {
    const session = get().session;
    if (!session) return;

    set((state) => ({
      pendingApprovals: state.pendingApprovals.filter((a) => a.id !== approvalId),
    }));

    await fetch(
      `/api/sessions/${encodeURIComponent(session.id)}/approvals/${encodeURIComponent(approvalId)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      },
    );
  },

  async cancelRequest(requestId) {
    const session = get().session;
    if (!session) return;
    await fetch(`/api/sessions/${encodeURIComponent(session.id)}/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requestId }),
    });
  },

  reset() {
    if (highlightTimer) clearTimeout(highlightTimer);
    closeActiveEventSource();
    set({ ...INITIAL_STATE });
  },
}));

export function getBlockCommentCounts(messages: ChatMessage[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const msg of messages) {
    for (const ref of msg.references) {
      counts.set(ref.blockId, (counts.get(ref.blockId) ?? 0) + 1);
    }
  }
  return counts;
}

export function getRootNodeIds(session: SessionState): string[] {
  if (session.rootNodeIds && session.rootNodeIds.length > 0) {
    return session.rootNodeIds;
  }
  return [session.rootNodeId];
}

export function getActiveRootNode(
  session: SessionState | null,
  activeNodeId: string,
): ExplorationNode | null {
  if (!session) return null;
  const trail = getBreadcrumbTrail(session.nodes, activeNodeId);
  return trail[0] ?? session.nodes[session.rootNodeId] ?? null;
}

export function getBreadcrumbTrail(
  nodes: Record<string, ExplorationNode>,
  activeNodeId: string,
): ExplorationNode[] {
  const trail: ExplorationNode[] = [];
  const visited = new Set<string>();
  let curr = nodes[activeNodeId];
  while (curr && !visited.has(curr.id)) {
    visited.add(curr.id);
    trail.unshift(curr);
    curr = curr.parentId ? nodes[curr.parentId] : undefined;
  }
  return trail;
}
