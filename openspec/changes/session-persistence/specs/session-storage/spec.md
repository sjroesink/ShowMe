# Spec Delta

## Purpose

Persists ShowMe sessions durably to local disk so exploration trees, rendered OpenUI views, chat threads, block references, and user-assigned session names survive process restarts and can be listed, renamed, matched, or deleted.

## ADDED Requirements

### Requirement: Automatic durable session persistence
The system SHALL persist each session's full state (identity, optional user-assigned name, source metadata, root list, exploration nodes with OpenUI Lang content, chat messages with block references, and timestamps) as an individual JSON file under the local sessions directory (`~/.showme/sessions/` by default, overridable via `SHOWME_DATA_DIR`) using atomic write semantics so an abrupt shutdown never corrupts an existing session file.

#### Scenario: Session saved automatically on milestones
- **WHEN** a root source finishes loading, a node finishes streaming, a chat reply completes, a new root is added, a chat reply is promoted to a branch, or a session is renamed
- **THEN** the system updates the session's `updatedAt` timestamp and writes the validated session snapshot atomically to disk

#### Scenario: Custom storage directory override
- **WHEN** the `SHOWME_DATA_DIR` environment variable is set
- **THEN** the system reads and writes session files under `<SHOWME_DATA_DIR>/sessions/` instead of the user's home directory

### Requirement: Session identity and user-assigned naming
The system SHALL assign every session a unique generated ID (used as its default display identifier when unnamed) and SHALL allow assigning, updating, or clearing an optional human-readable `name`, while keeping the generated ID immutable.

#### Scenario: Default unnamed session identity
- **WHEN** a session is created without a custom name
- **THEN** the session has a unique generated `id` and `name` is omitted
- **AND** session listings display the generated `id` alongside the source title

#### Scenario: Renaming a session
- **WHEN** the user renames an existing session to `"demo-auth-review"`
- **THEN** the session's `name` is persisted as `"demo-auth-review"` while its `id` remains unchanged
- **AND** the session can subsequently be looked up by either its `id` or its case-insensitive `name`

#### Scenario: Rejecting blank or duplicate session names
- **WHEN** the user attempts to assign a name that matches another existing session's name (case-insensitively)
- **THEN** the system rejects the rename with a clear conflict error without overwriting the other session

### Requirement: Interrupted-stream recovery on load
The system SHALL recover gracefully when loading a session file that was saved while a node or chat message was still streaming or pending (for example after `Ctrl+C` or a crash).

#### Scenario: Recovering partially streamed node on load
- **WHEN** a persisted session contains a node whose stored status is `streaming` or `pending` and it already has non-empty OpenUI content
- **THEN** loading the session normalizes that node's status to `ready` so the partial UI renders immediately without an infinite spinner

#### Scenario: Recovering empty interrupted node or chat turn on load
- **WHEN** a persisted session contains a node or assistant chat message whose stored status is `streaming` or `pending` and its content is empty
- **THEN** loading the session normalizes its status to `error` with an actionable message indicating the generation was interrupted before completion

#### Scenario: Skipping corrupted session files during listing
- **WHEN** the sessions directory contains an unreadable or schema-invalid JSON file alongside valid sessions
- **THEN** listing sessions ignores the invalid file without crashing and returns all valid sessions sorted by `updatedAt` descending

### Requirement: Canonical source matching and session deletion
The system SHALL support finding the most recently updated saved session matching a canonical GitHub PR URL or resolved local path, and SHALL support permanently deleting a saved session from disk and memory.

#### Scenario: Matching a GitHub PR URL across URL variants
- **WHEN** a saved session has root source `https://github.com/org/repo/pull/6443` and the user targets `https://github.com/org/repo/pull/6443/files`
- **THEN** the lookup resolves to that saved session (preferring the most recently updated match if multiple exist)

#### Scenario: Deleting a saved session
- **WHEN** a saved session is deleted
- **THEN** its file is removed from disk, it is removed from memory, and subsequent session listings no longer include it
