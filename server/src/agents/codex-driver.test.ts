import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import readline from "node:readline";
import { describe, expect, it } from "vitest";
import { CodexAppServerDriver } from "./codex-driver.js";
import type { SpawnedProcess } from "./types.js";

function createMockCodexAppServer() {
  const emitter = new EventEmitter();
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  const stderr = new PassThrough();

  const received: any[] = [];
  const proc = Object.assign(emitter, {
    pid: 54321,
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

  const send = (msg: unknown) => {
    stdout.write(`${JSON.stringify(msg)}\n`);
  };

  let threadCounter = 0;
  let turnCounter = 0;

  const rl = readline.createInterface({ input: stdin, crlfDelay: Infinity });
  rl.on("line", (line) => {
    const msg = JSON.parse(line);
    received.push(msg);

    if (msg.method === "initialize") {
      send({ jsonrpc: "2.0", id: msg.id, result: { userAgent: "codex-test" } });
    } else if (msg.method === "thread/start") {
      threadCounter += 1;
      const id = threadCounter === 1 ? "thread_root" : `thread_${threadCounter}`;
      send({ jsonrpc: "2.0", id: msg.id, result: { thread: { id } } });
    } else if (msg.method === "thread/fork") {
      send({
        jsonrpc: "2.0",
        id: msg.id,
        error: { code: -32000, message: `no rollout found for thread id ${msg.params?.threadId}` },
      });
    } else if (msg.method === "turn/start") {
      turnCounter += 1;
      const turnId = `turn_${turnCounter}`;
      const threadId = msg.params.threadId as string;
      send({ jsonrpc: "2.0", id: msg.id, result: { turn: { id: turnId, status: "inProgress" } } });

      // Simulate an unsolicited write approval request to verify driver declines it
      if (turnCounter === 1) {
        send({
          jsonrpc: "2.0",
          id: "srv_req_1",
          method: "item/fileChange/requestApproval",
          params: { threadId, turnId, itemId: "item_1" },
        });
      }

      if (msg.params.input?.[0]?.text?.includes("CANCEL_ME")) {
        return; // Keep turn open until cancelled
      }

      setTimeout(() => {
        send({
          jsonrpc: "2.0",
          method: "item/agentMessage/delta",
          params: {
            threadId,
            turnId,
            itemId: "msg_1",
            delta: threadId === "thread_root" ? 'root = Page("Codex Root", "", [], [])' : "Chat reply!",
          },
        });
        send({
          jsonrpc: "2.0",
          method: "turn/completed",
          params: { threadId, turn: { id: turnId, status: "completed", error: null } },
        });
      }, 5);
    } else if (msg.method === "turn/interrupt") {
      send({ jsonrpc: "2.0", id: msg.id, result: {} });
    }
  });

  return { proc, received };
}

describe("CodexAppServerDriver", () => {
  it("performs JSON-RPC handshake, streams deltas, declines write approvals, and forks threads", async () => {
    const mock = createMockCodexAppServer();
    const driver = new CodexAppServerDriver({ spawner: () => mock.proc });

    await driver.startSession({
      sessionId: "sess_codex",
      title: "PR #6443",
      sourceContext: "PR metadata",
    });

    const nodeDeltas: string[] = [];
    const rootRes = await driver.streamNode(
      {
        requestId: "req_1",
        nodeId: "root",
        isRoot: true,
        title: "Overview",
        prompt: "",
        context: "PR metadata",
      },
      (d) => nodeDeltas.push(d),
    );

    expect(rootRes.openUiSource).toBe('root = Page("Codex Root", "", [], [])');
    expect(nodeDeltas.join("")).toBe('root = Page("Codex Root", "", [], [])');

    // Verify read-only sandbox on thread/start AND decline response to fileChange approval
    const threadStart = mock.received.find((m) => m.method === "thread/start");
    expect(threadStart.params.sandbox).toBe("read-only");
    expect(threadStart.params.approvalPolicy).toBe("never");

    const approvalReply = mock.received.find((m) => m.id === "srv_req_1");
    expect(approvalReply?.result).toEqual({ decision: "decline" });

    // Stream chat -> starts a dedicated ephemeral chat thread (never calls thread/fork on ephemeral threads)
    const chatDeltas: string[] = [];
    const chatRes = await driver.streamChat(
      {
        requestId: "req_chat",
        messageId: "m1",
        activeNodeTitle: "Overview",
        activeNodeSource: rootRes.openUiSource,
        userMessage: "What is the biggest risk?",
        references: [],
        history: [],
      },
      (d) => chatDeltas.push(d),
    );
    expect(chatRes.content).toBe("Chat reply!");
    expect(mock.received.filter((m) => m.method === "thread/start").length).toBeGreaterThanOrEqual(2);
    expect(mock.received.some((m) => m.method === "thread/fork")).toBe(false);

    // Test turn/interrupt cancellation
    const cancelPromise = driver.streamNode(
      {
        requestId: "req_cancel",
        nodeId: "child_x",
        isRoot: false,
        title: "Slow",
        prompt: "CANCEL_ME",
        context: "CANCEL_ME",
      },
      () => {},
    );
    await new Promise((r) => setTimeout(r, 15));
    await driver.cancel("req_cancel");
    await expect(cancelPromise).rejects.toThrow(/cancelled/i);
    expect(mock.received.some((m) => m.method === "turn/interrupt")).toBe(true);

    await driver.dispose();
  });
});
