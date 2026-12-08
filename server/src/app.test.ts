import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { AgentDriver } from "./agents/index.js";
import { createApp } from "./app.js";
import { SessionManager, ShowMeSession } from "./session-store.js";
import { loadFreeformPromptSource, loadLocalPathSource } from "./sources/index.js";
import { SessionRepository } from "./storage/index.js";

function createFakeDriver(): AgentDriver & { cancelSpy: ReturnType<typeof vi.fn> } {
  const cancelSpy = vi.fn(async () => {});
  return {
    id: "claude",
    cancelSpy,
    async checkAvailability() {
      return { driver: "claude", ok: true, version: "test" };
    },
    async startSession() {},
    async streamNode(req, onDelta) {
      const text = `root = Page("${req.title}", "Explained", [], [])`;
      onDelta(text.slice(0, 12));
      onDelta(text.slice(12));
      return { openUiSource: text };
    },
    async streamChat(req, onDelta) {
      if (req.userMessage.includes("english")) {
        const reply = [
          "Translated the view to English.",
          "<<<OPENUI_UPDATE>>>",
          'root = Page("English View", "Updated from chat", [], [])',
          "<<<END_OPENUI_UPDATE>>>",
        ].join("\n");
        onDelta(reply);
        return { content: reply };
      }
      if (req.userMessage.includes("aanraden")) {
        const reply = [
          "Kort advies:",
          "<<<CHAT_OPENUI>>>",
          'root = Page("Advies", "", [], [c1])',
          'c1 = Callout("info", "Tip", "Laat de hoofdpagina ongemoeid.")',
          "<<<END_CHAT_OPENUI>>>",
        ].join("\n");
        onDelta(reply);
        return { content: reply };
      }
      const reply = `Reply to: ${req.userMessage} (${req.references.length} refs)`;
      onDelta(reply);
      return { content: reply };
    },
    cancel: cancelSpy,
    async dispose() {},
  };
}

