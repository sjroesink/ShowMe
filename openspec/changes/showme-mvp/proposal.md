# Proposal

## Why

Reviewing complex pull requests or understanding unfamiliar parts of a codebase through a linear AI chat buries structure in scroll history, while single-frame artifacts overwrite the big picture as soon as you drill into details. ShowMe solves this by letting a user run a single local command (e.g. `show-me https://github.com/org/repo/pull/6443`) that immediately opens a browser with a fast, streaming OpenUI explanation, lazy-loaded drill-down sections organized in an auto-updating navigation tree, and contextual chat comments tied directly to rendered UI blocks—powered by local CLI agents without separate API billing.

## What Changes

- Introduce a standalone local CLI and web application (`show-me`) built in TypeScript (Node 24 + Hono + Vite + React 19 + `@openuidev/react-lang`) with zero external host dependencies (no Orca dependency) and read-only review/understanding scope.
- Add fast two-stage source context ingestion supporting GitHub PR URLs (via local `gh` CLI, including private repositories) as well as local file/directory paths and freeform prompts.
- Add a pluggable `AgentDriver` layer with two persistent streaming CLI drivers in Phase 1—`ClaudeCliDriver` (`claude` CLI `stream-json` with partial messages and session forking) and `CodexAppServerDriver` (`codex app-server --stdio` JSON-RPC with streaming deltas and thread forking)—avoiding direct LLM API keys and per-token API charges.
- Build a 3-pane browser interface:
  - Left: auto-updating Exploration Tree and breadcrumb navigation.
  - Center: flat streaming OpenUI document view with review-oriented custom components (`ExploreButton`/`ExploreGroup`, `CodeDiff`, `CodeBlock`, `Diagram`, `Callout`/`RiskBadge`) that lazy-load child sections on demand.
  - Right: persistent Chat & Comments sidebar where inline block comments appear with clickable reference chips linking back to the exact node and block, and where chat topics can be promoted into new exploration tree branches.
- Design the underlying exploration node data model to be view-agnostic so a future Phase 2 infinite whiteboard canvas can render the exact same node graph without re-architecting the backend or state store.

## Capabilities

### New Capabilities

- `cli-session-launch`: Starting a local ShowMe session via CLI (`show-me <target>`), launching the local HTTP/SSE server, opening the browser immediately, and configuring the active CLI agent driver.
- `source-context-loading`: Read-only ingestion of GitHub PR URLs (two-stage metadata-first + background/on-demand diff loading via `gh`), local file/directory paths, and freeform user prompts.
- `persistent-cli-agents`: Pluggable `AgentDriver` abstraction supporting both `claude` CLI persistent `stream-json` mode and `codex app-server` JSON-RPC mode in read-only review mode, streaming OpenUI Lang tokens and chat replies with branch/fork support for parallel requests.
- `exploration-tree-ui`: View-agnostic exploration node tree model, auto-updating tree sidebar and breadcrumbs, and live streaming OpenUI document renderer with lazy-loaded drill-downs and review-specific custom components.
- `contextual-chat-comments`: Persistent right-hand chat sidebar supporting general questions, inline block-level comments with clickable node/block reference chips and block counters, and promoting chat discussions into new exploration tree nodes.

### Modified Capabilities

<!-- None: greenfield project with no existing specs. -->

## Impact

- Creates a new TypeScript workspace structure (`shared/`, `server/`, `web/`) with root tooling (`package.json`, `tsconfig.json`, Vitest).
- External local runtime prerequisites: Node 24+, `gh` CLI (authenticated for GitHub PR targets), and at least one of `claude` CLI or `codex` CLI installed and authenticated locally.
- Key npm dependencies: `@openuidev/react-lang`, `@openuidev/react-ui`, `zod`, `zustand`, `react` (19+), `vite`, `tailwindcss` (v4), `hono`, `@hono/node-server`, `mermaid`, `shiki`, `lucide-react`.
- Out of scope for Phase 1: infinite 2D whiteboard canvas rendering (deferred to Phase 2 on the same node model), write/edit actions against target repositories, and direct paid LLM API providers.
