import { describe, expect, it, vi } from "vitest";
import type { SessionState } from "@showme/shared";
import type { AgentDriver } from "./agents/index.js";
import { ShowMeSession } from "./session-store.js";
import { loadFreeformPromptSource } from "./sources/index.js";

function makePersistedState(): SessionState {
  const now = "2026-11-26T10:00:00.000Z";
  return {
    id: "sess_saved",
    name: "auth-review",
    driver: "claude",
    title: "PR #6443: Auth Refactor",
    source: {
      kind: "prompt",
      prompt: "Explain auth refactor",
    },
    stage2Status: "idle",
    rootNodeId: "root",
    rootNodeIds: ["root"],
    nodes: {
      root: {
        id: "root",
        parentId: null,
        childIds: [],
        title: "PR #6443: Auth Refactor",
        prompt: "",
        openUiSource: 'root = Page("PR #6443: Auth Refactor", "Saved summary", [], [])',
        status: "ready",
        source: { kind: "prompt", prompt: "Explain auth refactor" },
        createdAt: now,
        updatedAt: now,
      },
    },
    messages: [],
    createdAt: now,
    updatedAt: now,
  };
}

describe("ShowMeSession lazy rehydration & persistence hooks", () => {
  it("restores saved state with zero driver/source calls, then lazily rehydrates on drill-down and chat", async () => {
    const startSessionSpy = vi.fn(async () => {});
    const streamNodeSpy = vi.fn(async (req, onDelta) => {
      const out = `root = Page("${req.title}", "Rehydrated", [], [])`;
      onDelta(out);
      return { openUiSource: out };
    });
    const streamChatSpy = vi.fn(async (req, onDelta) => {
      const out = `Answer to: ${req.userMessage}`;
      onDelta(out);
      return { content: out };
    });

    const fakeDriver: AgentDriver = {
      id: "claude",
      async checkAvailability() {
        return { driver: "claude", ok: true };
      },
      startSession: startSessionSpy,
      streamNode: streamNodeSpy,
      streamChat: streamChatSpy,
      async cancel() {},
      async dispose() {},
    };

    const driverFactory = vi.fn(async () => fakeDriver);
    const rootSourceResolver = vi.fn(async (req) => loadFreeformPromptSource(req.target));
    const persistedSnapshots: SessionState[] = [];

    const session = ShowMeSession.fromPersisted(makePersistedState(), {
      driverFactory,
      rootSourceResolver,
      onPersist: (st) => {
        persistedSnapshots.push(st);
      },
    });

    // Read-only inspection triggers zero external calls
    expect(session.getState().nodes.root?.openUiSource).toContain("Saved summary");
    expect(driverFactory).not.toHaveBeenCalled();
    expect(rootSourceResolver).not.toHaveBeenCalled();

    // First interactive drill-down lazily rehydrates both source & driver and persists result
    const dd = await session.drilldown({
      parentNodeId: "root",
      triggerKey: "tokens",
      title: "Token Refresh",
    });
    await new Promise((r) => setTimeout(r, 25));

    expect(driverFactory).toHaveBeenCalledTimes(1);
    expect(rootSourceResolver).toHaveBeenCalledTimes(1);
    expect(startSessionSpy).toHaveBeenCalledTimes(1);
    expect(session.getState().nodes[dd.node.id]?.status).toBe("ready");

    // Follow-up chat reuses the already-rehydrated driver
    await session.sendChat({
      activeNodeId: "root",
      message: "Any race conditions?",
      references: [],
    });
    await new Promise((r) => setTimeout(r, 25));
    expect(driverFactory).toHaveBeenCalledTimes(1);
    expect(streamChatSpy).toHaveBeenCalledTimes(1);

    // Rename persists immediately
    const renamed = await session.rename("renamed-auth");
    expect(renamed.name).toBe("renamed-auth");
    expect(persistedSnapshots.at(-1)?.name).toBe("renamed-auth");

    await session.dispose();
  });
});
