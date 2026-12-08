# rich-ui-layout-data Specification

## Purpose

Defines interactive layout containers and structured data OpenUI components (`Tabs`, `Accordion`, `Columns`, `Steps`, `Table`, `Chart`, `FileTree`, `Checklist`) and their integration with inline comment highlighting in ShowMe.

## Requirements

### Requirement: Tabbed content container
The web OpenUI renderer SHALL provide `Tabs` and `Tab` components that display selectable tab panels and preserve panel state while switching tabs.

#### Scenario: Switching between tabs
- **WHEN** a rendered page includes a `Tabs` block with multiple `Tab` items and the user clicks an inactive tab button
- **THEN** that tab becomes active (`aria-selected="true"`), its panel becomes visible, and previously active panels are hidden

#### Scenario: Streaming partial tabs
- **WHEN** a `Tabs` block is rendered while OpenUI Lang statements are still streaming and child tabs arrive incrementally
- **THEN** the first available tab is selected by default without crashing and new tabs appear as they arrive

### Requirement: Collapsible accordion container
The web OpenUI renderer SHALL provide `Accordion` and `AccordionItem` components that allow users to expand and collapse nested content blocks independently.

#### Scenario: Toggling an accordion item
- **WHEN** a user clicks the header button of a collapsed `AccordionItem`
- **THEN** the item expands (`aria-expanded="true"`), reveals its child blocks, and can be collapsed again on a subsequent click

#### Scenario: Default open state
- **WHEN** an `AccordionItem` is configured with `defaultOpen: true`
- **THEN** its content is expanded on initial render while items without `defaultOpen: true` start collapsed

### Requirement: Hidden container auto-reveal on comment jump
The web OpenUI renderer SHALL automatically reveal any `CommentableBlock` targeted by `highlightedBlockId` when it is nested inside an inactive `Tab` or collapsed `AccordionItem`.

#### Scenario: Jumping to a commented block inside an inactive tab
- **WHEN** `highlightedBlockId` matches a `CommentableBlock` inside an inactive `Tab`
- **THEN** the enclosing `Tabs` component switches to that tab so the highlighted block becomes visible and scrolls into view

#### Scenario: Jumping to a commented block inside a collapsed accordion item
- **WHEN** `highlightedBlockId` matches a `CommentableBlock` inside a collapsed `AccordionItem`
- **THEN** the enclosing `AccordionItem` expands so the highlighted block becomes visible and scrolls into view

### Requirement: Multi-column layout and step walkthrough
The web OpenUI renderer SHALL provide `Columns` for responsive side-by-side layouts and `Steps`/`Step` for ordered walkthroughs or timelines with status indicators.

#### Scenario: Rendering side-by-side columns
- **WHEN** a `Columns` component is rendered with 2 or 3 child blocks
- **THEN** it renders all children in a responsive multi-column grid that stacks vertically on narrow viewports

#### Scenario: Rendering numbered walkthrough steps
- **WHEN** a `Steps` component is rendered with ordered `Step` items containing titles, summaries, optional statuses, and optional nested child blocks
- **THEN** each step displays its sequence index or status indicator, title, description, and nested content in order

### Requirement: Sortable and searchable data table
The web OpenUI renderer SHALL provide a `Table` component supporting typed columns (`text`, `number`, `badge`, `code`), client-side column sorting, optional live filtering, and inline commenting.

#### Scenario: Sorting a numeric or severity column
- **WHEN** a user clicks the header of a sortable `number` or `badge` column
- **THEN** the rows sort in ascending order using numeric or severity semantics (e.g., `+420` after `+12`, `critical` vs `low`), update `aria-sort`, and toggle descending/default on subsequent clicks

#### Scenario: Filtering rows with the search bar
- **WHEN** a `Table` has `searchable: true` (or more than 6 rows without `searchable: false`) and the user types a query into the search input
- **THEN** only rows containing a case-insensitive match in at least one cell remain visible, with a clear empty state when zero rows match

### Requirement: Lightweight SVG charts
The web OpenUI renderer SHALL provide a `Chart` component that renders `bar`, `horizontal-bar`, `line`, `area`, and `donut` charts in pure React SVG aligned with ShowMe's light/dark theme tokens.

#### Scenario: Rendering a bar or line chart with legend and tooltips
- **WHEN** a `Chart` component is rendered with `type`, `labels`, and one or more data `series`
- **THEN** it renders an accessible SVG chart with axis labels/legend, displays exact values on hover/focus, and wraps the block in `CommentableBlock`

#### Scenario: Rendering a donut chart
- **WHEN** a `Chart` component is rendered with `type: "donut"` and numeric values
- **THEN** it renders proportional arc segments with a legend showing labels, values, and percentages

### Requirement: Interactive file tree
The web OpenUI renderer SHALL provide a `FileTree` component that displays collapsible directory hierarchies with optional file change statuses, diff counts, and annotations.

#### Scenario: Expanding and collapsing directories
- **WHEN** a `FileTree` component is rendered with nested file paths and change metadata (`added`, `modified`, `deleted`, `renamed`)
- **THEN** files are grouped under collapsible folders with status indicators and optional `+additions / -deletions` counts, and clicking a folder toggles its visibility

### Requirement: Persistent interactive checklist
The web OpenUI renderer SHALL provide a `Checklist` component with toggleable items, a completion progress indicator, and client-side `localStorage` persistence scoped to session, node, and block.

#### Scenario: Toggling and persisting checklist items
- **WHEN** a user toggles a checkbox in a `Checklist` component and later reloads or revisits the same node
- **THEN** the progress counter updates immediately and the checked state is restored from `localStorage` for that `sessionId`, `nodeId`, and `blockId`
