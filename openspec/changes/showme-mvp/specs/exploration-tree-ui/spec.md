# Spec Delta

## Purpose

Provides the view-agnostic exploration node model, auto-updating navigation tree, breadcrumbs, and live streaming OpenUI document view with lazy-loaded drill-down sections and review-focused custom components.

## ADDED Requirements

### Requirement: View-agnostic exploration node graph model
The system SHALL represent every exploration session as a tree of nodes where each node stores its identity, optional parent identity, title, trigger prompt/context, streaming status, raw OpenUI Lang content, and optional layout metadata so future canvas/whiteboard views can render the exact same data without schema migration.

#### Scenario: Root node created immediately on launch
- **WHEN** a browser connects to a newly launched ShowMe session
- **THEN** a root node exists immediately in loading/streaming state and begins rendering OpenUI content as soon as the first tokens arrive

### Requirement: Auto-updating navigation tree and breadcrumbs
The system SHALL display a persistent left-hand navigation tree and top breadcrumb trail that automatically reflect the exploration hierarchy as new drill-down nodes are spawned, allowing instant navigation back to parents, across siblings, or deeper into previously loaded subtopics.

#### Scenario: Navigating between loaded nodes without re-fetching
- **WHEN** the user clicks any previously loaded node in the tree or breadcrumb trail
- **THEN** the center pane immediately renders that node's cached OpenUI content without re-invoking the agent

#### Scenario: Visual indicators for streaming and unread branches
- **WHEN** one or more nodes are actively streaming or have finished loading while the user is viewing another node
- **THEN** the navigation tree indicates each node's status (streaming, ready, error) and highlights the currently active node

### Requirement: Lazy-loaded drill-down sections via OpenUI triggers
The system SHALL register custom OpenUI drill-down components (`ExploreButton` and `ExploreGroup`) so the agent can embed contextual "explain further" actions inside any rendered view, and clicking a trigger SHALL lazily create and stream a child node.

#### Scenario: Triggering a new drill-down
- **WHEN** the user clicks an `ExploreButton` inside the active OpenUI view
- **THEN** the system creates a child node under the active node, adds it to the navigation tree, navigates the center pane to the new child node, and starts streaming that subtopic's OpenUI explanation

#### Scenario: Clicking an already-explored drill-down trigger
- **WHEN** the user clicks an `ExploreButton` whose child node was already created for that parent
- **THEN** the system navigates directly to the existing child node instead of duplicating it

#### Scenario: Deep multi-level drill-downs
- **WHEN** the user clicks an `ExploreButton` inside a child node
- **THEN** the system spawns a grandchild node nested under that child in the tree and updates the breadcrumb trail to reflect the full ancestry

### Requirement: Streaming review-oriented OpenUI component catalog
The system SHALL render OpenUI Lang incrementally as tokens arrive using a registered catalog that includes layout/typography primitives plus review-focused components: `ExploreButton`, `ExploreGroup`, `CodeDiff`, `CodeBlock`, `Diagram` (Mermaid), `Callout`, and `RiskBadge`.

#### Scenario: Progressive rendering during stream
- **WHEN** the server streams OpenUI Lang lines for the active node
- **THEN** completed components appear live in the center pane while subsequent lines continue streaming, without waiting for the entire response to finish

#### Scenario: Diagram and code rendering
- **WHEN** the agent emits a `Diagram` or `CodeDiff` component
- **THEN** the UI renders syntax-highlighted diffs/code with file metadata and renders valid Mermaid diagrams (falling back gracefully to a readable source block if a partial diagram is still streaming or invalid)

### Requirement: Initial fast-render feedback
The system SHALL show immediate visual progress (source title, Stage 1 metadata summary such as changed file count for a PR, and streaming status) before the first AI tokens arrive so the browser never sits on a blank screen.

#### Scenario: Fast feedback on PR open
- **WHEN** the browser opens for a GitHub PR session before the agent finishes its first tokens
- **THEN** the header displays the PR title/number (once Stage 1 metadata arrives) and a live loading/streaming indicator in the root node
