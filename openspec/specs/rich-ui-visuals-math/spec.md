# rich-ui-visuals-math Specification

## Purpose

Defines visual, media, comparison, and mathematical OpenUI components (`Svg`, `Image`, `CompareImages`, `Math`, inline LaTeX) and the shared zoom/pan `MediaLightbox` in ShowMe's web renderer.

## Requirements

### Requirement: Shared zoom and pan media lightbox
The web OpenUI renderer SHALL provide a reusable `MediaLightbox` modal supporting zoom in/out, fit-to-window, 100% reset, drag-to-pan, and keyboard shortcuts (`Escape`, `+`, `-`, `0`) for `Diagram`, `Svg`, and `Image` blocks.

#### Scenario: Opening and zooming an SVG or image in the lightbox
- **WHEN** a user clicks an inline `Diagram`, `Svg`, or `Image` (or its enlarge button)
- **THEN** `MediaLightbox` opens in a portal dialog, allows zooming and panning, and closes on `Escape`, close button, or backdrop click

### Requirement: Sanitized inline SVG rendering
The web OpenUI renderer SHALL provide an `Svg` component that strictly sanitizes SVG markup with DOMPurify before rendering and supports configurable canvas backgrounds for dark/light legibility.

#### Scenario: Stripping dangerous SVG elements and attributes
- **WHEN** an `Svg` block contains `<script>`, inline event handlers (`onload`, `onclick`), `<foreignObject>`, or external `javascript:`/`https:` `href` references
- **THEN** the sanitizer removes all unsafe tags and attributes before inserting the SVG into the DOM

#### Scenario: Choosing a canvas background for dark mode legibility
- **WHEN** an `Svg` block specifies `background: "light"`, `"dark"`, or `"checker"`
- **THEN** both the inline preview and the enlarged `MediaLightbox` render the SVG on the requested canvas surface

### Requirement: External and local image rendering
The web OpenUI renderer SHALL provide an `Image` component that renders validated `https://` URLs and session-scoped local asset paths with captions, lightbox enlargement, and graceful error fallback.

#### Scenario: Rendering an allowed external HTTPS image
- **WHEN** an `Image` block receives an `https://` `src` URL
- **THEN** it renders an `<img>` element with `referrerPolicy="no-referrer"`, `loading="lazy"`, alt text, optional caption, and click-to-enlarge lightbox support

#### Scenario: Resolving a local repository image path
- **WHEN** an `Image` block receives a relative repository path (e.g., `docs/architecture.png`) within an active session
- **THEN** it resolves the `<img>` source to `/api/sessions/<sessionId>/asset?path=<encodedPath>`

#### Scenario: Rejecting unsafe protocols and handling load failures
- **WHEN** an `Image` block receives a disallowed scheme (`javascript:`, `file:`, `http:`, `data:`) or the image fails to load
- **THEN** the renderer does not load unsafe URLs and displays a fallback panel with the alt text and, for `https://` URLs, a safe external link

### Requirement: Before/after image comparison slider
The web OpenUI renderer SHALL provide a `CompareImages` component allowing users to interactively compare two images with a draggable and keyboard-accessible divider.

#### Scenario: Adjusting the before/after split divider
- **WHEN** a user drags the slider handle or adjusts the range control via keyboard arrow keys in a `CompareImages` block
- **THEN** the visible clip region between the "before" and "after" images updates smoothly along with their labels

### Requirement: Display and inline LaTeX math rendering
The web OpenUI renderer SHALL provide a lazy-loaded KaTeX `Math` block component and safe inline `$...$` LaTeX rendering inside `InlineRichText`.

#### Scenario: Rendering a display-mode formula block
- **WHEN** a `Math` component is rendered with a LaTeX expression
- **THEN** KaTeX loads on demand and renders the formula in display mode inside a `CommentableBlock` with optional title and caption, without throwing on malformed syntax

#### Scenario: Rendering inline LaTeX without breaking currency text
- **WHEN** `InlineRichText` renders prose containing `$O(n \log n)$` alongside currency amounts like `$100` or `$5 to $10`
- **THEN** `$O(n \log n)$` renders as inline math while plain currency amounts remain unchanged literal text
