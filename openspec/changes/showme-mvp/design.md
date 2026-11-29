# Design

## Context

ShowMe is a greenfield local developer tool for interactive, visual understanding and review of GitHub pull requests, local codebases, and technical topics (see `proposal.md` for motivation and scope).

Key constraints established during exploration:
- **Read-only review scope**: Phase 1 focuses purely on understanding/reviewing; no file edits or PR writes are executed.
- **No direct LLM API billing**: Powered strictly by locally installed, subscription-backed CLI agents (`claude` CLI and `codex` CLI) in persistent streaming mode.
- **Zero external host dependencies**: Standalone local CLI + web app with no dependency on Orca or other IDE host runtimes.
- **Host environment**: Must work reliably on Windows (primary dev OS), macOS, and Linux using Node 24+ and standard local CLIs (`gh`, `claude`, `codex`).
- **Phase 2 extensibility**: Phase 1 renders a flat 3-pane document view (Tree | OpenUI | Chat), while preserving a view-agnostic node graph model so a future Phase 2 infinite whiteboard canvas can be added as an alternate center-pane view without changing the server or data contracts.

## Goals / Non-Goals

**Goals:**
- Sub-second browser launch and minimal time-to-first-pixels for GitHub PR reviews via two-stage `gh` ingestion + token-level OpenUI Lang streaming.
- Pluggable `AgentDriver` supporting both `ClaudeCliDriver` and `CodexAppServerDriver` in Phase 1 with normalized streaming events.
- Single source of truth for the OpenUI component catalog shared between backend system prompt generation and frontend `@openuidev/react-lang` rendering.
- Clean 3-pane UX with auto-updating exploration tree, lazy-loaded drill-downs, and right-hand chat with clickable block reference chips.
- Single-process production distribution (`show-me <target>` serves both API and static UI bundle).

**Non-Goals:**
- Implementing the Phase 2 infinite 2D whiteboard canvas or spatial auto-layout engine.
- Supporting write/edit tools, automated code fixes, or posting comments directly to GitHub PRs.
- Supporting direct paid LLM APIs (Anthropic/OpenAI/Gemini SDKs) or Orca plugin hosting in Phase 1.
- Multi-user sync, remote hosting, or cloud session storage.

## Decisions

### 1. Monorepo Package Layout & Runtime (`Node 24 + TypeScript + Hono + Vite`)

We structure the repository as a lightweight npm-workspaces TypeScript monorepo:

```text
ShowMe/
  package.json          # npm workspaces: shared, server, web
  shared/               # Zod schemas, node/chat types, OpenUI catalog metadata & prompt builder, SSE event types
  server/               # CLI entrypoint (`show-me`), Hono HTTP/SSE server, SourceLoaders, AgentDrivers, SessionStore
  web/                  # Vite + React 19 + Tailwind v4 + @openuidev/react-lang + @openuidev/react-ui + Zustand
```

- **Why Node 24 over Bun for the server runtime**: Both are available locally, but long-lived bidirectional stdio pipes to Windows `.exe` child processes (`claude.exe`, `codex.exe`) and `@hono/node-server` behave more predictably under Node's mature `node:child_process` implementation on Windows.
- **Why Hono + SSE + REST POST instead of WebSockets**: Server-to-browser streaming of OpenUI deltas and chat chunks fits SSE (`GET /api/sessions/:id/events`) naturally with automatic browser reconnection, while user actions (`POST /api/sessions/:id/drilldown`, `POST /api/sessions/:id/chat`, `POST /api/sessions/:id/promote`) map cleanly to typed JSON endpoints.
- **Single-process serving**: In production, `server/` serves the prebuilt `web/dist` assets on `127.0.0.1:<free-port>` and opens the browser. In development, Vite runs with a dev proxy to the Hono server.

### 2. Shared OpenUI Catalog Contract (`shared/openui-catalog`)

A major failure mode in generative UI is drift between what the LLM is told it can emit and what the frontend renderer accepts.

