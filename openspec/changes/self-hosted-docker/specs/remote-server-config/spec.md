# Spec Delta

## Purpose

Allows ShowMe to be configured via CLI flags or environment variables for personal server and container deployments, including binding to a configurable network interface and disabling local filesystem path loading.

## ADDED Requirements

### Requirement: Configurable bind host and environment-variable server defaults
The system SHALL allow configuring the HTTP bind host via `--host <address>` or `SHOWME_HOST` (defaulting to `127.0.0.1` when omitted), and SHALL read default values for port (`SHOWME_PORT`), agent driver (`SHOWME_AGENT`), and model override (`SHOWME_MODEL`) from environment variables when the corresponding CLI flags are not explicitly provided.

#### Scenario: Binding to all container interfaces via environment variables
- **WHEN** the server starts with `SHOWME_HOST=0.0.0.0`, `SHOWME_PORT=4173`, `SHOWME_AGENT=codex`, and `--serve`
- **THEN** the HTTP server binds to `0.0.0.0:4173` and selects the `codex` driver by default

#### Scenario: Explicit CLI flags override environment variables
- **WHEN** `SHOWME_HOST=0.0.0.0` and `SHOWME_PORT=4173` are set and the user passes `--host 127.0.0.1 --port 4200`
- **THEN** the server binds to `127.0.0.1:4200`

### Requirement: Disabling local filesystem path loading in server mode
The system SHALL support `--no-local-paths` and `SHOWME_DISABLE_LOCAL_PATHS=1` (or `true`) to reject local file and directory path targets across session creation, root addition, and source loading while continuing to allow GitHub pull request URLs, public `https://` web pages, and freeform prompts.

#### Scenario: Rejecting local filesystem paths when local paths are disabled
- **WHEN** the server runs with `--no-local-paths` (or `SHOWME_DISABLE_LOCAL_PATHS=1`) and a client submits `/etc/passwd`, `./package.json`, or `/data/codex/auth.json` to `POST /api/sessions` or `POST /api/sessions/:id/roots`
- **THEN** the server rejects the request with HTTP `400 Bad Request` without reading any file from disk

#### Scenario: Allowing GitHub PR URLs, public web URLs, and freeform prompts when local paths are disabled
- **WHEN** the server runs with `--no-local-paths` and a client submits a GitHub PR URL, a public `https://` URL, or a freeform conceptual prompt
- **THEN** the server creates and streams the session normally
