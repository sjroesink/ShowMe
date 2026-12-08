# Tasks

## 1. Shared OpenUI Catalog, Prompt & Web Dependencies

- [x] 1.1 Extend `shared/src/openui-catalog.ts` with Zod props schemas, `defineComponent` registrations, updated `BlockChildSchema`/`SectionChildSchema`/`PagePropsSchema` unions, `SHOWME_COMPONENT_GROUPS`, examples, and system prompt guidance for `Tabs`, `Tab`, `Accordion`, `AccordionItem`, `Columns`, `Steps`, `Step`, `Table`, `Chart`, `FileTree`, `Checklist`, `Svg`, `Image`, `CompareImages`, and `Math`; verify parsing of both legacy and rich UI programs plus deterministic prompt generation with Vitest in `shared/src/openui-catalog.test.ts` and `npm --workspace=@showme/shared run build`
- [x] 1.2 Add `dompurify`, `@types/dompurify`, `katex`, and `@types/katex` to `web/package.json`, install dependencies, and verify `npm --workspace=@showme/web run typecheck` succeeds cleanly

## 2. Shared Web UI Primitives (Lightbox & Comment Auto-Reveal)

- [x] 2.1 Extract the zoom/pan/keyboard lightbox from `web/src/openui/MermaidDiagram.tsx` into a reusable `web/src/openui/MediaLightbox.tsx` supporting SVG markup, image URLs, and configurable canvas backgrounds (`auto`, `light`, `dark`, `checker`), wire `MermaidDiagram.tsx` to use it, and verify existing Mermaid lightbox tests still pass alongside new `MediaLightbox` Vitest unit tests
- [x] 2.2 Implement `web/src/openui/RevealContext.tsx` and integrate it with `web/src/openui/CommentableBlock.tsx` so setting `highlightedBlockId` triggers enclosing `RevealScope` callbacks before scrolling into view; verify nested reveal chaining with Vitest unit tests

## 3. Interactive Layout & Data Components

- [x] 3.1 Implement `Tabs`/`Tab`, `Accordion`/`AccordionItem`, `Columns`, and `Steps`/`Step` in `web/src/openui/` (keeping hidden tab/accordion panels mounted with `hidden` and wrapped in `RevealScope`), register them in `web/src/openui/library.tsx`, and verify tab switching, streaming partial tabs, accordion toggling, and comment-jump auto-reveal with Vitest tests
- [x] 3.2 Implement the sortable and searchable `Table` renderer (`web/src/openui/TableView.tsx`) supporting `text`, `number`, `badge`, and `code` column types, smart numeric/severity sorting with `aria-sort`, live search filtering, and `CommentableBlock` wrapping; register in `library.tsx` and verify sorting/filtering edge cases with Vitest tests
- [x] 3.3 Implement the custom lightweight React-SVG `Chart` renderer (`web/src/openui/ChartView.tsx`) supporting `bar`, `horizontal-bar`, `line`, `area`, and `donut` types with theme tokens, legend, hover/focus tooltips, and `CommentableBlock`; register in `library.tsx` and verify rendering and tooltip interaction across chart types with Vitest tests
- [x] 3.4 Implement `FileTree` (`web/src/openui/FileTreeView.tsx`) with collapsible folders, status badges, diff stats, and annotations, plus `Checklist` (`web/src/openui/ChecklistView.tsx`) with progress counter, reset control, and `localStorage` persistence keyed by `sessionId + nodeId + blockId`; register both in `library.tsx` and verify folder toggling and checklist persistence with Vitest tests

## 4. Visuals, Media & Math Components

- [x] 4.1 Implement `Svg` (`web/src/openui/SvgView.tsx`) with strict DOMPurify SVG sanitization (stripping `<script>`, `on*`, `<foreignObject>`, and non-fragment `href`s), canvas background modes, streaming fallback, `CommentableBlock`, and `MediaLightbox` integration; register in `library.tsx` and verify XSS sanitization and rendering with Vitest tests
- [x] 4.2 Implement `web/src/openui/imageSrc.ts`, `Image` (`web/src/openui/ImageView.tsx`), and `CompareImages` (`web/src/openui/CompareImagesView.tsx`) supporting validated `https://` URLs (`referrerPolicy="no-referrer"`), session-scoped local asset URL rewriting (`/api/sessions/:id/asset?path=...`), unsafe-scheme blocking, load-error fallbacks, lightbox enlargement, and pointer/keyboard before/after slider controls; register in `library.tsx` and verify with Vitest tests
- [x] 4.3 Implement lazy-loaded KaTeX helper (`web/src/openui/katexLoader.ts`), display-mode `Math` component (`web/src/openui/MathView.tsx`), and safe inline `$...$` LaTeX parsing in `web/src/openui/InlineRichText.tsx` that preserves literal currency strings (`$100`, `$5 to $10`); register `Math` in `library.tsx` and verify block math, error handling, and inline currency edge cases with Vitest tests

## 5. Server Local Asset Endpoint & Source-Loader Image Discovery

- [x] 5.1 Add `GET /api/sessions/:id/asset` in `server/src/app.ts` (and root-path lookup helper on `SessionManager` in `server/src/session-store.ts`) enforcing `allowLocalPaths`, local-session restriction, `realpath` root confinement against path traversal and symlink escapes, image MIME allowlist, 10 MiB size limit (`413`), `X-Content-Type-Options: nosniff`, and `Content-Security-Policy: default-src 'none'; sandbox` for `.svg`; verify all allow and deny paths with Vitest tests in `server/src/app.test.ts`
- [x] 5.2 Update `server/src/sources/local-path.ts` to record relative repository image paths separately from text files and list them (capped) in stage-1 context, and update `server/src/sources/web-url.ts` (`extractReadableFromHtml`) to extract, resolve, validate (`https://` public URLs), deduplicate, and include relevant `<img>` URLs and alt texts in stage-1 context; verify with Vitest tests in `server/src/sources/local-path.test.ts` and `server/src/sources/web-url.test.ts`

## 6. End-to-End Integration Verification

- [x] 6.1 Run full workspace verification (`npm run build`, `npm run typecheck`, and `npm test`) and verify that rendering a full OpenUI page combining all new and legacy components passes with zero errors or regressions
