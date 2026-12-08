# Design: Rich UI Components

## Context

ShowMe renders agent-generated explanation views via `@openuidev/lang-core` and `@openuidev/react-lang` using a shared component catalog in `shared/src/openui-catalog.ts` and Tailwind-styled React components in `web/src/openui/library.tsx` (used in both the main node viewport and `ChatSidebar.tsx`). See `proposal.md` for motivation and scope.

Key existing constraints that shape this design:
- **Positional OpenUI Lang syntax & prompt budget**: `showMePromptLibrary.prompt()` serializes every registered component's Zod schema into the agent system prompt. Schemas must remain concise, unambiguous, and flat enough for reliable LLM streaming output.
- **Inline comments (`CommentableBlock`)**: Major blocks wrap their UI in `CommentableBlock`, which registers a `blockId` (`${activeNodeId}:${statementId}`) and scrolls/highlights when `highlightedBlockId` matches.
- **Streaming**: OpenUI Lang emits `root = Page(...)` first and streams referenced statements incrementally; containers must tolerate partial/empty child arrays gracefully.
- **Light/dark theme**: Styling uses CSS variables (`bg-card`, `bg-panel`, `bg-chip`, `border-line`, `text-fg`, `text-ok`, `text-warn`, `text-bad`) and `useThemeMode()`.
- **Source sandboxing & `--no-local-paths`**: ShowMe supports `local-path`, `github-pr`, `web-url`, and `prompt` sources, and may run self-hosted with `allowLocalPaths: false`. Untrusted web content and repository files must never introduce XSS or arbitrary filesystem reads.

## Goals / Non-Goals

**Goals:**
- Provide a cohesive, theme-consistent rich UI catalog covering interactive layouts (`Tabs`, `Accordion`, `Columns`, `Steps`), structured data (`Table`, `Chart`, `FileTree`, `Checklist`), and visuals/math (`Svg`, `Image`, `CompareImages`, `Math` + inline LaTeX).
- Share a single zoom/pan `MediaLightbox` across `Diagram`, `Svg`, and `Image`.
- Ensure comment-jump highlighting works seamlessly even for blocks nested inside inactive `Tabs` or collapsed `AccordionItem` containers.
- Support both external `https://` images and local session-scoped repository images with defense-in-depth security.
- Keep bundle growth minimal by using custom SVG charts and lazy-loading `katex` (matching existing lazy loading for `mermaid` and `shiki`).

**Non-Goals:**
- Server-side SQLite persistence or cross-device sync for `Checklist` checkboxes (client-side `localStorage` is sufficient for v1).
- Proxying authenticated private GitHub PR image attachments through the server (direct `https://` rendering with graceful fallback links is used in v1).
- Arbitrary HTML/JavaScript execution or interactive `<script>` embeds inside OpenUI views.
- Heavy third-party charting libraries (e.g., Recharts, ECharts, Chart.js).

## Decisions

### 1. OpenUI Lang Catalog Ergonomics & Composition Hierarchy

