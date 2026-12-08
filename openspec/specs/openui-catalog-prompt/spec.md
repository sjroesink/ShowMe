# openui-catalog-prompt Specification

## Purpose

Defines the expanded `@showme/shared` OpenUI Lang component catalog, composition schemas, examples, and system prompt guidance for all rich UI components while preserving backward compatibility.

## Requirements

### Requirement: Extended shared OpenUI component definitions
`@showme/shared` SHALL define and export Zod props schemas and `defineComponent` registrations for `Tabs`, `Tab`, `Accordion`, `AccordionItem`, `Columns`, `Steps`, `Step`, `Table`, `Chart`, `FileTree`, `Checklist`, `Svg`, `Image`, `CompareImages`, and `Math` alongside all 16 existing components.

#### Scenario: Parsing rich UI OpenUI Lang programs
- **WHEN** a valid OpenUI Lang program uses `Page` containing `Tabs`, `Table`, `Chart`, `Svg`, `Image`, `CompareImages`, `FileTree`, `Checklist`, `Steps`, `Accordion`, `Columns`, and `Math`
- **THEN** `createParser(showMePromptLibrary.toJSONSchema()).parse(program)` succeeds with zero parse errors

#### Scenario: Backward compatibility with existing OpenUI programs
- **WHEN** a persisted session's `openUiSource` uses only the original 16 components
- **THEN** the parser and React renderer continue to parse and render it without errors

### Requirement: Structured component groups and usage guidance in system prompt
`buildOpenUiSystemPrompt` SHALL include all registered rich UI components organized into clear component groups with concise selection guidance and examples.

#### Scenario: Generating deterministic system prompt with rich UI guidance
- **WHEN** `buildOpenUiSystemPrompt` is called for `overview` or `drilldown` mode
- **THEN** it deterministically includes every name in `OPENUI_COMPONENT_NAMES`, documents SVG theme/safety rules, explains local vs `https://` `Image` paths, and guides agents on choosing between `Diagram`, `Svg`, `Chart`, `Table`, `Tabs`, and `Accordion`
