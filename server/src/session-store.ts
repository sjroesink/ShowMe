import crypto from "node:crypto";
import type {
  AddRootRequest,
  AgentDriverId,
  ApprovalDecision,
  ApprovalRequest,
  ChatMessage,
  ChatRequest,
  CreateSessionRequest,
  DrilldownRequest,
  ExplorationNode,
  NodeSnapshot,
  PromoteChatRequest,
  ServerEvent,
  SessionState,
  SessionSummary,
  SourceMetadata,
  Stage2Status,
} from "@showme/shared";
import { ChatStreamRouter, type AgentDriver, type ToolApprovalPrompt } from "./agents/index.js";
import {
  LocalPathsDisabledError,
  isLocalPathTarget,
  parseGitHubPrUrl,
  parsePublicWebUrl,
  resolveAndLoadSource,
  type LoadedSourceContext,
} from "./sources/index.js";
import {
  SessionRepository,
  toSessionSummary,
} from "./storage/index.js";

type Subscriber = (event: ServerEvent) => void;

const MAX_NODE_SNAPSHOTS = 25;

function summarizeSnapshotLabel(prefix: string, rawText?: string): string {
  const cleaned = (rawText ?? "").replace(/\s+/g, " ").trim();
  if (!cleaned) return prefix;
  const max = 48;
  const truncated = cleaned.length > max ? `${cleaned.slice(0, max - 1)}…` : cleaned;
  return `${prefix}: ${truncated}`;
}

export function nextSessionId(prefix = "sess"): string {
  return `${prefix}_${crypto.randomBytes(6).toString("hex")}`;
}

export function buildSourcePlaceholder(
  target: string,
  prompt: string | undefined,
  cwd: string,
): { title: string; source: SourceMetadata; stage2Status: Stage2Status } {
  const pr = parseGitHubPrUrl(target);
  if (pr) {
    return {
      title: `Loading PR #${pr.number} (${pr.owner}/${pr.repo})...`,
      source: {
        kind: "github-pr",
        url: pr.url,
        owner: pr.owner,
        repo: pr.repo,
        number: pr.number,
      },
      stage2Status: "loading",
    };
  }
  const webUrl = parsePublicWebUrl(target);
  if (webUrl) {
    return {
      title: `Loading ${webUrl.hostname}...`,
      source: {
        kind: "web-url",
        url: webUrl.url,
        hostname: webUrl.hostname,
        ...(prompt?.trim() ? { prompt: prompt.trim() } : {}),
      },
      stage2Status: "ready",
    };
  }
  const label = prompt ? `${target} — ${prompt}` : target;
  return {
    title: label.length > 72 ? `${label.slice(0, 69)}...` : label,
    source: {
      kind: "prompt",
      prompt: label,
      workingDirectory: cwd,
    },
    stage2Status: "ready",
  };
}

export type RootSourceResolver = (
  req: AddRootRequest,
  onStage2Change: (status: Stage2Status, error?: string) => void,
) => Promise<LoadedSourceContext>;

export type LazyDriverFactory = (preferred?: AgentDriverId) => Promise<AgentDriver>;

export interface SessionInitOptions {
  id?: string;
  name?: string;
  driver?: AgentDriver;
  driverId?: AgentDriverId;
  driverFactory?: LazyDriverFactory;
  initialTitle: string;
  initialSource: SourceMetadata;
  sourceLoader: () => Promise<LoadedSourceContext>;
  cwd?: string;
  allowLocalPaths?: boolean;
  rootSourceResolver?: RootSourceResolver;
  onPersist?: (state: SessionState) => Promise<void> | void;
}

export interface PersistedSessionHydrateOptions {
  driver?: AgentDriver;
  driverFactory?: LazyDriverFactory;
  cwd?: string;
  allowLocalPaths?: boolean;
  rootSourceResolver?: RootSourceResolver;
  onPersist?: (state: SessionState) => Promise<void> | void;
}

export class ShowMeSession {
  readonly id: string;
  private driver: AgentDriver | null;
  private readonly driverFactory?: LazyDriverFactory;
  private readonly sourceLoader?: () => Promise<LoadedSourceContext>;
  private readonly cwd: string;
  private readonly allowLocalPaths: boolean;
  private readonly rootSourceResolver: RootSourceResolver;
  private readonly onPersist?: (state: SessionState) => Promise<void> | void;
  private readonly subscribers = new Set<Subscriber>();

  private state: SessionState;
  private readonly sourcesByRootId = new Map<string, LoadedSourceContext>();
  private readonly rootSourceInFlight = new Map<string, Promise<LoadedSourceContext | null>>();
  private readonly pendingApprovals = new Map<
    string,
    {
      request: ApprovalRequest;
      scopeKey?: string;
      resolve: (decision: ApprovalDecision) => void;
    }
  >();
  private readonly sessionApprovedKeys = new Set<string>();
  private driverInitPromise: Promise<AgentDriver> | null = null;
  private driverStarted = false;
  private started = false;
  private hydratedFromDisk = false;
  private disposed = false;

  constructor(options: SessionInitOptions) {
    this.id = options.id ?? nextSessionId("sess");
    this.driver = options.driver ?? null;
    this.driverFactory = options.driverFactory;
    this.sourceLoader = options.sourceLoader;
    this.cwd = options.cwd ?? process.cwd();
    this.allowLocalPaths = options.allowLocalPaths ?? true;
    this.onPersist = options.onPersist;
    this.rootSourceResolver =
      options.rootSourceResolver ??
      ((req, onStage2Change) =>
        resolveAndLoadSource({
          target: req.target,
          prompt: req.prompt,
          cwd: this.cwd,
          allowLocalPaths: this.allowLocalPaths,
          onStage2Change,
        }));

    const resolvedDriverId = options.driver?.id ?? options.driverId ?? "claude";
    const now = new Date().toISOString();
    const initialStage2: Stage2Status =
      options.initialSource.kind === "github-pr" ? "loading" : "ready";
    const rootNode: ExplorationNode = {
      id: "root",
      parentId: null,
      childIds: [],
      title: options.initialTitle || "Overview",
      prompt: "",
      openUiSource: "",
      status: "pending",
      source: options.initialSource,
      stage2Status: initialStage2,
      createdAt: now,
      updatedAt: now,
      layout: { x: 0, y: 0 },
    };

    this.state = {
      id: this.id,
      ...(options.name?.trim() ? { name: options.name.trim() } : {}),
      driver: resolvedDriverId,
      title: options.initialTitle,
      source: options.initialSource,
      stage2Status: initialStage2,
      rootNodeId: "root",
      rootNodeIds: ["root"],
      nodes: { root: rootNode },
      messages: [],
      createdAt: now,
      updatedAt: now,
    };
  }

