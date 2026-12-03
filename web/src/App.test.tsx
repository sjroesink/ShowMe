import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionState } from "@showme/shared";
import { App } from "./App";
import { useShowMeStore } from "./store/session-store";

function buildFixtureSession(): SessionState {
  const now = "2026-11-26T10:00:00.000Z";
  return {
    id: "sess_ui",
    driver: "claude",
    title: "PR #6443: Auth Refactor",
    source: {
      kind: "github-pr",
      url: "https://github.com/acme-dev/demo-app/pull/6443",
      owner: "acme-dev",
      repo: "demo-app",
      number: 6443,
      title: "Auth Refactor",
      changedFiles: 5,
      additions: 120,
      deletions: 30,
    },
    stage2Status: "ready",
    rootNodeId: "root",
    nodes: {
      root: {
        id: "root",
        parentId: null,
        childIds: ["child_auth"],
        title: "PR #6443: Auth Refactor",
        prompt: "",
        openUiSource: [
          'root = Page("PR #6443: Auth Refactor", "Short-lived JWT rotation.", [], [authDiff, exp])',
          'authDiff = CodeDiff("Verify middleware", "src/auth.ts", "ts", "+ checkExpiry(token)")',
          'exp = ExploreGroup("Explore Further", [e1])',
          'e1 = ExploreButton("auth-mw", "Auth Middleware", "Walk through checks")',
        ].join("\n"),
        status: "ready",
        createdAt: now,
        updatedAt: now,
      },
      child_auth: {
        id: "child_auth",
        parentId: "root",
        childIds: ["grandchild_refresh"],
        triggerKey: "auth-mw",
        title: "Auth Middleware",
        prompt: "Walk through checks",
        openUiSource: 'root = Page("Auth Middleware", "Detailed middleware notes.", [], [])',
        status: "ready",
        createdAt: now,
        updatedAt: now,
      },
      grandchild_refresh: {
        id: "grandchild_refresh",
        parentId: "child_auth",
        childIds: [],
        triggerKey: "token-refresh",
        title: "Token Refresh",
        prompt: "Inspect refresh",
        openUiSource: 'root = Page("Token Refresh", "Deep refresh analysis.", [], [])',
        status: "ready",
        createdAt: now,
        updatedAt: now,
      },
    },
    messages: [],
    createdAt: now,
  };
}

