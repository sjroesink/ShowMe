# Design

## Context

See `proposal.md` for motivation and scope. ShowMe's backend (`server/`) already owns all agent orchestration (`claude`/`codex`), session persistence, interactive tool approvals, UI snapshot history, and SSE event streaming (`/api/sessions/:id/events`). All UI explanations and inline chat UI blocks are transmitted as raw OpenUI Lang (`root = Page(...)`) adhering to the 16-component catalog in `shared/src/openui-catalog.ts`.

OpenUI now publishes an official Jetpack Compose surface (`com.openui:openui-compose:1.3.0` + Gradle plugin `id("com.openui") version "1.3.0"` on Maven Central) that parses and renders streamed OpenUI Lang natively via `@OpenUIComponent`, `OpenUIView`, `LocalOpenUIStatementId`, and `LocalOpenUIIsStreaming`.

## Goals / Non-Goals

**Goals:**
- Deliver a 100% native Jetpack Compose Android client in `android/` with full functional parity with ShowMe's mobile web experience plus offline Room caching, Share Sheet intake, multi-server profiles, and active-stream foreground notifications.
- Keep `server/` and `shared/` protocol-compatible without breaking changes; reuse the exact REST + SSE contract.
- Guarantee long-term component parity between `shared/src/openui-catalog.ts` and Android's 16 `@OpenUIComponent` composables via automated spec comparison.
- Support both local Gradle builds (`./gradlew assembleDebug` + `adb install`) and automated GitHub Actions APK builds.

**Non-Goals:**
- Running AI agent CLIs (`claude`/`codex`) directly on the Android device; agents continue to execute on the configured ShowMe server.
- Firebase Cloud Messaging (FCM) or any cloud relay dependency; notifications work directly over the user's own server connection (e.g., Tailscale HTTPS or local dev).
- Desktop-to-phone push notifications for sessions never opened on Android (can be added later via an optional global `/api/events` or ntfy hook without changing the client architecture).
- Play Store publishing or release signing key management in the repository (CI builds debug/unsigned release APKs; local signing stays out of git).

## Decisions

### 1. Monorepo placement & Gradle toolchain (`android/`)
- **Decision**: Place the standalone Gradle project at `android/` (root `settings.gradle.kts`, `:app` module, Gradle wrapper `gradlew`/`gradlew.bat`, version catalog `gradle/libs.versions.toml`) decoupled from npm workspaces.
- **Toolchain**: Target `minSdk = 26` (required by `com.openui:1.3.0`), `compileSdk` / AGP / Kotlin / Compose BOM aligned with `com.openui:1.3.0` tested versions (verifying SDK 35 vs SDK 37 availability via `sdkmanager` during Task 1).
- **Alternative considered**: Separate Git repo. Rejected because ShowMe's OpenUI catalog and REST/SSE schemas evolve rapidly and monorepo co-location prevents protocol drift.

### 2. Native OpenUI Compose library & catalog parity
- **Decision**: Implement all 16 components in `android/app/src/main/java/com/showme/android/openui/ShowMeComponents.kt` using `@OpenUIComponent` and `@OpenUIName(...)` (to avoid collisions with Material3 `Text`/`Card`), matching the exact positional prop order in `shared/src/openui-catalog.ts`:
  - `Page(title, subtitle?, badges?, sections)`
  - `Section(title, summary?, children)`
  - `Card(title, subtitle?, children)`
  - `Text(content)`
  - `MetricRow(items)` / `Metric(label, value, tone?)`
  - `KeyValueList(title?, items)` / `KeyValueItem(key, value)`
  - `BulletList(title?, items)`
  - `RiskBadge(level, label)`
  - `Callout(variant, title, body)`
  - `CodeBlock(title, filePath?, language?, startLine?, code)`
  - `CodeDiff(title, filePath, language?, diff)`
  - `Diagram(title, mermaid, caption?)`
  - `ExploreGroup(title, items)` / `ExploreButton(id, title, description, focusHint?, filePaths?)`
- **Cross-cutting actions**: Provide `LocalShowMeActions` (`CompositionLocal`) carrying `onExploreDrilldown`, `onCommentBlock`, `onOpenDiagramLightbox`, `existingChildTriggerKeys`, `commentCountsByBlockId`, and `highlightedBlockId`, plus `LocalOpenUIStatementId.current` to build `<activeNodeId>:<statementId>` IDs identical to `web/src/openui/CommentableBlock.tsx`.
- **Parity guard**: Export `openui-spec.json` via `./gradlew openuiExportSpec` and verify in tests that every component name and positional parameter list matches `shared/src/openui-catalog.ts`.

