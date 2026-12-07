# ShowMe

Interactive, streaming **OpenUI** explorer for understanding and reviewing GitHub pull requests, local codebases, and technical topics — powered by your locally installed **Claude Code** or **Codex** CLI (no separate LLM API keys required).

## Features

- **Fast two-stage GitHub PR loading** via local `gh` CLI (Stage 1 metadata + file stats render the initial OpenUI overview immediately while Stage 2 preloads diffs in the background for lazy-loaded drill-downs).
- **Local path & freeform prompt support** for inspecting directories, individual files, or conceptual questions strictly read-only.
- **Persistent sessions with instant restore & lazy rehydration** saved automatically under `~/.showme/sessions/` (`SHOWME_DATA_DIR` override), with custom session names (defaulting to generated IDs), browser Session Switcher, and automatic resume for previously reviewed PRs/paths.
- **One-click GitHub PR browser button** via a Greasemonkey / Tampermonkey / Violentmonkey userscript (`userscript/showme-github.user.js`) with a predictable local server mode (`show-me --serve` on port `4173`) and an optional Windows `showme://` protocol handler fallback for automatic cold-start.
- **3-pane exploration UI**:
  - **Left:** Auto-updating multi-root Exploration Tree (`+` to add additional PRs, paths, or topics) & top breadcrumb trail with URL sync (`?session=...&node=...`).
  - **Center:** Live streaming OpenUI document (`@openuidev/react-lang`) with `ExploreButton` drill-downs, Shiki `CodeDiff`/`CodeBlock`, Mermaid `Diagram`, `Callout`, `RiskBadge`, and inline code formatting.
  - **Right:** Persistent Chat & Comments sidebar with hover `[+ Comment]` block attachment, clickable reference chips that jump back and highlight the target block, live OpenUI view editing from chat, and **Explore as branch** promotion into the tree.
- **Pluggable persistent CLI drivers** (`claude` `stream-json` + `--fork-session`, and `codex app-server --stdio` JSON-RPC + `thread/fork`) enforced in read-only mode.

## Prerequisites

- **Node.js 24+**
- **GitHub CLI (`gh`)** authenticated via `gh auth login` (for GitHub PR URLs, including private repositories)
- At least one local CLI agent installed and authenticated:
  - **Claude Code CLI** (`claude`)
  - **OpenAI Codex CLI** (`codex`)

## Install & Build

```bash
npm install
npm run install:cli
```

`npm run install:cli` builds all workspaces and registers both `showme` and `show-me` into a directory already on your `PATH` (`%APPDATA%\npm` on Windows, `~/.local/bin` on macOS/Linux — works cleanly with NVM and requires no admin rights). To remove the commands later, run `npm run uninstall:cli`.

If you prefer not to register a global command, build locally with `npm run build` and run `node server/dist/cli.js ...`.

## CLI Usage

```bash
# Resume the most recent saved session (or open the browser start view)
showme

# Review a GitHub Pull Request (auto-resumes existing session for this PR unless --new)
showme https://github.com/owner/repo/pull/6443
showme https://github.com/owner/repo/pull/6443 -n demo-pr-6443
showme https://github.com/owner/repo/pull/6443 --new --agent codex

# Explore any public https:// web page
showme https://news.ycombinator.com

# Explore a local folder or file with a focus prompt
showme ./src/auth "Explain the token refresh flow"

# Ask a freeform conceptual question
showme "Explain OAuth 2.0 PKCE step by step"

# Manage saved sessions from the terminal
showme --list
showme --resume demo-pr-6443
showme --rename sess_abc123 demo-pr-6443

# Start server without automatically opening a browser tab
showme ./shared/src --no-open

# Run background local server for browser/userscript launches (default port 4173)
showme --serve
```

## GitHub PR Browser Button (Greasemonkey / Tampermonkey / Violentmonkey)

Add a native **ShowMe** button directly to every GitHub Pull Request header so you can open (or auto-resume) a PR in ShowMe with one click:

1. Start the local ShowMe server once:
   ```bash
   show-me --serve
   ```
   (or `node server/dist/cli.js --serve`)
