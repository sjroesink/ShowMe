import { spawn } from "node:child_process";
import path from "node:path";
import readline from "node:readline";
import { buildOpenUiSystemPrompt } from "@showme/shared";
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

const CLAUDE_DISALLOWED_TOOLS = "Edit,Write,NotebookEdit";
const CLAUDE_READONLY_TOOLS =
  "Read,Glob,Grep,Bash(git status *),Bash(git log *),Bash(git diff *),Bash(git show *),Bash(gh pr view *),Bash(gh pr diff *)";

function describeClaudeToolApproval(
  toolName: string,
  input: Record<string, unknown>,
): ToolApprovalPrompt {
  const lower = toolName.toLowerCase();
  const filePath =
    typeof input.file_path === "string"
      ? input.file_path
      : typeof input.path === "string"
        ? input.path
        : typeof input.notebook_path === "string"
          ? input.notebook_path
          : undefined;
  const command = typeof input.command === "string" ? input.command : undefined;
  const url = typeof input.url === "string" ? input.url : undefined;
  const query = typeof input.query === "string" ? input.query : undefined;

  if (
    lower === "edit" ||
    lower === "write" ||
    lower === "multiedit" ||
    lower === "notebookedit"
  ) {
    const scopeDir = filePath ? path.dirname(filePath) : undefined;
    return {
      toolName,
      kind: "write",
      title: `${toolName} file`,
      detail: filePath ?? JSON.stringify(input).slice(0, 400),
      isMutation: true,
      sessionScopeKey: scopeDir ? `claude:write:${scopeDir.toLowerCase()}` : `claude:write:${lower}`,
    };
  }

  if (lower === "bash" || lower === "powershell" || lower === "shell") {
    const firstToken = command?.trim().split(/\s+/)[0]?.toLowerCase() ?? "shell";
    return {
      toolName,
      kind: "command",
      title: `Run ${toolName} command`,
      detail: command ?? JSON.stringify(input).slice(0, 400),
      isMutation: true,
      sessionScopeKey: `claude:cmd:${firstToken}`,
    };
  }

  if (lower === "read" || lower === "glob" || lower === "grep" || lower === "ls") {
    const scopeDir = filePath ? path.dirname(filePath) : undefined;
    const detail =
      filePath ??
      (typeof input.pattern === "string" ? input.pattern : JSON.stringify(input).slice(0, 400));
    return {
      toolName,
      kind: "read",
      title: `${toolName} access`,
      detail,
      isMutation: false,
      sessionScopeKey: scopeDir ? `claude:read:${scopeDir.toLowerCase()}` : `claude:read:${lower}`,
    };
  }

  if (lower === "webfetch" || lower === "websearch") {
    return {
      toolName,
      kind: "network",
      title: `${toolName} request`,
      detail: url ?? query ?? JSON.stringify(input).slice(0, 400),
      isMutation: false,
      sessionScopeKey: `claude:net:${lower}`,
    };
  }

  return {
    toolName,
    kind: "permission",
    title: `Use tool ${toolName}`,
    detail: JSON.stringify(input).slice(0, 400),
    isMutation: true,
    sessionScopeKey: `claude:tool:${lower}`,
  };
}

export interface ClaudeDriverOptions {
  executable?: string;
  model?: string;
  spawner?: ProcessSpawner;
  executor?: CommandExecutor;
}

interface PendingTurn {
  requestId: string;
  mode: "openui" | "chat";
  sanitizer?: OpenUiStreamSanitizer;
  onDelta: (chunk: string) => void;
  emittedAnyDelta: boolean;
  fullText: string;
  resolve: (text: string) => void;
  reject: (err: Error) => void;
}

const defaultSpawner: ProcessSpawner = (command, args, options) =>
  spawn(command, args, {
    cwd: options.cwd,
    env: options.env,
    shell: false,
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
  });

export class ClaudeCliDriver implements AgentDriver {
  readonly id = "claude" as const;

  private readonly executable: string;
  private readonly model?: string;
  private readonly spawner: ProcessSpawner;
  private readonly executor: CommandExecutor;

  private sessionCtx: SessionInitContext | null = null;
  private rootProc: SpawnedProcess | null = null;
  private rootSessionId: string | null = null;
  private rootActiveTurn: PendingTurn | null = null;
  private rootStderr = "";
  private activeForks = new Map<string, SpawnedProcess>();
  private disposed = false;

  constructor(options: ClaudeDriverOptions = {}) {
    this.executable = options.executable ?? "claude";
    this.model = options.model;
    this.spawner = options.spawner ?? defaultSpawner;
    this.executor = options.executor ?? defaultCommandExecutor;
  }