We extend `showme-review-v1` (preserving full backward compatibility with persisted sessions' `openUiSource` snapshots) with 12 new component families while keeping positional arguments simple and shallow:

```text
Page
  +-- Section / Card / Tabs / Accordion / Columns / Steps
        +-- BlockChildSchema (leaf + data + visual blocks):
              Text, MetricRow, KeyValueList, BulletList, Callout,
              CodeBlock, CodeDiff, Diagram, Svg, Image, CompareImages,
              Table, Chart, FileTree, Checklist, Math, ExploreGroup
```

- **Leaf vs. Container separation**: To prevent unbounded recursive Zod cycles and keep the prompt readable:
  - `BlockChildSchema` contains all content/data/visual leaf blocks plus `Card` where helpful; `Tabs` (`Tab`), `Accordion` (`AccordionItem`), `Columns`, and `Steps` (`Step`) accept `BlockChildSchema` children.
  - `SectionChildSchema` and `Page.sections` accept `Section` (for `Page`), `Card`, `Tabs`, `Accordion`, `Columns`, `Steps`, and all `BlockChildSchema` members.
- **Simple structured props over excessive sub-components**:
  - Container components that hold arbitrary OpenUI children use child-component refs: `Tabs` -> `Tab`, `Accordion` -> `AccordionItem`, `Steps` -> `Step`, `Columns` -> child block refs.
  - Data components (`Table`, `Chart`, `FileTree`, `Checklist`) use typed Zod object/array props directly (e.g., `columns`, `rows`, `series`, `entries`, `items`) rather than multiplying component definitions, keeping the catalog prompt compact and reducing statement chatter.
- **Prompt guidance**: Group the catalog into clear `SHOWME_COMPONENT_GROUPS` (`Page & Layout`, `Interactive Containers`, `Summary & Data`, `Code, Visuals & Math`, `Lazy-Loaded Drill-Downs`) with explicit "when to use X vs Y" notes (e.g., `Diagram` for Mermaid flows vs `Svg` for custom diagrams/wireframes; `Table` for multi-column comparisons vs `KeyValueList` for metadata pairs; `Tabs` for mutually exclusive views vs `Accordion` for secondary details).

*Alternatives considered*:
- Creating separate sub-components for every table cell/row/chart point (`TableRow`, `TableCell`, `ChartPoint`). Rejected because it bloats the system prompt, triples statement count during streaming, and increases LLM syntax errors.
- Bumping library ID to `showme-review-v2`. Rejected because persisted SQLite sessions store raw `openUiSource` rendered against `showMeReactLibrary`; additive changes keep old sessions 100% renderable.

### 2. Hidden Container Auto-Reveal for `CommentableBlock`

Clicking a block reference in `ChatSidebar` sets `highlightedBlockId` in Zustand (`session-store.ts`), and `CommentableBlock` calls `scrollIntoView()` when `highlightedBlockId === blockId`. If a `CommentableBlock` lives inside an inactive `Tab` or collapsed `AccordionItem`, scrolling fails unless that ancestor reveals it first.

**Approach**:
- Introduce a lightweight `RevealContext` (`web/src/openui/RevealContext.tsx`) providing `registerReveal(blockId, callback)` or nested `onReveal` hooks:
  - Each `Tab` panel and `AccordionItem` content renders its children in a mounted container toggled with the HTML `hidden` attribute (not unmounted), preserving interactive state (table sort order, scroll position, checklist state) when switching tabs or collapsing panels.
  - `Tab` and `AccordionItem` wrap their content in a `RevealScope` provider whose `requestReveal()` activates that tab or opens that accordion item (chaining up to any outer `RevealScope` for nested containers).
  - When `CommentableBlock` sees `isHighlighted === true`, it invokes `useRevealScope()?.requestReveal()` before scheduling `scrollIntoView` on the next animation frame.

*Alternatives considered*:
- Unmounting inactive tabs and statically walking OpenUI AST props to find `statementId`. Rejected because `CommentableBlock` falls back to slugified `blockType-label` when `statementId` is absent, and unmounting loses user interaction state (sort/filter/scroll) on tab switch.

### 3. Shared `MediaLightbox`

Extract the zoom/pan/keyboard lightbox currently private to `web/src/openui/MermaidDiagram.tsx` into `web/src/openui/MediaLightbox.tsx`.
- Supports two content modes:
  1. `svg` markup (with `parseSvgIntrinsicSize` for accurate fit-to-window zoom).
  2. `image` URL (using the loaded image's `naturalWidth`/`naturalHeight` for fit-to-window zoom).
- Supports optional canvas background class (`auto`, `light`, `dark`, `checker`) so transparent or dark-stroke SVGs/PNGs stay legible when zoomed.
- Reused by `MermaidDiagramCanvas`, `SvgView`, and `ImageView`.

### 4. Strict SVG Sanitization & Theme Legibility

Inline SVG generated from untrusted web pages or repos is a direct XSS vector.
- Add `dompurify` (`@types/dompurify`) to `@showme/web`.
- Create `web/src/openui/SvgView.tsx` using a dedicated sanitizer config:
  - `USE_PROFILES: { svg: true, svgFilters: true }`
  - `FORBID_TAGS: ["script", "foreignObject", "iframe", "object", "embed", "audio", "video", "animate", "set"]`
  - `FORBID_ATTR: ["onload", "onerror", "onclick", "onmouseover", "xlink:href"]` (plus stripping any `href` attribute that is not an internal `#fragment` reference, blocking external network fetches and `javascript:` URIs).
  - Verify root `<svg>` presence; fall back cleanly to an error/source preview if markup is invalid or still streaming.
- Support optional `background?: "auto" | "light" | "dark" | "checker"` prop (default `"auto"`). Prompt instructs agents to prefer theme-neutral colors (`currentColor`, CSS vars, or `background: "light"` when using dark ink).

### 5. Lightweight Custom React-SVG `Chart`

Build `web/src/openui/ChartView.tsx` with pure React + SVG (zero extra dependencies):
- Supported `type`: `"bar" | "horizontal-bar" | "line" | "area" | "donut"`.
- Data model: `labels: string[]` + `series: Array<{ name: string; values: number[]; tone?: "accent" | "positive" | "warning" | "danger" | "muted" }>`, plus optional `unit`, `stacked`, `caption`.
- Uses a discrete theme-aware palette derived from CSS variables (`--fg-strong`, `--ok`, `--warn`, `--bad`, plus neutral grey/indigo steps) so charts look native in both light and dark mode.
- Hovering/focusing bars, points, or donut slices shows an accessible tooltip with series name, label, formatted value + unit, and percentage (for donut).

### 6. Sortable & Searchable `Table`

Build `web/src/openui/TableView.tsx`:
- Columns define `{ key, label, type?: "text" | "number" | "badge" | "code", align?: "left" | "center" | "right", sortable?: boolean }`.
- Rows are `Record<string, string | number | boolean | null>` (or positional string/number arrays normalized against column keys as a resilient fallback).
- Clicking a sortable column header cycles `asc -> desc -> default` (with `aria-sort` and sort chevron icons).
- Smart value comparator:
  - `number` (or auto-detected numeric values): parses leading/embedded signed numbers and common unit suffixes (`+420`, `-14.5%`, `120ms`, `2.4 KB` -> normalized numeric value).
  - `badge`: maps known risk/status tokens (`critical > high > medium > low`, `error > warning > info > ok`) before falling back to case-insensitive `localeCompare`.
  - `text` / `code`: natural `localeCompare(..., undefined, { numeric: true, sensitivity: "base" })`.
- Search input shown when `searchable === true` or automatically when `rows.length > 6 && searchable !== false`, filtering across all visible cells.
- Cell rendering uses `InlineRichText` for `text`, monospace pill for `code`, styled badge pill for `badge`, and tabular-nums for `number`.

### 7. `FileTree`, `Checklist`, `Steps`, `Columns`, `CompareImages`

- **`FileTreeView`**: Accepts hierarchical or flat path entries (`path`, `status?: "added" | "modified" | "deleted" | "renamed" | "unchanged"`, `additions?`, `deletions?`, `annotation?`). Builds a sorted folder-first tree in memory, supports expanding/collapsing directories, and renders color-coded status indicators and diff counts.
- **`ChecklistView`**: Renders checkable items (`id`, `label`, `detail?`, `checked?`, `severity?`) with a progress bar/counter (`X / Y completed`). Checked overrides persist in `localStorage` under `showme:checklist:${sessionId}:${nodeId}:${blockId}` with a reset button when modified.
- **`StepsView`**: Vertical timeline/stepper with numbered circles or status icons (`neutral`, `active`, `done`, `warning`, `error`), title, summary, and optional nested child blocks.
- **`ColumnsView`**: Responsive CSS grid (`grid-cols-1 lg:grid-cols-2` for 2 columns, `lg:grid-cols-3` for 3 columns) rendering child blocks side-by-side.
- **`CompareImagesView`**: Before/after container displaying two resolved images stacked with `clip-path: inset(0 ${100 - pct}% 0 0)` and a draggable vertical handle (pointer drag + `<input type="range">` / ArrowLeft / ArrowRight keyboard support) plus corner badges (`beforeLabel`, `afterLabel`) and graceful fallback if either image fails to load.

### 8. `Math` & Safe Inline LaTeX

- Add `katex` (`@types/katex`) to `@showme/web`.
- Lazy-load `katex` (and its CSS) on first `Math` block or inline math occurrence via a shared helper `web/src/openui/katexLoader.ts`, keeping initial bundle size flat for non-math sessions.
- `MathView`: Renders display-mode LaTeX (`displayMode: true`, `throwOnError: false`, `trust: false`, `strict: false`) inside a styled card with optional `title` and `caption`, wrapped in `CommentableBlock`.
- `InlineRichText`: Add conservative inline `$...$` recognition (only matching when opening `$` is not preceded by `\` or alphanumeric, content does not start/end with whitespace, does not span newlines, and closing `$` is not followed by a digit — avoiding false positives on `$100` or `$5 to $10`).

### 9. Secure Local Session Asset Endpoint & Image Resolution

Both `Image` and `CompareImages` resolve `src` through a shared helper `resolveImageSrc(src, sessionId)`:
- `https://...` -> validated via `new URL(src)` with `protocol === "https:"` (rejects `http:`, `javascript:`, `data:`, `file:`). Rendered with `referrerPolicy="no-referrer"` and `loading="lazy"`.
- Relative repository path (e.g., `docs/architecture.png`, `./assets/ui.webp`) -> rewritten to `/api/sessions/${encodeURIComponent(sessionId)}/asset?path=${encodeURIComponent(normalizedPath)}`.

Server route `GET /api/sessions/:id/asset` in `server/src/app.ts`:
1. Look up session by `:id` (404 if missing).
2. Determine the session's allowed local root directory:
   - Only permitted when `manager.allowLocalPaths !== false`.
   - Extract root from the session's root node source: `local-path` (`resolvedPath`, or `path.dirname(resolvedPath)` if a single file) or `prompt` with `workingDirectory`. Return `403` for `web-url`, `github-pr`, or sessions without a local root.
3. Validate `path` query param: non-empty, no null bytes, not absolute (`!path.isAbsolute`), normalize and resolve against root.
4. Resolve both root and target via `fs.promises.realpath()` and verify `targetReal === rootReal || targetReal.startsWith(rootReal + path.sep)` (blocks `..` traversal and symlinks pointing outside the repo).
5. Check extension against image MIME allowlist (`.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.avif`, `.svg`). Reject non-images with `403`/`415`.
6. Enforce max file size (10 MiB; return `413` if exceeded).
7. Stream/return bytes with `Content-Type`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, max-age=60`, and for `.svg` additionally `Content-Security-Policy: default-src 'none'; sandbox` so direct navigation to a repo SVG cannot execute scripts.

### 10. Source-Loader Image Discovery

- **`server/src/sources/local-path.ts`**:
  - Split `IMAGE_EXTENSIONS` (`.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.avif`, `.svg`) out from generic `BINARY_EXTENSIONS` during directory walking. Keep image files out of text file reads, but collect up to 40 relative image paths and include a `Repository images (usable in Image / CompareImages)` section in `stage1Context` so agents know exact valid paths.
- **`server/src/sources/web-url.ts`**:
  - Before stripping HTML tags in `extractReadableFromHtml(html, baseUrl?)`, extract `<img ...>` elements (`src`, `alt`), resolve relative `src` against `baseUrl`, keep only public `https://` URLs (reusing `parsePublicWebUrl`), deduplicate, skip obvious 1x1 tracking/icon patterns, and append up to 15 discovered images (`url` + `alt`) to `stage1Context` so agents can embed relevant article figures with `Image(...)`.

## Risks / Trade-offs

- **Larger OpenUI system prompt** -> Keep data components schema-compact (structured props instead of per-row/cell component defs) and organize `SHOWME_COMPONENT_GROUPS` with crisp selection heuristics so token growth stays modest (~1-1.5k tokens) and LLM component accuracy remains high.
- **LLM generating malformed SVG or LaTeX while streaming** -> Gate SVG rendering/sanitization and KaTeX rendering gracefully during `useIsStreaming()` (debounce or render last valid output / streaming placeholder) and fall back cleanly to code/source display on parse error.
- **Inline `$...$` false positives in prose** -> Use strict boundary heuristics (no leading/trailing space inside `$...$`, no trailing digit, skip code backticks which match earlier in `INLINE_TOKEN_RE`) and cover edge cases like `$100 and $200` in unit tests.
- **External `https://` image hotlink/auth failures (e.g., private GitHub PR attachments)** -> Render an informative fallback card showing the `alt` text, caption, and a direct external link so the explanation remains useful even when the browser cannot load the remote image.
- **Local `.svg` files served via `/api/sessions/:id/asset`** -> Served with `Content-Security-Policy: default-src 'none'; sandbox` and `X-Content-Type-Options: nosniff`, and rendered inside `<img>` tags (where browsers disable SVG script execution).

## Migration Plan

- Purely additive change; no database schema migrations required.
- Existing persisted sessions continue rendering identically because all 16 existing component names and prop signatures remain unchanged.
- `npm install` in workspace adds `dompurify`, `@types/dompurify`, `katex`, and `@types/katex` to `@showme/web`.
- Rollback is a standard git revert with no persisted state impact (`localStorage` checklist keys are ignored if removed).
