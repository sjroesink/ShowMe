# Tasks

## 1. Shared Session Persistence Schemas

- [x] 1.1 Extend `shared/src/schemas.ts` with optional `name` and `updatedAt` on `SessionStateSchema`, add `SessionSummarySchema`, `CreateSessionRequestSchema`, `RenameSessionRequestSchema`, and the `session.updated` SSE event, and verify unit tests in `shared/src/schemas.test.ts` pass for both named and legacy unnamed session payloads

## 2. Disk-Backed Session Storage (`SessionRepository`)

- [x] 2.1 Implement `SessionRepository` in `server/src/storage/session-repository.ts` supporting `~/.showme/sessions/<id>.json` (with `SHOWME_DATA_DIR` override), serialized atomic writes (`tmp` + `rename` with Windows fallback), schema validation on load, and skipping corrupt files during `list()` sorted by `updatedAt` descending, and verify with Vitest tests against temporary directories
- [x] 2.2 Implement interrupted-stream recovery on load (normalizing non-empty `streaming`/`pending` nodes and chat turns to `ready`, empty ones to `error`, and `stage2Status: "loading"` to `"idle"`), case-insensitive `findByIdOrName`, unique `rename` validation (supporting clearing back to generated ID), `delete`, and canonical PR URL / resolved local path matching (`findMatchingTarget`), and verify all cases with Vitest unit tests

## 3. Lazy Rehydration & Multi-Session Server API

- [x] 3.1 Extend `ShowMeSession` with `ShowMeSession.fromPersisted(state, opts)`, `onPersist` auto-save hooks (on milestones + final `dispose()` flush), `rename()`, and lazy on-demand rehydration of the CLI `AgentDriver` and per-root `LoadedSourceContext` only when a drill-down, chat turn, promote, or add-root is triggered, and verify with unit tests asserting zero agent/source invocations during read-only restore and full rehydration on first interactive action
- [x] 3.2 Extend `SessionManager` and Hono routes in `server/src/app.ts` to merge live and persisted sessions (`GET /api/sessions`), transparently hydrate saved sessions on `GET /api/sessions/:id` and `GET /api/sessions/:id/events`, and add `POST /api/sessions`, `PATCH /api/sessions/:id` (with `409` on duplicate name), and `DELETE /api/sessions/:id`, and verify with Vitest route and SSE tests

## 4. CLI Resume, List, Naming & Auto-Resume

- [x] 4.1 Extend `server/src/cli.ts` argument parsing and startup orchestration to support `--list`, `-n`/`--name <name>`, `--rename <id|name> <new-name>`, `--resume <id|name>`, `--new`, bare `show-me` opening the latest saved session (or empty start shell when none exist), and automatic resume when targeting an existing PR URL or exact local path, and verify with Vitest CLI tests using a temporary `SHOWME_DATA_DIR`
- [x] 4.2 Update `README.md` with documentation for session persistence (`SHOWME_DATA_DIR`), `--list`, `-n`/`--name`, `--rename`, `--resume`, `--new`, and bare `show-me`, and verify documented help output matches implementation

## 5. Browser Session Switcher & New Session UI

- [x] 5.1 Extend `web/src/store/session-store.ts` with `sessions` summary list, `fetchSessions`, `switchSession` (closing old SSE, connecting new SSE, syncing `?session=<id>&node=<rootId>`), `createSession`, `renameSession`, `deleteSession`, and `session.updated` SSE handling, and verify with Vitest store/app tests
- [x] 5.2 Build `SessionSwitcher` in `web/src/components/SessionSwitcher.tsx` (integrated into `HeaderBreadcrumbs.tsx`) supporting browsing saved sessions (displaying `name` or generated `id` fallback + source title + driver), switching sessions, inline rename, delete, and a "New session" form (also shown as the empty state when launching bare `show-me` with no saved sessions), and verify all interactions with Testing Library tests in `web/src/App.test.tsx`

## 6. Integration Verification

- [x] 6.1 Run full build (`npm run build`), `npm run typecheck`, `npm test`, and an end-to-end persistence verification cycle: create and name a session against a temporary `SHOWME_DATA_DIR`, stop the server, verify `show-me --list`, `show-me --rename`, `show-me --resume <name>`, and auto-resume on the same target restore the saved UI cleanly and persist subsequent updates
