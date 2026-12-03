import { spawn } from "node:child_process";
import readline from "node:readline";
import { SHOWME_VERSION, buildOpenUiSystemPrompt } from "@showme/shared";
import { defaultCommandExecutor, type CommandExecutor } from "../sources/index.js";
import { OpenUiStreamSanitizer, normalizeAgentError } from "./openui-sanitizer.js";
import {
  buildChatSystemPrompt,
  buildChatUserPrompt,
  buildNodeUserPrompt,
  type AgentAvailability,
  type AgentDriver,
  type ChatStreamRequest,
  type ChatStreamResult,
  type NodeStreamRequest,
  type NodeStreamResult,
  type ProcessSpawner,
  type SessionInitContext,
  type SpawnedProcess,
  type ToolApprovalPrompt,
} from "./types.js";

export interface CodexDriverOptions {
  executable?: string;
  model?: string;
  spawner?: ProcessSpawner;
  executor?: CommandExecutor;
}

interface PendingRpc {
  resolve: (result: any) => void;
  reject: (err: Error) => void;
}

interface ActiveTurnState {
  requestId: string;
  threadId: string;
  turnId?: string;
  sanitizer?: OpenUiStreamSanitizer;
  onDelta: (chunk: string) => void;
  fullText: string;
  resolve: (text: string) => void;
  reject: (err: Error) => void;
}

const APPROVAL_METHODS = new Set([
  "item/commandExecution/requestApproval",
  "item/fileChange/requestApproval",
  "item/permissions/requestApproval",
  "applyPatchApproval",
  "execCommandApproval",
]);

const defaultSpawner: ProcessSpawner = (command, args, options) =>
  spawn(command, args, {
    cwd: options.cwd,
    env: options.env,
    shell: false,
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
  });

export class CodexAppServerDriver implements AgentDriver {
  readonly id = "codex" as const;

  private readonly executable: string;
  private readonly model?: string;
  private readonly spawner: ProcessSpawner;
  private readonly executor: CommandExecutor;

  private proc: SpawnedProcess | null = null;
  private sessionCtx: SessionInitContext | null = null;
  private rootThreadId: string | null = null;
  private chatThreadId: string | null = null;
  private nextRpcId = 1;
  private pendingRpcs = new Map<number, PendingRpc>();
  private activeTurnsByThread = new Map<string, ActiveTurnState>();
  private turnsByRequestId = new Map<string, ActiveTurnState>();
  private stderrLog = "";
  private disposed = false;

  constructor(options: CodexDriverOptions = {}) {
    this.executable = options.executable ?? "codex";
    this.model = options.model;
    this.spawner = options.spawner ?? defaultSpawner;
    this.executor = options.executor ?? defaultCommandExecutor;
  }

  async checkAvailability(): Promise<AgentAvailability> {
    const res = await this.executor.exec(this.executable, ["--version"]);
    if (res.notFound || res.exitCode !== 0) {
      return {
        driver: "codex",
        ok: false,
        reason: res.notFound
          ? `Executable '${this.executable}' not found on PATH.`
          : res.stderr.trim() || `Exited with code ${res.exitCode}`,
      };
    }
    return {
      driver: "codex",
      ok: true,
      version: res.stdout.trim(),
    };
  }

  async startSession(ctx: SessionInitContext): Promise<void> {
    this.sessionCtx = ctx;
    this.disposed = false;
    this.spawnAppServer(ctx);

    await this.sendRpc("initialize", {
      clientInfo: {
        name: "showme",
        title: "ShowMe",
        version: SHOWME_VERSION,
      },
      capabilities: null,
    });
    this.sendNotification("initialized", {});

    this.rootThreadId = await this.startEphemeralThread(
      buildOpenUiSystemPrompt({ mode: "overview" }),
    );
  }

  private isInteractiveApprovalsEnabled(): boolean {
    return Boolean(this.sessionCtx?.allowApprovals && this.sessionCtx?.onApprovalRequest);
  }

  private async startEphemeralThread(developerInstructions: string): Promise<string> {
    const interactive = this.isInteractiveApprovalsEnabled();
    const threadRes = await this.sendRpc("thread/start", {
      cwd: this.sessionCtx?.workingDirectory ?? process.cwd(),
      model: this.model ?? null,
      sandbox: interactive ? "workspace-write" : "read-only",
      approvalPolicy: interactive ? "on-request" : "never",
      developerInstructions,
      ephemeral: true,
    });

    const threadId = threadRes?.thread?.id ?? threadRes?.threadId;
    if (typeof threadId !== "string" || !threadId) {
      throw new Error("Codex app-server did not return a valid thread ID from thread/start.");
    }
    return threadId;
  }

