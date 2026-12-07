# Proposal

## Why

ShowMe currently ships a mobile-responsive PWA, which is constrained by browser chrome, flaky OS share-sheet integration, no offline session reading, and no background notifications when an agent requests tool approval or finishes streaming. Because OpenUI now provides a first-class Jetpack Compose surface (`com.openui:openui-compose`), we can build a native Android client in `android/` that renders the exact same server-streamed OpenUI Lang natively while adding multi-server profiles, offline caching, Android Share Sheet integration, and background approval/completion notifications—with zero backend protocol rewrite.

## What Changes

- Add a standalone Gradle/Kotlin/Jetpack Compose Android application under `android/` inside the ShowMe monorepo, connecting to any existing ShowMe server (e.g., self-hosted Docker over Tailscale or local `showme --serve` via `adb reverse`).
- Implement all 16 ShowMe OpenUI components (`Page`, `Section`, `Card`, `Text`, `MetricRow`, `Metric`, `KeyValueList`, `KeyValueItem`, `BulletList`, `RiskBadge`, `Callout`, `CodeBlock`, `CodeDiff`, `Diagram`, `ExploreGroup`, `ExploreButton`) natively using `com.openui:openui-compose` with matching Karla/Montserrat/Noto Sans Mono typography, neutral light/dark palette, and cross-client block reference IDs (`LocalOpenUIStatementId`).
- Add native Mermaid rendering via an offline bundled `mermaid.min.js` WebView plus a fullscreen pinch-to-zoom/pan diagram lightbox, and native `AnnotatedString` syntax highlighting for code and diff blocks.
- Build full REST + SSE session management, 3-tab mobile navigation (`Tree | View | Chat`), snapshot version history switcher, rich Chat Markdown + inline `OpenUIView` rendering, and interactive approval cards.
- Add Room-backed offline caching (stale-while-revalidate per server profile) so previously viewed sessions, trees, snapshots, and chats remain readable offline.
- Add Android system integrations: multi-server profile switcher (DataStore), native Android Share Sheet (`ACTION_SEND`) and `showme://` deep links, and a smart foreground SSE service that posts native notifications for pending tool approvals (with inline Allow/Deny actions) and completed/failed streams while active.
- Add a GitHub Actions workflow to build Android APK artifacts alongside local `./gradlew assembleDebug` + `adb install` workflows, plus a catalog parity check comparing exported OpenUI Compose specs against `shared/src/openui-catalog.ts`.

## Capabilities

### New Capabilities
- `android-openui-surface`: Native Jetpack Compose rendering of ShowMe's 16 OpenUI Lang components, inline Markdown/links, code/diff highlighting, offline Mermaid diagrams with fullscreen zoom, and cross-client block comment actions.
- `android-session-client`: Multi-server REST + SSE client, Room stale-while-revalidate offline session cache, 3-tab mobile navigation (`Tree | View | Chat`), session CRUD, snapshot version restore, rich chat with inline OpenUI, and interactive approval resolution.
- `android-system-integrations`: Android Share Sheet (`ACTION_SEND`), `showme://` deep links, and active-stream foreground service notifications for approvals (with Allow/Deny actions) and generation completion.

### Modified Capabilities

## Impact

- **New workspace directory**: `android/` (Gradle Kotlin DSL project with `:app` module, `com.openui:1.3.0` Gradle plugin, Jetpack Compose, OkHttp + SSE, Kotlinx Serialization, Room, DataStore).
- **CI / Tooling**: New `.github/workflows/android.yml` workflow for building and testing the Android module (and uploading debug/release APKs); parity verification script/test against `shared/src/openui-catalog.ts`.
- **Existing `shared/`, `server/`, `web/`**: No breaking changes; existing HTTP + SSE endpoints (`/api/sessions`, `/api/sessions/:id/events`, `/drilldown`, `/chat`, `/promote`, `/retry-*`, `/restore-snapshot`, `/approvals/:approvalId`, `/api/health`) are consumed directly.
