# Spec Delta

## Purpose

Registers and handles the `showme://` custom URL protocol on Windows without administrator privileges so clicking ShowMe from GitHub automatically starts the local ShowMe server in the background when it is not yet running.

## ADDED Requirements

### Requirement: Per-user Windows protocol registration and removal
The system SHALL provide `show-me --install-protocol` and `show-me --uninstall-protocol` commands on Windows that create or remove the `showme://` URL handler under `HKCU\Software\Classes\showme` without requiring administrator privileges.

#### Scenario: Installing the protocol handler on Windows
- **WHEN** the user runs `show-me --install-protocol` on Windows
- **THEN** the CLI writes the `HKCU\Software\Classes\showme` URL protocol keys pointing to the current Node executable and built ShowMe CLI (`--handle-url "%1"`) and prints confirmation

#### Scenario: Uninstalling the protocol handler on Windows
- **WHEN** the user runs `show-me --uninstall-protocol` on Windows
- **THEN** the CLI removes `HKCU\Software\Classes\showme` cleanly and prints confirmation

### Requirement: Protocol URL handling with detached cold-start and reuse
The system SHALL support `show-me --handle-url <showme-uri>` to validate `showme://open?url=<github-pr-url>` requests strictly as GitHub PR URLs, start `show-me --serve --port 4173` detached and hidden if `127.0.0.1:4173` is not already healthy, wait until `/api/health` responds, and open `http://127.0.0.1:4173/open?url=<encoded-pr-url>` in the default browser.

#### Scenario: Handling `showme://open` when server is already running
- **WHEN** `show-me --handle-url "showme://open?url=https%3A%2F%2Fgithub.com%2Forg%2Frepo%2Fpull%2F6443"` runs while `http://127.0.0.1:4173/api/health` is already responding
- **THEN** the handler does not spawn a second server, immediately opens `http://127.0.0.1:4173/open?url=...` in the browser, and exits with code 0

#### Scenario: Handling `showme://open` when server is stopped (cold start)
- **WHEN** `show-me --handle-url "showme://open?url=https%3A%2F%2Fgithub.com%2Forg%2Frepo%2Fpull%2F6443"` runs while port `4173` is not listening
- **THEN** the handler spawns `show-me --serve --port 4173` as a detached hidden background process, waits until `http://127.0.0.1:4173/api/health` returns HTTP 200, opens `http://127.0.0.1:4173/open?url=...` in the browser, and exits with code 0

#### Scenario: Rejecting malformed or non-PR protocol URLs
- **WHEN** `show-me --handle-url "showme://open?url=C:/Windows/win.ini"` is invoked
- **THEN** the handler exits with a non-zero exit code without starting a server or opening a browser
