# Design

## Context

ShowMe already supports a persistent headless Codex CLI driver (`CodexAppServerDriver` via `codex app-server --stdio`, read-only sandbox, `approvalPolicy: "never"`, and `thread/fork`), atomic JSON session persistence under `SHOWME_DATA_DIR`, general public `https://` web page loading with a CSRF confirmation screen, and a 1-click installable GitHub PR userscript. See `proposal.md` for motivation and scope.

For a personal Unraid server accessed privately over Tailscale, Tailscale provides transport encryption (HTTPS via Tailscale Serve / sidecar) and device-level authentication, eliminating the need for multi-user auth inside ShowMe itself while still requiring container-level filesystem hardening and dynamic origin handling.

## Goals / Non-Goals

**Goals:**
- Run ShowMe cleanly inside a single Unraid/Docker container backed directly by `@openai/codex` (avoiding extra gateway hops or agent-loop interference from Hermes).
- Keep all persistent state (sessions, Codex OAuth token, optional `gh` config) inside a single `/data` volume mount (`/mnt/user/appdata/showme:/data`).
- Prevent any container/server filesystem reads via API when `--no-local-paths` / `SHOWME_DISABLE_LOCAL_PATHS=1` is enabled.
- Make 1-click GitHub userscript installation work directly from a Tailscale HTTPS URL without manual editing.

**Non-Goals:**
- Multi-user authentication, user accounts, or public-internet exposure without a private network/proxy (Tailscale / Cloudflare Access / reverse proxy handles access control).
- Adding an OpenAI-compatible / Hermes HTTP driver in this change (can be added as a separate change later if multi-provider routing is needed).
- Shipping a prebuilt container to GHCR automatically (can be added via GitHub Actions later; this change ships the `Dockerfile`, `.dockerignore`, `docker-compose.yml`, and build/run instructions).

## Decisions

### 1. Direct `codex` CLI inside the container (vs. Hermes HTTP gateway)

- **Decision**: Bundle `@openai/codex` directly inside the ShowMe Docker image and use the existing `CodexAppServerDriver`.
- **Rationale**:
  - `codex app-server --stdio` keeps a warm persistent process with native `thread/fork`, zero extra HTTP/gateway hop, and strict `sandbox: "read-only"` + `approvalPolicy: "never"`.
  - Hermes' `/v1/chat/completions` runs Hermes' own agent loop (tools, memory, interim progress messages), which risks breaking OpenUI DSL streaming and widening prompt-injection blast radius when explaining untrusted web pages.
  - One-time headless login via `docker exec -it showme codex login --device-auth` stores OAuth credentials under `CODEX_HOME=/data/codex`.

### 2. Server Binding, Env Defaults & Local-Path Hardening

- **CLI & Env precedence (`server/src/cli.ts`)**:
  - Explicit CLI flags always override `SHOWME_*` env vars, which override built-in defaults:
    - `host`: `--host` > `SHOWME_HOST` > `"127.0.0.1"`
    - `port`: `--port` / `-p` > `SHOWME_PORT` > `4173`
    - `agent`: `--agent` / `-a` > `SHOWME_AGENT` > auto-detect
    - `model`: `--model` / `-m` > `SHOWME_MODEL` > undefined
    - `allowLocalPaths`: `--no-local-paths` or `SHOWME_DISABLE_LOCAL_PATHS=1|true` sets `allowLocalPaths = false` (default `true` for local CLI usage).
- **Local-path enforcement (`server/src/sources/index.ts`, `server/src/session-store.ts`, `server/src/app.ts`)**:
  - Add `allowLocalPaths?: boolean` (default `true`) to `ResolveSourceInput` and `SessionManagerOptions`.
  - Before creating a session or adding a root when `allowLocalPaths === false`:
    - If `target` is a GitHub PR URL -> allowed.
    - If `target` is a public `https://` URL -> allowed.
    - If `target` looks like a filesystem path (absolute, relative `./` / `../`, Windows drive, or resolves to an existing path on disk) -> reject immediately with HTTP `400 Bad Request` (`Local filesystem paths are disabled on this server.`).
    - Otherwise treat as a freeform prompt (with `workingDirectory` set to the empty sandbox directory `ensureWebSandboxDir()` instead of `process.cwd()`, so even a prompt-injected agent has zero container files in its `cwd`!).

