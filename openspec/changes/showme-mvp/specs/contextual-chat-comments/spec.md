# Spec Delta

## Purpose

Provides a persistent right-hand chat sidebar where users can ask general questions or place inline comments on any rendered OpenUI block, automatically linking each comment to its source node and block with clickable reference chips and the ability to spawn new exploration branches.

## ADDED Requirements

### Requirement: Persistent right-hand chat sidebar
The system SHALL display a fixed right-hand chat pane alongside the exploration tree and active OpenUI view so all questions, inline comments, and agent replies remain visible in a single chronological conversation across node switches.

#### Scenario: Asking a general question in chat
- **WHEN** the user submits a message in the chat sidebar without an attached block reference
- **THEN** the system sends the message along with the currently active node's context to the agent and streams the agent's reply directly in the chat sidebar

### Requirement: Inline block-level comments with reference chips
The system SHALL attach a comment action (`[+ Comment]`) to rendered OpenUI content blocks so the user can target a specific card, code diff, diagram, or section, and submitted comments SHALL appear in the chat sidebar with a clickable reference chip identifying the node and block.

#### Scenario: Starting a comment from an OpenUI block
- **WHEN** the user clicks `[+ Comment]` on a specific rendered block in the center pane
- **THEN** the chat input focuses with a removable reference chip showing the node title and block label/excerpt

#### Scenario: Submitting a block-referenced comment
- **WHEN** the user sends a message with one or more attached block references
- **THEN** the message appears in the chat history with clickable reference chips
- **AND** the referenced block displays a comment count badge
- **AND** the agent receives the referenced block's node path, block type, and content excerpt as structured context

#### Scenario: Jumping back to a referenced block from chat
- **WHEN** the user clicks a reference chip on a message in the chat sidebar
- **THEN** the center pane navigates to the referenced node (switching nodes if needed), scrolls the referenced block into view, and briefly highlights it

### Requirement: Promoting a chat topic into a new exploration tree branch
The system SHALL allow turning a chat exchange (either via a user action on an agent reply or when the agent suggests a deep-dive) into a new child node in the exploration tree.

#### Scenario: User promotes a chat answer to a tree node
- **WHEN** the user clicks "Explore as branch" on a chat message or agent reply
- **THEN** the system creates a new child node under the referenced (or currently active) node in the exploration tree, navigates to it, and streams a full OpenUI breakdown of that topic