describe("ShowMe 3-pane App (Tree, OpenUI, Chat & Block References)", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    useShowMeStore.getState().reset();
    window.history.replaceState(null, "", "/?session=sess_ui");
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("shows immediate Stage 1 PR loading feedback before tokens arrive", () => {
    const session = buildFixtureSession();
    session.nodes.root!.openUiSource = "";
    session.nodes.root!.status = "streaming";
    useShowMeStore.getState().setSessionSnapshot(session);

    render(<App autoConnect={false} />);

    expect(screen.getByTestId("initial-loading-card")).toBeInTheDocument();
    expect(screen.getByText(/5 changed files/i)).toBeInTheDocument();
    expect(screen.getByText("acme-dev/demo-app#6443")).toBeInTheDocument();
  });

  it("switches cached multi-level tree nodes without re-fetching and updates breadcrumbs", () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    useShowMeStore.getState().setSessionSnapshot(buildFixtureSession());
    render(<App autoConnect={false} />);

    // Click grandchild node in tree
    fireEvent.click(screen.getByRole("button", { name: "Token Refresh" }));
    expect(screen.getByText("Deep refresh analysis.")).toBeInTheDocument();

    // Breadcrumb trail contains root -> Auth Middleware -> Token Refresh
    const breadcrumbNav = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(breadcrumbNav).toHaveTextContent("PR #6443: Auth Refactor");
    expect(breadcrumbNav).toHaveTextContent("Auth Middleware");
    expect(breadcrumbNav).toHaveTextContent("Token Refresh");

    // No network request was made to switch between cached nodes
    expect(fetchSpy).not.toHaveBeenCalled();

    // URL reflects the active tree node while preserving session param
    const params = new URLSearchParams(window.location.search);
    expect(params.get("session")).toBe("sess_ui");
    expect(params.get("node")).toBe("grandchild_refresh");
  });

  it("restores the active tree node from the URL on load and responds to browser back/forward", async () => {
    window.history.replaceState(null, "", "/?session=sess_ui&node=child_auth");
    useShowMeStore.getState().setSessionSnapshot(buildFixtureSession());

    render(<App autoConnect={false} />);
    expect(screen.getByText("Detailed middleware notes.")).toBeInTheDocument();

    // Simulate browser back navigation to root
    window.history.replaceState(null, "", "/?session=sess_ui&node=root");
    window.dispatchEvent(new PopStateEvent("popstate"));

    await waitFor(() => {
      expect(screen.getByText("Short-lived JWT rotation.")).toBeInTheDocument();
    });
  });

  it("attaches inline block comments as chips, sends BlockReference to POST /chat, jumps back on chip click, and promotes chat to a new branch", async () => {
    const fetchSpy = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/chat")) {
        const body = JSON.parse(String(init?.body));
        return new Response(
          JSON.stringify({
            userMessage: {
              id: "m_user_1",
              role: "user",
              content: body.message,
              references: body.references,
              status: "ready",
              createdAt: "2026-11-26T10:01:00.000Z",
            },
            assistantMessage: {
              id: "m_asst_1",
              role: "assistant",
              content: "Good catch! Concurrent 401 retries should coalesce.",
              references: [],
              status: "ready",
              createdAt: "2026-11-26T10:01:01.000Z",
            },
          }),
          { status: 201 },
        );
      }
      if (url.endsWith("/promote")) {
        return new Response(
          JSON.stringify({
            created: true,
            node: {
              id: "node_promoted_1",
              parentId: "root",
              childIds: [],
              triggerKey: "chat-promote-m_asst_1",
              title: "Coalescing 401 retries",
              prompt: "Deep dive",
              openUiSource: 'root = Page("Coalescing 401 retries", "Promoted breakdown", [], [])',
              status: "ready",
              createdAt: "2026-11-26T10:02:00.000Z",
              updatedAt: "2026-11-26T10:02:00.000Z",
            },
          }),
          { status: 201 },
        );
      }
      return new Response("{}", { status: 404 });
    });
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    useShowMeStore.getState().setSessionSnapshot(buildFixtureSession());
    render(<App autoConnect={false} />);

    // 1. Click [+ Comment] on the CodeDiff block
    fireEvent.click(
      screen.getByRole("button", { name: /Comment on Verify middleware/i }),
    );
    expect(screen.getByText(/PR #6443: Auth Refactor > Verify middleware/i)).toBeInTheDocument();

    // 2. Submit comment in chat sidebar
    const textarea = screen.getByPlaceholderText(/Ask a question or comment on a block/i);
    fireEvent.change(textarea, { target: { value: "Is checkExpiry safe during retry?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    await waitFor(() => {
      expect(screen.getByText(/Good catch! Concurrent 401 retries/)).toBeInTheDocument();
    });

    // Verify structured BlockReference payload sent to POST /chat
    const chatCall = fetchSpy.mock.calls.find(([u]) => String(u).endsWith("/chat"));
    expect(chatCall).toBeDefined();
    const sentPayload = JSON.parse(String(chatCall?.[1]?.body));
    expect(sentPayload.references).toHaveLength(1);
    expect(sentPayload.references[0]).toMatchObject({
      nodeId: "root",
      blockId: "root:authDiff",
      blockType: "CodeDiff",
    });

    // Verify comment count badge appears on the referenced OpenUI block
    expect(screen.getByTestId("comment-badge-root:authDiff")).toHaveTextContent("1");

    // 3. Switch away to another node, then click the reference chip in chat to jump back + highlight
    fireEvent.click(screen.getByRole("button", { name: "Token Refresh" }));
    expect(screen.getByText("Deep refresh analysis.")).toBeInTheDocument();

    const refChip = screen.getByRole("button", {
      name: /PR #6443: Auth Refactor > Verify middleware/i,
    });
    fireEvent.click(refChip);

    await waitFor(() => {
      const targetEl = document.querySelector('[data-block-id="root:authDiff"]');
      expect(targetEl).not.toBeNull();
      expect(targetEl?.getAttribute("data-highlighted")).toBe("true");
    });

    // 4. Promote the assistant reply into a new exploration tree branch
    fireEvent.click(screen.getByRole("button", { name: /Explore as branch/i }));

    await waitFor(() => {
      expect(screen.getByText("Promoted breakdown")).toBeInTheDocument();
    });
    expect(useShowMeStore.getState().activeNodeId).toBe("node_promoted_1");
  });

  it("allows adding a second root item from the Exploration Tree sidebar and switches header metadata per root", async () => {
    const fetchSpy = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/roots")) {
        const body = JSON.parse(String(init?.body));
        return new Response(
          JSON.stringify({
            node: {
              id: "root_second",
              parentId: null,
              childIds: [],
              title: body.target,
              prompt: body.prompt ?? "",
              openUiSource: `root = Page("${body.target}", "Second root overview", [], [])`,
              status: "ready",
              source: {
                kind: "local-path",
                resolvedPath: "C:/Projects/ShowMe/shared/src",
                displayPath: "shared/src",
                isDirectory: true,
                fileCount: 3,
              },
              createdAt: "2026-11-26T14:00:00.000Z",
              updatedAt: "2026-11-26T14:00:00.000Z",
            },
          }),
          { status: 201 },
        );
      }
      return new Response("{}", { status: 404 });
    });
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    useShowMeStore.getState().setSessionSnapshot(buildFixtureSession());
    render(<App autoConnect={false} />);

    // Open inline add-root form and submit
    fireEvent.click(screen.getByRole("button", { name: "Add root item" }));
    fireEvent.change(screen.getByPlaceholderText(/PR URL,.*local path, or topic/i), {
      target: { value: "./shared/src" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    await waitFor(() => {
      expect(screen.getByText("Second root overview")).toBeInTheDocument();
    });

    // Both roots are visible in the tree and URL updated to the new root
    const treeAside = screen.getByRole("complementary", { name: "Exploration Tree" });
    expect(within(treeAside).getByRole("button", { name: "PR #6443: Auth Refactor" })).toBeInTheDocument();
    expect(within(treeAside).getByRole("button", { name: "./shared/src" })).toBeInTheDocument();
    expect(new URLSearchParams(window.location.search).get("node")).toBe("root_second");
    // Header reflects the second root's local-path metadata
    expect(screen.getByText("shared/src")).toBeInTheDocument();
  });

  it("supports browsing, renaming, switching, creating, and deleting sessions from the SessionSwitcher", async () => {
    const sess1 = buildFixtureSession();
    const sess2: SessionState = {
      ...buildFixtureSession(),
      id: "sess_other",
      name: "older-review",
      title: "PR #6410: Older Review",
      nodes: {
        root: {
          id: "root",
          parentId: null,
          childIds: [],
          title: "PR #6410: Older Review",
          prompt: "",
          openUiSource: 'root = Page("PR #6410: Older Review", "Restored older UI", [], [])',
          status: "ready",
          createdAt: "2026-11-25T10:00:00.000Z",
          updatedAt: "2026-11-25T10:00:00.000Z",
        },
      },
      createdAt: "2026-11-25T10:00:00.000Z",
      updatedAt: "2026-11-25T10:00:00.000Z",
    };

    const fetchSpy = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/sessions" && (!init?.method || init.method === "GET")) {
        return new Response(
          JSON.stringify({
            defaultSessionId: sess1.id,
            sessions: [
              {
                id: sess1.id,
                title: sess1.title,
                driver: sess1.driver,
                source: sess1.source,
                nodeCount: 3,
                messageCount: 0,
                createdAt: sess1.createdAt,
                updatedAt: "2026-11-26T10:00:00.000Z",
              },
              {
                id: sess2.id,
                name: sess2.name,
                title: sess2.title,
                driver: sess2.driver,
                source: sess2.source,
                nodeCount: 1,
                messageCount: 0,
                createdAt: sess2.createdAt,
                updatedAt: "2026-11-25T10:00:00.000Z",
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url === `/api/sessions/${sess1.id}` && init?.method === "PATCH") {
        const body = JSON.parse(String(init.body));
        return new Response(
          JSON.stringify({ session: { ...sess1, name: body.name, updatedAt: "2026-11-26T11:00:00.000Z" } }),
          { status: 200 },
        );
      }
      if (url === `/api/sessions/${sess2.id}` && (!init?.method || init.method === "GET")) {
        return new Response(JSON.stringify(sess2), { status: 200 });
      }
      if (url === `/api/sessions/${sess2.id}` && init?.method === "DELETE") {
        return new Response(JSON.stringify({ ok: true, defaultSessionId: sess1.id }), {
          status: 200,
        });
      }
      if (url === "/api/sessions" && init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        return new Response(
          JSON.stringify({
            session: {
              ...sess2,
              id: "sess_brand_new",
              name: body.name,
              title: body.target,
              nodes: {
                root: {
                  id: "root",
                  parentId: null,
                  childIds: [],
                  title: body.target,
                  prompt: "",
                  openUiSource: `root = Page("${body.target}", "Fresh UI", [], [])`,
                  status: "ready",
                  createdAt: "2026-11-26T12:00:00.000Z",
                  updatedAt: "2026-11-26T12:00:00.000Z",
                },
              },
            },
          }),
          { status: 201 },
        );
      }
      return new Response("{}", { status: 404 });
    });
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    useShowMeStore.getState().setSessionSnapshot(sess1);
    render(<App autoConnect={false} />);

    // Default unnamed session displays its generated ID in switcher trigger
    const trigger = screen.getByRole("button", { name: "Session switcher" });
    expect(trigger).toHaveTextContent("sess_ui");

    // Open switcher -> lists both sessions
    fireEvent.click(trigger);
    await waitFor(() => {
      expect(screen.getByText("older-review")).toBeInTheDocument();
    });

    // Inline rename sess_ui -> demo-pr
    fireEvent.click(screen.getByRole("button", { name: "Rename sess_ui" }));
    const nameInput = screen.getByRole("textbox", { name: "Session name" });
    fireEvent.change(nameInput, { target: { value: "demo-pr" } });
    fireEvent.click(screen.getByRole("button", { name: "Save name" }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Session switcher" })).toHaveTextContent("demo-pr");
    });

    // Switch to older-review -> updates URL & renders restored OpenUI
    fireEvent.click(screen.getByText("older-review"));
    await waitFor(() => {
      expect(screen.getByText("Restored older UI")).toBeInTheDocument();
    });
    expect(new URLSearchParams(window.location.search).get("session")).toBe("sess_other");

    // Create a brand new session from inside switcher
    fireEvent.click(screen.getByRole("button", { name: "Session switcher" }));
    fireEvent.click(screen.getByRole("button", { name: /New session/i }));
    fireEvent.change(screen.getByPlaceholderText(/GitHub PR URL,.*local path, or topic/i), {
      target: { value: "Explain OAuth PKCE" },
    });
    fireEvent.change(screen.getByPlaceholderText(/Optional session name/i), {
      target: { value: "pkce-notes" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Start session" }));

    await waitFor(() => {
      expect(screen.getByText("Fresh UI")).toBeInTheDocument();
    });
    expect(new URLSearchParams(window.location.search).get("session")).toBe("sess_brand_new");
  });

  it("shows a confirmation card for ?confirmUrl=https://... and only creates a session after user approval", async () => {
    window.history.replaceState(
      null,
      "",
      "/?confirmUrl=https%3A%2F%2Fnews.ycombinator.com%2F&agent=codex",
    );

    const postSpy = vi.fn();
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/sessions" && init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        postSpy(body);
        return new Response(
          JSON.stringify({
            session: {
              ...buildFixtureSession(),
              id: "sess_hn",
              title: "Hacker News",
              source: {
                kind: "web-url",
                url: "https://news.ycombinator.com/",
                hostname: "news.ycombinator.com",
                title: "Hacker News",
              },
              nodes: {
                root: {
                  id: "root",
                  parentId: null,
                  childIds: [],
                  title: "Hacker News",
                  prompt: "",
                  openUiSource: 'root = Page("Hacker News", "Top tech links", [], [])',
                  status: "ready",
                  createdAt: "2026-11-29T12:00:00.000Z",
                  updatedAt: "2026-11-29T12:00:00.000Z",
                },
              },
            },
          }),
          { status: 201 },
        );
      }
      return new Response(JSON.stringify({ defaultSessionId: null, sessions: [] }), { status: 200 });
    }) as unknown as typeof fetch;

    render(<App autoConnect={false} />);

    expect(screen.getByTestId("confirm-web-url-card")).toBeInTheDocument();
    expect(screen.getByText("news.ycombinator.com")).toBeInTheDocument();
    expect(postSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Open & explain" }));

    await waitFor(() => {
      expect(screen.getByText("Top tech links")).toBeInTheDocument();
    });
    expect(postSpy).toHaveBeenCalledWith({
      target: "https://news.ycombinator.com/",
      prompt: undefined,
      agent: "codex",
    });
    expect(new URLSearchParams(window.location.search).get("confirmUrl")).toBeNull();
    expect(new URLSearchParams(window.location.search).get("session")).toBe("sess_hn");
  });

  it("shows Retry buttons on node generation errors and failed chat replies and posts retry requests", async () => {
    const base = buildFixtureSession();
    const failedSession: SessionState = {
      ...base,
      nodes: {
        ...base.nodes,
        root: {
          ...base.nodes.root!,
          status: "error",
          openUiSource: "",
          error: "Claude CLI returned an error result.",
        },
      },
      messages: [
        {
          id: "msg_user_1",
          role: "user",
          content: "ben je er?",
          references: [],
          status: "ready",
          createdAt: "2026-11-29T12:00:00.000Z",
        },
        {
          id: "msg_asst_1",
          role: "assistant",
          content: "",
          references: [],
          status: "error",
          error: "Claude CLI returned an error result.",
          createdAt: "2026-11-29T12:00:01.000Z",
        },
      ],
    };

    const calls: Array<{ url: string; body: unknown }> = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as unknown as typeof fetch;

    useShowMeStore.getState().setSessionSnapshot(failedSession);
    render(<App autoConnect={false} />);

    // Node generation error shows Retry button -> triggers POST /retry-node
    const nodeRetryBtn = screen.getByRole("button", { name: "Retry" });
    fireEvent.click(nodeRetryBtn);
    await waitFor(() => {
      expect(calls.some((c) => c.url === `/api/sessions/${base.id}/retry-node`)).toBe(true);
    });
    expect(useShowMeStore.getState().session?.nodes.root?.status).toBe("pending");

    // Chat error shows Retry button -> triggers POST /retry-chat
    const chatRetryBtn = screen.getByRole("button", { name: "Retry chat reply" });
    fireEvent.click(chatRetryBtn);
    await waitFor(() => {
      expect(calls.some((c) => c.url === `/api/sessions/${base.id}/retry-chat`)).toBe(true);
    });
    expect(useShowMeStore.getState().session?.messages[1]?.status).toBe("streaming");
  });

  it("switches mobile navigation panes cleanly between Tree, View, and Chat", () => {
    const session = buildFixtureSession();
    useShowMeStore.getState().setSessionSnapshot(session);
    render(<App autoConnect={false} />);

    const mobileNav = screen.getByRole("navigation", { name: "Mobile navigation" });
    const treeTab = within(mobileNav).getByRole("button", { name: /Tree/i });
    const viewTab = within(mobileNav).getByRole("button", { name: /View/i });
    const chatTab = within(mobileNav).getByRole("button", { name: /Chat/i });

    expect(viewTab).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(treeTab);
    expect(useShowMeStore.getState().mobilePane).toBe("tree");
    expect(treeTab).toHaveAttribute("aria-pressed", "true");

    // Selecting a node in the tree switches mobile pane back to View
    fireEvent.click(screen.getByRole("button", { name: /^Token Refresh$/i }));
    expect(useShowMeStore.getState().mobilePane).toBe("view");

    // Switching to Chat tab activates Chat pane
    fireEvent.click(chatTab);
    expect(useShowMeStore.getState().mobilePane).toBe("chat");
    expect(chatTab).toHaveAttribute("aria-pressed", "true");
  });

  it("renders interactive approval cards from approval.requested events and posts approval decisions", async () => {
    const calls: Array<{ url: string; body: unknown }> = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as unknown as typeof fetch;

    const session = buildFixtureSession();
    useShowMeStore.getState().setSessionSnapshot(session);
    render(<App autoConnect={false} />);

    useShowMeStore.getState().applyEvent({
      type: "approval.requested",
      approval: {
        id: "appr_1",
        kind: "write",
        toolName: "Edit",
        title: "Edit src/config.ts",
        detail: "src/config.ts",
        isMutation: true,
        status: "pending",
        createdAt: "2026-12-03T09:00:00.000Z",
      },
    });

    const queue = await screen.findByTestId("approval-queue");
    expect(within(queue).getByText("Edit src/config.ts")).toBeInTheDocument();
    expect(within(queue).getByText(/Edit · mutation/i)).toBeInTheDocument();
    expect(within(queue).getByText("src/config.ts")).toBeInTheDocument();

    // Mobile Chat tab badge highlights pending approval count
    const mobileNav = screen.getByRole("navigation", { name: "Mobile navigation" });
    expect(within(mobileNav).getByRole("button", { name: /Chat/i })).toHaveTextContent("1");

    // Click "Allow for session" -> posts decision and removes card
    fireEvent.click(within(queue).getByRole("button", { name: "Allow for session" }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        url: `/api/sessions/${session.id}/approvals/appr_1`,
        body: { decision: "allow_session" },
      });
    });
    expect(screen.queryByTestId("approval-queue")).not.toBeInTheDocument();
  });

  it("renders inline OpenUI inside chat bubbles without altering the active page and supports ExploreButton drilldowns from chat", async () => {
    const fetchSpy = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/drilldown")) {
        return new Response(
          JSON.stringify({
            created: true,
            node: {
              id: "node_from_chat_ui",
              parentId: "root",
              childIds: [],
              triggerKey: "python-tradeoffs",
              title: "Python Trade-offs",
              prompt: "Compare",
              openUiSource: 'root = Page("Python Trade-offs", "Detailed comparison.", [], [])',
              status: "ready",
              createdAt: "2026-12-03T11:30:00.000Z",
              updatedAt: "2026-12-03T11:30:00.000Z",
            },
          }),
          { status: 201 },
        );
      }
      return new Response("{}", { status: 404 });
    });
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const session = buildFixtureSession();
    useShowMeStore.getState().setSessionSnapshot(session);
    render(<App autoConnect={false} />);

    useShowMeStore.getState().applyEvent({
      type: "chat.created",
      message: {
        id: "m_inline_ui",
        role: "assistant",
        content: "Kort overzicht:",
        references: [],
        status: "streaming",
        createdAt: "2026-12-03T11:29:00.000Z",
      },
    });
    useShowMeStore.getState().applyEvent({
      type: "chat.openui.delta",
      messageId: "m_inline_ui",
      delta: [
        'root = Page("Waarom Python?", "", [], [c1, exp])',
        'c1 = Callout("info", "Ecosysteem", "Snelle CLI-scripting zonder build-stap.")',
        'exp = ExploreGroup("Verder uitdiepen", [e1])',
        'e1 = ExploreButton("python-tradeoffs", "Python Trade-offs", "Vergelijk met Go en TypeScript")',
      ].join("\n"),
    });
    useShowMeStore.getState().applyEvent({
      type: "chat.status",
      messageId: "m_inline_ui",
      status: "ready",
    });

    const chatUi = await screen.findByTestId("chat-openui");
    expect(within(chatUi).getByText("Waarom Python?")).toBeInTheDocument();
    expect(within(chatUi).getByText("Snelle CLI-scripting zonder build-stap.")).toBeInTheDocument();
    // Main active page is untouched
    expect(screen.getByText("Short-lived JWT rotation.")).toBeInTheDocument();

    // Clicking ExploreButton inside chat UI opens the drilldown branch
    fireEvent.click(within(chatUi).getByRole("button", { name: /Python Trade-offs/i }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        `/api/sessions/${session.id}/drilldown`,
        expect.objectContaining({ method: "POST" }),
      );
    });
  });

  it("lets the user browse and restore previous UI snapshots via NodeSnapshotBar", async () => {
    const calls: Array<{ url: string; body: unknown }> = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as unknown as typeof fetch;

    const session = buildFixtureSession();
    session.nodes.root!.snapshots = [
      {
        id: "snap_v1",
        label: "Initial view",
        openUiSource: 'root = Page("PR #6443: Original", "Version one body.", [], [])',
        createdAt: "2026-12-03T10:00:00.000Z",
      },
      {
        id: "snap_v2",
        label: "Chat edit: maak het korter",
        openUiSource: 'root = Page("PR #6443: Short", "Version two concise body.", [], [])',
        createdAt: "2026-12-03T10:05:00.000Z",
      },
    ];
    session.nodes.root!.activeSnapshotId = "snap_v2";
    session.nodes.root!.openUiSource = session.nodes.root!.snapshots[1]!.openUiSource;

    useShowMeStore.getState().setSessionSnapshot(session);
    render(<App autoConnect={false} />);

    const bar = screen.getByTestId("snapshot-bar");
    expect(within(bar).getByText("v2/2")).toBeInTheDocument();
    expect(screen.getByText("Version two concise body.")).toBeInTheDocument();

    // Step back to v1
    fireEvent.click(within(bar).getByRole("button", { name: "Previous version" }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        url: `/api/sessions/${session.id}/restore-snapshot`,
        body: { nodeId: "root", snapshotId: "snap_v1" },
      });
    });
    expect(screen.getByText("Version one body.")).toBeInTheDocument();
    expect(within(bar).getByText("v1/2")).toBeInTheDocument();

    // Jump back to latest (v2)
    fireEvent.click(within(bar).getByRole("button", { name: /Back to latest/i }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        url: `/api/sessions/${session.id}/restore-snapshot`,
        body: { nodeId: "root", snapshotId: "snap_v2" },
      });
    });
    expect(screen.getByText("Version two concise body.")).toBeInTheDocument();
  });
});