### 3. Dynamic Userscript Origin (`server/src/app.ts`)

- When `GET /showme-github.user.js` runs:
  - Resolve `origin`:
    1. If `options.publicUrl` or `process.env.SHOWME_PUBLIC_URL` is a valid `http://` or `https://` URL -> use its `.origin`.
    2. Else derive from `X-Forwarded-Proto` (falling back to request URL protocol) + `X-Forwarded-Host` / `Host` header.
    3. Fallback to `http://127.0.0.1:4173`.
  - Rewrite `const DEFAULT_SERVER_URL = "http://127.0.0.1:4173";` -> `const DEFAULT_SERVER_URL = "<origin>";`.
  - If the resolved hostname is not `127.0.0.1` or `localhost`, inject `// @connect      <hostname>` right after `// @connect      localhost` in the `==UserScript==` header.
  - Also disable the `showme://` protocol fallback when the configured `DEFAULT_SERVER_URL` is a remote `https://` origin? Actually keeping the health probe (which turns green when the Tailscale server is up) and using `href = "${baseUrl}/open?url=..."` when reachable—or even better, for non-localhost `https://` origins where `showme://` doesn't make sense, always keeping `href = "${baseUrl}/open?url=..."` with `target="_blank"`! That way clicking **ShowMe** on a Tailscale server ALWAYS opens the server tab directly even if a probe is still in flight or throttled!

### 4. Container Image & Single `/data` Volume

- Multi-stage `Dockerfile`:
  - `builder` stage (`node:24-bookworm-slim`): installs deps (`npm ci`), builds `shared`, `web`, `server`.
  - `runtime` stage (`node:24-bookworm-slim`): installs `gh` CLI (official Debian package or binary) + `git` + `ca-certificates` + `@openai/codex` globally, copies production `node_modules`, built `shared/dist`, `web/dist`, `server/dist`, and `userscript/`, sets:
    - `SHOWME_HOST=0.0.0.0`
    - `SHOWME_PORT=4173`
    - `SHOWME_AGENT=codex`
    - `SHOWME_DISABLE_LOCAL_PATHS=1`
    - `SHOWME_DATA_DIR=/data`
    - `CODEX_HOME=/data/codex`
    - `GH_CONFIG_DIR=/data/gh`
  - `EXPOSE 4173`, `VOLUME /data`, `HEALTHCHECK` probing `http://127.0.0.1:4173/api/health`.
  - Entrypoint/CMD ensures `/data/sessions`, `/data/codex`, `/data/gh` exist and starts `node server/dist/cli.js --serve`.
- `docker-compose.yml`:
  - Clean Compose file showing the single volume mount (`./data:/data`, or `/mnt/user/appdata/showme:/data` on Unraid), env overrides (`SHOWME_PUBLIC_URL`, `SHOWME_MODEL`), and Tailscale sidecar note.

## Risks / Trade-offs

- **Codex consumer subscription rate limits** -> Mitigation: Personal single-user instance over Tailscale keeps usage low and identical to local usage; sessions persist in `/data/sessions` so previously reviewed PRs and web pages resume instantly without re-running Codex.
- **Unintended exposure if user exposes port 4173 publicly without Tailscale/proxy auth** -> Mitigation: Document clearly in `README.md` and `docker-compose.yml` that ShowMe has no built-in login and should be placed behind Tailscale or an authenticating reverse proxy; `--no-local-paths` limits blast radius by default in Docker.
- **Container image size with `@openai/codex` + `gh`** -> Mitigation: Multi-stage build omits TypeScript/Vite/Vitest devDependencies from the runtime layer (`npm prune --omit=dev` or production-only copy).
