# Spec Delta

## Purpose

Runs locally installed subscription-backed CLI coding agents in persistent streaming mode behind a uniform driver interface, emitting live OpenUI Lang streams and chat responses without direct LLM API billing.

## ADDED Requirements

### Requirement: Uniform persistent streaming agent interface
The system SHALL define a driver-agnostic contract that supports starting a session, streaming OpenUI Lang generation for a root or child exploration node, streaming contextual chat responses, cancelling an in-flight stream, and shutting down cleanly.

#### Scenario: Driver interchangeability
- **WHEN** a session is started with either the Claude driver or the Codex driver
- **THEN** the server and browser consume the same normalized stream event types (token deltas, status updates, completion, and errors) regardless of which driver is active

### Requirement: Claude CLI persistent streaming driver
The system SHALL include a Claude driver that runs the local `claude` CLI in non-interactive persistent streaming JSON mode with partial message chunks enabled and minimal startup overhead, injecting the OpenUI schema via system prompt and restricting tool access to read-only inspection.

#### Scenario: Real-time token streaming for a node
- **WHEN** the Claude driver generates an OpenUI overview or drill-down
- **THEN** partial text deltas are forwarded incrementally to the client as they arrive rather than buffered until turn completion

#### Scenario: Concurrent drill-down or chat while another stream is active
- **WHEN** the user triggers a second drill-down or sends a chat message while a turn is already streaming on the root session
- **THEN** the driver executes the concurrent request using a forked session derived from the established root session context so requests do not block each other

### Requirement: Codex CLI persistent app-server driver
The system SHALL include a Codex driver that runs the local `codex app-server` in persistent stdio JSON-RPC mode, managing a root thread and streaming incremental response deltas.

#### Scenario: Persistent thread and branching in Codex
- **WHEN** the Codex driver starts a session and the user drills down into multiple subtopics
- **THEN** the driver maintains a persistent root thread for the session and forks threads for independent drill-down branches while streaming token deltas in real time

### Requirement: Read-only tool enforcement
The system SHALL configure every CLI agent driver to operate in read-only mode so the agent cannot edit files, run destructive shell commands, or post external mutations while explaining or reviewing.

#### Scenario: Agent attempts a disallowed write action
- **WHEN** an agent under either driver attempts to modify files or execute a non-read-only command
- **THEN** the driver's permission policy denies the operation and keeps the exploration session safe and read-only

### Requirement: OpenUI Lang output discipline and error recovery
The system SHALL instruct active drivers to emit valid OpenUI Lang matching the registered component catalog for node views, and SHALL handle malformed or interrupted streams gracefully.

#### Scenario: Agent process error or unexpected exit
- **WHEN** the underlying CLI process exits unexpectedly or returns an authentication/quota error
- **THEN** the driver emits a structured error event to the affected node or chat turn with a retry option without crashing the local server
