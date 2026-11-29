# Spec Delta

## Purpose

Restores saved sessions instantaneously for read-only viewing without launching external CLIs, and lazily rehydrates the CLI agent driver and source context on demand when the user resumes interactive exploration.

## ADDED Requirements

### Requirement: Instant read-only restoration without agent startup
The system SHALL render a restored session's complete exploration tree, cached OpenUI views, diagrams, code blocks, and chat history with clickable block references immediately upon opening without spawning a CLI agent process or calling `gh`.

#### Scenario: Viewing a restored session offline or without invoking the agent
- **WHEN** the user opens a previously saved session and navigates across existing tree nodes, breadcrumbs, and chat reference chips
- **THEN** all saved OpenUI views and chat messages render immediately from disk state
- **AND** no agent CLI process or GitHub CLI command is executed until an interactive generation action is requested

### Requirement: Lazy on-demand rehydration for interactive continuation
The system SHALL lazily initialize the CLI agent driver and reload the active root's read-only source context (`gh` PR metadata/diffs or local filesystem context) the first time the user triggers a new drill-down, submits a new chat message, promotes a chat reply, or adds a new root inside a restored session.

#### Scenario: Clicking an unexplored ExploreButton in a restored session
- **WHEN** the user clicks a previously unexplored `ExploreButton` inside a restored GitHub PR session
- **THEN** the system rehydrates the PR source context via `gh` and initializes the agent driver on demand
- **AND** spawns and streams the new child node using the targeted file diffs and parent OpenUI summary
- **AND** persists the newly generated node to the session file

#### Scenario: Asking a follow-up chat question in a restored session
- **WHEN** the user sends a new chat message (with or without block references) in a restored session
- **THEN** the system lazily initializes the agent driver, supplies the restored active OpenUI view and recent persisted chat history as context, streams the reply, and persists the updated conversation

#### Scenario: Rehydration error handling
- **WHEN** lazy rehydration fails (for example because the selected CLI driver is unavailable or `gh` authentication expired)
- **THEN** the system reports an actionable error on the triggered node or chat message while preserving all previously saved views intact
