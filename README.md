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
npm run build
```

Optionally link the `show-me` binary globally on your machine:

```bash
npm link
```

## CLI Usage

```bash
# Resume the most recent saved session (or open the browser start view)
show-me

# Review a GitHub Pull Request (auto-resumes existing session for this PR unless --new)
node server/dist/cli.js https://github.com/owner/repo/pull/6443
show-me https://github.com/owner/repo/pull/6443 -n demo-pr-6443
show-me https://github.com/owner/repo/pull/6443 --new --agent codex

# Explore a local folder or file with a focus prompt
show-me ./src/auth "Explain the token refresh flow"

# Ask a freeform conceptual question
show-me "Explain OAuth 2.0 PKCE step by step"

# Manage saved sessions from the terminal
show-me --list
show-me --resume demo-pr-6443
show-me --rename sess_abc123 demo-pr-6443

# Start server without automatically opening a browser tab
show-me ./shared/src --no-open

# Run background local server for browser/userscript launches (default port 4173)
show-me --serve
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
| `--agent, -a <claude\|codex>` | Select the local CLI agent driver (auto-detects by default) |
| `--model, -m <name>` | Optional model override passed to the selected CLI driver |
| `--name, -n <name>` | Assign a custom human-readable name to the session |
| `--resume, -r <id\|name>` | Resume a saved session by generated ID or custom name |
| `--rename <id\|name> <new-name>` | Rename a saved session from the terminal |
| `--list, -l` | List all saved sessions ordered by most recently updated |
| `--new` | Force creating a fresh session even if a saved session matches the target |
| `--serve` | Run the local HTTP server in the background without opening a browser (default port `4173`) |
| `--install-protocol` | Register Windows per-user `showme://` protocol handler (`HKCU\Software\Classes\showme`) |
| `--uninstall-protocol` | Remove Windows per-user `showme://` protocol handler |
| `--port, -p <number>` | Bind to a specific localhost port (defaults to `4173`, falling back to a free port if busy) |
| `--no-open` | Print the local URL without opening the default browser |
| `--help, -h` | Print CLI usage help |
| `SHOWME_DATA_DIR` | Override the storage directory (defaults to `~/.showme`, saving sessions under `<dir>/sessions/`) |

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
