# Spec Delta

## Purpose

Defines Android OS integrations for ShowMe, including Share Sheet intake, deep linking, and active-stream foreground notifications for approvals and completed generations.

## ADDED Requirements

### Requirement: Android Share Sheet intake (`ACTION_SEND`)
The app SHALL register as an Android share target for `text/plain` content, extract the first GitHub PR URL or public `https://` URL (or fall back to the shared text as a freeform prompt), and route it into the active ShowMe server session flow.

#### Scenario: Sharing a GitHub PR URL from another app
- **WHEN** the user shares text containing `https://github.com/acme-dev/demo-app/pull/42` to ShowMe via the Android Share Sheet
- **THEN** ShowMe opens, resumes an existing matching PR session if present or creates a new session, and navigates directly to that session's View tab

#### Scenario: Sharing a general public web URL requires confirmation
- **WHEN** the user shares a non-GitHub `https://` URL via the Android Share Sheet
- **THEN** ShowMe presents an explicit confirmation screen showing the target URL, optional focus prompt, and agent selector before calling `POST /api/sessions`

### Requirement: Deep link support (`showme://`)
The app SHALL handle `showme://` deep links (e.g., `showme://https://github.com/.../pull/42` or `showme://session/<id>`) consistently with the desktop ShowMe protocol contract.

#### Scenario: Opening a showme:// session link
- **WHEN** Android launches ShowMe with a `showme://` URI pointing to a session or PR target
- **THEN** the app resolves the target against the active server profile and opens the corresponding session or confirmation card

### Requirement: Active-stream foreground notifications for approvals and completion
While a session has an active streaming node, streaming chat reply, or pending approval and the app moves to the background, the app SHALL maintain the active SSE connection via an Android foreground service and post native notifications when an action approval is requested or when generation completes or fails, automatically stopping the foreground service once no streams or approvals remain active.

#### Scenario: Approval notification with inline Allow and Deny actions
- **WHEN** the app is backgrounded during an active stream and an `approval.requested` event arrives
- **THEN** the app posts a high-priority Android notification describing the tool and mutation warning with direct `Allow once` and `Deny` action buttons that resolve the approval via `POST /api/sessions/:id/approvals/:approvalId` without requiring the user to open the app

#### Scenario: Completion notification stops foreground service
- **WHEN** the app is backgrounded while a node or chat reply is streaming and the final status transitions to `ready` or `error` with no remaining active streams or pending approvals
- **THEN** the app posts a completion/error notification that deep-links to that session and node on tap, and stops the foreground service immediately to avoid idle battery drain

#### Scenario: Graceful behavior when notification permission is denied
- **WHEN** the user denies `POST_NOTIFICATIONS` on Android 13+
- **THEN** the app continues functioning normally in the foreground without crashing and surfaces all approvals and status updates inside the in-app UI