  static fromPersisted(
    persisted: SessionState,
    options: PersistedSessionHydrateOptions = {},
  ): ShowMeSession {
    const clone = structuredClone(persisted);
    const dummyLoader = async (): Promise<LoadedSourceContext> => {
      throw new Error("Persisted session does not run initial sourceLoader.");
    };
    const instance = new ShowMeSession({
      id: clone.id,
      name: clone.name,
      driver: options.driver,
      driverId: clone.driver,
      driverFactory: options.driverFactory,
      initialTitle: clone.title,
      initialSource: clone.source,
      sourceLoader: dummyLoader,
      cwd: options.cwd,
      allowLocalPaths: options.allowLocalPaths,
      rootSourceResolver: options.rootSourceResolver,
      onPersist: options.onPersist,
    });
    instance.state = {
      ...clone,
      rootNodeIds:
        clone.rootNodeIds && clone.rootNodeIds.length > 0
          ? clone.rootNodeIds
          : [clone.rootNodeId],
      updatedAt: clone.updatedAt ?? clone.createdAt,
    };
    instance.started = true;
    instance.hydratedFromDisk = true;
    return instance;
  }

  getState(): SessionState {
    const snapshot = structuredClone(this.state);
    if (this.pendingApprovals.size > 0) {
      snapshot.pendingApprovals = Array.from(this.pendingApprovals.values()).map((entry) =>
        structuredClone(entry.request),
      );
    }
    return snapshot;
  }

  subscribe(listener: Subscriber): () => void {
    this.subscribers.add(listener);
    return () => {
      this.subscribers.delete(listener);
    };
  }

  setStage2Status(status: Stage2Status, error?: string, nodeId?: string): void {
    const targetRootId = nodeId ?? this.state.rootNodeId;
    const targetNode = this.state.nodes[targetRootId];
    if (targetNode) {
      targetNode.stage2Status = status;
    }
    if (targetRootId === this.state.rootNodeId) {
      this.state.stage2Status = status;
    }
    this.emit({ type: "source.stage2", nodeId: targetRootId, status, error });
  }

  async rename(rawName: string | null): Promise<SessionState> {
    const cleaned = rawName?.trim() || null;
    if (cleaned) {
      this.state.name = cleaned;
    } else {
      delete this.state.name;
    }
    const updatedAt = new Date().toISOString();
    this.state.updatedAt = updatedAt;
    this.emit({
      type: "session.updated",
      sessionId: this.id,
      name: cleaned,
      updatedAt,
    });
    await this.persist();
    return this.getState();
  }

  start(): Promise<void> {
    if (this.started) return Promise.resolve();
    this.started = true;
    void this.persist();
    const rootNode = this.state.nodes[this.state.rootNodeId]!;
    return this.loadAndStreamRootNode(rootNode, this.sourceLoader!);
  }

  async addRoot(req: AddRootRequest): Promise<{ node: ExplorationNode }> {
    if (!this.allowLocalPaths && (await isLocalPathTarget(req.target, this.cwd))) {
      throw new LocalPathsDisabledError();
    }
    const now = new Date().toISOString();
    const placeholder = buildSourcePlaceholder(req.target, req.prompt, this.cwd);
    const rootIds = this.state.rootNodeIds ?? [this.state.rootNodeId];
    const rootIndex = rootIds.length;

    const node: ExplorationNode = {
      id: nextSessionId("root"),
      parentId: null,
      childIds: [],
      title: placeholder.title,
      prompt: req.prompt ?? "",
      openUiSource: "",
      status: "pending",
      source: placeholder.source,
      stage2Status: placeholder.stage2Status,
      createdAt: now,
      updatedAt: now,
      layout: { x: 0, y: rootIndex * 520 },
    };

    this.state.nodes[node.id] = node;
    this.state.rootNodeIds = [...rootIds, node.id];
    this.emit({ type: "node.created", node: structuredClone(node) });
    void this.persist();

    void this.loadAndStreamRootNode(node, () =>
      this.rootSourceResolver(req, (status, err) => {
        this.setStage2Status(status, err, node.id);
      }),
    );

    return { node: structuredClone(node) };
  }

  async drilldown(
    req: DrilldownRequest,
  ): Promise<{ node: ExplorationNode; created: boolean }> {
    const parent = this.state.nodes[req.parentNodeId];
    if (!parent) {
      throw new Error(`Parent node '${req.parentNodeId}' not found.`);
    }

    for (const childId of parent.childIds) {
      const existing = this.state.nodes[childId];
      if (existing && existing.triggerKey === req.triggerKey) {
        return { node: structuredClone(existing), created: false };
      }
    }

    const now = new Date().toISOString();
    const childIndex = parent.childIds.length;
    const node: ExplorationNode = {
      id: nextSessionId("node"),
      parentId: parent.id,
      childIds: [],
      triggerKey: req.triggerKey,
      title: req.title,
      prompt: req.focusHint ?? `Explain ${req.title} in detail.`,
      openUiSource: "",
      status: "streaming",
      createdAt: now,
      updatedAt: now,
      layout: {
        x: (parent.layout?.x ?? 0) + 460,
        y: (parent.layout?.y ?? 0) + childIndex * 340,
      },
    };

    this.state.nodes[node.id] = node;
    parent.childIds.push(node.id);
    this.emit({ type: "node.created", node: structuredClone(node) });
    void this.persist();

    void this.streamChildNode(node, parent, req.filePaths);
    return { node: structuredClone(node), created: true };
  }