describe("Hono HTTP & SSE API", () => {
  it("serves session state, deduplicates drill-downs, handles chat refs, promotes branches, and streams SSE", async () => {
    const driver = createFakeDriver();
    const source = loadFreeformPromptSource("Explain OAuth");
    const session = new ShowMeSession({
      id: "sess_test",
      driver,
      initialTitle: source.title,
      initialSource: source.metadata,
      sourceLoader: async () => source,
    });
    await session.start();

    const manager = new SessionManager();
    manager.register(session);
    const app = createApp(manager);

    // 1. GET session state
    const getRes = await app.request("/api/sessions/sess_test");
    expect(getRes.status).toBe(200);
    const state = await getRes.json();
    expect(state.nodes.root.status).toBe("ready");
    expect(state.nodes.root.openUiSource).toContain('Page("Explain OAuth"');

    // 2. Drill-down + deduplication by triggerKey
    const d1 = await app.request("/api/sessions/sess_test/drilldown", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        parentNodeId: "root",
        triggerKey: "token-refresh",
        title: "Token Refresh",
      }),
    });
    expect(d1.status).toBe(201);
    const body1 = await d1.json();
    expect(body1.created).toBe(true);

    const d2 = await app.request("/api/sessions/sess_test/drilldown", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        parentNodeId: "root",
        triggerKey: "token-refresh",
        title: "Token Refresh",
      }),
    });
    expect(d2.status).toBe(200);
    const body2 = await d2.json();
    expect(body2.created).toBe(false);
    expect(body2.node.id).toBe(body1.node.id);

    // 3. Chat with block reference + promote to branch
    const chatRes = await app.request("/api/sessions/sess_test/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        activeNodeId: "root",
        message: "Is this retry safe?",
        references: [
          {
            nodeId: "root",
            nodeTitle: "Explain OAuth",
            blockId: "root:diff1",
            blockType: "CodeDiff",
            label: "src/auth.ts",
            excerpt: "+ retry()",
          },
        ],
      }),
    });
    expect(chatRes.status).toBe(201);
    const chatBody = await chatRes.json();
    await new Promise((r) => setTimeout(r, 20));

    const promoteRes = await app.request("/api/sessions/sess_test/promote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messageId: chatBody.assistantMessage.id }),
    });
    expect(promoteRes.status).toBe(201);
    const promoted = await promoteRes.json();
    expect(promoted.node.parentId).toBe("root");

    // 3b. Chat requesting a view edit updates active OpenUI node instead of leaking OpenUI into chat
    const editChatRes = await app.request("/api/sessions/sess_test/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        activeNodeId: "root",
        message: "make it english",
        references: [],
      }),
    });
    expect(editChatRes.status).toBe(201);
    const editChatBody = await editChatRes.json();
    await new Promise((r) => setTimeout(r, 20));

    const updatedState = await (await app.request("/api/sessions/sess_test")).json();
    expect(updatedState.nodes.root.openUiSource).toBe(
      'root = Page("English View", "Updated from chat", [], [])',
    );
    expect(updatedState.nodes.root.snapshots).toHaveLength(2);
    expect(updatedState.nodes.root.snapshots[0].label).toBe("Initial view");
    expect(updatedState.nodes.root.snapshots[1].label).toBe("Chat edit: make it english");
    expect(updatedState.nodes.root.activeSnapshotId).toBe(updatedState.nodes.root.snapshots[1].id);

    // 3b-ii. Restore previous UI snapshot non-destructively, then step forward to latest
    const snap1Id = updatedState.nodes.root.snapshots[0].id as string;
    const snap2Id = updatedState.nodes.root.snapshots[1].id as string;
    const restorePrevRes = await app.request("/api/sessions/sess_test/restore-snapshot", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nodeId: "root", snapshotId: snap1Id }),
    });
    expect(restorePrevRes.status).toBe(200);
    const restoredPrev = await restorePrevRes.json();
    expect(restoredPrev.node.openUiSource).toContain('Page("Explain OAuth"');
    expect(restoredPrev.node.activeSnapshotId).toBe(snap1Id);
    expect(restoredPrev.node.snapshots).toHaveLength(2);

    const restoreNextRes = await app.request("/api/sessions/sess_test/restore-snapshot", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nodeId: "root", snapshotId: snap2Id }),
    });
    expect(restoreNextRes.status).toBe(200);
    expect((await restoreNextRes.json()).node.openUiSource).toBe(
      'root = Page("English View", "Updated from chat", [], [])',
    );

    const editReply = updatedState.messages.find(
      (m: any) => m.id === editChatBody.assistantMessage.id,
    );
    expect(editReply.content).toBe("Translated the view to English.");
    expect(editReply.content).not.toContain("root = Page");

    // 3c. Chat question returning <<<CHAT_OPENUI>>> renders inline in chat without modifying active node
    const inlineUiChatRes = await app.request("/api/sessions/sess_test/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        activeNodeId: "root",
        message: "wat zou je aanraden?",
        references: [],
      }),
    });
    expect(inlineUiChatRes.status).toBe(201);
    const inlineUiBody = await inlineUiChatRes.json();
    await new Promise((r) => setTimeout(r, 20));

    const afterInlineState = await (await app.request("/api/sessions/sess_test")).json();
    // Active page remains untouched
    expect(afterInlineState.nodes.root.openUiSource).toBe(
      'root = Page("English View", "Updated from chat", [], [])',
    );
    const inlineReply = afterInlineState.messages.find(
      (m: any) => m.id === inlineUiBody.assistantMessage.id,
    );
    expect(inlineReply.content).toBe("Kort advies:");
    expect(inlineReply.openUiSource).toContain('Callout("info", "Tip"');

    // 4. Add a second independent root item to the exploration tree
    const addRootRes = await app.request("/api/sessions/sess_test/roots", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        target: "Explain React Router useBlocker",
      }),
    });
    expect(addRootRes.status).toBe(201);
    const addedRoot = await addRootRes.json();
    expect(addedRoot.node.parentId).toBeNull();
    await new Promise((r) => setTimeout(r, 20));

    const multiRootState = await (await app.request("/api/sessions/sess_test")).json();
    expect(multiRootState.rootNodeIds).toEqual(["root", addedRoot.node.id]);
    expect(multiRootState.nodes[addedRoot.node.id].status).toBe("ready");
    expect(multiRootState.nodes[addedRoot.node.id].openUiSource).toContain(
      'Page("Explain React Router useBlocker"',
    );

    // 5. Cancel endpoint
    const cancelRes = await app.request("/api/sessions/sess_test/cancel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requestId: "req_abc" }),
    });
    expect(cancelRes.status).toBe(200);
    expect(driver.cancelSpy).toHaveBeenCalledWith("req_abc");

    // 5. SSE stream emits initial session.snapshot
    const controller = new AbortController();
    const sseRes = await app.request("/api/sessions/sess_test/events", {
      signal: controller.signal,
    });
    expect(sseRes.status).toBe(200);
    const reader = sseRes.body!.getReader();
    const firstChunk = await reader.read();
    const text = new TextDecoder().decode(firstChunk.value);
    expect(text).toContain('"type":"session.snapshot"');
    controller.abort();
    await reader.cancel().catch(() => {});
    await manager.disposeAll();
  });

  it("supports creating, listing, renaming (with 409 conflict), hydrating from disk, and deleting sessions via REST", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "showme-app-test-"));
    try {
      const repo = new SessionRepository(tmpDir);
      const driver = createFakeDriver();
      const manager = new SessionManager({
        repository: repo,
        driverFactory: async () => driver,
      });
      const app = createApp(manager);

      // 1. Create a named session via POST /api/sessions
      const create1 = await app.request("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target: "Topic One", name: "first-session" }),
      });
      expect(create1.status).toBe(201);
      const s1 = (await create1.json()).session;
      expect(s1.name).toBe("first-session");

      // 2. Create an unnamed session
      const create2 = await app.request("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target: "Topic Two" }),
      });
      expect(create2.status).toBe(201);
      const s2 = (await create2.json()).session;
      expect(s2.name).toBeUndefined();

      // 3. Duplicate rename returns 409 Conflict
      const conflictRes = await app.request(`/api/sessions/${s2.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "FIRST-SESSION" }),
      });
      expect(conflictRes.status).toBe(409);

      // 4. Valid rename persists
      const renameRes = await app.request(`/api/sessions/${s2.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "second-session" }),
      });
      expect(renameRes.status).toBe(200);
      expect((await renameRes.json()).session.name).toBe("second-session");

      // 5. Simulate server restart with a fresh SessionManager -> hydrates from disk
      await manager.disposeAll();
      const freshManager = new SessionManager({
        repository: repo,
        driverFactory: async () => driver,
      });
      const freshApp = createApp(freshManager);

      const listRes = await freshApp.request("/api/sessions");
      expect(listRes.status).toBe(200);
      const listBody = await listRes.json();
      expect(listBody.sessions).toHaveLength(2);

      // Hydrate by custom name on GET /api/sessions/:id
      const hydratedRes = await freshApp.request("/api/sessions/second-session");
      expect(hydratedRes.status).toBe(200);
      expect((await hydratedRes.json()).id).toBe(s2.id);

      // Delete session removes from disk and list
      const delRes = await freshApp.request(`/api/sessions/${s1.id}`, { method: "DELETE" });
      expect(delRes.status).toBe(200);

      const listAfter = await (await freshApp.request("/api/sessions")).json();
      expect(listAfter.sessions.map((x: any) => x.id)).toEqual([s2.id]);

      await freshManager.disposeAll();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("supports CORS/PNA health probing, 1-click userscript serving, and strict GitHub-PR-only GET /open auto-resume & new session redirects", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "showme-open-test-"));
    try {
      const repo = new SessionRepository(tmpDir);
      const driver = createFakeDriver();
      const prUrl = "https://github.com/acme-dev/demo-app/pull/6443";
      const manager = new SessionManager({
        repository: repo,
        driverFactory: async () => driver,
        rootSourceResolver: async (req) => ({
          title: `PR: ${req.target}`,
          metadata: {
            kind: "github-pr",
            url: prUrl,
            owner: "acme-dev",
            repo: "demo-app",
            number: 6443,
            title: "Test PR",
          },
          stage1PromptContext: "PR metadata",
          getDrilldownContext: async () => "PR diff",
        }),
      });
      const app = createApp(manager);

      // 1. Health endpoint returns CORS + Private Network Access headers on GET and OPTIONS
      const optRes = await app.request("/api/health", { method: "OPTIONS" });
      expect(optRes.status).toBe(204);
      expect(optRes.headers.get("Access-Control-Allow-Origin")).toBe("*");
      expect(optRes.headers.get("Access-Control-Allow-Private-Network")).toBe("true");

      const healthRes = await app.request("/api/health");
      expect(healthRes.status).toBe(200);
      expect(healthRes.headers.get("Access-Control-Allow-Origin")).toBe("*");
      expect(healthRes.headers.get("Access-Control-Allow-Private-Network")).toBe("true");

      // 2. Userscript route serves valid ==UserScript== with JS content-type
      const scriptRes = await app.request("/showme-github.user.js");
      expect(scriptRes.status).toBe(200);
      expect(scriptRes.headers.get("Content-Type")).toContain("application/javascript");
      const scriptBody = await scriptRes.text();
      expect(scriptBody).toContain("==UserScript==");
      expect(scriptBody).toContain("@match        https://github.com/*");

      // 3. Rejects local filesystem paths, non-https URLs, and localhost/private hosts with 400
      for (const badTarget of [
        "",
        "C:\\Users\\me\\secret.txt",
        "/etc/passwd",
        "file:///etc/passwd",
        "http://example.com/plain",
        "https://127.0.0.1:4173/api/health",
        "https://localhost/admin",
        "https://192.168.1.1/router",
        "https://169.254.169.254/latest/meta-data/",
      ]) {
        const badRes = await app.request(`/open?url=${encodeURIComponent(badTarget)}`);
        expect(badRes.status).toBe(400);
      }

      // 3b. Public https:// web page redirects to confirmation screen WITHOUT creating a session (CSRF-safe)
      const webOpen = await app.request(
        `/open?url=${encodeURIComponent("https://news.ycombinator.com/item?id=123")}&agent=codex`,
      );
      expect(webOpen.status).toBe(302);
      expect(webOpen.headers.get("Location")).toBe(
        "/?confirmUrl=https%3A%2F%2Fnews.ycombinator.com%2Fitem%3Fid%3D123&agent=codex",
      );
      expect(await manager.listSummaries()).toHaveLength(0);

      // 3c. Android PWA Web Share Target passes URL inside `text` param
      const sharedOpen = await app.request(
        `/open?text=${encodeURIComponent("Interesting article https://news.ycombinator.com/item?id=999.")}`,
      );
      expect(sharedOpen.status).toBe(302);
      expect(sharedOpen.headers.get("Location")).toBe(
        "/?confirmUrl=https%3A%2F%2Fnews.ycombinator.com%2Fitem%3Fid%3D999",
      );

      // Rejects invalid agent query param
      const badAgentRes = await app.request(
        `/open?url=${encodeURIComponent(prUrl)}&agent=unknown`,
      );
      expect(badAgentRes.status).toBe(400);

      // 4. First GET /open creates a new session and redirects 302 to /?session=<id>
      const firstOpen = await app.request(`/open?url=${encodeURIComponent(`${prUrl}/files`)}`);
      expect(firstOpen.status).toBe(302);
      const firstLocation = firstOpen.headers.get("Location");
      expect(firstLocation).toMatch(/^\/\?session=sess_[a-f0-9]+$/);
      const firstId = new URL(firstLocation!, "http://127.0.0.1").searchParams.get("session")!;
      await new Promise((r) => setTimeout(r, 30));

      // 5. Second GET /open auto-resumes existing session without creating a duplicate
      const secondOpen = await app.request(`/open?url=${encodeURIComponent(prUrl)}`);
      expect(secondOpen.status).toBe(302);
      expect(secondOpen.headers.get("Location")).toBe(`/?session=${firstId}`);

      // 6. Auto-resume also works after server restart (hydrating from disk repository)
      await manager.disposeAll();
      const freshManager = new SessionManager({
        repository: repo,
        driverFactory: async () => driver,
      });
      const freshApp = createApp(freshManager);
      const resumedFromDisk = await freshApp.request(`/open?url=${encodeURIComponent(prUrl)}`);
      expect(resumedFromDisk.status).toBe(302);
      expect(resumedFromDisk.headers.get("Location")).toBe(`/?session=${firstId}`);

      // 7. Passing &new=1 forces a brand-new session
      const forcedNew = await freshApp.request(
        `/open?url=${encodeURIComponent(prUrl)}&new=1&agent=claude`,
      );
      expect(forcedNew.status).toBe(302);
      const newId = new URL(forcedNew.headers.get("Location")!, "http://127.0.0.1").searchParams.get(
        "session",
      )!;
      expect(newId).not.toBe(firstId);

      await freshManager.disposeAll();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("retries failed child/root nodes and failed chat replies in place via /retry-node and /retry-chat", async () => {
    let failNextChild = true;
    let failNextChat = true;
    const flakyDriver: AgentDriver = {
      id: "claude",
      async checkAvailability() {
        return { driver: "claude", ok: true };
      },
      async startSession() {},
      async streamNode(req, onDelta) {
        if (!req.isRoot && failNextChild) {
          failNextChild = false;
          throw new Error("Claude CLI returned an error result.");
        }
        const text = `root = Page("${req.title}", "Recovered", [], [])`;
        onDelta(text);
        return { openUiSource: text };
      },
      async streamChat(req, onDelta) {
        if (failNextChat) {
          failNextChat = false;
          throw new Error("Claude CLI returned an error result.");
        }
        const reply = `Recovered answer for: ${req.userMessage}`;
        onDelta(reply);
        return { content: reply };
      },
      async cancel() {},
      async dispose() {},
    };

    const source = loadFreeformPromptSource("Retry test");
    const session = new ShowMeSession({
      id: "sess_retry",
      driver: flakyDriver,
      initialTitle: source.title,
      initialSource: source.metadata,
      sourceLoader: async () => source,
    });
    await session.start();

    const manager = new SessionManager();
    manager.register(session);
    const app = createApp(manager);

    // 1. Trigger a child drill-down that fails on first attempt
    const ddRes = await app.request("/api/sessions/sess_retry/drilldown", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        parentNodeId: "root",
        triggerKey: "compare-models",
        title: "Modellen vergelijken",
      }),
    });
    expect(ddRes.status).toBe(201);
    const childId = (await ddRes.json()).node.id as string;
    await new Promise((r) => setTimeout(r, 25));

    const failedState = await (await app.request("/api/sessions/sess_retry")).json();
    expect(failedState.nodes[childId].status).toBe("error");
    expect(failedState.nodes[childId].error).toContain("Claude CLI returned an error result.");

    // Retry child node -> succeeds in place
    const retryNodeRes = await app.request("/api/sessions/sess_retry/retry-node", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nodeId: childId }),
    });
    expect(retryNodeRes.status).toBe(200);
    await new Promise((r) => setTimeout(r, 25));

    const recoveredState = await (await app.request("/api/sessions/sess_retry")).json();
    expect(recoveredState.nodes[childId].status).toBe("ready");
    expect(recoveredState.nodes[childId].error).toBeUndefined();
    expect(recoveredState.nodes[childId].openUiSource).toContain("Recovered");

    // 2. Trigger a chat reply that fails on first attempt
    const chatRes = await app.request("/api/sessions/sess_retry/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        activeNodeId: childId,
        message: "ben je er?",
        references: [],
      }),
    });
    expect(chatRes.status).toBe(201);
    const assistantMsgId = (await chatRes.json()).assistantMessage.id as string;
    await new Promise((r) => setTimeout(r, 25));

    const failedChatState = await (await app.request("/api/sessions/sess_retry")).json();
    const failedMsg = failedChatState.messages.find((m: any) => m.id === assistantMsgId);
    expect(failedMsg.status).toBe("error");

    // Retry chat reply -> succeeds in place
    const retryChatRes = await app.request("/api/sessions/sess_retry/retry-chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messageId: assistantMsgId, activeNodeId: childId }),
    });
    expect(retryChatRes.status).toBe(200);
    await new Promise((r) => setTimeout(r, 25));

    const recoveredChatState = await (await app.request("/api/sessions/sess_retry")).json();
    const recoveredMsg = recoveredChatState.messages.find((m: any) => m.id === assistantMsgId);
    expect(recoveredMsg.status).toBe("ready");
    expect(recoveredMsg.error).toBeUndefined();
    expect(recoveredMsg.content).toBe("Recovered answer for: ben je er?");

    await manager.disposeAll();
  });

  it("blocks local filesystem paths on /api/sessions and /roots when allowLocalPaths is false and injects dynamic origin into /showme-github.user.js", async () => {
    const driver = createFakeDriver();
    const manager = new SessionManager({
      driverFactory: async () => driver,
      allowLocalPaths: false,
    });
    const app = createApp(manager);

    // 1. Local paths are rejected with 400 on POST /api/sessions
    for (const localTarget of ["./package.json", "/etc/passwd", "C:\\Windows\\win.ini", "~/secret"]) {
      const res = await app.request("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target: localTarget }),
      });
      expect(res.status).toBe(400);
      expect((await res.json()).error).toMatch(/disabled/i);
    }

    // 2. Freeform prompts still succeed, and adding a local-path root is rejected with 400
    const createdRes = await app.request("/api/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ target: "Explain HTTP/3 QUIC" }),
    });
    expect(createdRes.status).toBe(201);
    const createdId = (await createdRes.json()).session.id as string;

    const badRootRes = await app.request(`/api/sessions/${createdId}/roots`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ target: "./README.md" }),
    });
    expect(badRootRes.status).toBe(400);
    expect((await badRootRes.json()).error).toMatch(/disabled/i);

    // 3. Dynamic userscript origin via X-Forwarded-Proto + Host (Tailscale Serve / reverse proxy)
    const proxiedScriptRes = await app.request("/showme-github.user.js", {
      headers: {
        "X-Forwarded-Proto": "https",
        Host: "showme.my-tailnet.ts.net",
      },
    });
    expect(proxiedScriptRes.status).toBe(200);
    const proxiedText = await proxiedScriptRes.text();
    expect(proxiedText).toContain('const DEFAULT_SERVER_URL = "https://showme.my-tailnet.ts.net";');
    expect(proxiedText).toContain("// @connect      showme.my-tailnet.ts.net");

    // 4. Explicit publicUrl option takes precedence over request headers
    const overrideApp = createApp(manager, { publicUrl: "https://custom.tailnet.ts.net/ignored-path" });
    const overrideRes = await overrideApp.request("/showme-github.user.js", {
      headers: { Host: "127.0.0.1:4173" },
    });
    const overrideText = await overrideRes.text();
    expect(overrideText).toContain('const DEFAULT_SERVER_URL = "https://custom.tailnet.ts.net";');
    expect(overrideText).toContain("// @connect      custom.tailnet.ts.net");

    await manager.disposeAll();
  });

  it("queues interactive approvals, resolves via POST /approvals/:approvalId, caches allow_session, and auto-denies when allowLocalPaths is false", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "showme-approvals-"));
    const repository = new SessionRepository(tmpDir);
    let capturedHandler:
      | ((prompt: {
          kind: "read" | "command" | "write" | "network" | "permission";
          toolName: string;
          title: string;
          detail: string;
          isMutation: boolean;
          sessionScopeKey?: string;
        }) => Promise<"allow_once" | "allow_session" | "deny">)
      | undefined;
    let capturedAllowApprovals: boolean | undefined;

    const approvalDriver: AgentDriver = {
      id: "claude",
      async checkAvailability() {
        return { driver: "claude", ok: true, version: "test" };
      },
      async startSession(ctx) {
        capturedAllowApprovals = ctx.allowApprovals;
        capturedHandler = ctx.onApprovalRequest;
      },
      async streamNode(req, onDelta) {
        const text = `root = Page("${req.title}", "Ready", [], [])`;
        onDelta(text);
        return { openUiSource: text };
      },
      async streamChat(req, onDelta) {
        const d1 = await capturedHandler?.({
          kind: "read",
          toolName: "Read",
          title: "Read access",
          detail: "/srv/infra/pulumi.yaml",
          isMutation: false,
          sessionScopeKey: "read:/srv/infra/pulumi.yaml",
        });
        // Second identical request should hit the session approval cache immediately
        const d2 = await capturedHandler?.({
          kind: "read",
          toolName: "Read",
          title: "Read access",
          detail: "/srv/infra/pulumi.yaml",
          isMutation: false,
          sessionScopeKey: "read:/srv/infra/pulumi.yaml",
        });
        const reply = `Decisions: ${d1},${d2} (${req.userMessage})`;
        onDelta(reply);
        return { content: reply };
      },
      async cancel() {},
      async dispose() {},
    };

    const source = loadFreeformPromptSource("Inspect infra");
    const session = new ShowMeSession({
      id: "sess_approvals",
      driver: approvalDriver,
      initialTitle: source.title,
      initialSource: source.metadata,
      sourceLoader: async () => source,
      repository,
      allowLocalPaths: true,
    });
    await session.start();
    expect(capturedAllowApprovals).toBe(true);

    const manager = new SessionManager({ repository, allowLocalPaths: true });
    manager.register(session);
    const app = createApp(manager);

    const events: any[] = [];
    const unsubscribe = session.subscribe((evt) => events.push(evt));

    const chatRes = await app.request("/api/sessions/sess_approvals/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        activeNodeId: "root",
        message: "Check pulumi",
        references: [],
      }),
    });
    expect(chatRes.status).toBe(201);
    const assistantId = (await chatRes.json()).assistantMessage.id as string;

    // Wait for approval.requested event
    await new Promise((r) => setTimeout(r, 20));
    const liveState = await (await app.request("/api/sessions/sess_approvals")).json();
    expect(liveState.pendingApprovals).toHaveLength(1);
    const approvalId = liveState.pendingApprovals[0].id as string;

    // Disk persistence should not write transient pendingApprovals
    const diskState = await repository.load("sess_approvals");
    expect(diskState?.pendingApprovals).toBeUndefined();

    // Approve for session -> resolves first and auto-allows second cached call
    const resolveRes = await app.request(
      `/api/sessions/sess_approvals/approvals/${approvalId}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision: "allow_session" }),
      },
    );
    expect(resolveRes.status).toBe(200);

    await new Promise((r) => setTimeout(r, 25));
    const doneState = await (await app.request("/api/sessions/sess_approvals")).json();
    expect(doneState.pendingApprovals ?? []).toEqual([]);
    const reply = doneState.messages.find((m: any) => m.id === assistantId);
    expect(reply.content).toBe("Decisions: allow_session,allow_session (Check pulumi)");
    expect(events.filter((e) => e.type === "approval.requested")).toHaveLength(1);
    expect(events.filter((e) => e.type === "approval.resolved")).toHaveLength(1);

    // Resolving an unknown approval returns 404
    const missingRes = await app.request(
      `/api/sessions/sess_approvals/approvals/${approvalId}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision: "deny" }),
      },
    );
    expect(missingRes.status).toBe(404);
    unsubscribe();

    // When allowLocalPaths is false, requestApproval immediately auto-denies
    const lockedSession = new ShowMeSession({
      id: "sess_locked",
      driver: createFakeDriver(),
      initialTitle: source.title,
      initialSource: source.metadata,
      sourceLoader: async () => source,
      allowLocalPaths: false,
    });
    const denied = await lockedSession.requestApproval({
      kind: "write",
      toolName: "Edit",
      title: "Edit file",
      detail: "src/app.ts",
      isMutation: true,
    });
    expect(denied).toBe("deny");

    await manager.disposeAll();
    await lockedSession.dispose();
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("serves session-scoped local image assets securely and blocks traversal, non-images, oversized files, and disabled/web sessions", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "showme-asset-test-"));
    const outsideDir = await fs.mkdtemp(path.join(os.tmpdir(), "showme-asset-outside-"));
    try {
      await fs.mkdir(path.join(tmpDir, "docs"), { recursive: true });
      const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      await fs.writeFile(path.join(tmpDir, "docs", "arch.png"), pngBytes);
      await fs.writeFile(
        path.join(tmpDir, "docs", "diagram.svg"),
        '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>',
        "utf8",
      );
      await fs.writeFile(path.join(tmpDir, ".env"), "SECRET=123\n", "utf8");
      await fs.writeFile(path.join(outsideDir, "escape.png"), pngBytes);

      const loaded = await loadLocalPathSource(tmpDir);
      const session = new ShowMeSession({
        id: "sess_local_assets",
        driver: createFakeDriver(),
        initialTitle: loaded.title,
        initialSource: loaded.metadata,
        sourceLoader: async () => loaded,
      });
      await session.start();

      const webSession = new ShowMeSession({
        id: "sess_web_assets",
        driver: createFakeDriver(),
        initialTitle: "Example",
        initialSource: {
          kind: "web-url",
          url: "https://example.com/article",
          hostname: "example.com",
        },
        sourceLoader: async () => ({
          title: "Example",
          metadata: {
            kind: "web-url",
            url: "https://example.com/article",
            hostname: "example.com",
          },
          stage1PromptContext: "Example text",
          stage2Promise: Promise.resolve(),
          workingDirectory: tmpDir,
          getDrilldownContext: async () => "Example",
        }),
      });
      await webSession.start();

      const manager = new SessionManager({ allowLocalPaths: true });
      manager.register(session);
      manager.register(webSession);
      const app = createApp(manager);

      // 1. Valid PNG
      const pngRes = await app.request("/api/sessions/sess_local_assets/asset?path=docs/arch.png");
      expect(pngRes.status).toBe(200);
      expect(pngRes.headers.get("content-type")).toBe("image/png");
      expect(pngRes.headers.get("x-content-type-options")).toBe("nosniff");
      expect(Buffer.from(await pngRes.arrayBuffer())).toEqual(pngBytes);

      // 2. Valid SVG includes sandbox CSP
      const svgRes = await app.request(
        "/api/sessions/sess_local_assets/asset?path=docs/diagram.svg",
      );
      expect(svgRes.status).toBe(200);
      expect(svgRes.headers.get("content-type")).toBe("image/svg+xml");
      expect(svgRes.headers.get("content-security-policy")).toBe("default-src 'none'; sandbox");

      // 3. Traversal & absolute paths blocked
      const travRes = await app.request(
        "/api/sessions/sess_local_assets/asset?path=../escape.png",
      );
      expect(travRes.status).toBe(403);

      const absRes = await app.request(
        `/api/sessions/sess_local_assets/asset?path=${encodeURIComponent(path.join(outsideDir, "escape.png"))}`,
      );
      expect(absRes.status).toBe(403);

      // 4. Non-image files blocked with 415
      const envRes = await app.request("/api/sessions/sess_local_assets/asset?path=.env");
      expect(envRes.status).toBe(415);

      // 5. Missing image returns 404
      const missingRes = await app.request(
        "/api/sessions/sess_local_assets/asset?path=docs/nope.png",
      );
      expect(missingRes.status).toBe(404);

      // 6. Oversized image (> 10 MiB) returns 413
      const hugePath = path.join(tmpDir, "docs", "huge.png");
      await fs.writeFile(hugePath, Buffer.alloc(10 * 1024 * 1024 + 16));
      const hugeRes = await app.request("/api/sessions/sess_local_assets/asset?path=docs/huge.png");
      expect(hugeRes.status).toBe(413);

      // 7. Web-URL session cannot serve local files
      const webRes = await app.request("/api/sessions/sess_web_assets/asset?path=docs/arch.png");
      expect(webRes.status).toBe(403);

      // 8. Symlink escape blocked (when OS permits symlink creation)
      const symlinkPath = path.join(tmpDir, "docs", "link.png");
      let symlinkCreated = false;
      try {
        await fs.symlink(path.join(outsideDir, "escape.png"), symlinkPath);
        symlinkCreated = true;
      } catch {
        // Windows without Developer Mode may disallow symlinks
      }
      if (symlinkCreated) {
        const symRes = await app.request(
          "/api/sessions/sess_local_assets/asset?path=docs/link.png",
        );
        expect(symRes.status).toBe(403);
      }

      // 9. When allowLocalPaths is false, local asset serving is blocked with 403
      const lockedManager = new SessionManager({ allowLocalPaths: false });
      lockedManager.register(session);
      const lockedApp = createApp(lockedManager);
      const lockedRes = await lockedApp.request(
        "/api/sessions/sess_local_assets/asset?path=docs/arch.png",
      );
      expect(lockedRes.status).toBe(403);

      await manager.disposeAll();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
      await fs.rm(outsideDir, { recursive: true, force: true });
    }
  });
});
