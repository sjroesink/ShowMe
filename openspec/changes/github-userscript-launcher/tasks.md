# Tasks

## 1. Local Server `/open`, Default Port `4173`, and `--serve` Mode

- [x] 1.1 Extend `SessionManager` (`findAndLoadMatchingPr`) and Hono routes in `server/src/app.ts` to add strict GitHub-PR-only `GET /open?url=...` (auto-resuming existing sessions unless `new=1` and redirecting `302` to `/?session=<id>`), CORS + Private Network Access headers on `GET`/`OPTIONS /api/health`, and `GET /showme-github.user.js`, and verify all paths and security rejections with Vitest tests in `server/src/app.test.ts`
- [x] 1.2 Update `server/src/cli.ts` to default to port `4173` (with clean fallback to a free port when `4173` is busy and `--port` was omitted) and add `show-me --serve` mode, and verify with Vitest CLI tests in `server/src/cli.test.ts`

## 2. Windows `showme://` Protocol Handler

- [x] 2.1 Implement `server/src/protocol.ts` with strict `parseShowMeProtocolUrl` validation (GitHub PR URLs only), Windows HKCU `reg.exe` install/uninstall helpers (`installWindowsProtocol`, `uninstallWindowsProtocol`), and `handleProtocolUrl` (reusing a healthy server on port `4173` or spawning `show-me --serve --port 4173 --no-open` detached/hidden, waiting for `/api/health`, and opening the browser), and verify with Vitest unit tests in `server/src/protocol.test.ts`
- [x] 2.2 Wire `--install-protocol`, `--uninstall-protocol`, and `--handle-url <uri>` into `server/src/cli.ts` (`parseCliArgs`, `formatCliHelp`, and `main`) and verify argument parsing and help output in `server/src/cli.test.ts`

## 3. GitHub PR Userscript (Greasemonkey / Tampermonkey / Violentmonkey)

- [x] 3.1 Create `userscript/showme-github.user.js` matching `https://github.com/*/*/pull/*`, injecting a single native-styled **ShowMe** button into the PR header actions bar across Turbo/SPA navigations, probing `http://127.0.0.1:4173/api/health` proactively via `GM.xmlHttpRequest` / `GM_xmlhttpRequest` (with `fetch` fallback), and routing clicks synchronously to `http://127.0.0.1:4173/open?url=...` when running or `showme://open?url=...` when stopped
- [x] 3.2 Add Vitest jsdom tests in `userscript/showme-github.test.ts` verifying canonical PR URL extraction across sub-tabs (`/files`, `/commits`), idempotent button injection across repeated mutations, and synchronous Option A vs Option B fallback click routing

## 4. Documentation & End-to-End Verification

- [x] 4.1 Update `README.md` with clear setup instructions for `--serve`, 1-click userscript installation (`http://127.0.0.1:4173/showme-github.user.js`), and optional Windows `show-me --install-protocol` / `--uninstall-protocol` fallback, and verify `npm run build`, `npm run typecheck`, `npm test`, and a live local check of `GET /showme-github.user.js`, `GET /api/health` CORS headers, and `GET /open` redirect