  async sendChat(
    req: ChatRequest,
  ): Promise<{ userMessage: ChatMessage; assistantMessage: ChatMessage }> {
    const activeNode =
      this.state.nodes[req.activeNodeId] ?? this.state.nodes[this.state.rootNodeId];
    const now = new Date().toISOString();

    const userMessage: ChatMessage = {
      id: nextSessionId("msg"),
      role: "user",
      content: req.message,
      references: req.references,
      status: "ready",
      createdAt: now,
    };
    this.state.messages.push(userMessage);
    this.emit({ type: "chat.created", message: structuredClone(userMessage) });

    const assistantMessage: ChatMessage = {
      id: nextSessionId("msg"),
      role: "assistant",
      content: "",
      references: [],
      status: "streaming",
      createdAt: new Date().toISOString(),
    };
    this.state.messages.push(assistantMessage);
    this.emit({ type: "chat.created", message: structuredClone(assistantMessage) });
    void this.persist();

    void this.streamChatReply(assistantMessage, req, activeNode);

    return {
      userMessage: structuredClone(userMessage),
      assistantMessage: structuredClone(assistantMessage),
    };
  }

  async promoteChat(
    req: PromoteChatRequest,
  ): Promise<{ node: ExplorationNode; created: boolean }> {
    const msgIdx = this.state.messages.findIndex((m) => m.id === req.messageId);
    if (msgIdx === -1) {
      throw new Error(`Chat message '${req.messageId}' not found.`);
    }
    const targetMsg = this.state.messages[msgIdx]!;

    if (targetMsg.promotedNodeId && this.state.nodes[targetMsg.promotedNodeId]) {
      return {
        node: structuredClone(this.state.nodes[targetMsg.promotedNodeId]!),
        created: false,
      };
    }

    const prevUserMsg =
      targetMsg.role === "assistant" && msgIdx > 0 ? this.state.messages[msgIdx - 1] : targetMsg;
    const refs =
      targetMsg.references.length > 0
        ? targetMsg.references
        : prevUserMsg?.references ?? [];

    const parentNodeId =
      req.parentNodeId ?? refs[0]?.nodeId ?? this.state.rootNodeId;
    const derivedTitle =
      req.title?.trim() ||
      targetMsg.suggestedBranch?.title ||
      (prevUserMsg?.content
        ? prevUserMsg.content.trim().slice(0, 56)
        : "Deep Dive from Chat");

    const focusHint = [
      prevUserMsg && prevUserMsg !== targetMsg
        ? `User question: ${prevUserMsg.content}`
        : "",
      targetMsg.content.trim() ? `Chat context:\n${targetMsg.content}` : "",
      targetMsg.openUiSource?.trim()
        ? `Inline chat OpenUI context:\n${targetMsg.openUiSource}`
        : "",
      refs.length > 0
        ? `Referenced blocks: ${refs.map((r) => `${r.nodeTitle} > ${r.label}`).join(", ")}`
        : "",
    ]
      .filter(Boolean)
      .join("\n\n");

    const result = await this.drilldown({
      parentNodeId,
      triggerKey: `chat-promote-${targetMsg.id}`,
      title: derivedTitle,
      focusHint,
    });

    targetMsg.promotedNodeId = result.node.id;
    this.emit({
      type: "chat.promoted",
      messageId: targetMsg.id,
      nodeId: result.node.id,
    });
    void this.persist();

    return result;
  }

  async cancel(requestId: string): Promise<void> {
    if (this.driver) {
      await this.driver.cancel(requestId);
    }
  }

  async retryNode(nodeId: string): Promise<{ node: ExplorationNode }> {
    const node = this.state.nodes[nodeId];
    if (!node) {
      throw new Error(`Node '${nodeId}' not found.`);
    }
    if (node.status === "streaming") {
      return { node: structuredClone(node) };
    }

    if (node.openUiSource.trim()) {
      this.recordNodeSnapshot(node, node.openUiSource, "Previous view");
    }

    const now = new Date().toISOString();
    node.openUiSource = "";
    node.error = undefined;
    node.sourceError = undefined;
    node.updatedAt = now;

    if (node.id === this.state.rootNodeId) {
      this.state.sourceError = undefined;
    }

    if (node.parentId === null) {
      node.status = "pending";
      this.emit({
        type: "node.status",
        nodeId: node.id,
        status: "pending",
        openUiSource: "",
      });
      void this.persist();

      const cached = this.sourcesByRootId.get(node.id);
      const loader: () => Promise<LoadedSourceContext> = cached
        ? async () => cached
        : node.id === this.state.rootNodeId && this.sourceLoader && !this.isHydratedOnlyLoader()
          ? this.sourceLoader
          : () => {
              const sourceMeta =
                node.source ??
                (node.id === this.state.rootNodeId ? this.state.source : undefined);
              if (!sourceMeta) {
                throw new Error("No source metadata available to reload this root node.");
              }
              const req: AddRootRequest =
                sourceMeta.kind === "github-pr"
                  ? { target: sourceMeta.url }
                  : sourceMeta.kind === "web-url"
                    ? { target: sourceMeta.url, prompt: sourceMeta.prompt }
                    : sourceMeta.kind === "local-path"
                      ? { target: sourceMeta.resolvedPath, prompt: sourceMeta.prompt }
                      : { target: sourceMeta.prompt };
              return this.rootSourceResolver(req, (status, err) => {
                this.setStage2Status(status, err, node.id);
              });
            };

      void this.loadAndStreamRootNode(node, loader);
      return { node: structuredClone(node) };
    }

    const parent = this.state.nodes[node.parentId];
    if (!parent) {
      throw new Error(`Parent node '${node.parentId}' not found.`);
    }

    node.status = "streaming";
    this.emit({
      type: "node.status",
      nodeId: node.id,
      status: "streaming",
      openUiSource: "",
    });
    void this.persist();

    void this.streamChildNode(node, parent);
    return { node: structuredClone(node) };
  }

