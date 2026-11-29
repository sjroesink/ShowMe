import { describe, expect, it } from "vitest";
import {
  ChatRequestSchema,
  CreateSessionRequestSchema,
  DrilldownRequestSchema,
  ExplorationNodeSchema,
  RenameSessionRequestSchema,
  ServerEventSchema,
  SessionStateSchema,
  SessionSummarySchema,
} from "./schemas.js";

describe("shared Zod schemas", () => {
  it("validates a complete SessionState including optional Phase 2 node layout", () => {
    const now = "2026-11-26T09:00:00.000Z";
    const parsed = SessionStateSchema.parse({
      id: "sess_1",
      driver: "claude",
      title: "PR #6443: Auth Refactor",
      source: {
        kind: "github-pr",
        url: "https://github.com/acme-dev/demo-app/pull/6443",
        owner: "acme-dev",
        repo: "demo-app",
        number: 6443,
        title: "Auth Refactor",
        files: [{ path: "src/auth.ts", additions: 42, deletions: 10 }],
      },
      stage2Status: "loading",
      rootNodeId: "root",
      nodes: {
        root: {
          id: "root",
          parentId: null,
          childIds: ["child_1"],
          title: "Overview",
          prompt: "Explain PR #6443",
          openUiSource: 'root = Page("Overview", "Summary", [], [])',
          status: "ready",
          createdAt: now,
          updatedAt: now,
          layout: { x: 0, y: 0 },
        },
      },
      messages: [
        {
          id: "msg_1",
          role: "user",
          content: "Is this retry safe?",
          references: [
            {
              nodeId: "root",
              nodeTitle: "Overview",
              blockId: "root:authDiff",
              blockType: "CodeDiff",
              label: "src/auth.ts",
              excerpt: "+ if (expired) refresh()",
            },
          ],
          status: "ready",
          createdAt: now,
        },
      ],
      createdAt: now,
    });

    expect(parsed.nodes.root?.layout).toEqual({ x: 0, y: 0 });
    expect(parsed.messages[0]?.references[0]?.blockId).toBe("root:authDiff");
  });

  it("rejects invalid ExplorationNode status and invalid ChatRequest", () => {
    expect(() =>
      ExplorationNodeSchema.parse({
        id: "n1",
        parentId: null,
        childIds: [],
        title: "Bad",
        prompt: "",
        openUiSource: "",
        status: "unknown-status",
        createdAt: "now",
        updatedAt: "now",
      }),
    ).toThrow();

    expect(() =>
      ChatRequestSchema.parse({
        activeNodeId: "root",
        message: "   ",
        references: [],
      }),
    ).toThrow();
  });

  it("validates DrilldownRequest and normalized ServerEvent payloads", () => {
    const drilldown = DrilldownRequestSchema.parse({
      parentNodeId: "root",
      triggerKey: "auth-middleware",
      title: "Auth Middleware",
      filePaths: ["src/auth.ts"],
    });
    expect(drilldown.triggerKey).toBe("auth-middleware");

    const deltaEvent = ServerEventSchema.parse({
      type: "node.delta",
      nodeId: "root",
      delta: 'root = Page("Hi", "", [], [])',
    });
    expect(deltaEvent.type).toBe("node.delta");

    expect(() =>
      ServerEventSchema.parse({
        type: "node.delta",
        nodeId: "",
        delta: "abc",
      }),
    ).toThrow();
  });

  it("validates named sessions, session summaries, create/rename requests, and session.updated events", () => {
    const now = "2026-11-26T14:00:00.000Z";
    const summary = SessionSummarySchema.parse({
      id: "sess_abc",
      name: "demo-auth",
      title: "PR #6443: Auth Refactor",
      driver: "claude",
      source: {
        kind: "prompt",
        prompt: "Auth refactor",
      },
      nodeCount: 3,
      messageCount: 2,
      createdAt: now,
      updatedAt: now,
    });
    expect(summary.name).toBe("demo-auth");

    const createReq = CreateSessionRequestSchema.parse({
      target: "  ./shared/src  ",
      name: "  shared-review ",
      agent: "codex",
    });
    expect(createReq.target).toBe("./shared/src");
    expect(createReq.name).toBe("shared-review");

    expect(RenameSessionRequestSchema.parse({ name: null }).name).toBeNull();
    expect(RenameSessionRequestSchema.parse({ name: "  my-session  " }).name).toBe("my-session");

    const updatedEv = ServerEventSchema.parse({
      type: "session.updated",
      sessionId: "sess_abc",
      name: "demo-auth",
      updatedAt: now,
    });
    expect(updatedEv.type).toBe("session.updated");
  });
});
