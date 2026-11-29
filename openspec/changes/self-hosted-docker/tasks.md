# Tasks

## 1. Remote Server Configuration & Local-Path Hardening

- [x] 1.1 Extend `server/src/cli.ts` (`parseCliArgs`, `formatCliHelp`, `startShowMeServer`, and `bindServerWithFallback`) to support `--host` (`SHOWME_HOST`), `SHOWME_PORT`, `SHOWME_AGENT`, `SHOWME_MODEL`, and `--no-local-paths` (`SHOWME_DISABLE_LOCAL_PATHS=1|true`), and verify flag/env precedence and binding behavior with Vitest tests in `server/src/cli.test.ts`
- [x] 1.2 Thread `allowLocalPaths` through `server/src/sources/index.ts`, `server/src/session-store.ts`, and `server/src/app.ts` so `POST /api/sessions`, `POST /api/sessions/:id/roots`, and `resolveAndLoadSource` reject local filesystem paths with HTTP `400` (and run freeform prompts inside the empty sandbox directory) when disabled, and verify with Vitest tests in `server/src/app.test.ts` and `server/src/sources/local-path.test.ts`

## 2. Dynamic Userscript Origin for Self-Hosted HTTPS / Tailscale

- [x] 2.1 Update `GET /showme-github.user.js` in `server/src/app.ts` to resolve the public origin from `SHOWME_PUBLIC_URL` or forwarded request headers (`X-Forwarded-Proto` + `X-Forwarded-Host` / `Host`), rewrite `DEFAULT_SERVER_URL`, and append `@connect <hostname>` for non-localhost origins, and update `userscript/showme-github.user.js` so remote `https://` origins always open directly in a new tab without falling back to `showme://`; verify with Vitest tests in `server/src/app.test.ts` and `userscript/showme-github.test.ts`

## 3. Docker & Unraid + Tailscale Deployment

- [x] 3.1 Create multi-stage `Dockerfile`, `.dockerignore`, and `docker-compose.yml` bundling Node 24, built ShowMe (`shared`, `web`, `server`, `userscript`), `@openai/codex`, and `gh` CLI with a `/api/health` `HEALTHCHECK` and single `/data` persistence layout (`SHOWME_DATA_DIR=/data`, `CODEX_HOME=/data/codex`, `GH_CONFIG_DIR=/data/gh`), and verify the container config and build/syntax check cleanly
- [x] 3.2 Document self-hosted Docker & Unraid + Tailscale setup (including single `/mnt/user/appdata/showme:/data` mount, one-time `docker exec -it showme codex login --device-auth`, optional `gh auth login`, and 1-click userscript install from the Tailscale URL) in `README.md`, and verify full `npm run build`, `npm run typecheck`, and `npm test` pass cleanly