  async retryChat(
    messageId: string,
    activeNodeId?: string,
  ): Promise<{ assistantMessage: ChatMessage }> {
    const idx = this.state.messages.findIndex((m) => m.id === messageId);
    if (idx === -1) {
      throw new Error(`Chat message '${messageId}' not found.`);
    }
    const targetMsg = this.state.messages[idx]!;
    if (targetMsg.role !== "assistant") {
      throw new Error(`Chat message '${messageId}' is not an assistant message.`);
    }
    if (targetMsg.status === "streaming") {
      return { assistantMessage: structuredClone(targetMsg) };
    }

    let prevUser: ChatMessage | undefined;
    for (let i = idx - 1; i >= 0; i--) {
      if (this.state.messages[i]?.role === "user") {
        prevUser = this.state.messages[i];
        break;
      }
    }
    if (!prevUser) {
      throw new Error(`No user prompt found preceding assistant message '${messageId}'.`);
    }

    targetMsg.content = "";
    targetMsg.openUiSource = undefined;
    targetMsg.error = undefined;
    targetMsg.status = "streaming";
    this.emit({
      type: "chat.status",
      messageId: targetMsg.id,
      status: "streaming",
      content: "",
      openUiSource: "",
    });
    void this.persist();

    const resolvedNodeId = activeNodeId ?? this.state.rootNodeId;
    const activeNode =
      this.state.nodes[resolvedNodeId] ?? this.state.nodes[this.state.rootNodeId];

    void this.streamChatReply(
      targetMsg,
      {
        activeNodeId: activeNode?.id ?? this.state.rootNodeId,
        message: prevUser.content,
        references: prevUser.references,
      },
      activeNode,
    );

    return { assistantMessage: structuredClone(targetMsg) };
  }

  restoreSnapshot(nodeId: string, snapshotId: string): { node: ExplorationNode } {
    const node = this.state.nodes[nodeId];
    if (!node) {
      throw new Error(`Node '${nodeId}' not found.`);
    }
    if (node.status === "streaming") {
      throw new Error("Cannot restore a snapshot while the view is streaming.");
    }
    const snap = (node.snapshots ?? []).find((s) => s.id === snapshotId);
    if (!snap) {
      throw new Error(`Snapshot '${snapshotId}' not found on node '${nodeId}'.`);
    }

    node.openUiSource = snap.openUiSource;
    node.activeSnapshotId = snap.id;
    node.status = "ready";
    node.error = undefined;
    node.updatedAt = new Date().toISOString();

    this.emit({
      type: "node.status",
      nodeId: node.id,
      status: "ready",
      openUiSource: node.openUiSource,
      snapshots: structuredClone(node.snapshots),
      activeSnapshotId: node.activeSnapshotId,
    });
    void this.persist();
    return { node: structuredClone(node) };
  }

  private recordNodeSnapshot(
    node: ExplorationNode,
    openUiSource: string,
    label: string,
  ): NodeSnapshot | undefined {
    const trimmed = openUiSource.trim();
    if (!trimmed) return undefined;

    const existing = node.snapshots ?? [];
    const active = node.activeSnapshotId
      ? existing.find((s) => s.id === node.activeSnapshotId)
      : undefined;
    if (active && active.openUiSource.trim() === trimmed) {
      return active;
    }
    const last = existing[existing.length - 1];
    if (last && last.openUiSource.trim() === trimmed) {
      node.activeSnapshotId = last.id;
      return last;
    }

    const snap: NodeSnapshot = {
      id: nextSessionId("snap"),
      openUiSource,
      label,
      createdAt: new Date().toISOString(),
    };
    const next = [...existing, snap];
    node.snapshots = next.length > MAX_NODE_SNAPSHOTS ? next.slice(-MAX_NODE_SNAPSHOTS) : next;
    node.activeSnapshotId = snap.id;
    return snap;
  }

  private isHydratedOnlyLoader(): boolean {
    return this.hydratedFromDisk;
  }

  resolveApproval(approvalId: string, decision: ApprovalDecision): ApprovalRequest {
    const entry = this.pendingApprovals.get(approvalId);
    if (!entry) {
      throw new Error(`Approval request '${approvalId}' not found or already resolved.`);
    }
    this.pendingApprovals.delete(approvalId);

    if (decision === "allow_session" && entry.scopeKey) {
      this.sessionApprovedKeys.add(entry.scopeKey);
    }

    const status = decision === "deny" ? "denied" : "allowed";
    const resolved: ApprovalRequest = {
      ...entry.request,
      status,
      decision,
    };

    this.emit({
      type: "approval.resolved",
      approvalId: resolved.id,
      status,
      decision,
    });
    entry.resolve(decision);
    return resolved;
  }

  private requestApproval(prompt: ToolApprovalPrompt): Promise<ApprovalDecision> {
    if (!this.allowLocalPaths || this.disposed) {
      return Promise.resolve("deny");
    }

    if (prompt.sessionScopeKey && this.sessionApprovedKeys.has(prompt.sessionScopeKey)) {
      return Promise.resolve("allow_session");
    }

    const request: ApprovalRequest = {
      id: nextSessionId("appr"),
      toolName: prompt.toolName,
      kind: prompt.kind,
      title: prompt.title,
      detail: prompt.detail,
      isMutation: prompt.isMutation,
      status: "pending",
      createdAt: new Date().toISOString(),
    };

    return new Promise<ApprovalDecision>((resolve) => {
      this.pendingApprovals.set(request.id, {
        request,
        scopeKey: prompt.sessionScopeKey,
        resolve,
      });
      this.emit({
        type: "approval.requested",
        approval: structuredClone(request),
      });
    });
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    for (const [id, entry] of this.pendingApprovals.entries()) {
      this.pendingApprovals.delete(id);
      entry.resolve("deny");
    }
    await this.persist();
    this.subscribers.clear();
    if (this.driver) {
      await this.driver.dispose();
    }
  }

