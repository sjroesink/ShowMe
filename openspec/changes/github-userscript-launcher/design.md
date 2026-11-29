# Design

## Context

ShowMe now persists sessions under `~/.showme/sessions/` and automatically resumes existing sessions for GitHub PR URLs. Currently, however, launching ShowMe requires typing a CLI command in a terminal and binds to a random ephemeral port (`0`), making browser-to-local integration impossible. See `proposal.md` for motivation and scope.

## Goals / Non-Goals

**Goals:**
- One-click launch from any GitHub PR page via a Greasemonkey / Tampermonkey / Violentmonkey userscript (`userscript/showme-github.user.js`).
- Zero-delay synchronous click routing when ShowMe is already running on its default port (`4173`) via proactive health probing (avoiding Windows' ~2s closed-port loopback SYN timeout and popup-blocker rejections).
- Seamless cold-start fallback via a per-user Windows `showme://` protocol handler (`HKCU\Software\Classes\showme`, zero admin rights).
- Strict security boundary: `/open` and `showme://open` accept ONLY validated GitHub PR URLs (`parseGitHubPrUrl`), never arbitrary local filesystem paths.

**Non-Goals:**
- Browser extension store packaging (Chrome Web Store / Firefox AMO); a standard `.user.js` works across Greasemonkey, Tampermonkey, and Violentmonkey immediately.
- macOS / Linux `.desktop` / LaunchServices protocol installation in this change (Windows HKCU registry is the primary target; non-Windows platforms print clear guidance when calling `--install-protocol`).
- Injecting buttons on GitLab or Azure DevOps PR pages.

## Decisions

### 1. Default Port `4173` & `--serve` Mode (`server/src/cli.ts`)

- Define `DEFAULT_SHOWME_PORT = 4173`.
- When `--port` is NOT explicitly passed:
  - Normal launches (`show-me ...`) attempt to bind `127.0.0.1:4173` first; if `EADDRINUSE`, fall back to port `0` so multiple CLI invocations never crash.
  - `--serve` binds `127.0.0.1:4173` (or explicit `--port`) without opening a browser tab and without requiring a target. If `show-me --serve` detects `http://127.0.0.1:<port>/api/health` is already ShowMe, it reports that ShowMe is already serving on that port and exits `0` cleanly.

### 2. Strict `GET /open` Endpoint & Userscript Serving (`server/src/app.ts`)

- `GET /open`:
  - Reads query params: `url` (required), `new` (`"1"` | `"true"` optional), `agent` (`"claude"` | `"codex"` optional).
  - Validates `url` exclusively through `parseGitHubPrUrl(url)` -> returns `400` if invalid (blocks local file paths and non-GitHub URLs!).
  - Unless `new` is truthy, calls `manager.findAndLoadMatchingPr(pr.url)` (which checks live sessions first, then `repository.findMatchingTarget(pr.url)`).
  - If found -> `302` redirect to `/?session=<existing.id>`.
  - Otherwise -> calls `manager.createSession({ target: pr.url, agent })` (persists immediately and starts Stage 1 + OpenUI streaming in background) and returns `302` redirect to `/?session=<created.id>`.
- `GET /api/health` & `OPTIONS /api/health`:
  - Sets `Access-Control-Allow-Origin: *`, `Access-Control-Allow-Methods: GET, OPTIONS`, and `Access-Control-Allow-Private-Network: true`.
- `GET /showme-github.user.js`:
  - Reads `userscript/showme-github.user.js` from the repo root (resolved relative to `server/dist/app.js` -> `../../userscript/showme-github.user.js`) and serves it with `Content-Type: application/javascript; charset=utf-8` so visiting the URL in a browser with Greasemonkey/Tampermonkey triggers the 1-click install prompt.

### 3. Windows Protocol Handler (`server/src/protocol.ts`)

- `parseShowMeProtocolUrl(rawUri: string)`:
  - Parses `showme://open?url=...&new=...&agent=...`.
  - Validates `url` through `parseGitHubPrUrl` and `agent` through `AgentDriverIdSchema`. Throws a clear error for anything else.
- `buildOpenHttpUrl(parsed, port = 4173)`:
  - Builds `http://127.0.0.1:${port}/open?url=${encodeURIComponent(parsed.prUrl)}...`.
- `installWindowsProtocol(opts)` / `uninstallWindowsProtocol(opts)`:
  - Uses Windows built-in `reg.exe` (`HKCU\Software\Classes\showme`) via `execFile` (`shell: false`, zero shell interpolation):
    - `reg add HKCU\Software\Classes\showme /ve /d "URL:ShowMe Protocol" /f`
    - `reg add HKCU\Software\Classes\showme /v "URL Protocol" /d "" /f`
    - `reg add HKCU\Software\Classes\showme\shell\open\command /ve /d "\"<nodePath>\" \"<cliJsPath>\" --handle-url \"%1\"" /f`
  - Injectable command runner for clean cross-platform unit tests.
- `handleProtocolUrl(rawUri, opts)`:
  - Validates URI via `parseShowMeProtocolUrl`.
  - Checks `isServerHealthy(port)` (`GET http://127.0.0.1:${port}/api/health` with short timeout).
  - If NOT healthy: spawns `node <cliJsPath> --serve --port ${port} --no-open` with `{ detached: true, stdio: "ignore", windowsHide: true }` + `.unref()`, then polls `/api/health` every 150ms up to 8s.
  - Calls `openBrowser(buildOpenHttpUrl(parsed, port))`.

### 4. GitHub PR Userscript (`userscript/showme-github.user.js`)

- Standard `==UserScript==` header:
  - `@match https://github.com/*/*/pull/*`
  - `@grant GM.xmlHttpRequest`
  - `@grant GM_xmlhttpRequest`
  - `@connect 127.0.0.1`
  - `@connect localhost`
  - `@run-at document-idle`
- Pure helper logic structured cleanly so Vitest (jsdom) can import/evaluate and unit-test URL extraction, DOM injection idempotency, and A+B routing without needing a real browser extension host.
- Button injection targets GitHub's PR header actions container (`.gh-header-actions`, with fallback to `[data-testid="issue-header-actions"]` / `.gh-header-show .d-flex`), using GitHub's native `.Button.Button--secondary.Button--small` classes plus a tiny inline status dot (emerald when server is reachable, muted grey when cold-start via `showme://`).
- Listens to `turbo:load`, `pjax:end`, `popstate`, `visibilitychange`, `focus`, and a lightweight `MutationObserver` so the button always stays present (once) across SPA navigations.
- **A + B Click Routing:**
  - Proactive health probe runs on PR load, window focus, and button `mouseenter` (throttled to at most once every 3s, 500ms timeout).
  - Click handler executes **synchronously**:
    - If `serverReachable === true`: `window.open("http://127.0.0.1:4173/open?url=" + encodeURIComponent(prUrl), "_blank", "noopener")`.
    - Else: `window.location.href = "showme://open?url=" + encodeURIComponent(prUrl)` and schedules a health re-probe 2.5s later.

## Risks / Trade-offs

- **GitHub DOM class changes on PR header** -> Mitigation: Check multiple known header selectors (`.gh-header-actions`, `[class*="HeaderActions"]`, `.gh-header-show`) and use a clean fallback floating pill if GitHub redesigns the PR header.
- **Browser first-time protocol confirmation dialog for `showme://`** -> Mitigation: Primary path (Option A) avoids `showme://` completely whenever `show-me --serve` is running; Option B only fires on cold start, and browsers remember "Always allow" after the first click.
- **Unauthenticated `GET /open` abuse from external websites** -> Mitigation: Bound strictly to `127.0.0.1` and strictly allowlisted to valid `https://github.com/<owner>/<repo>/pull/<number>` URLs (zero local filesystem exposure).
