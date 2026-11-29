# Spec Delta

## Purpose

Exposes a predictable local ShowMe server port, a background `--serve` mode, a secure GitHub-PR-only `/open` launch/auto-resume redirect endpoint, browser health-probe headers, and a 1-click install URL for the GitHub userscript.

## ADDED Requirements

### Requirement: Predictable default port and `--serve` background mode
The system SHALL bind to `127.0.0.1:4173` by default when `--port` is omitted (falling back cleanly to an ephemeral free port if `4173` is already occupied by another process unless `--port` was explicitly requested), and SHALL support `show-me --serve` to run the local server without opening a browser tab or requiring a target argument.

#### Scenario: Running `show-me --serve`
- **WHEN** the user runs `show-me --serve`
- **THEN** the CLI starts the local server on `127.0.0.1:4173` (or the requested `--port`) without opening a browser window
- **AND** keeps running to serve `/open`, `/api/*`, `/showme-github.user.js`, and the web UI until interrupted

#### Scenario: Default port busy fallback
- **WHEN** the user runs `show-me <target>` without an explicit `--port` flag and port `4173` is already bound by another process
- **THEN** the CLI falls back to an available ephemeral port on `127.0.0.1` instead of crashing

### Requirement: Browser `/open` redirect endpoint restricted to GitHub pull request URLs
The system SHALL expose `GET /open?url=<github-pr-url>[&new=1][&agent=claude|codex]` that strictly validates `url` as a canonical GitHub pull request URL, resumes the most recently updated saved session for that PR unless `new=1` is supplied, or creates and starts a fresh session, and responds with an HTTP `302` redirect to `/?session=<sessionId>`.

#### Scenario: Auto-resuming an existing PR session via `/open`
- **WHEN** a saved session already exists for `https://github.com/org/repo/pull/6443` and the browser requests `GET /open?url=https%3A%2F%2Fgithub.com%2Forg%2Frepo%2Fpull%2F6443`
- **THEN** the server responds with `302 Found` redirecting to `/?session=<existingSessionId>` without creating a duplicate session

#### Scenario: Creating a new PR session via `/open`
- **WHEN** no saved session exists for `https://github.com/org/repo/pull/6443` (or `&new=1` is passed) and the browser requests `GET /open?url=...`
- **THEN** the server creates and persists a new session for that PR, starts Stage 1 loading and OpenUI streaming, and responds with `302 Found` redirecting to `/?session=<newSessionId>`

#### Scenario: Rejecting non-PR or local filesystem paths
- **WHEN** a caller requests `GET /open?url=C:\Users\me\secret.txt` or `GET /open?url=https://example.com`
- **THEN** the server rejects the request with HTTP `400 Bad Request` without reading any local file or starting an agent

### Requirement: Health reachability headers and installable userscript route
The system SHALL return permissive read-only CORS and Private Network Access headers on `/api/health` (`GET` and `OPTIONS`) so browser scripts can probe local server availability, and SHALL serve the GitHub userscript at `GET /showme-github.user.js` with a JavaScript content type.

#### Scenario: Probing `/api/health` from GitHub
- **WHEN** a browser script sends a `GET` or preflight `OPTIONS` request to `http://127.0.0.1:4173/api/health`
- **THEN** the server responds with `Access-Control-Allow-Origin: *` and `Access-Control-Allow-Private-Network: true`

#### Scenario: Installing the userscript directly from ShowMe
- **WHEN** a user navigates to `http://127.0.0.1:4173/showme-github.user.js`
- **THEN** the server serves the valid `==UserScript==` file with `Content-Type: application/javascript; charset=utf-8`