- We define component metadata (name, description, Zod props schema, prompt usage examples) once in `shared/` using pure Zod (no React imports).
- The **backend** compiles those definitions into the OpenUI Lang system prompt injected into `claude` / `codex`.
- The **frontend** binds each shared definition to its React implementation via `defineComponent(...)` from `@openuidev/react-lang` and wraps block-level components (`Card`, `CodeDiff`, `CodeBlock`, `Diagram`, `Callout`, `Section`) with a consistent `CommentableBlock` chrome that assigns a stable `blockId` (derived from node ID + component path/key), renders the hover `[+ Comment]` trigger, shows the comment count badge, and registers a scroll/highlight target ref.
- Standard UI primitives come from `@openuidev/react-ui` (imported via `@openuidev/react-ui/layered/styles/index.css` to avoid Tailwind v4 specificity clashes).

Core custom components in Phase 1:
- `ExploreGroup` / `ExploreButton({ id, title, description, focusHint })`: Calls `useTriggerAction` to trigger `POST /drilldown`. Deterministic `id`/slug per parent allows deduplicating clicks to already-explored children.
- `CodeDiff({ title, filePath, language, diff })` & `CodeBlock({ title, filePath, language, code, startLine })`: Syntax-highlighted via `shiki`.
- `Diagram({ title, mermaid })`: Rendered via `mermaid` once syntax parses cleanly; displays a streaming placeholder / raw fallback while incomplete or invalid.
- `Callout({ variant, title, body })` & `RiskBadge({ level, label })`: Visual emphasis for PR risks, breaking changes, and security/performance findings.

### 3. Two-Stage GitHub PR Ingestion for Fast Time-to-First-Render

Large PRs can have megabytes of diff text that take seconds to download and flood LLM context windows.

```text
  show-me <PR-URL>
    |
    +--> [0ms] Start Hono server + open browser (shows session shell immediately)
    +--> [Stage 1: ~300ms] `gh pr view <url> --json title,body,author,baseRefName,headRefName,files,additions,deletions,commits,comments,reviews`
    |       --> Emit `source.ready` SSE event (header updates immediately)
    |       --> Start root OpenUI stream using Stage 1 summary + file stats (fast overview + ExploreButtons!)
    +--> [Stage 2: background] `gh pr diff <url>`
            --> Parse into per-file diff map cached in SessionStore
            --> Drill-downs receive only the targeted file diffs (+ on-demand `gh api` / local file read if needed)
```

- **Alternative considered**: Waiting for full `gh pr diff` before starting the root prompt. Rejected because it delays first pixels on large PRs and wastes root context tokens on files the user may never inspect.
- **Local path loader**: Runs a fast directory walk (ignoring `.git`, `node_modules`, `dist`, `build`, lockfiles, and binary files) to produce a bounded tree summary for Stage 1, with individual files read on demand during drill-downs.

### 4. Pluggable Persistent CLI `AgentDriver` Architecture

Both `ClaudeCliDriver` and `CodexAppServerDriver` implement a common `AgentDriver` interface:

```ts
interface AgentDriver {
  readonly id: 'claude' | 'codex';
  checkAvailability(): Promise<{ ok: boolean; version?: string; reason?: string }>;
  startSession(ctx: SessionInitContext): Promise<void>;
  streamNode(req: NodeStreamRequest, onDelta: (chunk: string) => void): Promise<NodeStreamResult>;
  streamChat(req: ChatStreamRequest, onDelta: (chunk: string) => void): Promise<ChatStreamResult>;
  cancel(requestId: string): Promise<void>;
  dispose(): Promise<void>;
}
```

#### `ClaudeCliDriver`
- Spawns `claude` with:
  `claude -p --strict-mcp-config --disable-slash-commands --input-format stream-json --output-format stream-json --include-partial-messages --verbose --system-prompt <openui-prompt> --disallowedTools Edit,Write,NotebookEdit`
  (plus read-only `--allowedTools` scoped to inspection commands, and `--effort low` configurable for fast Stage 1 root summaries vs `medium` for deep-dives). Note: `--bare` is intentionally avoided because it disables local OAuth subscription login.
- Keeps a warm root process alive for sequential turns, capturing `session_id` from the init event.
- For **concurrent drill-downs or chat turns** while the root process is busy, spawns a forked turn via `claude -p --strict-mcp-config --disable-slash-commands --resume <rootSessionId> --fork-session --output-format stream-json --include-partial-messages --verbose` so the branch inherits full session understanding without blocking or corrupting the root turn.
- Extracts incremental text from NDJSON `stream_event` frames where `event.delta.type === "text_delta"`.

