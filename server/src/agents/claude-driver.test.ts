import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import { ClaudeCliDriver } from "./claude-driver.js";
import type { SpawnedProcess } from "./types.js";

function createFakeProcess(): {
  proc: SpawnedProcess;
  stdinChunks: string[];
  emitStdoutLine: (obj: unknown) => void;
  emitStderr: (text: string) => void;
  close: (code?: number) => void;
} {
  const emitter = new EventEmitter();
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  const stderr = new PassThrough();
  const stdinChunks: string[] = [];

  stdin.setEncoding("utf8");
  stdin.on("data", (d: string) => {
    stdinChunks.push(d);
  });

  const proc = Object.assign(emitter, {
    pid: 12345,
    stdin,
    stdout,
    stderr,
    killed: false,
    kill() {
      proc.killed = true;
      proc.emit("close", 0);
      return true;
    },
  }) as SpawnedProcess;

  return {
    proc,
    stdinChunks,
    emitStdoutLine(obj: unknown) {
      stdout.write(`${JSON.stringify(obj)}\n`);
    },
    emitStderr(text: string) {
      stderr.write(text);
    },
    close(code = 0) {
      stdout.end();
      stderr.end();
      proc.emit("close", code);
    },
  };
}

describe("ClaudeCliDriver", () => {
  it("streams OpenUI token deltas on persistent root process and forks concurrent drill-downs", async () => {
    const spawned: Array<{ args: string[]; fake: ReturnType<typeof createFakeProcess> }> = [];
    const spawner = vi.fn((_cmd: string, args: string[]) => {
      const fake = createFakeProcess();
      spawned.push({ args, fake });
      return fake.proc;
    });

    const driver = new ClaudeCliDriver({ spawner });
    await driver.startSession({
      sessionId: "s1",
      title: "PR #6443",
      sourceContext: "PR metadata here",
    });

    // Verify minimal startup flags + stream-json + read-only disallowedTools flags
    expect(spawned).toHaveLength(1);
    expect(spawned[0]!.args).toContain("--strict-mcp-config");
    expect(spawned[0]!.args).toContain("--disable-slash-commands");
    expect(spawned[0]!.args).toContain("--include-partial-messages");
    expect(spawned[0]!.args).toContain("--disallowedTools");
    expect(spawned[0]!.args).toContain("Edit,Write,NotebookEdit");

    const deltas: string[] = [];
    const rootPromise = driver.streamNode(
      {
        requestId: "req_root",
        nodeId: "root",
        isRoot: true,
        title: "Overview",
        prompt: "",
        context: "PR metadata",
      },
      (d) => deltas.push(d),
    );

    const rootFake = spawned[0]!.fake;
    rootFake.emitStdoutLine({ type: "system", subtype: "init", session_id: "claude_sess_42" });
    rootFake.emitStdoutLine({
      type: "stream_event",
      event: { delta: { type: "text_delta", text: "```openui\nroot = Page(" } },
    });
    rootFake.emitStdoutLine({
      type: "stream_event",
      event: { delta: { type: "text_delta", text: '"Overview", "", [], [])\n```' } },
    });
    rootFake.emitStdoutLine({ type: "result", is_error: false, session_id: "claude_sess_42" });

    const rootRes = await rootPromise;
    expect(rootRes.openUiSource).toBe('root = Page("Overview", "", [], [])');
    expect(deltas.join("")).toBe('root = Page("Overview", "", [], [])');

    // Trigger drill-down -> should fork from claude_sess_42
    const childDeltas: string[] = [];
    const childPromise = driver.streamNode(
      {
        requestId: "req_child",
        nodeId: "child_1",
        isRoot: false,
        title: "Auth Middleware",
        prompt: "Explain JWT checks",
        context: "diff for auth.ts",
      },
      (d) => childDeltas.push(d),
    );

    expect(spawned).toHaveLength(2);
    expect(spawned[1]!.args).toContain("--resume");
    expect(spawned[1]!.args).toContain("claude_sess_42");
    expect(spawned[1]!.args).toContain("--fork-session");

    const forkFake = spawned[1]!.fake;
    forkFake.emitStdoutLine({
      type: "stream_event",
      event: { delta: { type: "text_delta", text: 'root = Page("Auth", "", [], [])' } },
    });
    forkFake.emitStdoutLine({ type: "result", is_error: false });

    const childRes = await childPromise;
    expect(childRes.openUiSource).toBe('root = Page("Auth", "", [], [])');
    expect(childDeltas.join("")).toBe('root = Page("Auth", "", [], [])');

    await driver.dispose();
  });

  it("surfaces CLI error results cleanly without crashing", async () => {
    const fake = createFakeProcess();
    const driver = new ClaudeCliDriver({ spawner: () => fake.proc });
    await driver.startSession({ sessionId: "s2", title: "Test", sourceContext: "ctx" });

    const p = driver.streamNode(
      {
        requestId: "req_err",
        nodeId: "root",
        isRoot: true,
        title: "Overview",
        prompt: "",
        context: "ctx",
      },
      () => {},
    );

    fake.emitStdoutLine({ type: "result", is_error: true, result: "401 Unauthorized" });
    await expect(p).rejects.toThrow(/authentication failed/i);
    await driver.dispose();
  });

  it("handles interactive stdio permission control_requests for reads and mutations when approvals are enabled", async () => {
    const spawned: Array<{ args: string[]; fake: ReturnType<typeof createFakeProcess> }> = [];
    const spawner = vi.fn((_cmd: string, args: string[]) => {
      const fake = createFakeProcess();
      spawned.push({ args, fake });
      return fake.proc;
    });

    const seenPrompts: Array<{ kind: string; toolName: string; isMutation: boolean; title: string; detail: string }> = [];
    const onApprovalRequest = vi.fn(async (prompt) => {
      seenPrompts.push({
        kind: prompt.kind,
        toolName: prompt.toolName,
        isMutation: prompt.isMutation,
        title: prompt.title,
        detail: prompt.detail,
      });
      return prompt.toolName === "Edit" ? ("deny" as const) : ("allow_once" as const);
    });

    const driver = new ClaudeCliDriver({ spawner });
    await driver.startSession({
      sessionId: "s_approve",
      title: "Repo review",
      sourceContext: "PR metadata",
      allowApprovals: true,
      onApprovalRequest,
    });

    // Interactive approvals enabled: --permission-prompt-tool stdio passed, no --disallowedTools
    expect(spawned).toHaveLength(1);
    expect(spawned[0]!.args).toContain("--permission-prompt-tool");
    expect(spawned[0]!.args).toContain("stdio");
    expect(spawned[0]!.args).not.toContain("--disallowedTools");

    // Finish root turn quickly to get rootSessionId
    const rootFake = spawned[0]!.fake;
    const rootP = driver.streamNode(
      {
        requestId: "req_r",
        nodeId: "root",
        isRoot: true,
        title: "Overview",
        prompt: "",
        context: "PR metadata",
      },
      () => {},
    );
    rootFake.emitStdoutLine({ type: "system", subtype: "init", session_id: "claude_sess_99" });
    rootFake.emitStdoutLine({
      type: "stream_event",
      event: { delta: { type: "text_delta", text: 'root = Page("Overview", "", [], [])' } },
    });
    rootFake.emitStdoutLine({ type: "result", is_error: false, session_id: "claude_sess_99" });
    await rootP;

    // Trigger chat turn (forked process) -> stdin must stay open to receive control_response
    const chatP = driver.streamChat(
      {
        requestId: "req_chat_approve",
        messageId: "m1",
        activeNodeTitle: "Overview",
        activeNodeSource: 'root = Page("Overview", "", [], [])',
        userMessage: "Check another folder and edit config",
        references: [],
        history: [],
      },
      () => {},
    );

    expect(spawned).toHaveLength(2);
    const forkFake = spawned[1]!.fake;
    expect(spawned[1]!.args).toContain("--permission-prompt-tool");
    expect(spawned[1]!.args).toContain("stdio");
    expect(forkFake.proc.stdin?.writableEnded).toBe(false);

    // 1. Claude requests Read outside cwd -> allowed
    forkFake.emitStdoutLine({
      type: "control_request",
      request_id: "ctrl_read_1",
      request: {
        subtype: "can_use_tool",
        tool_name: "Read",
        input: { file_path: "/srv/infra/config.yaml" },
      },
    });
    // 2. Claude requests Edit (mutation) -> denied
    forkFake.emitStdoutLine({
      type: "control_request",
      request_id: "ctrl_edit_2",
      request: {
        subtype: "can_use_tool",
        tool_name: "Edit",
        input: { file_path: "src/app.ts", old_string: "a", new_string: "b" },
      },
    });

    await new Promise((r) => setTimeout(r, 20));

    forkFake.emitStdoutLine({
      type: "stream_event",
      event: { delta: { type: "text_delta", text: "Inspected config.yaml; skipped edit." } },
    });
    forkFake.emitStdoutLine({ type: "result", is_error: false });

    const chatRes = await chatP;
    expect(chatRes.content).toBe("Inspected config.yaml; skipped edit.");
    expect(onApprovalRequest).toHaveBeenCalledTimes(2);
    expect(seenPrompts).toEqual([
      {
        kind: "read",
        toolName: "Read",
        isMutation: false,
        title: "Read access",
        detail: "/srv/infra/config.yaml",
      },
      {
        kind: "write",
        toolName: "Edit",
        isMutation: true,
        title: "Edit file",
        detail: "src/app.ts",
      },
    ]);

    const sentLines = forkFake.stdinChunks
      .join("")
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => JSON.parse(line));
    const allowResp = sentLines.find((m) => m.response?.request_id === "ctrl_read_1");
    const denyResp = sentLines.find((m) => m.response?.request_id === "ctrl_edit_2");

    expect(allowResp).toEqual({
      type: "control_response",
      response: {
        subtype: "success",
        request_id: "ctrl_read_1",
        response: {
          behavior: "allow",
          updatedInput: { file_path: "/srv/infra/config.yaml" },
        },
      },
    });
    expect(denyResp).toEqual({
      type: "control_response",
      response: {
        subtype: "success",
        request_id: "ctrl_edit_2",
        response: {
          behavior: "deny",
          message: "User denied this action in ShowMe.",
        },
      },
    });

    await driver.dispose();
  });
});
