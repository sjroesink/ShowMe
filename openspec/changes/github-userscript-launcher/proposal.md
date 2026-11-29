# Proposal

## Why

Opening a ShowMe review for a GitHub pull request currently requires copying the PR URL into a terminal and running `show-me <url>`. Adding a native-looking **ShowMe** button directly to GitHub pull request pages via a Greasemonkey/Tampermonkey/Violentmonkey userscript lets reviewers launch or resume a ShowMe explanation in a single click—going straight to the running local server on a predictable port (`4173`) with automatic cold-start fallback via a Windows `showme://` protocol handler when the server is not yet running.

## What Changes

- Make `4173` the default local port for ShowMe (overridable via `--port`, falling back cleanly if unavailable) and add `show-me --serve` to run ShowMe as a ready local background server without opening a tab immediately.
- Add `GET /open?url=<github-pr-url>[&new=1][&agent=claude|codex]` to the local Hono server: strictly validates GitHub PR URLs (rejecting non-PR or local filesystem paths), automatically resumes the most recent saved session for that PR unless `new=1` is passed, or creates a fresh session and redirects (`302`) to `/?session=<id>`.
- Add read-only CORS + Private Network Access headers on `/api/health` and serve the installable userscript directly at `GET /showme-github.user.js`.
- Add a cross-manager userscript (`userscript/showme-github.user.js`, compatible with Greasemonkey 4+, Tampermonkey, and Violentmonkey) that injects a native-styled **ShowMe** button into GitHub pull request headers across Turbo/SPA navigations, probes `http://127.0.0.1:4173/api/health` proactively, opens `http://127.0.0.1:4173/open?url=...` synchronously when running, and falls back synchronously to `showme://open?url=...` when the local server is stopped.
- Add Windows per-user protocol handler management (`--install-protocol`, `--uninstall-protocol`, `--handle-url <uri>`) using `HKCU\Software\Classes\showme` (no admin rights required) so clicking the GitHub button when ShowMe is not running starts `show-me --serve --port 4173` detached (`windowsHide: true`), waits for `/api/health`, and opens the PR in the browser.

## Capabilities

### New Capabilities

- `browser-open-endpoint`: Fixed default local port (`4173`), `--serve` background server mode, strict GitHub-PR-only `GET /open` launch/auto-resume redirect endpoint, `/api/health` reachability headers, and serving `GET /showme-github.user.js`.
- `github-pr-userscript`: Greasemonkey/Tampermonkey/Violentmonkey userscript injecting a native-styled **ShowMe** button on GitHub PR pages across Turbo navigations with proactive health probing and synchronous A+B routing (`http://127.0.0.1:4173/open` with `showme://open` fallback).
- `protocol-handler`: Windows per-user `showme://` custom URL protocol registration (`--install-protocol`, `--uninstall-protocol`) and handler (`--handle-url`) that validates GitHub PR URLs, starts the local ShowMe server detached if stopped, and opens the PR session in the browser.

### Modified Capabilities

<!-- None: no archived main specs exist yet under openspec/specs/. -->

## Impact

- **`server/`**: Extends `app.ts` (`GET /open`, `GET /showme-github.user.js`, `/api/health` CORS/PNA headers), adds `server/src/protocol.ts` (Windows HKCU registry helpers + `showme://` URI parser/dispatcher), and extends `cli.ts` (`--serve`, default port `4173`, `--install-protocol`, `--uninstall-protocol`, `--handle-url`).
- **`userscript/`**: Adds `userscript/showme-github.user.js` plus unit tests validating PR URL extraction, button injection, Turbo re-injection idempotency, and A+B click routing.
- **`README.md`**: Documents installing the userscript (1-click via `http://127.0.0.1:4173/showme-github.user.js`), running `show-me --serve`, and optional Windows `show-me --install-protocol` fallback setup.
- Zero new third-party npm dependencies.
