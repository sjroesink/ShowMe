# Spec Delta

## Purpose

Serves a dynamically configured GitHub PR userscript whose target ShowMe origin and `@connect` host automatically match the self-hosted server it was installed from.

## ADDED Requirements

### Requirement: Dynamic server origin and `@connect` injection for `/showme-github.user.js`
When serving `GET /showme-github.user.js`, the system SHALL determine the public origin from `SHOWME_PUBLIC_URL` (when configured) or the incoming request (`X-Forwarded-Proto` + `X-Forwarded-Host` / `Host`), inject that origin as `DEFAULT_SERVER_URL`, and include its hostname in `@connect` so the installed userscript targets the self-hosted server without manual editing.

#### Scenario: Installing the userscript from a Tailscale HTTPS origin
- **WHEN** a browser requests `GET /showme-github.user.js` with `X-Forwarded-Proto: https` and `Host: showme.my-tailnet.ts.net`
- **THEN** the served JavaScript sets `DEFAULT_SERVER_URL = "https://showme.my-tailnet.ts.net"` and includes `// @connect      showme.my-tailnet.ts.net`

#### Scenario: Explicit `SHOWME_PUBLIC_URL` override takes precedence
- **WHEN** `SHOWME_PUBLIC_URL=https://showme.example.ts.net` is configured and a browser requests `GET /showme-github.user.js`
- **THEN** the served userscript targets `https://showme.example.ts.net` and includes `// @connect      showme.example.ts.net`

#### Scenario: Preserving local `127.0.0.1:4173` behavior by default
- **WHEN** `SHOWME_PUBLIC_URL` is unset and a browser requests `GET /showme-github.user.js` directly from `http://127.0.0.1:4173`
- **THEN** the served userscript targets `http://127.0.0.1:4173` with existing `@connect 127.0.0.1` and `showme://` fallback intact
