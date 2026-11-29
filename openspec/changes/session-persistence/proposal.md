# Proposal

## Why

ShowMe currently keeps exploration sessions strictly in memory, so closing the CLI or restarting the local server loses every generated OpenUI view, exploration tree branch, and contextual chat thread. Persisting sessions to local disk—along with naming, listing, switching, and automatic resume—lets reviewers pause and return to complex pull requests or codebase investigations instantaneously without regenerating everything from scratch.

## What Changes

- Persist full `SessionState` snapshots (exploration tree, multiple roots, streamed OpenUI Lang content, chat messages with block references, source metadata, optional user-assigned session `name`, and `updatedAt`) atomically to `~/.showme/sessions/<id>.json` (configurable via `SHOWME_DATA_DIR`), with safe recovery for sessions interrupted mid-stream.
- Add instant read-only restoration paired with lazy on-demand rehydration of the CLI `AgentDriver` and per-root source context (`gh`/local path) so browsing past sessions requires zero startup latency while drilling deeper or chatting seamlessly resumes live generation.
- Add a browser **Session Switcher** in the top header allowing users to browse saved sessions (showing user-chosen name or generated ID fallback plus source title and timestamp), switch sessions with URL (`?session=<id>&node=<nodeId>`) synchronization, inline rename sessions, delete sessions, and start a brand-new session directly from the UI.
- Extend the `show-me` CLI with session management inspired by Claude Code:
  - Bare `show-me` opens the most recently updated saved session (or an empty browser shell with the new-session dialog if none exist).
  - `show-me --list` lists saved sessions in the terminal.
  - `show-me --resume <id|name>` opens a specific session by generated ID or custom name.
  - `show-me -n / --name <name>` assigns a custom session name on launch, and `show-me --rename <id|name> <new-name>` renames a saved session from the terminal.
  - `show-me <PR-url | local-path>` automatically resumes the most recently updated matching session unless `--new` is passed.

## Capabilities

### New Capabilities

- `session-storage`: Durable atomic JSON persistence, listing, naming/renaming, deletion, interrupted-stream normalization, and canonical source matching for saved ShowMe sessions on local disk.
- `session-rehydration`: Instant read-only loading of persisted sessions without spawning agent CLIs, combined with lazy on-demand rehydration of the active agent driver and per-root source context upon the first new interactive request.
- `session-switcher-ui`: Browser header Session Switcher supporting session browsing, switching with URL sync, inline renaming, deletion, and launching new sessions without returning to the terminal.
- `cli-session-resume`: Command-line flags and defaults for listing (`--list`), naming (`-n`/`--name`), renaming (`--rename`), explicit resume (`--resume <id|name>`), bare-command latest-session restore, and automatic resume on matching targets with `--new` override.

### Modified Capabilities

<!-- None: no archived main specs exist yet under openspec/specs/. -->

## Impact

- **`shared/`**: Adds optional `name` and `updatedAt` fields to `SessionStateSchema`, plus `SessionSummarySchema`, `CreateSessionRequestSchema`, and `RenameSessionRequestSchema`.
- **`server/`**: Adds disk-backed `SessionRepository`, extends `SessionManager` and `ShowMeSession` with lazy rehydration and auto-save hooks, adds REST routes (`POST /api/sessions`, `PATCH /api/sessions/:id`, `DELETE /api/sessions/:id`), and extends `cli.ts` argument parsing and startup resolution.
- **`web/`**: Adds `SessionSwitcher` UI component, session switching/creation/rename/delete actions in Zustand store, and empty-state onboarding when launching bare `show-me` with zero saved sessions.
- Zero new third-party runtime dependencies (uses Node built-in `node:fs/promises`, `node:os`, `node:path`).