2. Open **[http://127.0.0.1:4173/showme-github.user.js](http://127.0.0.1:4173/showme-github.user.js)** in your browser with Greasemonkey, Tampermonkey, or Violentmonkey installed and click **Install**.
3. *(Optional, Windows)* Register the per-user `showme://` protocol handler (no admin rights required) so clicking **ShowMe** on GitHub automatically starts `show-me --serve` in the background even when it isn't running yet:
   ```bash
   show-me --install-protocol
   ```
   To remove the protocol handler later:
   ```bash
   show-me --uninstall-protocol
   ```

> **Security note:** `GET /open?url=...` and `showme://` allow GitHub Pull Request URLs (direct auto-resume/open) and public `https://` web pages (e.g., replacing `https://` with `showme://` in the address bar, such as `showme://news.ycombinator.com`). Non-PR web pages require an explicit confirmation click in ShowMe before fetching or starting an agent and run in an isolated empty sandbox directory. Local filesystem paths, `http://`, `localhost`, and private network IP addresses are strictly blocked.

### Options & Environment

| Flag / Env | Description |
| --- | --- |
| `--agent, -a <claude\|codex>` / `SHOWME_AGENT` | Select the local CLI agent driver (auto-detects by default) |
| `--model, -m <name>` / `SHOWME_MODEL` | Optional model override passed to the selected CLI driver |
| `--name, -n <name>` | Assign a custom human-readable name to the session |
| `--resume, -r <id\|name>` | Resume a saved session by generated ID or custom name |
| `--rename <id\|name> <new-name>` | Rename a saved session from the terminal |
| `--list, -l` | List all saved sessions ordered by most recently updated |
| `--new` | Force creating a fresh session even if a saved session matches the target |
| `--serve` | Run the HTTP server without opening a browser (default port `4173`) |
| `--host <addr>` / `SHOWME_HOST` | Bind host address (defaults to `127.0.0.1`; set `0.0.0.0` inside Docker) |
| `--port, -p <number>` / `SHOWME_PORT` | Bind to a specific port (defaults to `4173`, falling back to a free port if busy) |
| `--no-local-paths` / `SHOWME_DISABLE_LOCAL_PATHS=1` | Block reading local filesystem paths via API/CLI (recommended for server/Docker deployments) |
| `--install-protocol` | Register Windows per-user `showme://` protocol handler (`HKCU\Software\Classes\showme`) |
| `--uninstall-protocol` | Remove Windows per-user `showme://` protocol handler |
| `--no-open` | Print the local URL without opening the default browser |
| `--help, -h` | Print CLI usage help |
| `SHOWME_DATA_DIR` | Override the storage directory (defaults to `~/.showme`, saving sessions under `<dir>/sessions/`) |
| `SHOWME_PUBLIC_URL` | Optional public origin (e.g. `https://showme.your-tailnet.ts.net`) injected into `/showme-github.user.js` |

## Self-Hosting with Docker (Unraid + Tailscale)

You can run a personal ShowMe instance on a home server (such as **Unraid**) backed directly by your **Codex** subscription (`@openai/codex` + `gh` CLI are bundled in the image) and access it privately from any laptop or phone over **Tailscale**:

> **Important:** ShowMe has no built-in user login. Expose it **only** inside a private network (such as Tailscale) or behind an authenticating reverse proxy (Cloudflare Access, Authelia, Caddy basic auth). Local filesystem path loading is disabled by default in the container (`SHOWME_DISABLE_LOCAL_PATHS=1`).

1. **Build and start the container** (on Unraid, mount `/mnt/user/appdata/showme` to `/data` — all persistent state lives inside that single folder: sessions under `/data/sessions`, Codex OAuth under `/data/codex`, and optional `gh` auth under `/data/gh`):
   ```bash
   docker compose up -d --build
   ```
2. **Authenticate Codex once** using headless device OAuth (persisted in `/data/codex` across container updates):
   ```bash
   docker exec -it showme codex login --device-auth
   ```
3. *(Optional)* **Authenticate `gh` CLI** if you want to review private GitHub PRs from this server:
   ```bash
   docker exec -it showme gh auth login
   ```
4. **Expose privately over Tailscale HTTPS** (e.g. Unraid Tailscale sidecar / Tailscale Serve pointing to port `4173` -> `https://showme.<your-tailnet>.ts.net`).
5. **Install the GitHub userscript in 1 click** by opening `https://showme.<your-tailnet>.ts.net/showme-github.user.js` in your browser. ShowMe automatically injects your Tailscale origin and `@connect` host into the script — no manual editing or `showme://` protocol handler needed.

## Android App (Jetpack Compose)

ShowMe includes a native Android app under [`android/`](android/) built with **Jetpack Compose** and the official **OpenUI Compose** surface (`com.openui:openui-compose`). It connects directly to any ShowMe server (local over USB or self-hosted over Tailscale HTTPS) without modifying the backend.

### Highlights

- **Multi-server profiles**: Switch between your local workstation and self-hosted Tailscale ShowMe instances, with live `/api/health` validation.
- **Mobile 3-tab layout (`Tree | View | Chat`)**: Full exploration tree (with multi-root support), native OpenUI rendering (16 components, Karla/Montserrat/Noto Sans Mono typography, offline Mermaid diagrams with pinch-to-zoom/pan lightbox, syntax-highlighted code & diffs, snapshot version history), and rich Markdown + inline OpenUI chat with block-comment chips and interactive tool approvals (`Allow once` / `Allow for session` / `Deny`).
- **Android Share Sheet & `showme://` deep links**: Share a GitHub PR URL, public `https://` page, or text from Chrome or the GitHub app straight into ShowMe (general web URLs require explicit confirmation).
- **Offline cache & smart background notifications**: Room stale-while-revalidate caching lets you read cached sessions offline, while a lifecycle-aware foreground service stays active only when streams or pending approvals are in flight in the background (with inline `Allow once` / `Deny` notification actions).

### Build & Install Locally

Requires **JDK 17** and the Android SDK (`platforms;android-37.0` and `build-tools;37.0.0`).

```bash
cd android
./gradlew :app:openuiExportSpec :app:testDebugUnitTest :app:assembleDebug

# Install onto a connected Android device or emulator
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

### Connecting to Your ShowMe Server

- **Self-hosted (Tailscale HTTPS, recommended):** Start ShowMe over Tailscale Serve (see above) and enter `https://showme.<your-tailnet>.ts.net` during Android onboarding.
- **Local desktop over USB (`adb reverse`):**
  ```bash
  showme --serve
  adb reverse tcp:4173 tcp:4173
  ```
  Then enter `http://127.0.0.1:4173` in the Android app (debug builds allow cleartext localhost traffic; release builds require HTTPS).

## Development Commands

```bash
# Typecheck all workspaces (shared, server, web)
npm run typecheck

# Run all unit & UI tests
npm test

# Build production bundle (shared -> web/dist -> server/dist)
npm run build

# Run server CLI in dev mode via tsx (with --no-open if pairing with Vite dev server)
npm run dev -- ./shared/src --port 4173 --no-open
npm run dev:web
```