### 3. Rich text, code highlighting, and Mermaid diagrams
- **Typography & Theme**: Bundle Karla, Montserrat, and Noto Sans Mono TTF/WOFF fonts in `res/font/` and define ShowMe's exact light/dark neutral grey `ShowMeColors` (`CompositionLocal`) matching `web/src/index.css`.
- **Markdown**: Implement a lightweight Kotlin `InlineRichText` (`AnnotatedString` with backtick inline code spans, bold, italic, and `LinkAnnotation.Url` strictly filtered to `http://`/`https://`) and `ChatMarkdown` block parser (headings, bullet/numbered lists, blockquotes, tables, fenced code/diff/Mermaid blocks) shared by `ChatScreen`, `Text`, and `Callout`.
- **Code & Diff**: Pure Compose `AnnotatedString` keyword/string/comment/number highlighter supporting ShowMe's 20 common languages with horizontal scroll and colored `+`/`-`/`@@` diff gutters—zero WebView overhead.
- **Mermaid (`Diagram`)**: Bundle `mermaid.min.js` offline in `android/app/src/main/assets/mermaid/` alongside a tiny local HTML host page rendered in an Android `WebView` (`allowFileAccess = false`, `WebViewAssetLoader` or `loadDataWithBaseURL` with no network permissions, strict `securityLevel: "strict"`). Tapping opens a fullscreen Compose `Dialog` hosting an interactive zoom/pan viewer (pinch-to-zoom 25%–400%, double-tap reset, Fit button, drag pan without negative-scroll clipping).
- **Alternative considered**: Rendering Mermaid via a server-side SVG endpoint. Rejected because offline cached sessions would fail to render diagrams without network access, and the backend would gain a headless Chromium/Playwright dependency.

### 4. Networking, SSE streaming, and Room offline cache
- **Networking**: OkHttp 4 + `okhttp-sse` (`EventSources.createFactory`) + `kotlinx.serialization` JSON (`ignoreUnknownKeys = true`) modeling every `ServerEvent` discriminated union variant (`session.snapshot`, `session.updated`, `source.*`, `node.*`, `chat.*`, `chat.openui.delta`, `approval.*`).
- **State flow**: Single `ShowMeSessionRepository` exposing `StateFlow<SessionUiState>` with exponential backoff SSE reconnect and clean cancellation on server/session switch.
- **Offline cache (Room)**:
  - `CachedSessionEntity(serverId, sessionId, name, title, driver, sourceJson, nodeCount, messageCount, updatedAt, cachedAt, sessionStateJson)`
  - Stale-while-revalidate: selecting a session emits the Room row immediately (marked `isOfflineStale = true` until SSE `session.snapshot` arrives) and writes back throttled snapshots (on `session.snapshot`, `node.status == ready/error`, `chat.status == ready/error`, and snapshot restore) while stripping transient `pendingApprovals` from cached JSON.
- **Preferences (DataStore)**: Stores server profiles (`ServerProfile(id, name, baseUrl, lastSessionId)`), active server ID, and theme mode (`SYSTEM` | `LIGHT` | `DARK`).

### 5. Android Share Sheet, deep links, and Smart Foreground Notification Service
- **Share Sheet (`ACTION_SEND`) & `showme://`**: `MainActivity` (`launchMode="singleTop"`) intercepts `ACTION_SEND` (`text/plain`) and `ACTION_VIEW` (`showme://`), extracts URL/text with the same precedence as `server/src/app.ts` (`GET /open`), auto-resumes matching GitHub PRs or creates a session, and shows an explicit confirmation dialog for general `https://` web URLs.
- **Smart Foreground Service (`ShowMeStreamService`, `foregroundServiceType="dataSync"` / `"shortService"` fallback)**:
  - Started only when the app enters the background while a session has active streaming work (`node.status in [pending, streaming]`, `chat.status == streaming`, or `pendingApprovals.isNotEmpty()`).
  - Keeps the repository's SSE connection alive in the background and posts notifications on dedicated channels:
    - `showme_stream` (low-importance ongoing foreground notification: `"ShowMe is streaming..."`)
    - `showme_approvals` (high-importance alert with `BroadcastReceiver` actions **Allow once** and **Deny** calling `POST /api/sessions/:id/approvals/:approvalId` directly!)
    - `showme_updates` (default-importance alert on completion/failure tapping straight into the session & node)
  - Stops itself (`stopSelf()`) automatically the moment all active streams finish and no approvals remain pending.

### 6. CI & APK distribution
- **GitHub Actions (`.github/workflows/android.yml`)**: Runs on changes to `android/**` or manual dispatch; sets up JDK + Android SDK, runs `./gradlew testDebugUnitTest assembleDebug`, runs the OpenUI catalog parity check, and uploads the debug APK as a workflow artifact.

## Risks / Trade-offs

- **[`com.openui:1.3.0` Gradle/AGP/SDK version requirements]** → The OpenUI Jetpack Compose plugin targets modern Kotlin 2.x / AGP 9.x / SDK 37. Mitigation: verify exact Maven Central artifact resolution and install any needed SDK platform/build-tools via local `sdkmanager` as Task 1 before writing app code.
- **[Mermaid WebView inside scrolling Compose column]** → Nested scrolling and dynamic SVG height inside a `LazyColumn`/`Column` can jitter if not measured cleanly. Mitigation: report the rendered SVG bounding height from JS via a `@JavascriptInterface` bridge to set a stable Compose height (`dp`), and offload heavy panning/zooming to the fullscreen lightbox modal.
- **[Android 14+ Foreground Service restrictions & `POST_NOTIFICATIONS`]** → Foreground services require declared `foregroundServiceType` and runtime notification permission on API 33+. Mitigation: declare `FOREGROUND_SERVICE_DATA_SYNC`, request `POST_NOTIFICATIONS` contextually on first backgroundable action, and degrade gracefully to foreground-only updates if denied.
- **[Catalog drift between `web/` and `android/`]** → Adding a component or prop in `shared/src/openui-catalog.ts` could silently break Android rendering. Mitigation: include an automated parity check in CI comparing `openui-spec.json` against `shared/src/openui-catalog.ts`.
