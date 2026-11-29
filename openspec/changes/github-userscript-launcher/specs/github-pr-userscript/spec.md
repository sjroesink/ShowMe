# Spec Delta

## Purpose

Injects a native-styled ShowMe button directly onto GitHub pull request pages via a Greasemonkey/Tampermonkey/Violentmonkey userscript that opens the running local ShowMe server immediately and falls back to the `showme://` protocol handler when stopped.

## ADDED Requirements

### Requirement: Native-styled ShowMe button on GitHub pull request pages
The userscript SHALL match GitHub pull request URLs (`https://github.com/*/*/pull/*`), inject a single **ShowMe** button into the PR header actions bar matching GitHub's light and dark mode button styling, and survive GitHub Turbo/SPA page transitions without duplicating buttons.

#### Scenario: Initial load and Turbo navigation to a PR
- **WHEN** the user opens or navigates via Turbo to `https://github.com/org/repo/pull/6443` (including `/files` or `/commits` sub-tabs)
- **THEN** exactly one **ShowMe** button appears in the PR header actions bar
- **AND** the canonical PR URL `https://github.com/org/repo/pull/6443` is targeted regardless of sub-tab

#### Scenario: Repeated DOM mutations do not duplicate the button
- **WHEN** GitHub dynamically re-renders parts of the PR page
- **THEN** the userscript keeps at most one **ShowMe** button mounted in the header

### Requirement: Proactive server health probing with synchronous A+B click routing
The userscript SHALL proactively probe `http://127.0.0.1:4173/api/health` in the background (on page load, window focus, and button hover) using `GM.xmlHttpRequest` / `GM_xmlhttpRequest` (falling back to `fetch`), reflect server availability visually via a subtle status dot on the button, and route clicks synchronously without blocking the browser popup allowlist.

#### Scenario: Clicking ShowMe while the local server is running (Option A)
- **WHEN** the background health probe confirmed `http://127.0.0.1:4173/api/health` is reachable and the user clicks **ShowMe**
- **THEN** the userscript opens `http://127.0.0.1:4173/open?url=<encoded-pr-url>` synchronously in a new browser tab

#### Scenario: Clicking ShowMe while the local server is stopped (Option B fallback)
- **WHEN** the background health probe determined the local server is not reachable and the user clicks **ShowMe**
- **THEN** the userscript synchronously navigates to `showme://open?url=<encoded-pr-url>` to trigger the local protocol handler fallback
- **AND** re-probes server health shortly afterward so subsequent clicks use the running server directly
