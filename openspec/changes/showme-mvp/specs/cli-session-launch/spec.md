# Spec Delta

## Purpose

Launches a standalone local ShowMe session from the command line, starts the local HTTP server, opens the user's default browser immediately, and selects which local CLI agent driver powers the session.

## ADDED Requirements

### Requirement: Single-command session launch
The system SHALL provide a `show-me` CLI command that accepts a target (a GitHub pull request URL, a local file or directory path, a freeform prompt, or a path combined with a prompt), starts a local web server bound to `127.0.0.1` on an available port, and opens the session URL in the user's default browser without requiring an external host application.

#### Scenario: Launch with a GitHub PR URL
- **WHEN** the user runs `show-me https://github.com/owner/repo/pull/6443`
- **THEN** the CLI starts a local server on `127.0.0.1`
- **AND** the CLI opens the session URL in the default browser before waiting for full AI generation to finish
- **AND** the CLI prints the session URL to stdout

#### Scenario: Launch with a local path and prompt
- **WHEN** the user runs `show-me ./src/auth "Explain the authentication flow"`
- **THEN** the CLI resolves the local path relative to the current working directory
- **AND** starts a local session pre-seeded with that path and prompt and opens the browser

#### Scenario: Launch with a freeform prompt only
- **WHEN** the user runs `show-me "Explain how OAuth token refresh works"`
- **THEN** the CLI starts a local session with the prompt as the session topic and opens the browser

#### Scenario: Suppress automatic browser opening
- **WHEN** the user passes `--no-open` to `show-me`
- **THEN** the CLI starts the local server and prints the session URL without launching a browser window

### Requirement: Agent driver selection and availability validation
The system SHALL allow selecting the local CLI agent driver via `--agent <claude|codex>` (or a default preference when omitted) and SHALL validate that the chosen CLI executable is installed on the host before starting generation.

#### Scenario: Explicit driver selection
- **WHEN** the user runs `show-me <target> --agent codex`
- **THEN** the session uses the Codex driver for all root, drill-down, and chat turns

#### Scenario: Automatic driver detection when flag is omitted
- **WHEN** the user omits `--agent`
- **THEN** the CLI selects the configured default driver if available, or falls back to the other supported installed CLI driver

#### Scenario: Missing CLI executable
- **WHEN** the selected agent CLI is not found on `PATH` (or neither supported CLI is installed)
- **THEN** the CLI exits with a non-zero exit code and displays an actionable error naming the missing executable and how to select an alternative driver

### Requirement: Clean local lifecycle and shutdown
The system SHALL keep the local server alive for the duration of the interactive exploration session and terminate all spawned background agent processes cleanly when the CLI receives an interrupt signal (`SIGINT`/`SIGTERM`).

#### Scenario: Graceful shutdown on Ctrl+C
- **WHEN** the user interrupts the running `show-me` CLI process
- **THEN** the server closes all active event streams, terminates any running agent subprocesses, and exits cleanly without leaving orphan processes behind