  async streamNode(
    req: NodeStreamRequest,
    onDelta: (chunk: string) => void,
  ): Promise<NodeStreamResult> {
    if (this.disposed || !this.rootThreadId) {
      throw new Error("Codex app-server session is not initialized.");
    }

    let threadId = this.rootThreadId;
    if (req.nodeId !== "root" || !req.isRoot || this.activeTurnsByThread.has(this.rootThreadId)) {
      // Start a fresh ephemeral thread instead of thread/fork: ephemeral threads have no
      // persisted rollout file on disk, so thread/fork fails with "no rollout found".
      threadId = await this.startEphemeralThread(
        buildOpenUiSystemPrompt({
          mode: req.isRoot ? "overview" : "drilldown",
        }),
      );
    }

    const prompt = buildNodeUserPrompt(req);
    const openUiSource = await this.executeTurn({
      requestId: req.requestId,
      threadId,
      prompt,
      mode: "openui",
      onDelta,
    });

    return { openUiSource };
  }

  async streamChat(
    req: ChatStreamRequest,
    onDelta: (chunk: string) => void,
  ): Promise<ChatStreamResult> {
    if (this.disposed || !this.rootThreadId) {
      throw new Error("Codex app-server session is not initialized.");
    }

    if (!this.chatThreadId || this.activeTurnsByThread.has(this.chatThreadId)) {
      const chatId = await this.startEphemeralThread(
        buildChatSystemPrompt(this.isInteractiveApprovalsEnabled()),
      );
      if (!this.chatThreadId) {
        this.chatThreadId = chatId;
      }
      const content = await this.executeTurn({
        requestId: req.requestId,
        threadId: chatId,
        prompt: buildChatUserPrompt(req, this.sessionCtx?.sourceContext),
        mode: "chat",
        onDelta,
      });
      return { content };
    }

    const content = await this.executeTurn({
      requestId: req.requestId,
      threadId: this.chatThreadId,
      prompt: buildChatUserPrompt(req),
      mode: "chat",
      onDelta,
    });
    return { content };
  }

  async cancel(requestId: string): Promise<void> {
    const turn = this.turnsByRequestId.get(requestId);
    if (!turn) return;
    if (turn.turnId) {
      try {
        await this.sendRpc("turn/interrupt", {
          threadId: turn.threadId,
          turnId: turn.turnId,
        });
      } catch {
        // Best-effort interrupt
      }
    }
    this.activeTurnsByThread.delete(turn.threadId);
    this.turnsByRequestId.delete(requestId);
    turn.reject(new Error("Request cancelled by user."));
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    for (const pending of this.pendingRpcs.values()) {
      pending.reject(new Error("Codex app-server disposed."));
    }
    this.pendingRpcs.clear();

    for (const turn of this.turnsByRequestId.values()) {
      turn.reject(new Error("Codex app-server disposed."));
    }
    this.turnsByRequestId.clear();
    this.activeTurnsByThread.clear();

    if (this.proc) {
      try {
        this.proc.stdin?.end();
        this.proc.kill("SIGTERM");
      } catch {
        // Ignore
      }
      this.proc = null;
    }
  }

  private spawnAppServer(ctx: SessionInitContext): void {
    const proc = this.spawner(this.executable, ["app-server", "--stdio"], {
      cwd: ctx.workingDirectory,
    });
    this.proc = proc;
    this.stderrLog = "";

    proc.stderr?.setEncoding("utf8");
    proc.stderr?.on("data", (d: string) => {
      this.stderrLog += d;
    });

    if (proc.stdout) {
      const rl = readline.createInterface({ input: proc.stdout, crlfDelay: Infinity });
      rl.on("line", (line) => this.handleIncomingLine(line));
    }

    proc.on("error", (err) => {
      const normalized = normalizeAgentError("codex", err);
      this.failAllPending(normalized);
    });

    proc.on("close", (code) => {
      this.proc = null;
      if (!this.disposed) {
        const detail =
          this.stderrLog.trim() || `codex app-server exited unexpectedly with code ${code ?? "unknown"}`;
        this.failAllPending(normalizeAgentError("codex", new Error(detail)));
      }
    });
  }

  private failAllPending(err: Error): void {
    for (const rpc of this.pendingRpcs.values()) {
      rpc.reject(err);
    }
    this.pendingRpcs.clear();

    for (const turn of this.turnsByRequestId.values()) {
      turn.reject(err);
    }
    this.turnsByRequestId.clear();
    this.activeTurnsByThread.clear();
  }

  private sendRpc(method: string, params: Record<string, unknown>): Promise<any> {
    if (!this.proc?.stdin) {
      return Promise.reject(new Error("Codex app-server stdin is unavailable."));
    }

    const id = this.nextRpcId++;
    const payload = JSON.stringify({ jsonrpc: "2.0", id, method, params });

    return new Promise((resolve, reject) => {
      this.pendingRpcs.set(id, { resolve, reject });
      this.proc!.stdin!.write(`${payload}\n`);
    });
  }

