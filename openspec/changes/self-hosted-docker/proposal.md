# Proposal

## Why

ShowMe currently binds strictly to `127.0.0.1`, always allows local filesystem path loading, and serves the GitHub userscript hardcoded to `http://127.0.0.1:4173`. Running a personal self-hosted ShowMe instance on a home server (e.g., an Unraid Docker container accessed privately over Tailscale HTTPS) backed by a Codex OAuth subscription requires configurable host/environment binding, local-path hardening, dynamic userscript origin injection, and a turn-key container image.

## What Changes

- Add `--host <addr>` (`SHOWME_HOST`), `SHOWME_PORT`, `SHOWME_AGENT`, `SHOWME_MODEL`, and `--no-local-paths` (`SHOWME_DISABLE_LOCAL_PATHS=1`) flags/environment variables to the ShowMe server CLI and source resolver.
- Enforce local-path blocking across `resolveAndLoadSource`, `POST /api/sessions`, and `POST /api/sessions/:id/roots` whenever `--no-local-paths` / `SHOWME_DISABLE_LOCAL_PATHS` is active so server/container files (such as Codex OAuth credentials) can never be read through the API.
- Dynamically rewrite `DEFAULT_SERVER_URL` and `@connect` in `GET /showme-github.user.js` based on `SHOWME_PUBLIC_URL` or the incoming request origin (`X-Forwarded-Proto` + `Host`), keeping `http://127.0.0.1:4173` as the default for local installs while enabling zero-edit 1-click installation from Tailscale/HTTPS self-hosted instances.
- Add a multi-stage `Dockerfile`, `.dockerignore`, `docker-compose.yml`, and Unraid + Tailscale setup documentation bundling Node 24, ShowMe, `@openai/codex`, and `gh` CLI with all persistent state (`SHOWME_DATA_DIR`, `CODEX_HOME`, `GH_CONFIG_DIR`) unified under a single `/data` volume.

## Capabilities

### New Capabilities
- `remote-server-config`: Configurable bind host, environment-variable defaults, and `--no-local-paths` hardening for running ShowMe safely on a personal server or container.
- `dynamic-userscript-origin`: Dynamic origin and `@connect` injection when serving `/showme-github.user.js` so userscripts installed from a self-hosted HTTPS/Tailscale instance target that server automatically.
- `container-deployment`: Production Docker image, Compose template, and single-volume `/data` persistence layout for self-hosting ShowMe with Codex CLI on Unraid/Docker + Tailscale.

### Modified Capabilities
<!-- None; existing local localhost workflows remain backward-compatible. -->

## Impact

- `server/src/cli.ts`: Add `--host`, `--no-local-paths`, and `SHOWME_*` env defaults.
- `server/src/sources/index.ts`, `server/src/session-store.ts`, `server/src/app.ts`: Thread `allowLocalPaths` option through session creation/root loading and render dynamic userscript origin in `GET /showme-github.user.js`.
- `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `README.md`: Container build, healthcheck, single `/data` mount layout, and Unraid + Tailscale onboarding docs.
