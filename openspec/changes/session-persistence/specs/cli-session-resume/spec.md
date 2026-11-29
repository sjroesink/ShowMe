# Spec Delta

## Purpose

Extends the `show-me` CLI with session listing, naming, renaming, explicit resume by ID or name, bare-command restore of the latest session, and automatic resume when revisiting an already-explored PR URL or local path.

## ADDED Requirements

### Requirement: Listing, naming, and renaming sessions from the CLI
The system SHALL support `--list` to display saved sessions, `-n`/`--name <name>` to name a newly launched session, and `--rename <id|name> <new-name>` to rename a saved session from the command line without starting the web server.

#### Scenario: Listing saved sessions
- **WHEN** the user runs `show-me --list`
- **THEN** the CLI prints saved sessions ordered by most recently updated (showing ID, custom name if set, source title, and last updated time) and exits with code 0

#### Scenario: Naming a new session on launch
- **WHEN** the user runs `show-me https://github.com/org/repo/pull/6443 -n demo-e2e`
- **THEN** the launched session is saved with `name: "demo-e2e"`

#### Scenario: Renaming a session from the CLI
- **WHEN** the user runs `show-me --rename sess_abc123 demo-e2e`
- **THEN** the CLI updates the session's persisted name to `"demo-e2e"`, prints confirmation, and exits with code 0

### Requirement: Explicit resume and bare-command launch
The system SHALL support `--resume <id|name>` to open a specific saved session by ID or case-insensitive name, and SHALL allow running bare `show-me` (with no target) to open the most recently updated saved session (or an empty browser shell ready to create a session if none exist).

#### Scenario: Resuming by custom name or ID
- **WHEN** the user runs `show-me --resume demo-e2e`
- **THEN** the CLI loads the matching saved session, starts the local server, and opens the browser directly on that restored session without regenerating existing views

#### Scenario: Resuming an unknown session identifier
- **WHEN** the user runs `show-me --resume does-not-exist`
- **THEN** the CLI exits with a non-zero exit code and displays an actionable error suggesting `show-me --list`

#### Scenario: Running bare `show-me` with saved sessions
- **WHEN** the user runs `show-me` with no positional target arguments and at least one saved session exists
- **THEN** the CLI starts the local server and opens the browser directly on the most recently updated saved session

#### Scenario: Running bare `show-me` with no saved sessions
- **WHEN** the user runs `show-me` with no positional target arguments and no saved sessions exist
- **THEN** the CLI starts the local server and opens the browser on an empty start view where the user can create a new session

### Requirement: Automatic resume for previously explored targets with `--new` override
The system SHALL automatically resume the most recently updated saved session when `show-me <target>` targets a canonical GitHub PR URL or an exact resolved local path (without a differing focus prompt) that already has a saved session, unless `--new` is passed to force creating a fresh session.

#### Scenario: Auto-resuming an already-reviewed GitHub PR
- **WHEN** a saved session exists for `https://github.com/org/repo/pull/6443` and the user runs `show-me https://github.com/org/repo/pull/6443`
- **THEN** the CLI resumes the most recently updated saved session for that PR and prints a notice that an existing session was resumed (mentioning `--new` to start fresh)

#### Scenario: Forcing a fresh session with `--new`
- **WHEN** a saved session exists for `https://github.com/org/repo/pull/6443` and the user runs `show-me https://github.com/org/repo/pull/6443 --new`
- **THEN** the CLI creates a brand-new session with a new generated ID while leaving the earlier saved session intact
