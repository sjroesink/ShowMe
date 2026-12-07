# Tasks

## 1. Gradle Project & OpenUI Compose Toolchain

- [x] 1.1 Scaffold `android/` Gradle Kotlin DSL project (`settings.gradle.kts`, `gradle/libs.versions.toml`, `gradlew`/`gradlew.bat`, `app/build.gradle.kts`, `AndroidManifest.xml`), configure `com.openui:1.3.0` Gradle plugin, Jetpack Compose, OkHttp + SSE, Kotlinx Serialization, Room, and DataStore, and verify `./gradlew :app:assembleDebug` succeeds cleanly on local Android SDK (installing any required SDK platform/build-tools via `sdkmanager` if missing)
- [x] 1.2 Bundle Karla, Montserrat, and Noto Sans Mono fonts in `android/app/src/main/res/font/` and implement `ShowMeTheme` (System/Light/Dark neutral grey palette + typography tokens matching `web/src/index.css`), verifying theme switching compiles and passes unit tests

## 2. Data Layer: Models, REST/SSE Client & Room Offline Cache

- [x] 2.1 Define `kotlinx.serialization` DTOs matching `shared/src/schemas.ts` (`SessionState`, `SessionSummary`, `ExplorationNode`, `NodeSnapshot`, `ChatMessage`, `BlockReference`, `ApprovalRequest`, and every `ServerEvent` discriminated union variant) and verify round-trip serialization unit tests pass against real server JSON fixtures
- [x] 2.2 Implement `ShowMeApiClient` (OkHttp REST endpoints for `/api/health`, `/api/sessions`, `/roots`, `/drilldown`, `/chat`, `/promote`, `/retry-node`, `/retry-chat`, `/restore-snapshot`, `/approvals/:approvalId`, `/cancel`) and `ShowMeSseClient` (`GET /api/sessions/:id/events` with reconnect backoff), verified with MockWebServer unit tests
- [x] 2.3 Implement DataStore `ServerProfileStore` (multi-server profiles, active server ID, theme mode) and Room `CachedSessionDao` (stale-while-revalidate per server profile, stripping transient `pendingApprovals` on write) with unit tests verifying offline hydration and online reconciliation

## 3. Native OpenUI Compose Surface (16 Components, Markdown, Code & Mermaid)

- [x] 3.1 Implement `InlineRichText` (backtick inline code, bold, italic, safe `http://`/`https://` links with balanced parentheses, blocking `javascript:` schemes) and `ChatMarkdown` block parser (headings, lists, blockquotes, tables, fenced code/diff/Mermaid blocks) with unit tests covering all syntax and XSS edge cases
- [x] 3.2 Implement native Compose `CodeBlockView` and `CodeDiffView` (ShowMe neutral syntax palette tokenizer, horizontal scroll, aligned `+`/`-`/`@@` diff gutters) and verify unit tests for diff line parsing and highlighting
- [x] 3.3 Bundle offline `mermaid.min.js` in `android/app/src/main/assets/mermaid/` and implement `MermaidDiagramView` (offline WebView with theme sync, JS height bridge, invalid-syntax fallback) plus fullscreen pinch-to-zoom/pan lightbox modal (Fit on open, 25%–400% zoom, edge-to-edge pan with zero clipping)
- [x] 3.4 Implement all 16 `@OpenUIComponent` composables (`Page`, `Section`, `Card`, `Text`, `MetricRow`, `Metric`, `KeyValueList`, `KeyValueItem`, `BulletList`, `RiskBadge`, `Callout`, `CodeBlock`, `CodeDiff`, `Diagram`, `ExploreGroup`, `ExploreButton`), `ShowMeLibrary`, `CommentableBlock` using `LocalOpenUIStatementId`, and `LocalShowMeActions`; export `openui-spec.json` via `./gradlew openuiExportSpec` and add a parity test verifying all 16 component names and positional parameter orders match `shared/src/openui-catalog.ts`

## 4. App Navigation, Screens, Snapshots & Interactive Approvals

- [x] 4.1 Implement `ShowMeViewModel` and `ServerOnboardingScreen` / server profile switcher sheet (with `/api/health` validation and offline banner state), verified with ViewModel unit tests
- [x] 4.2 Build the main 3-tab mobile scaffold (`Tree | View | Chat`) with top bar, session switcher sheet (list, switch, create with optional prompt/agent, rename with HTTP 409 error surfacing, delete), and `TreeScreen` (multi-root hierarchy, status indicators, add-root form)
- [x] 4.3 Build `ViewScreen` rendering `OpenUIView` with Stage 1 loading card, error + Retry button, `NodeSnapshotBar` (step back/forward, version dropdown, Back to latest via `restore-snapshot`), and block highlight scrolling from chat reference chips
- [x] 4.4 Build `ChatScreen` rendering `ChatMarkdown`, compact inline `OpenUIView` (`chat.openui.delta`), attached draft/sent `BlockReference` chips, Retry + Explore-as-branch actions, and the interactive `ApprovalQueue` (mutation warning badge, target detail, `Allow once` / `Allow for session` / `Deny`)

## 5. Android System Integrations (Share Sheet, Deep Links & Notifications)

- [x] 5.1 Wire `ACTION_SEND` (`text/plain`) Share Sheet and `showme://` deep-link intake in `MainActivity` with URL extraction, PR auto-resume/create, and explicit confirmation dialog for general `https://` web URLs; verify URL extraction and routing logic with unit tests
- [x] 5.2 Implement `ShowMeStreamService` (lifecycle-aware foreground service active only while streams or pending approvals are in flight in the background) with dedicated notification channels (`showme_stream`, `showme_approvals` with inline `Allow once` / `Deny` `BroadcastReceiver` actions, `showme_updates` completion/error alerts), graceful handling when `POST_NOTIFICATIONS` is denied, and unit tests for notification trigger/stop transitions

## 6. CI, Documentation & End-to-End Verification

- [x] 6.1 Add `.github/workflows/android.yml` to run `./gradlew :app:testDebugUnitTest :app:assembleDebug` and the OpenUI catalog parity check on `android/**` changes and upload the debug APK artifact, and document Android setup (`adb reverse`, Tailscale HTTPS, building & installing) in `README.md`
- [x] 6.2 Run full verification (`./gradlew :app:testDebugUnitTest :app:assembleDebug`, OpenUI spec parity check, and `npm run build && npm run typecheck && npm test` in root) and confirm all suites pass cleanly