  async checkAvailability(): Promise<AgentAvailability> {
    const res = await this.executor.exec(this.executable, ["--version"]);
    if (res.notFound || res.exitCode !== 0) {
      return {
        driver: "claude",
        ok: false,
        reason: res.notFound
          ? `Executable '${this.executable}' not found on PATH.`
          : res.stderr.trim() || `Exited with code ${res.exitCode}`,
      };
    }
    return {
      driver: "claude",
      ok: true,
      version: res.stdout.trim(),
    };
  }

  async startSession(ctx: SessionInitContext): Promise<void> {
    this.sessionCtx = ctx;
    this.disposed = false;
    this.spawnRootProcess(ctx);
  }

  async streamNode(
    req: NodeStreamRequest,
    onDelta: (chunk: string) => void,
  ): Promise<NodeStreamResult> {
    if (this.disposed) {
      throw new Error("Claude driver has been disposed.");
    }

    const userPrompt = buildNodeUserPrompt(req);

    // Use the warm persistent root process for the initial primary root when idle
    if (
      this.rootProc &&
      !this.rootProc.killed &&
      !this.rootActiveTurn &&
      req.isRoot &&
      req.nodeId === "root"
    ) {
      const openUiSource = await this.runTurnOnRootProcess(
        req.requestId,
        userPrompt,
        "openui",
        onDelta,
      );
      return { openUiSource };
    }

    // Additional independent roots start with a clean context; drill-downs fork from rootSessionId
    const openUiSource = await this.runForkedTurn({
      requestId: req.requestId,
      prompt: userPrompt,
      systemPrompt: buildOpenUiSystemPrompt({ mode: req.isRoot ? "overview" : "drilldown" }),
      effort: req.isRoot ? "low" : "medium",
      mode: "openui",
      useRootResume: !req.isRoot && Boolean(this.rootSessionId),
      onDelta,
    });

    return { openUiSource };
  }

  async streamChat(
    req: ChatStreamRequest,
    onDelta: (chunk: string) => void,
  ): Promise<ChatStreamResult> {
    if (this.disposed) {
      throw new Error("Claude driver has been disposed.");
    }

    const allowApprovals = Boolean(
      this.sessionCtx?.allowApprovals && this.sessionCtx?.onApprovalRequest,
    );
    const userPrompt = buildChatUserPrompt(req, this.sessionCtx?.sourceContext);
    const content = await this.runForkedTurn({
      requestId: req.requestId,
      prompt: userPrompt,
      systemPrompt: buildChatSystemPrompt(allowApprovals),
      effort: "low",
      mode: "chat",
      // Start a clean chat process rather than resuming the OpenUI-only root session,
      // so root's "output ONLY root = Page(...)" history never biases chat Q&A.
      useRootResume: false,
      onDelta,
    });

    return { content };
  }

  async cancel(requestId: string): Promise<void> {
    const forkProc = this.activeForks.get(requestId);
    if (forkProc) {
      forkProc.kill("SIGTERM");
      this.activeForks.delete(requestId);
      return;
    }

    if (this.rootActiveTurn?.requestId === requestId && this.rootProc) {
      const turn = this.rootActiveTurn;
      this.rootActiveTurn = null;
      this.rootProc.kill("SIGTERM");
      this.rootProc = null;
      turn.reject(new Error("Request cancelled by user."));
      if (this.sessionCtx && !this.disposed) {
        this.spawnRootProcess(this.sessionCtx);
      }
    }
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    for (const proc of this.activeForks.values()) {
      try {
        proc.kill("SIGTERM");
      } catch {
        // Ignore
      }
    }
    this.activeForks.clear();

    if (this.rootActiveTurn) {
      this.rootActiveTurn.reject(new Error("Session closed."));
      this.rootActiveTurn = null;
    }

    if (this.rootProc) {
      try {
        this.rootProc.stdin?.end();
        this.rootProc.kill("SIGTERM");
      } catch {
        // Ignore
      }
      this.rootProc = null;
    }
  }

  private isInteractiveApprovalsEnabled(): boolean {
    return Boolean(this.sessionCtx?.allowApprovals && this.sessionCtx?.onApprovalRequest);
  }

  private buildBaseArgs(systemPrompt: string, effort: "low" | "medium"): string[] {
    const interactive = this.isInteractiveApprovalsEnabled();
    const args = [
      "-p",
      "--strict-mcp-config",
      "--disable-slash-commands",
      "--input-format",
      "stream-json",
      "--output-format",
      "stream-json",
      "--include-partial-messages",
      "--verbose",
      "--effort",
      effort,
      "--system-prompt",
      systemPrompt,
      "--allowedTools",
      CLAUDE_READONLY_TOOLS,
    ];
    if (interactive) {
      args.push("--permission-prompt-tool", "stdio");
    } else {
      args.push("--disallowedTools", CLAUDE_DISALLOWED_TOOLS);
    }
    if (this.model) {
      args.push("--model", this.model);
    }
    return args;
  }

