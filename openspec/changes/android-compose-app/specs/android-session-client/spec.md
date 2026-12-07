# Spec Delta

## Purpose

Defines the Android client's multi-server connectivity, real-time SSE session synchronization, 3-tab mobile UX, snapshot version control, interactive approvals, and local offline cache.

## ADDED Requirements

### Requirement: Multi-server profile configuration and health validation
The app SHALL allow users to add, edit, delete, and switch between one or more ShowMe server profiles (name + base URL, e.g. `https://showme.example.net` or `http://127.0.0.1:4173`), validating reachability via `GET /api/health` and persisting profiles locally.

#### Scenario: First-run server onboarding
- **WHEN** the user opens the app with no configured server profile
- **THEN** the app prompts for a server URL, verifies `/api/health`, saves the profile, and loads the server's session list

#### Scenario: Switching server profiles
- **WHEN** the user selects a different saved server profile
- **THEN** active SSE connections close cleanly and the session list and cache scope switch to the selected server

### Requirement: Full session lifecycle and 3-tab mobile navigation
The app SHALL provide bottom navigation across `Tree`, `View`, and `Chat` tabs alongside a session switcher sheet supporting listing, switching, creating (GitHub PR URL, public `https://` URL, local path when enabled on server, or freeform prompt with optional agent override), renaming (surfacing HTTP 409 conflicts), and deleting sessions.

#### Scenario: Creating and streaming a new session
- **WHEN** the user submits a target in the new-session form
- **THEN** the app calls `POST /api/sessions`, opens the new session's SSE stream (`GET /api/sessions/:id/events`), and displays live Stage 1 loading feedback followed by streamed OpenUI content

#### Scenario: Exploring and adding roots in the Tree tab
- **WHEN** the user taps any cached node in the `Tree` tab
- **THEN** the app activates that node immediately without re-fetching and switches to the `View` tab

### Requirement: Real-time chat, inline OpenUI, retry, promote, and approvals
The `Chat` tab SHALL stream assistant text (`chat.delta`) and inline chat OpenUI (`chat.openui.delta`), support attaching/removing block reference chips, retrying failed nodes or chat messages, promoting a chat answer to a new exploration branch (`POST /promote`), and displaying/resolving pending tool approval requests (`POST /approvals/:approvalId`) with distinct mutation warning styling and `Allow once`, `Allow for session`, and `Deny` actions.

#### Scenario: Resolving an interactive mutation approval
- **WHEN** an `approval.requested` event arrives with `isMutation: true`
- **THEN** the Chat tab badge highlights the pending count, an approval card displays the tool name, mutation warning badge, and target detail, and tapping `Allow once`, `Allow for session`, or `Deny` posts the decision and dismisses the card

#### Scenario: Rendering inline OpenUI in chat without altering the active page
- **WHEN** the server streams `chat.openui.delta` for an assistant message
- **THEN** compact OpenUI renders inside the chat bubble while the active node in the `View` tab remains unchanged

### Requirement: Non-destructive UI snapshot version switcher
When an active exploration node has 2 or more recorded `snapshots`, the `View` tab SHALL display a compact version bar allowing the user to step backward/forward, pick any named version from a list, or jump back to the latest version via `POST /api/sessions/:id/restore-snapshot`.

#### Scenario: Restoring an earlier UI snapshot
- **WHEN** the user selects `v1` from a node that has `v1` and `v2` snapshots
- **THEN** the app posts `restore-snapshot`, renders `v1` immediately, preserves `v2` in history, and displays a quick action to return to the latest version

### Requirement: Local offline cache with stale-while-revalidate
The app SHALL cache session summaries and full `SessionState` payloads (nodes, OpenUI sources, snapshots, and chat messages) locally per server profile so previously opened sessions remain browseable offline in read-only mode and seamlessly reconcile when connectivity returns.

#### Scenario: Opening a cached session while offline
- **WHEN** the device has no network connectivity to the configured ShowMe server
- **THEN** the app still lists cached sessions, renders cached tree nodes, snapshots, and chat messages immediately, displays an offline status banner, and disables mutating actions (chat send, drill-down, retry, snapshot restore, approvals) until reconnected

#### Scenario: Reconciling when connectivity resumes
- **WHEN** network connectivity returns while viewing a cached session
- **THEN** the app reconnects to `GET /api/sessions/:id/events`, updates local state and cache from the fresh `session.snapshot`, and re-enables interactive actions
