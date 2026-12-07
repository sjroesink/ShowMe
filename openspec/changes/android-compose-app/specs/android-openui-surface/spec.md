# Spec Delta

## Purpose

Defines the native Android rendering surface for ShowMe OpenUI Lang explanations, diagrams, code snippets, inline Markdown, and cross-client block references.

## ADDED Requirements

### Requirement: Complete ShowMe OpenUI component parity
The Android application SHALL natively parse and progressively render streamed OpenUI Lang programs containing all 16 ShowMe components (`Page`, `Section`, `Card`, `Text`, `MetricRow`, `Metric`, `KeyValueList`, `KeyValueItem`, `BulletList`, `RiskBadge`, `Callout`, `CodeBlock`, `CodeDiff`, `Diagram`, `ExploreGroup`, `ExploreButton`) using the exact positional parameter order defined by ShowMe's OpenUI catalog.

#### Scenario: Progressive streaming render of an overview page
- **WHEN** the server streams incremental `node.delta` OpenUI Lang chunks starting with `root = Page(...)`
- **THEN** the Android view renders available components progressively without waiting for stream completion and updates smoothly until status becomes `ready`

#### Scenario: Drill-down trigger from an ExploreButton
- **WHEN** the user taps an `ExploreButton` inside a rendered view or inline chat UI
- **THEN** the app triggers a drill-down request with the button's `id` (`triggerKey`), `title`, optional `focusHint`, and optional `filePaths`, and switches to the resulting child node

### Requirement: Editorial typography and neutral theme parity
The Android reading surface SHALL render prose using Karla, headings using Montserrat, and code using Noto Sans Mono, supporting Light, Dark, and System theme modes using ShowMe's neutral grey palette and muted semantic status tints.

#### Scenario: Theme preference switches cleanly
- **WHEN** the user changes the theme preference between System, Light, and Dark
- **THEN** the reading surface, navigation chrome, code blocks, and diagrams update immediately without restarting the app or losing scroll/session state

### Requirement: Safe inline and block Markdown rendering
All explanatory text slots, headings, labels, `KeyValueItem` keys and values, diagram captions, and chat messages SHALL render inline backtick code, bold, italic, and safe `http://`/`https://` links, and multi-line `Text`, `Callout`, and chat content SHALL render block Markdown (headings, lists, tables, blockquotes, fenced code/diff/Mermaid blocks).

#### Scenario: Safe external link vs unsafe URI scheme
- **WHEN** a component or chat message contains `[API Spec](https://example.com/spec)` and `[Bad](javascript:alert(1))`
- **THEN** `API Spec` renders as a clickable external link opening in the device browser and `Bad` does not render as a clickable link

#### Scenario: Backtick code in KeyValueItem key
- **WHEN** a `KeyValueItem` has key `` `check_foundations` ``
- **THEN** the key renders as styled inline code without literal backtick characters

### Requirement: Syntax-highlighted code and unified diffs
`CodeBlock` and `CodeDiff` components SHALL display their title, optional file path and language badge, horizontal scrolling for long lines, syntax coloring, and distinct visual markers and tinting for `+`, `-`, and `@@` diff rows.

#### Scenario: Unified diff rendering
- **WHEN** a `CodeDiff` block contains added (`+`), removed (`-`), context (` `), and hunk (`@@`) lines
- **THEN** each line renders with aligned diff gutter markers, preserved whitespace, and horizontal scroll without wrapping code lines mid-token

### Requirement: Offline-capable Mermaid diagrams with fullscreen zoom and pan
`Diagram` components and fenced `mermaid` blocks in chat SHALL render Mermaid diagrams offline without external network calls, fall back cleanly to readable source text if syntax is invalid or incomplete, and allow enlarging any rendered diagram into a fullscreen zoomable and pannable viewer.

#### Scenario: Enlarge and zoom a wide diagram without edge clipping
- **WHEN** the user taps a rendered Mermaid diagram or its enlarge action
- **THEN** a fullscreen viewer opens fitted to the viewport so the entire diagram is visible, and pinch-to-zoom or zoom controls (25%–400%) allow panning smoothly from edge to edge with no clipped left or top regions

### Requirement: Cross-client block comment references
Commentable blocks (`Section`, `Card`, `MetricRow`, `KeyValueList`, `BulletList`, `Callout`, `CodeBlock`, `CodeDiff`, `Diagram`) SHALL expose a comment action that attaches a `BlockReference` whose `blockId` (`<nodeId>:<statementId>`) matches the web client format, and tapping a reference chip in chat SHALL navigate back to and highlight the referenced block.

#### Scenario: Commenting on a rendered block
- **WHEN** the user triggers the comment action on a `CodeDiff` block in the View tab
- **THEN** a draft reference chip attaches to the Chat composer, the app switches to the Chat tab, and submitting the message sends the `BlockReference` to the server
