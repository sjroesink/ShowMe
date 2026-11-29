import { spawn } from "node:child_process";
import readline from "node:readline";
import { SHOWME_VERSION, buildOpenUiSystemPrompt } from "@showme/shared";
import { defaultCommandExecutor, type CommandExecutor } from "../sources/index.js";
import { OpenUiStreamSanitizer, normalizeAgentError } from "./openui-sanitizer.js";
import {
  CHAT_SYSTEM_PROMPT,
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

    const threadRes = await this.sendRpc("thread/start", {
      cwd: ctx.workingDirectory ?? process.cwd(),
      model: this.model ?? null,
      sandbox: "read-only",
      approvalPolicy: "never",
      developerInstructions: buildOpenUiSystemPrompt({ mode: "overview" }),
      ephemeral: true,
    });

    const threadId = threadRes?.thread?.id ?? threadRes?.threadId;
    if (typeof threadId !== "string" || !threadId) {
      throw new Error("Codex app-server did not return a valid thread ID from thread/start.");
    }
    this.rootThreadId = threadId;
  }

  async streamNode(
    req: NodeStreamRequest,
    onDelta: (chunk: string) => void,
  ): Promise<NodeStreamResult> {
    if (this.disposed || !this.rootThreadId) {
      throw new Error("Codex app-server session is not initialized.");
    }

    let threadId = this.rootThreadId;
    if (req.isRoot && req.nodeId !== "root") {
      // Independent additional root gets a clean thread
      const newThreadRes = await this.sendRpc("thread/start", {
        cwd: this.sessionCtx?.workingDirectory ?? process.cwd(),
        model: this.model ?? null,
        sandbox: "read-only",
        approvalPolicy: "never",
        developerInstructions: buildOpenUiSystemPrompt({ mode: "overview" }),
        ephemeral: true,
      });
      threadId = newThreadRes?.thread?.id ?? newThreadRes?.threadId;
      if (typeof threadId !== "string" || !threadId) {
        throw new Error("Codex app-server failed to start thread for new root.");
      }
    } else if (!req.isRoot || this.activeTurnsByThread.has(this.rootThreadId)) {
      const forkRes = await this.sendRpc("thread/fork", {
        threadId: this.rootThreadId,
        cwd: this.sessionCtx?.workingDirectory ?? process.cwd(),
        sandbox: "read-only",
        approvalPolicy: "never",
        developerInstructions: buildOpenUiSystemPrompt({
          mode: req.isRoot ? "overview" : "drilldown",
        }),
        ephemeral: true,
        excludeTurns: true,
      });
      threadId = forkRes?.thread?.id ?? forkRes?.threadId;
      if (typeof threadId !== "string" || !threadId) {
        throw new Error("Codex app-server failed to fork thread.");
      }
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
      const forkRes = await this.sendRpc("thread/fork", {
        threadId: this.rootThreadId,
        cwd: this.sessionCtx?.workingDirectory ?? process.cwd(),
        sandbox: "read-only",
        approvalPolicy: "never",
        developerInstructions: CHAT_SYSTEM_PROMPT,
        ephemeral: true,
        excludeTurns: true,
      });
      const forkedId = forkRes?.thread?.id ?? forkRes?.threadId;
      if (typeof forkedId !== "string" || !forkedId) {
        throw new Error("Codex app-server failed to fork chat thread.");
      }
      if (!this.chatThreadId) {
        this.chatThreadId = forkedId;
      }
      const content = await this.executeTurn({
        requestId: req.requestId,
        threadId: forkedId,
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
        approvalPolicy: "never",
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

    // 2. Incoming ServerRequest (e.g. approval request) -> enforce read-only by declining
    if (msg.id !== undefined && typeof msg.method === "string") {
      if (APPROVAL_METHODS.has(msg.method)) {
        this.sendRpcResponse(msg.id, { decision: "decline" });
      } else {
        // Reject unsupported interactive tool requests cleanly
        if (this.proc?.stdin) {
          this.proc.stdin.write(
            `${JSON.stringify({
              jsonrpc: "2.0",
              id: msg.id,
              error: { code: -32601, message: `Read-only ShowMe client rejected ${msg.method}` },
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