  private async persist(): Promise<void> {
    if (!this.onPersist) return;
    this.state.updatedAt = new Date().toISOString();
    try {
      const toSave = structuredClone(this.state);
      delete toSave.pendingApprovals;
      await this.onPersist(toSave);
    } catch {
      // Never crash active streaming on transient disk errors
    }
  }

  private emit(event: ServerEvent): void {
    for (const listener of this.subscribers) {
      try {
        listener(event);
      } catch {
        // Isolate subscriber errors
      }
    }
  }

  private findRootId(nodeId: string): string {
    const visited = new Set<string>();
    let curr = this.state.nodes[nodeId];
    while (curr?.parentId && !visited.has(curr.id)) {
      visited.add(curr.id);
      curr = this.state.nodes[curr.parentId];
    }
    return curr?.id ?? this.state.rootNodeId;
  }

  private async ensureDriver(contextSeed?: {
    title: string;
    sourceContext: string;
    workingDirectory?: string;
  }): Promise<AgentDriver> {
    if (this.driver && this.driverStarted) {
      return this.driver;
    }

    if (!this.driverInitPromise) {
      this.driverInitPromise = (async () => {
        if (!this.driver) {
          if (!this.driverFactory) {
            throw new Error("No agent driver is configured for this session.");
          }
          this.driver = await this.driverFactory(this.state.driver);
          this.state.driver = this.driver.id;
        }
        if (!this.driverStarted) {
          const rootNode = this.state.nodes[this.state.rootNodeId];
          await this.driver.startSession({
            sessionId: this.id,
            title: contextSeed?.title ?? this.state.title,
            sourceContext:
              contextSeed?.sourceContext ??
              rootNode?.openUiSource?.slice(0, 8000) ??
              this.state.title,
            workingDirectory: contextSeed?.workingDirectory ?? this.cwd,
            allowApprovals: this.allowLocalPaths,
            onApprovalRequest: this.allowLocalPaths
              ? (prompt) => this.requestApproval(prompt)
              : undefined,
          });
          this.driverStarted = true;
        }
        return this.driver;
      })().catch((err) => {
        this.driverInitPromise = null;
        throw err;
      });
    }

    return this.driverInitPromise;
  }

  private async ensureRootSourceLoaded(rootId: string): Promise<LoadedSourceContext | null> {
    const cached = this.sourcesByRootId.get(rootId);
    if (cached) return cached;

    const existingPromise = this.rootSourceInFlight.get(rootId);
    if (existingPromise) return existingPromise;

    const rootNode = this.state.nodes[rootId];
    const sourceMeta = rootNode?.source ?? (rootId === this.state.rootNodeId ? this.state.source : undefined);
    if (!sourceMeta) return null;

    const req: AddRootRequest =
      sourceMeta.kind === "github-pr"
        ? { target: sourceMeta.url }
        : sourceMeta.kind === "web-url"
          ? { target: sourceMeta.url, prompt: sourceMeta.prompt }
          : sourceMeta.kind === "local-path"
            ? { target: sourceMeta.resolvedPath, prompt: sourceMeta.prompt }
            : { target: sourceMeta.prompt };

    const promise = this.rootSourceResolver(req, (status, err) => {
      this.setStage2Status(status, err, rootId);
    })
      .then((loaded) => {
        this.sourcesByRootId.set(rootId, loaded);
        return loaded;
      })
      .finally(() => {
        this.rootSourceInFlight.delete(rootId);
      });

    this.rootSourceInFlight.set(rootId, promise);
    return promise;
  }