  private sendNotification(method: string, params: Record<string, unknown>): void {
    if (!this.proc?.stdin) return;
    const payload = JSON.stringify({ jsonrpc: "2.0", method, params });
    this.proc.stdin.write(`${payload}\n`);
  }

  private sendRpcResponse(id: string | number, result: Record<string, unknown>): void {
    if (!this.proc?.stdin) return;
    const payload = JSON.stringify({ jsonrpc: "2.0", id, result });
    this.proc.stdin.write(`${payload}\n`);
  }

  private async executeTurn(opts: {
    requestId: string;
    threadId: string;
    prompt: string;
    mode: "openui" | "chat";
    onDelta: (chunk: string) => void;
  }): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      const state: ActiveTurnState = {
        requestId: opts.requestId,
        threadId: opts.threadId,
        sanitizer: opts.mode === "openui" ? new OpenUiStreamSanitizer() : undefined,
        onDelta: opts.onDelta,
        fullText: "",
        resolve: (text) => {
          this.activeTurnsByThread.delete(opts.threadId);
          this.turnsByRequestId.delete(opts.requestId);
          resolve(text);
        },
        reject: (err) => {
          this.activeTurnsByThread.delete(opts.threadId);
          this.turnsByRequestId.delete(opts.requestId);
          reject(normalizeAgentError("codex", err));
        },
      };

      this.activeTurnsByThread.set(opts.threadId, state);
      this.turnsByRequestId.set(opts.requestId, state);

