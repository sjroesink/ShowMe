# Spec Delta

## Purpose

Loads read-only review context from GitHub pull requests, local files and directories, and freeform prompts with a fast two-stage strategy so the browser can render an initial overview as quickly as possible.

## ADDED Requirements

### Requirement: Fast two-stage GitHub pull request loading
The system SHALL parse GitHub pull request URLs (`https://github.com/<owner>/<repo>/pull/<number>`) and load PR context in two read-only stages using the user's authenticated local `gh` CLI so private repositories work without separate token configuration.

#### Scenario: Stage 1 fast metadata load
- **WHEN** a session is created for a GitHub PR URL
- **THEN** Stage 1 fetches PR metadata (title, description, author, base/head branch, state, labels, changed file paths with additions/deletions, and review comment summaries)
- **AND** immediately makes Stage 1 context available to start streaming the root overview without waiting for the full diff download

#### Scenario: Stage 2 background diff preload
- **WHEN** Stage 1 metadata loading begins for a GitHub PR
- **THEN** Stage 2 loads the full pull request diff in the background and caches it per file path for subsequent drill-downs and chat questions

#### Scenario: On-demand drill-down before Stage 2 finishes
- **WHEN** the user triggers a drill-down into a specific file or area while Stage 2 is still in flight
- **THEN** the system awaits the in-flight Stage 2 diff (or fetches the specific file diff) and supplies only the relevant slices to the agent

#### Scenario: Unauthenticated or missing `gh` CLI
- **WHEN** a GitHub PR URL is supplied and `gh` is not installed or lacks access to the repository
- **THEN** the system surfaces a clear error state in the UI (and CLI output) instructing the user to run `gh auth login` or verify repository permissions

### Requirement: Local file and directory context loading
The system SHALL load read-only context when given a local file or directory path, respecting size limits and ignoring common generated/dependency directories (such as `.git`, `node_modules`, and build artifacts).

#### Scenario: Local directory target
- **WHEN** the user targets a local directory path
- **THEN** the system produces a compact file tree overview for Stage 1 initial rendering and allows read-only access to files within that directory tree for drill-downs

#### Scenario: Local single file target
- **WHEN** the user targets a single local file
- **THEN** the system loads the file content and metadata directly for immediate overview generation

#### Scenario: Non-existent local path
- **WHEN** the user passes a path that does not exist on disk
- **THEN** the system reports a clear path-not-found error without starting an empty broken session

### Requirement: Freeform prompt context loading
The system SHALL support sessions initiated with only a freeform prompt, optionally referencing the current working directory if the user asks about local context.

#### Scenario: Pure conceptual or review prompt
- **WHEN** the user starts a session with only a freeform text prompt
- **THEN** Stage 1 completes immediately with the prompt as the root context and begins streaming the root overview right away

### Requirement: Strict read-only source access
The system SHALL never modify target repositories, pull requests, branches, or local source files during context loading or exploration.

#### Scenario: Read-only guarantee across all loaders
- **WHEN** any source loader executes against GitHub or the local filesystem
- **THEN** only read-only inspection operations are performed and no commits, PR comments, or file writes are executed
