# Spec Delta

## Purpose

Provides an interactive Session Switcher in the browser header so users can browse saved sessions, switch sessions with synchronized URLs, rename or delete sessions, and start new sessions without leaving the browser.

## ADDED Requirements

### Requirement: Browser header Session Switcher
The system SHALL display a Session Switcher control in the top header showing the active session's user-assigned `name` (or generated `id` when unnamed) and opening a list of all saved sessions ordered by most recently updated, showing each session's display identifier, source title, and driver.

#### Scenario: Switching to an earlier session in the browser
- **WHEN** the user selects a different saved session from the Session Switcher
- **THEN** the UI closes the previous session's event stream, connects to the selected session, restores its exploration tree, active OpenUI page, and chat history, and updates the browser URL to `?session=<selectedId>&node=<rootNodeId>`

### Requirement: Inline session rename and delete in the UI
The system SHALL allow renaming any session inline from the Session Switcher (defaulting to its generated ID until renamed) and deleting unwanted sessions with immediate persistence.

#### Scenario: Inline renaming the active session
- **WHEN** the user activates rename on a session in the Session Switcher, enters `"auth-pr-review"`, and confirms
- **THEN** the system persists the new name via the server API and updates the header and switcher list immediately

#### Scenario: Deleting a session from the switcher
- **WHEN** the user deletes a saved session in the Session Switcher
- **THEN** the session is removed from disk and the list
- **AND** if the deleted session was currently active, the UI switches to the next most recent remaining session (or shows the empty new-session state if none remain)

### Requirement: Starting a new session from the browser UI
The system SHALL provide a "New session" action inside the Session Switcher (and on the empty state when no saved sessions exist) accepting a target (GitHub PR URL, local path, or prompt), an optional focus prompt, an optional custom session name, and an optional driver choice (`claude` or `codex`).

#### Scenario: Creating a new session from the UI
- **WHEN** the user submits a target in the "New session" form
- **THEN** the server creates and persists a new session, begins Stage 1 loading and OpenUI streaming, and the browser switches immediately to the new session and updates the URL
