# Proposal

## Why

ShowMe's OpenUI component catalog currently contains 16 basic blocks (`Page`, `Section`, `Card`, `Text`, `MetricRow`, `KeyValueList`, `BulletList`, `Callout`, `CodeBlock`, `CodeDiff`, `Diagram`, `ExploreGroup`). While effective for linear summaries, agents cannot render rich interactive layouts, sortable comparison tables, charts, custom SVGs, repository/PR/web images, before/after visual diffs, file trees, checklists, or mathematical notation—forcing them to fall back to dense prose or static markdown hacks.

## What Changes

- Expand `@showme/shared`'s OpenUI catalog and system prompt with 12 new component families covering interactive layout (`Tabs`/`Tab`, `Accordion`/`AccordionItem`, `Columns`, `Steps`/`Step`), structured data (`Table`, `Chart`, `FileTree`, `Checklist`), and visuals/math (`Svg`, `Image`, `CompareImages`, `Math` + safe inline LaTeX in `InlineRichText`).
- Implement corresponding Tailwind-styled, theme-aware React renderers in `@showme/web` integrated with `CommentableBlock`, including automatic activation/expansion of hidden `Tab` panels and collapsed `AccordionItem` sections when jumping to a referenced block comment.
- Extract a reusable zoom/pan `MediaLightbox` from `MermaidDiagram.tsx` so `Diagram`, `Svg`, and `Image` share a consistent fullscreen inspection experience.
- Sanitize inline `Svg` markup strictly with `dompurify` and support configurable canvas backgrounds (`auto`, `light`, `dark`, `checker`) for dark/light mode legibility; lazy-load `katex` for `Math` blocks and inline formulas; persist `Checklist` state client-side in `localStorage` keyed by session, node, and block.
- Build custom lightweight React-SVG `Chart` renderers (`bar`, `line`, `area`, `donut`) with hover tooltips and legends aligned with ShowMe's design tokens and zero extra charting dependencies.
- Add a secure session-scoped local asset endpoint (`GET /api/sessions/:id/asset?path=...`) in `@showme/server` with strict `realpath` confinement, symlink/path-traversal protection, image MIME allowlisting, and size limits so `Image` and `CompareImages` can render local repository images alongside external `https://` URLs.
- Enhance `local-path.ts` and `web-url.ts` source loaders so agents discover local repository image paths and relevant web page `<img>` URLs (with `alt` text) instead of silently stripping them.

## Capabilities

### New Capabilities
- `rich-ui-layout-data`: Interactive layout and structured data OpenUI components (`Tabs`/`Tab`, `Accordion`/`AccordionItem`, `Columns`, `Steps`/`Step`, sortable/searchable `Table`, lightweight SVG `Chart`, `FileTree`, and `localStorage`-persisted `Checklist`) with comment-highlight auto-reveal.
- `rich-ui-visuals-math`: Visual, media, and mathematical rendering components (`Svg` with strict DOMPurify sanitization and theme canvas options, `Image`, `CompareImages` before/after slider, `Math` via lazy-loaded KaTeX + safe inline LaTeX, and a shared zoom/pan `MediaLightbox`).
- `session-image-assets`: Session-scoped local image serving (`GET /api/sessions/:id/asset`) with strict filesystem sandboxing, plus image discovery in local-path and web-URL source loaders.
- `openui-catalog-prompt`: Extended `@showme/shared` OpenUI Lang component definitions, composition schemas, examples, and prompt guidance governing when and how agents use the rich UI catalog.

### Modified Capabilities
<!-- None; all 16 existing OpenUI components and existing source/session APIs remain backward-compatible. -->

## Impact

- `shared/src/openui-catalog.ts` & `shared/src/openui-catalog.test.ts`: New Zod props schemas, component definitions, union composition schemas, component groups, examples, and system prompt rules.
- `web/package.json`: Add `dompurify` (+ `@types/dompurify`) and `katex` (+ `@types/katex`).
- `web/src/openui/`: New component renderers, extracted `MediaLightbox.tsx`, updated `library.tsx`, `MermaidDiagram.tsx`, `InlineRichText.tsx`, `CommentableBlock.tsx`, and Vitest unit tests.
- `server/src/app.ts`, `server/src/session-store.ts`, `server/src/sources/local-path.ts`, `server/src/sources/web-url.ts`: New `GET /api/sessions/:id/asset` endpoint and source-context image discovery with tests.