  private async loadAndStreamRootNode(
    rootNode: ExplorationNode,
    loader: () => Promise<LoadedSourceContext>,
  ): Promise<void> {
    const isPrimary = rootNode.id === this.state.rootNodeId;
    try {
      const loaded = await loader();
      if (this.disposed) return;

      this.sourcesByRootId.set(rootNode.id, loaded);
      rootNode.title = loaded.title;
      rootNode.source = loaded.metadata;
      rootNode.sourceError = undefined;
      rootNode.status = "streaming";
      rootNode.updatedAt = new Date().toISOString();

      if (isPrimary) {
        this.state.title = loaded.title;
        this.state.source = loaded.metadata;
        this.state.sourceError = undefined;
      }

      this.emit({
        type: "source.ready",
        nodeId: rootNode.id,
        title: loaded.title,
        source: structuredClone(loaded.metadata),
      });
      this.emit({
        type: "node.status",
        nodeId: rootNode.id,
        status: "streaming",
      });
      void this.persist();

      const driver = await this.ensureDriver({
        title: loaded.title,
        sourceContext: loaded.stage1PromptContext,
        workingDirectory: loaded.workingDirectory,
      });

      const res = await driver.streamNode(
        {
          requestId: rootNode.id,
          nodeId: rootNode.id,
          isRoot: true,
          title: loaded.title,
          prompt: rootNode.prompt,
          context: loaded.stage1PromptContext,
        },
        (delta) => {
          rootNode.openUiSource += delta;
          rootNode.updatedAt = new Date().toISOString();
          this.emit({ type: "node.delta", nodeId: rootNode.id, delta });
        },
      );

      rootNode.openUiSource = res.openUiSource;
      rootNode.status = "ready";
      rootNode.updatedAt = new Date().toISOString();
      this.recordNodeSnapshot(
        rootNode,
        rootNode.openUiSource,
        (rootNode.snapshots?.length ?? 0) === 0 ? "Initial view" : "Regenerated view",
      );
      this.emit({
        type: "node.status",
        nodeId: rootNode.id,
        status: "ready",
        openUiSource: rootNode.openUiSource,
        snapshots: structuredClone(rootNode.snapshots),
        activeSnapshotId: rootNode.activeSnapshotId,
      });
      await this.persist();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!this.sourcesByRootId.has(rootNode.id)) {
        rootNode.sourceError = message;
        if (isPrimary) {
          this.state.sourceError = message;
        }
        this.emit({ type: "source.error", nodeId: rootNode.id, error: message });
      }
      rootNode.status = "error";
      rootNode.error = message;
      rootNode.updatedAt = new Date().toISOString();
      this.emit({
        type: "node.status",
        nodeId: rootNode.id,
        status: "error",
        error: message,
      });
      await this.persist();
    }
  }

  private async streamChildNode(
    node: ExplorationNode,
    parent: ExplorationNode,
    filePaths?: string[],
  ): Promise<void> {
    try {
      const rootId = this.findRootId(parent.id);
      const sourceCtx = await this.ensureRootSourceLoaded(rootId);
      const drilldownContext = sourceCtx
        ? await sourceCtx.getDrilldownContext({
            title: node.title,
            focusHint: node.prompt,
            filePaths,
          })
        : node.prompt;

      const driver = await this.ensureDriver(
        sourceCtx
          ? {
              title: sourceCtx.title,
              sourceContext: sourceCtx.stage1PromptContext,
              workingDirectory: sourceCtx.workingDirectory,
            }
          : undefined,
      );

      const res = await driver.streamNode(
        {
          requestId: node.id,
          nodeId: node.id,
          isRoot: false,
          title: node.title,
          prompt: node.prompt,
          context: drilldownContext,
          parentSummary: `${parent.title}\n${parent.openUiSource.slice(0, 2000)}`,
        },
        (delta) => {
          node.openUiSource += delta;
          node.updatedAt = new Date().toISOString();
          this.emit({ type: "node.delta", nodeId: node.id, delta });
        },
      );

      node.openUiSource = res.openUiSource;
      node.status = "ready";
      node.updatedAt = new Date().toISOString();
      this.recordNodeSnapshot(
        node,
        node.openUiSource,
        (node.snapshots?.length ?? 0) === 0 ? "Initial view" : "Regenerated view",
      );
      this.emit({
        type: "node.status",
        nodeId: node.id,
        status: "ready",
        openUiSource: node.openUiSource,
        snapshots: structuredClone(node.snapshots),
        activeSnapshotId: node.activeSnapshotId,
      });
      await this.persist();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      node.status = "error";
      node.error = message;
      node.updatedAt = new Date().toISOString();
      this.emit({
        type: "node.status",
        nodeId: node.id,
        status: "error",
        error: message,
      });
      await this.persist();
    }
  }

  private async streamChatReply(
    assistantMessage: ChatMessage,
    req: ChatRequest,
    activeNode: ExplorationNode | undefined,
  ): Promise<void> {
    const previousNodeSource = activeNode?.openUiSource ?? "";
    let updatingActiveNode = false;

    const router = new ChatStreamRouter({
      onChatDelta: (delta) => {
        assistantMessage.content += delta;
        this.emit({
          type: "chat.delta",
          messageId: assistantMessage.id,
          delta,
        });
      },
      onChatOpenUiStart: () => {
        assistantMessage.openUiSource = assistantMessage.openUiSource ?? "";
      },
      onChatOpenUiDelta: (delta) => {
        assistantMessage.openUiSource = (assistantMessage.openUiSource ?? "") + delta;
        this.emit({
          type: "chat.openui.delta",
          messageId: assistantMessage.id,
          delta,
        });
      },
      onOpenUiStart: () => {
        if (!activeNode) return;
        updatingActiveNode = true;
        if (previousNodeSource.trim() && (activeNode.snapshots?.length ?? 0) === 0) {
          this.recordNodeSnapshot(activeNode, previousNodeSource, "Initial view");
        }
        activeNode.openUiSource = "";
        activeNode.status = "streaming";
        activeNode.error = undefined;
        activeNode.updatedAt = new Date().toISOString();
        this.emit({
          type: "node.status",
          nodeId: activeNode.id,
          status: "streaming",
          openUiSource: "",
          snapshots: structuredClone(activeNode.snapshots),
          activeSnapshotId: activeNode.activeSnapshotId,
        });
      },
      onOpenUiDelta: (delta) => {
        if (!activeNode) return;
        activeNode.openUiSource += delta;
        activeNode.updatedAt = new Date().toISOString();
        this.emit({
          type: "node.delta",
          nodeId: activeNode.id,
          delta,
        });
      },
    });

    try {
      const driver = await this.ensureDriver();
      const history = this.state.messages
        .filter((m) => m.id !== assistantMessage.id && m.status === "ready")
        .slice(-8)
        .map((m) => ({
          role: m.role,
          content:
            m.content.trim() ||
            (m.openUiSource ? `[Rendered inline chat UI]\n${m.openUiSource.slice(0, 600)}` : ""),
        }));

      const res = await driver.streamChat(
        {
          requestId: assistantMessage.id,
          messageId: assistantMessage.id,
          activeNodeTitle: activeNode?.title ?? this.state.title,
          activeNodeSource: previousNodeSource,
          userMessage: req.message,
          references: req.references,
          history,
        },
        (delta) => router.push(delta),
      );

      if (
        !router.getChatText() &&
        !router.didUpdateOpenUi() &&
        !router.didRenderChatOpenUi() &&
        res.content
      ) {
        router.push(res.content);
      }
      router.flush();

      if (updatingActiveNode && activeNode) {
        const nextSource = router.getOpenUiText().trim() || previousNodeSource;
        activeNode.openUiSource = nextSource;
        activeNode.status = "ready";
        activeNode.updatedAt = new Date().toISOString();
        if (nextSource.trim() && nextSource !== previousNodeSource) {
          this.recordNodeSnapshot(
            activeNode,
            nextSource,
            summarizeSnapshotLabel("Chat edit", req.message),
          );
        }
        this.emit({
          type: "node.status",
          nodeId: activeNode.id,
          status: "ready",
          openUiSource: activeNode.openUiSource,
          snapshots: structuredClone(activeNode.snapshots),
          activeSnapshotId: activeNode.activeSnapshotId,
        });
      }

      if (router.didRenderChatOpenUi()) {
        const cleanedUi = router.getChatOpenUiText().trim();
        assistantMessage.openUiSource = cleanedUi || undefined;
      }

      if (router.didUpdateOpenUi() && !assistantMessage.content.trim()) {
        const fallbackNote = "Updated the active view.";
        assistantMessage.content = fallbackNote;
        this.emit({
          type: "chat.delta",
          messageId: assistantMessage.id,
          delta: fallbackNote,
        });
      }

      assistantMessage.status = "ready";
      this.emit({
        type: "chat.status",
        messageId: assistantMessage.id,
        status: "ready",
        openUiSource: assistantMessage.openUiSource,
      });
      await this.persist();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (updatingActiveNode && activeNode) {
        activeNode.openUiSource = previousNodeSource;
        activeNode.status = "ready";
        activeNode.updatedAt = new Date().toISOString();
        this.emit({
          type: "node.status",
          nodeId: activeNode.id,
          status: "ready",
          openUiSource: previousNodeSource,
        });
      }
      assistantMessage.status = "error";
      assistantMessage.error = message;
      this.emit({
        type: "chat.status",
        messageId: assistantMessage.id,
        status: "error",
        error: message,
      });
      await this.persist();
    }
  }
}