#### `CodexAppServerDriver`
- Spawns a single long-lived `codex app-server --stdio` process per ShowMe session and communicates via newline-delimited JSON-RPC 2.0 over stdin/stdout.
- Initializes a root thread (`thread/start`) with read-only sandbox policy and the OpenUI system instructions.
- Uses `thread/fork` from the root thread for parallel drill-downs and independent chat branches, forwarding streaming text delta notifications directly into the normalized `onDelta` callback.
- Automatically responds with deny to any non-read-only approval requests from the app-server.

**Dual Output Mode (OpenUI vs. Chat):**
- Node generation turns (`streamNode`) instruct the driver to output **strictly OpenUI Lang** (stripped of any accidental markdown code fences by a lightweight streaming sanitizer before forwarding to the renderer).
- Chat turns (`streamChat`) output concise **Markdown** (optionally accompanied by a structured suggestion marker if a deep-dive branch is warranted) so the right-hand chat feels crisp and conversational while the center pane stays rich OpenUI.

### 5. View-Agnostic Exploration Graph & Chat Reference Model

Stored in `SessionStore` (server) and mirrored in `Zustand` (browser):

- `ExplorationNode`:
  - `id: string`
  - `parentId: string | null`
  - `childIds: string[]`
  - `triggerKey?: string` (deduplicates repeated `ExploreButton` clicks under the same parent)
  - `title: string`
  - `prompt: string`
  - `openUiSource: string` (accumulated OpenUI Lang)
  - `status: 'pending' | 'streaming' | 'ready' | 'error'`
  - `error?: string`
  - `layout?: { x: number; y: number }` (optional metadata reserved for Phase 2 whiteboard)
- `BlockReference`:
  - `nodeId: string`
  - `nodeTitle: string`
  - `blockId: string`
  - `blockType: string`
  - `label: string`
  - `excerpt: string`
- `ChatMessage`:
  - `id: string`
  - `role: 'user' | 'assistant'`
  - `content: string`
  - `references: BlockReference[]`
  - `status: 'streaming' | 'ready' | 'error'`
  - `promotedNodeId?: string`

When a user clicks a `BlockReference` chip in the chat sidebar:
1. Store sets `activeNodeId = ref.nodeId` and `highlightedBlockId = ref.blockId`.
2. The center pane switches to `ref.nodeId`, scrolls the element matching `data-block-id={ref.blockId}` into view, and applies a brief highlight animation.

## Risks / Trade-offs

- **CLI output formatting drift (OpenUI Lang wrapped in markdown fences or prose)** -> Mitigation: Include strict output rules + few-shot examples in the generated OpenUI prompt, and pass raw deltas through a stateful streaming fence-stripper before feeding `<Renderer />`.
- **`codex app-server` protocol evolution (`[experimental]` in CLI help)** -> Mitigation: Isolate all JSON-RPC method names and payload parsing inside `CodexAppServerDriver`, generate/check protocol types against the local `codex app-server generate-ts` output during development, and fall back cleanly with clear diagnostics if a method signature changes.
- **Windows child-process cleanup & quoting issues (`claude.exe`, `codex.exe`, `gh.exe`)** -> Mitigation: Always pass arguments as arrays (`spawn(cmd, args, { shell: false })` where possible, resolving executable paths cleanly), pass long prompts over stdin rather than argv (avoiding Windows 8KB command-line limits), and track all child PIDs for deterministic cleanup on `SIGINT`/`SIGTERM`.
- **Large PR diffs overflowing agent context on drill-down** -> Mitigation: Cache diffs per file path in Stage 2, select only files relevant to the clicked `ExploreButton` (with a byte/line budget), and let the agent inspect additional files read-only only when needed.
- **Invalid Mermaid syntax during live streaming** -> Mitigation: Debounce Mermaid rendering and catch parse errors silently while `status === 'streaming'`, showing a clean "Rendering diagram..." / code fallback until the diagram block completes.
