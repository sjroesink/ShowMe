# Spec Delta

## Purpose

Provides a production Docker image, Compose template, and single-volume persistence layout so ShowMe can be self-hosted on Unraid/Docker over Tailscale using a Codex OAuth subscription.

## ADDED Requirements

### Requirement: Turn-key Docker image with bundled Codex and GitHub CLIs
The repository SHALL include a multi-stage `Dockerfile` and `.dockerignore` that build the `shared`, `web`, and `server` workspaces on Node 24, install `@openai/codex` and the GitHub `gh` CLI in the runtime image, expose port `4173`, define a container `HEALTHCHECK` against `/api/health`, and start ShowMe in `--serve` mode with `--no-local-paths` and host `0.0.0.0`.

#### Scenario: Container startup defaults
- **WHEN** the built Docker image starts with no custom command arguments
- **THEN** it runs ShowMe in `--serve` mode bound to `0.0.0.0:4173` with `SHOWME_DISABLE_LOCAL_PATHS=1` and `SHOWME_AGENT=codex`

### Requirement: Single `/data` persistence layout for Unraid and Docker Compose
The container image and `docker-compose.yml` SHALL direct ShowMe sessions (`SHOWME_DATA_DIR=/data`), Codex OAuth credentials (`CODEX_HOME=/data/codex`), and GitHub CLI config (`GH_CONFIG_DIR=/data/gh`) under a single `/data` mount point so all persistent state survives container recreations via one host volume (e.g. `/mnt/user/appdata/showme`).

#### Scenario: Persisting sessions and Codex login across container updates
- **WHEN** the user mounts a host directory to `/data`, authenticates via `docker exec -it showme codex login --device-auth`, and later recreates the container with a newer image
- **THEN** both saved ShowMe sessions and Codex OAuth credentials remain intact without re-authenticating