export interface SessionManagerOptions {
  repository?: SessionRepository;
  driverFactory?: LazyDriverFactory;
  cwd?: string;
  allowLocalPaths?: boolean;
  rootSourceResolver?: RootSourceResolver;
}

export class SessionManager {
  private readonly sessions = new Map<string, ShowMeSession>();
  private defaultSessionId: string | null = null;
  readonly repository?: SessionRepository;
  private readonly driverFactory?: LazyDriverFactory;
  private readonly cwd: string;
  private readonly allowLocalPaths: boolean;
  private readonly rootSourceResolver?: RootSourceResolver;

  constructor(options: SessionManagerOptions = {}) {
    this.repository = options.repository;
    this.driverFactory = options.driverFactory;
    this.cwd = options.cwd ?? process.cwd();
    this.allowLocalPaths = options.allowLocalPaths ?? true;
    this.rootSourceResolver = options.rootSourceResolver;
  }

  isLocalPathsAllowed(): boolean {
    return this.allowLocalPaths;
  }

  register(session: ShowMeSession, setAsDefault = false): void {
    this.sessions.set(session.id, session);
    if (setAsDefault || !this.defaultSessionId) {
      this.defaultSessionId = session.id;
    }
  }

  get(id: string): ShowMeSession | undefined {
    if (id === "default" && this.defaultSessionId) {
      return this.sessions.get(this.defaultSessionId);
    }
    return this.sessions.get(id);
  }

  async getOrLoad(id: string): Promise<ShowMeSession | undefined> {
    if (id === "default") {
      if (this.defaultSessionId) {
        const active = this.sessions.get(this.defaultSessionId);
        if (active) return active;
        const fromDisk = await this.loadFromDisk(this.defaultSessionId);
        if (fromDisk) return fromDisk;
      }
      if (this.repository) {
        const list = await this.repository.list();
        if (list[0]) {
          return this.loadFromDisk(list[0].id);
        }
      }
      return undefined;
    }

    const existing = this.sessions.get(id);
    if (existing) return existing;

    // Also allow lookup by name among live sessions
    const lower = id.toLowerCase();
    for (const live of this.sessions.values()) {
      if (live.getState().name?.toLowerCase() === lower) {
        return live;
      }
    }

    return this.loadFromDisk(id);
  }

  async findAndLoadMatchingPr(prUrl: string): Promise<ShowMeSession | undefined> {
    const parsed = parseGitHubPrUrl(prUrl);
    if (!parsed) return undefined;

    const canonicalLower = parsed.url.toLowerCase();
    let newestLive: { session: ShowMeSession; updatedAt: string } | null = null;
    for (const live of this.sessions.values()) {
      const st = live.getState();
      if (
        st.source.kind === "github-pr" &&
        st.source.url.toLowerCase() === canonicalLower
      ) {
        const updatedAt = st.updatedAt ?? st.createdAt;
        if (!newestLive || updatedAt.localeCompare(newestLive.updatedAt) > 0) {
          newestLive = { session: live, updatedAt };
        }
      }
    }
    if (newestLive) {
      return newestLive.session;
    }

    if (!this.repository) return undefined;
    const matched = await this.repository.findMatchingTarget(parsed.url, undefined, this.cwd);
    if (!matched) return undefined;

    const alreadyLoaded = this.sessions.get(matched.id);
    if (alreadyLoaded) return alreadyLoaded;

    const hydrated = ShowMeSession.fromPersisted(matched, {
      driverFactory: this.driverFactory,
      cwd: this.cwd,
      allowLocalPaths: this.allowLocalPaths,
      rootSourceResolver: this.rootSourceResolver,
      onPersist: (state) => this.repository!.save(state),
    });
    this.register(hydrated, false);
    return hydrated;
  }