  private handleControlRequest(proc: SpawnedProcess, msg: Record<string, any>): void {
    const requestId = typeof msg.request_id === "string" ? msg.request_id : "";
    const req = (msg.request ?? {}) as Record<string, any>;
    if (!requestId) return;

    const sendResponse = (responsePayload: Record<string, unknown>) => {
      if (!proc.stdin || proc.killed || proc.stdin.writableEnded) return;
      try {
        proc.stdin.write(
          `${JSON.stringify({
            type: "control_response",
            response: {
              subtype: "success",
              request_id: requestId,
              response: responsePayload,
            },
          })}\n`,
        );
      } catch {
        // Process already exited
      }
    };

    if (req.subtype !== "can_use_tool") {
      sendResponse({ behavior: "deny", message: `Unsupported control request '${String(req.subtype ?? "")}'.` });
      return;
    }

    const toolName = typeof req.tool_name === "string" ? req.tool_name : "Tool";
    const input =
      req.input && typeof req.input === "object"
        ? (req.input as Record<string, unknown>)
        : {};

    if (!this.isInteractiveApprovalsEnabled() || !this.sessionCtx?.onApprovalRequest) {
      sendResponse({ behavior: "deny", message: "Interactive approvals are disabled." });
      return;
    }

    const prompt = describeClaudeToolApproval(toolName, input);
    void this.sessionCtx
      .onApprovalRequest(prompt)
      .then((decision) => {
        if (decision === "allow_once" || decision === "allow_session") {
          sendResponse({ behavior: "allow", updatedInput: input });
        } else {
          sendResponse({ behavior: "deny", message: "User denied this action in ShowMe." });
        }
      })
      .catch(() => {
        sendResponse({ behavior: "deny", message: "Approval request was cancelled." });
      });
  }

  private spawnRootProcess(ctx: SessionInitContext): void {
    const args = this.buildBaseArgs(buildOpenUiSystemPrompt({ mode: "overview" }), "low");
    const proc = this.spawner(this.executable, args, {
      cwd: ctx.workingDirectory,
    });
    this.rootProc = proc;
    this.rootStderr = "";

    proc.stderr?.setEncoding("utf8");
    proc.stderr?.on("data", (d: string) => {
      this.rootStderr += d;
    });

    if (proc.stdout) {
      const rl = readline.createInterface({ input: proc.stdout, crlfDelay: Infinity });
      rl.on("line", (line) => this.handleRootNdjsonLine(line));
    }

    proc.on("error", (err) => {
      if (this.rootActiveTurn) {
        const turn = this.rootActiveTurn;
        this.rootActiveTurn = null;
        turn.reject(normalizeAgentError("claude", err));
      }
    });

    proc.on("close", (code) => {
      if (this.rootProc === proc) {
        this.rootProc = null;
      }
      if (this.rootActiveTurn) {
        const turn = this.rootActiveTurn;
        this.rootActiveTurn = null;
        const detail = this.rootStderr.trim() || `claude process exited with code ${code ?? "unknown"}`;
        turn.reject(normalizeAgentError("claude", new Error(detail)));
      }
    });
  }

  private runTurnOnRootProcess(
    requestId: string,
    prompt: string,
    mode: "openui" | "chat",
    onDelta: (chunk: string) => void,
  ): Promise<string> {
    if (!this.rootProc?.stdin) {
      return Promise.reject(new Error("Claude root process stdin is unavailable."));
    }

    return new Promise<string>((resolve, reject) => {
      this.rootActiveTurn = {
        requestId,
        mode,
        sanitizer: mode === "openui" ? new OpenUiStreamSanitizer() : undefined,
        onDelta,
        emittedAnyDelta: false,
        fullText: "",
        resolve,
        reject,
      };

      const payload = JSON.stringify({
        type: "user",
        message: {
          role: "user",
          content: [{ type: "text", text: prompt }],
        },
      });
      this.rootProc!.stdin!.write(`${payload}\n`);
    });
  }

  private handleRootNdjsonLine(line: string): void {
    const trimmed = line.trim();
    if (!trimmed) return;

    let msg: Record<string, any>;
    try {
      msg = JSON.parse(trimmed) as Record<string, any>;
    } catch {
      return;
    }

    if (typeof msg.session_id === "string" && msg.session_id) {
      this.rootSessionId = msg.session_id;
    }

    if (msg.type === "control_request" && this.rootProc) {
      this.handleControlRequest(this.rootProc, msg);
      return;
    }

    const turn = this.rootActiveTurn;
    if (!turn) return;

    const done = this.processStreamEvent(msg, turn);
    if (done) {
      this.rootActiveTurn = null;
    }
  }