      this.sendRpc("turn/start", {
        threadId: opts.threadId,
        input: [{ type: "text", text: opts.prompt, text_elements: [] }],
        approvalPolicy: this.isInteractiveApprovalsEnabled() ? "on-request" : "never",
      })
        .then((res) => {
          const turnId = res?.turn?.id;
          if (typeof turnId === "string") {
            state.turnId = turnId;
          }
        })
        .catch((err) => {
          state.reject(err instanceof Error ? err : new Error(String(err)));
        });
    });
  }

  private handleIncomingLine(line: string): void {
    const trimmed = line.trim();
    if (!trimmed) return;

    let msg: Record<string, any>;
    try {
      msg = JSON.parse(trimmed) as Record<string, any>;
    } catch {
      return;
    }

    // 1. Response to one of our outgoing JSON-RPC requests
    if (msg.id !== undefined && !msg.method) {
      const pending = this.pendingRpcs.get(Number(msg.id));
      if (!pending) return;
      this.pendingRpcs.delete(Number(msg.id));
      if (msg.error) {
        pending.reject(
          new Error(msg.error.message ?? JSON.stringify(msg.error)),
        );
      } else {
        pending.resolve(msg.result);
      }
      return;
    }

    // 2. Incoming ServerRequest (e.g. approval request) -> route to interactive approval handler or decline
    if (msg.id !== undefined && typeof msg.method === "string") {
      if (APPROVAL_METHODS.has(msg.method)) {
        this.handleApprovalServerRequest(msg.id, msg.method, (msg.params ?? {}) as Record<string, any>);
      } else {
        // Reject unsupported interactive tool requests cleanly
        if (this.proc?.stdin) {
          this.proc.stdin.write(
            `${JSON.stringify({
              jsonrpc: "2.0",
              id: msg.id,
              error: { code: -32601, message: `ShowMe client rejected ${msg.method}` },
            })}\n`,
          );
        }
      }
      return;
    }

    // 3. ServerNotification
    if (typeof msg.method === "string") {
      this.handleNotification(msg.method, msg.params ?? {});
    }
  }

  private handleApprovalServerRequest(
    id: string | number,
    method: string,
    params: Record<string, any>,
  ): void {
    const isPermissions = method === "item/permissions/requestApproval";

    const sendDecline = () => {
      if (isPermissions) {
        this.sendRpcResponse(id, { permissions: {}, scope: "turn" });
      } else {
        this.sendRpcResponse(id, { decision: "decline" });
      }
    };

    if (!this.isInteractiveApprovalsEnabled() || !this.sessionCtx?.onApprovalRequest) {
      sendDecline();
      return;
    }

    const prompt = this.buildCodexApprovalPrompt(method, params);
    void this.sessionCtx
      .onApprovalRequest(prompt)
      .then((decision) => {
        if (decision === "deny") {
          sendDecline();
          return;
        }
        if (isPermissions) {
          const requested = (params.permissions ?? {}) as Record<string, any>;
          const granted: Record<string, unknown> = {};
          if (requested.network) granted.network = requested.network;
          if (requested.fileSystem) granted.fileSystem = requested.fileSystem;
          this.sendRpcResponse(id, {
            permissions: granted,
            scope: decision === "allow_session" ? "session" : "turn",
          });
          return;
        }
        this.sendRpcResponse(id, {
          decision: decision === "allow_session" ? "acceptForSession" : "accept",
        });
      })
      .catch(() => {
        sendDecline();
      });
  }

  private buildCodexApprovalPrompt(
    method: string,
    params: Record<string, any>,
  ): ToolApprovalPrompt {
    if (method === "item/commandExecution/requestApproval" || method === "execCommandApproval") {
      const cmd = typeof params.command === "string" ? params.command : JSON.stringify(params);
      const firstToken = cmd.trim().split(/\s+/)[0]?.toLowerCase() ?? "cmd";
      return {
        toolName: "Shell",
        kind: "command",
        title: typeof params.reason === "string" && params.reason.trim() ? params.reason : "Run shell command",
        detail: params.cwd ? `${cmd}\n(cwd: ${String(params.cwd)})` : cmd,
        isMutation: true,
        sessionScopeKey: `codex:cmd:${firstToken}`,
      };
    }

    if (method === "item/fileChange/requestApproval" || method === "applyPatchApproval") {
      const grantRoot = typeof params.grantRoot === "string" ? params.grantRoot : undefined;
      return {
        toolName: "FileChange",
        kind: "write",
        title: typeof params.reason === "string" && params.reason.trim() ? params.reason : "Modify files",
        detail: grantRoot ?? "Apply proposed file changes",
        isMutation: true,
        sessionScopeKey: grantRoot ? `codex:write:${grantRoot.toLowerCase()}` : "codex:write",
      };
    }

    // item/permissions/requestApproval
    const perms = (params.permissions ?? {}) as Record<string, any>;
    const fsPerms = (perms.fileSystem ?? {}) as Record<string, any>;
    const readPaths: string[] = Array.isArray(fsPerms.read) ? fsPerms.read : [];
    const writePaths: string[] = Array.isArray(fsPerms.write) ? fsPerms.write : [];
    const hasWrite = writePaths.length > 0;
    const parts: string[] = [];
    if (readPaths.length > 0) parts.push(`Read: ${readPaths.join(", ")}`);
    if (writePaths.length > 0) parts.push(`Write: ${writePaths.join(", ")}`);
    if (perms.network) parts.push(`Network: ${JSON.stringify(perms.network)}`);

    return {
      toolName: "Permissions",
      kind: hasWrite ? "write" : readPaths.length > 0 ? "read" : perms.network ? "network" : "permission",
      title:
        typeof params.reason === "string" && params.reason.trim()
          ? params.reason
          : hasWrite
            ? "Request write access"
            : "Request additional access",
      detail: parts.join("\n") || JSON.stringify(perms).slice(0, 400),
      isMutation: hasWrite,
      sessionScopeKey: `codex:perm:${parts.join("|").toLowerCase()}`,
    };
  }

  private handleNotification(method: string, params: Record<string, any>): void {
    if (method === "item/agentMessage/delta") {
      const threadId = params.threadId;
      const delta = params.delta;
      if (typeof threadId !== "string" || typeof delta !== "string") return;
      const turn = this.activeTurnsByThread.get(threadId);
      if (!turn) return;

      if (turn.sanitizer) {
        const cleaned = turn.sanitizer.push(delta);
        if (cleaned) {
          turn.fullText += cleaned;
          turn.onDelta(cleaned);
        }
      } else {
        turn.fullText += delta;
        turn.onDelta(delta);
      }
      return;
    }

    if (method === "turn/completed") {
      const threadId = params.threadId;
      if (typeof threadId !== "string") return;
      const turn = this.activeTurnsByThread.get(threadId);
      if (!turn) return;

      const status = params.turn?.status;
      if (status === "failed" || params.turn?.error) {
        const errMsg =
          params.turn?.error?.message ??
          (typeof params.turn?.error === "string"
            ? params.turn.error
            : `Codex turn ended with status '${status ?? "failed"}'`);
        turn.reject(new Error(errMsg));
        return;
      }

      if (turn.sanitizer) {
        const tail = turn.sanitizer.flush();
        if (tail) {
          turn.fullText += tail;
          turn.onDelta(tail);
        }
        turn.resolve(turn.sanitizer.getFullText());
      } else {
        turn.resolve(turn.fullText);
      }
      return;
    }

    if (method === "error") {
      const threadId = params.threadId;
      const errMsg = params.error?.message ?? params.message ?? "Codex app-server error";
      if (typeof threadId === "string") {
        const turn = this.activeTurnsByThread.get(threadId);
        turn?.reject(new Error(errMsg));
      }
    }
  }
}
