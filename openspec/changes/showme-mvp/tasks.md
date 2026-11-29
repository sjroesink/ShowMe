# Tasks

## 1. Workspace Setup & Shared Contracts

- [x] 1.1 Initialize the npm workspaces TypeScript monorepo (`package.json`, `tsconfig.base.json`, `shared/`, `server/`, `web/`, Vitest config) and verify `npm install` and `npm run typecheck` succeed cleanly
- [x] 1.2 Define shared Zod schemas in `shared/` for `ExplorationNode` (including optional Phase 2 `layout` coordinates), `SessionState`, `BlockReference`, `ChatMessage`, and normalized SSE/REST API payloads, and verify unit tests validate valid and invalid payloads
- [x] 1.3 Define the shared OpenUI component catalog metadata in `shared/` (`ExploreGroup`, `ExploreButton`, `CodeDiff`, `CodeBlock`, `Diagram`, `Callout`, `RiskBadge`, plus standard layout/text blocks) and the OpenUI Lang system prompt compiler, and verify unit tests assert deterministic prompt generation covering all registered components

## 2. Source Context Loaders (Read-Only)

- [x] 2.1 Implement the GitHub PR URL parser and two-stage `gh` CLI loader (Stage 1 fast `gh pr view --json` metadata/file stats + Stage 2 background `gh pr diff` parsed into a per-file diff cache) with actionable error reporting when `gh` is missing or unauthenticated, and verify with unit tests using mocked `gh` outputs
- [x] 2.2 Implement the local file and directory read-only context loader (respecting ignore rules like `.git`/`node_modules`/`dist` and file size budgets) plus freeform prompt context normalization, and verify with Vitest tests against temporary fixture directories and missing-path cases

## 3. Persistent CLI Agent Drivers

- [x] 3.1 Implement the `AgentDriver` interface, driver registry/availability checker, and a stateful streaming OpenUI Lang fence-stripper utility, and verify unit tests cover partial markdown fence stripping and error normalization
- [x] 3.2 Implement `ClaudeCliDriver` using persistent `claude -p --bare --input-format stream-json --output-format stream-json --include-partial-messages` with read-only tool policies, stdin prompt delivery, `text_delta` extraction, and `--resume` + `--fork-session` for concurrent drill-down/chat requests, and verify with unit tests replaying captured NDJSON streams and process-error cases
- [x] 3.3 Implement `CodexAppServerDriver` using persistent `codex app-server --stdio` JSON-RPC 2.0 with read-only sandbox/approval denial, root thread creation, `thread/fork` for parallel branches, and incremental delta forwarding, and verify with unit tests replaying mocked JSON-RPC notification/approval flows

## 4. Local Server, Session Store & CLI Launcher

- [x] 4.1 Implement `SessionStore` and Hono HTTP/SSE API routes (`GET /api/sessions/:id`, `GET /api/sessions/:id/events`, `POST /api/sessions/:id/drilldown`, `POST /api/sessions/:id/chat`, `POST /api/sessions/:id/promote`, `POST /api/sessions/:id/cancel`) including `triggerKey` drill-down deduplication and static serving of built `web/dist` assets, and verify with Vitest route and SSE streaming tests
- [x] 4.2 Implement the `show-me` CLI entrypoint (`show-me <target> [--agent claude|codex] [--no-open]`), free-port binding on `127.0.0.1`, immediate default-browser opening, and clean `SIGINT`/`SIGTERM` shutdown terminating all spawned child processes, and verify with CLI argument-parsing tests and a local startup/shutdown check (`--no-open`)

## 5. Exploration Tree & Streaming OpenUI Frontend

- [x] 5.1 Scaffold the Vite + React 19 + Tailwind CSS v4 app in `web/` wired to `@openuidev/react-lang`, `@openuidev/react-ui` (layered stylesheet), and Zustand store consuming the SSE event stream, and verify `npm run build` succeeds without CSS or type errors
- [x] 5.2 Bind the shared OpenUI component catalog to React components (`ExploreGroup`, `ExploreButton` via `useTriggerAction`, `CodeDiff`/`CodeBlock` with Shiki, `Diagram` with safe Mermaid streaming fallback, `Callout`, `RiskBadge`) wrapped in `CommentableBlock` chrome with stable `blockId`s, and verify component tests cover progressive rendering, drill-down triggers, and invalid/partial Mermaid fallback
- [x] 5.3 Implement the 3-pane layout shell, auto-updating left Exploration Tree (showing node statuses and active selection), top breadcrumb trail, and immediate Stage 1 PR/source loading header, and verify UI tests confirm cached node switching without re-fetching and multi-level tree nesting

## 6. Contextual Chat Sidebar & Block Comments

- [x] 6.1 Implement the persistent right-hand Chat & Comments sidebar with streaming markdown replies, `[+ Comment]` block attachment creating removable reference chips in the chat composer, and comment count badges on referenced OpenUI blocks, and verify UI tests confirm structured `BlockReference` payloads are sent to `POST /chat`
- [x] 6.2 Implement clickable reference chips that switch to the target node, scroll to `[data-block-id]`, and briefly highlight the referenced block, plus the "Explore as branch" promotion action spawning a new child node in the tree, and verify with UI interaction tests

## 7. Integration Verification & Documentation

- [x] 7.1 Run the full production build (`web/dist` served by `server/`) and verify end-to-end flows locally: launching `show-me` on a local directory and on a GitHub PR URL with `--agent claude` and `--agent codex`, confirming live OpenUI streaming, lazy-loaded drill-downs, block-referenced chat jumps, and clean `Ctrl+C` process termination
- [x] 7.2 Add a concise `README.md` documenting prerequisites (`Node 24+`, `gh`, `claude`/`codex`), CLI usage (`show-me <pr-url | path | prompt>`, `--agent`, `--no-open`), and dev commands, and verify every documented command runs as written