  private runForkedTurn(opts: {
    requestId: string;
    prompt: string;
    systemPrompt: string;
    effort: "low" | "medium";
    mode: "openui" | "chat";
    useRootResume: boolean;
    onDelta: (chunk: string) => void;
  }): Promise<string> {
    const args = this.buildBaseArgs(opts.systemPrompt, opts.effort);
    if (opts.useRootResume && this.rootSessionId) {
      args.push("--resume", this.rootSessionId, "--fork-session");
    }

    const proc = this.spawner(this.executable, args, {
      cwd: this.sessionCtx?.workingDirectory,
    });
    this.activeForks.set(opts.requestId, proc);

    return new Promise<string>((resolve, reject) => {
      let settled = false;
      let stderr = "";

      const finishResolve = (text: string) => {
        if (settled) return;
        settled = true;
        this.activeForks.delete(opts.requestId);
        try {
          proc.stdin?.end();
        } catch {
          // Ignore
        }
        resolve(text);
      };

      const finishReject = (err: Error) => {
        if (settled) return;
        settled = true;
        this.activeForks.delete(opts.requestId);
        reject(normalizeAgentError("claude", err));
      };

      const turn: PendingTurn = {
        requestId: opts.requestId,
        mode: opts.mode,
        sanitizer: opts.mode === "openui" ? new OpenUiStreamSanitizer() : undefined,
        onDelta: opts.onDelta,
        emittedAnyDelta: false,
        fullText: "",
        resolve: finishResolve,
        reject: finishReject,
      };

      proc.stderr?.setEncoding("utf8");
      proc.stderr?.on("data", (d: string) => {
        stderr += d;
      });

      if (proc.stdout) {
        const rl = readline.createInterface({ input: proc.stdout, crlfDelay: Infinity });
        rl.on("line", (line) => {
          const trimmed = line.trim();
          if (!trimmed) return;
          let msg: Record<string, any>;
          try {
            msg = JSON.parse(trimmed) as Record<string, any>;
          } catch {
            return;
          }
          if (!this.rootSessionId && typeof msg.session_id === "string" && msg.session_id) {
            this.rootSessionId = msg.session_id;
          }
          if (msg.type === "control_request") {
            this.handleControlRequest(proc, msg);
            return;
          }
          this.processStreamEvent(msg, turn);
        });
      }

      proc.on("error", (err) => finishReject(err));
      proc.on("close", (code) => {
        if (!settled) {
          const detail = stderr.trim() || `claude process exited with code ${code ?? "unknown"}`;
          finishReject(new Error(detail));
        }
      });

      const payload = JSON.stringify({
        type: "user",
        message: {
          role: "user",
          content: [{ type: "text", text: opts.prompt }],
        },
      });
      proc.stdin?.write(`${payload}\n`);
      // Keep stdin open when interactive approvals are enabled so control_response can be written back
      if (!this.isInteractiveApprovalsEnabled()) {
        proc.stdin?.end();
      }
    });
  }

  private processStreamEvent(msg: Record<string, any>, turn: PendingTurn): boolean {
    if (msg.type === "stream_event") {
      const delta = msg.event?.delta;
      if (delta?.type === "text_delta" && typeof delta.text === "string") {
        this.emitText(turn, delta.text);
      }
      return false;
    }

    if (msg.type === "assistant" && !turn.emittedAnyDelta) {
      const blocks = msg.message?.content;
      if (Array.isArray(blocks)) {
        for (const block of blocks) {
          if (block?.type === "text" && typeof block.text === "string") {
            this.emitText(turn, block.text);
          }
        }
      }
      return false;
    }

    if (msg.type === "result") {
      if (msg.is_error) {
        const errText =
          typeof msg.result === "string" && msg.result.trim()
            ? msg.result
            : "Claude CLI returned an error result.";
        turn.reject(normalizeAgentError("claude", new Error(errText)));
        return true;
      }

      if (!turn.emittedAnyDelta && typeof msg.result === "string" && msg.result) {
        this.emitText(turn, msg.result);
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
      return true;
    }

    return false;
  }

  private emitText(turn: PendingTurn, rawText: string): void {
    turn.emittedAnyDelta = true;
    if (turn.sanitizer) {
      const cleaned = turn.sanitizer.push(rawText);
      if (cleaned) {
        turn.fullText += cleaned;
        turn.onDelta(cleaned);
      }
    } else {
      turn.fullText += rawText;
      turn.onDelta(rawText);
    }
  }
}