  async findAndLoadMatchingWebUrl(rawUrl: string): Promise<ShowMeSession | undefined> {
    const parsed = parsePublicWebUrl(rawUrl);
    if (!parsed) return undefined;

    let newestLive: { session: ShowMeSession; updatedAt: string } | null = null;
    for (const live of this.sessions.values()) {
      const st = live.getState();
      if (st.source.kind === "web-url" && st.source.url === parsed.url && !st.source.prompt) {
        const updatedAt = st.updatedAt ?? st.createdAt;
        if (!newestLive || updatedAt.localeCompare(newestLive.updatedAt) > 0) {
          newestLive = { session: live, updatedAt };
        }
      }
    }
    if (newestLive) {
      return newestLive.session;
    }

    if (!this.repository) return undefined;
    const matched = await this.repository.findMatchingTarget(parsed.url, undefined, this.cwd);
    if (!matched) return undefined;

    const alreadyLoaded = this.sessions.get(matched.id);
    if (alreadyLoaded) return alreadyLoaded;

    const hydrated = ShowMeSession.fromPersisted(matched, {
      driverFactory: this.driverFactory,
      cwd: this.cwd,
      allowLocalPaths: this.allowLocalPaths,
      rootSourceResolver: this.rootSourceResolver,
      onPersist: (state) => this.repository!.save(state),
    });
    this.register(hydrated, false);
    return hydrated;
  }

  private async loadFromDisk(idOrName: string): Promise<ShowMeSession | undefined> {
    if (!this.repository) return undefined;
    const saved = await this.repository.findByIdOrName(idOrName);
    if (!saved) return undefined;

    const alreadyLoaded = this.sessions.get(saved.id);
    if (alreadyLoaded) return alreadyLoaded;

    const hydrated = ShowMeSession.fromPersisted(saved, {
      driverFactory: this.driverFactory,
      cwd: this.cwd,
      allowLocalPaths: this.allowLocalPaths,
      rootSourceResolver: this.rootSourceResolver,
      onPersist: (state) => this.repository!.save(state),
    });
    this.register(hydrated, false);
    return hydrated;
  }

  async createSession(req: CreateSessionRequest): Promise<ShowMeSession> {
    if (!this.allowLocalPaths && (await isLocalPathTarget(req.target, this.cwd))) {
      throw new LocalPathsDisabledError();
    }
    if (req.name && this.repository) {
      await this.repository.assertNameAvailable(req.name);
    }

    const placeholder = buildSourcePlaceholder(req.target, req.prompt, this.cwd);
    let sessionRef: ShowMeSession | null = null;

    const driver = this.driverFactory ? await this.driverFactory(req.agent) : undefined;
    const session = new ShowMeSession({
      name: req.name,
      driver,
      driverId: driver?.id ?? req.agent ?? "claude",
      driverFactory: this.driverFactory,
      initialTitle: placeholder.title,
      initialSource: placeholder.source,
      cwd: this.cwd,
      allowLocalPaths: this.allowLocalPaths,
      rootSourceResolver: this.rootSourceResolver,
      onPersist: this.repository ? (state) => this.repository!.save(state) : undefined,
      sourceLoader: () => {
        const resolver =
          this.rootSourceResolver ??
          ((r: AddRootRequest, onStage2: (s: Stage2Status, e?: string) => void) =>
            resolveAndLoadSource({
              target: r.target,
              prompt: r.prompt,
              cwd: this.cwd,
              allowLocalPaths: this.allowLocalPaths,
              onStage2Change: onStage2,
            }));
        return resolver(
          { target: req.target, prompt: req.prompt },
          (status, err) => {
            sessionRef?.setStage2Status(status, err);
          },
        );
      },
    });
    sessionRef = session;
    this.register(session, true);
    if (this.repository) {
      await this.repository.save(session.getState());
    }
    void session.start();
    return session;
  }

  async renameSession(idOrName: string, name: string | null): Promise<SessionState | null> {
    const cleaned = name?.trim() || null;
    const live = await this.getOrLoad(idOrName);
    if (!live) return null;

    if (cleaned) {
      const lower = cleaned.toLowerCase();
      for (const other of this.sessions.values()) {
        if (
          other.id !== live.id &&
          (other.getState().name?.toLowerCase() === lower || other.id.toLowerCase() === lower)
        ) {
          const { SessionNameConflictError } = await import("./storage/index.js");
          throw new SessionNameConflictError(cleaned);
        }
      }
      if (this.repository) {
        await this.repository.assertNameAvailable(cleaned, live.id);
      }
    }

    return live.rename(cleaned);
  }

  async deleteSession(id: string): Promise<boolean> {
    let removed = false;
    const live = this.sessions.get(id);
    if (live) {
      this.sessions.delete(id);
      await live.dispose();
      removed = true;
    }
    if (this.repository) {
      const deletedFromDisk = await this.repository.delete(id);
      removed = removed || deletedFromDisk;
    }
    if (this.defaultSessionId === id) {
      const remaining = await this.listSummaries();
      this.defaultSessionId = remaining[0]?.id ?? null;
    }
    return removed;
  }

  async listSummaries(): Promise<SessionSummary[]> {
    const byId = new Map<string, SessionSummary>();
    if (this.repository) {
      for (const summary of await this.repository.list()) {
        byId.set(summary.id, summary);
      }
    }
    for (const live of this.sessions.values()) {
      byId.set(live.id, toSessionSummary(live.getState()));
    }
    return Array.from(byId.values()).sort(
      (a, b) =>
        b.updatedAt.localeCompare(a.updatedAt) || b.createdAt.localeCompare(a.createdAt),
    );
  }

  list(): Array<{ id: string; name?: string; title: string; driver: AgentDriverId }> {
    return Array.from(this.sessions.values()).map((s) => {
      const st = s.getState();
      return { id: st.id, name: st.name, title: st.title, driver: st.driver };
    });
  }

  getDefaultId(): string | null {
    return this.defaultSessionId;
  }

  async disposeAll(): Promise<void> {
    await Promise.all(Array.from(this.sessions.values()).map((s) => s.dispose()));
    this.sessions.clear();
    this.defaultSessionId = null;
  }
}
