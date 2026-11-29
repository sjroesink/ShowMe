import {
  createLibrary,
  defineComponent,
  type ComponentGroup,
  type DefinedComponent,
} from "@openuidev/lang-core";
import { z } from "zod/v4";

export const RiskBadgePropsSchema = z.object({
  level: z.enum(["low", "medium", "high", "critical"]).describe("Severity level"),
  label: z.string().describe("Short badge label, e.g. 'Auth Impact' or 'Breaking Change'"),
});
export type RiskBadgeProps = z.infer<typeof RiskBadgePropsSchema>;

export const TextPropsSchema = z.object({
  content: z
    .string()
    .describe("Clear, concise prose explanation; wrap code identifiers, expressions, and paths in backticks like `fn()`"),
});
export type TextProps = z.infer<typeof TextPropsSchema>;

export const MetricPropsSchema = z.object({
  label: z.string().describe("Metric name, e.g. 'Files Changed'"),
  value: z.string().describe("Metric value, e.g. '14 (+420 / -118)'"),
  tone: z.enum(["neutral", "positive", "warning", "danger"]).optional().describe("Visual emphasis"),
});
export type MetricProps = z.infer<typeof MetricPropsSchema>;

export const KeyValueItemPropsSchema = z.object({
  key: z.string().describe("Label or property name"),
  value: z.string().describe("Corresponding value; wrap code symbols, expressions, and paths in backticks like `useBlocker(...)`"),
});
export type KeyValueItemProps = z.infer<typeof KeyValueItemPropsSchema>;

export const BulletListPropsSchema = z.object({
  title: z.string().optional().describe("Optional heading above the list"),
  items: z.array(z.string()).describe("Concise bullet points; wrap code symbols and file paths in backticks"),
});
export type BulletListProps = z.infer<typeof BulletListPropsSchema>;

export const CalloutPropsSchema = z.object({
  variant: z.enum(["info", "warning", "danger", "success"]).describe("Callout severity style"),
  title: z.string().describe("Short headline"),
  body: z.string().describe("Detailed explanation of the risk, change, or insight; wrap code symbols and paths in backticks"),
});
export type CalloutProps = z.infer<typeof CalloutPropsSchema>;

export const CodeBlockPropsSchema = z.object({
  title: z.string().describe("Short title describing this snippet"),
  filePath: z.string().optional().describe("Repository-relative file path"),
  language: z.string().optional().describe("Syntax language, e.g. ts, tsx, py, json, sql"),
  startLine: z.number().optional().describe("Starting 1-based line number"),
  code: z.string().describe("Source code excerpt"),
});
export type CodeBlockProps = z.infer<typeof CodeBlockPropsSchema>;

export const CodeDiffPropsSchema = z.object({
  title: z.string().describe("Short summary of what changed in this diff"),
  filePath: z.string().describe("Repository-relative file path"),
  language: z.string().optional().describe("Syntax language for highlighting"),
  diff: z.string().describe("Unified diff hunk(s) with +/- lines"),
});
export type CodeDiffProps = z.infer<typeof CodeDiffPropsSchema>;

export const DiagramPropsSchema = z.object({
  title: z.string().describe("Title of the architecture or flow diagram"),
  mermaid: z.string().describe("Valid Mermaid diagram source (flowchart TD/LR, sequenceDiagram, stateDiagram-v2, classDiagram)"),
  caption: z.string().optional().describe("Optional 1-sentence caption"),
});
export type DiagramProps = z.infer<typeof DiagramPropsSchema>;

export const ExploreButtonPropsSchema = z.object({
  id: z.string().describe("Stable kebab-case slug unique under this page, e.g. 'auth-middleware'"),
  title: z.string().describe("Concise button label for the subtopic to explain next"),
  description: z.string().describe("One-line preview of what clicking this drill-down explains"),
  focusHint: z.string().optional().describe("Specific question or angle to investigate when clicked"),
  filePaths: z.array(z.string()).optional().describe("Optional relevant file paths to inspect on drill-down"),
});
export type ExploreButtonProps = z.infer<typeof ExploreButtonPropsSchema>;

// Base leaf definitions used to construct parent .ref unions in lang-core
const RiskBadgeDef = defineComponent({
  name: "RiskBadge",
  description: "Displays a compact risk or status badge.",
  props: RiskBadgePropsSchema,
  component: null,
});

const TextDef = defineComponent({
  name: "Text",
  description: "Displays a concise paragraph of explanatory prose.",
  props: TextPropsSchema,
  component: null,
});

const MetricDef = defineComponent({
  name: "Metric",
  description: "Displays a single KPI or summary statistic.",
  props: MetricPropsSchema,
  component: null,
});

const KeyValueItemDef = defineComponent({
  name: "KeyValueItem",
  description: "Displays a single key/value entry inside KeyValueList.",
  props: KeyValueItemPropsSchema,
  component: null,
});

const BulletListDef = defineComponent({
  name: "BulletList",
  description: "Displays a structured bulleted list of points.",
  props: BulletListPropsSchema,
  component: null,
});

const CalloutDef = defineComponent({
  name: "Callout",
  description: "Highlights important risks, breaking changes, security notes, or takeaways.",
  props: CalloutPropsSchema,
  component: null,
});

const CodeBlockDef = defineComponent({
  name: "CodeBlock",
  description: "Shows a syntax-highlighted code snippet with optional file path and line number.",
  props: CodeBlockPropsSchema,
  component: null,
});

const CodeDiffDef = defineComponent({
  name: "CodeDiff",
  description: "Shows a unified code diff hunk for a changed file in a PR or commit.",
  props: CodeDiffPropsSchema,
  component: null,
});

const DiagramDef = defineComponent({
  name: "Diagram",
  description: "Renders a Mermaid diagram illustrating architecture, data flow, or sequences.",
  props: DiagramPropsSchema,
  component: null,
});

const ExploreButtonDef = defineComponent({
  name: "ExploreButton",
  description: "Interactive lazy-load drill-down trigger that spawns and opens a child explanation node.",
  props: ExploreButtonPropsSchema,
  component: null,
});

export const MetricRowPropsSchema = z.object({
  items: z.array(MetricDef.ref).describe("2 to 5 Metric items rendered horizontally"),
});
export type MetricRowProps = z.infer<typeof MetricRowPropsSchema>;

const MetricRowDef = defineComponent({
  name: "MetricRow",
  description: "Lays out a horizontal row of Metric cards.",
  props: MetricRowPropsSchema,
  component: null,
});

export const KeyValueListPropsSchema = z.object({
  title: z.string().optional().describe("Optional heading"),
  items: z.array(KeyValueItemDef.ref).describe("List of KeyValueItem entries"),
});
export type KeyValueListProps = z.infer<typeof KeyValueListPropsSchema>;

const KeyValueListDef = defineComponent({
  name: "KeyValueList",
  description: "Renders structured key-value metadata (e.g., author, branches, impacted services).",
  props: KeyValueListPropsSchema,
  component: null,
});

export const ExploreGroupPropsSchema = z.object({
  title: z.string().describe("Section heading for lazy-loaded drill-downs, e.g. 'Explore Further'"),
  items: z.array(ExploreButtonDef.ref).describe("2 to 6 ExploreButton triggers for subtopics"),
});
export type ExploreGroupProps = z.infer<typeof ExploreGroupPropsSchema>;

const ExploreGroupDef = defineComponent({
  name: "ExploreGroup",
  description: "Groups ExploreButton drill-down triggers so the user can lazily zoom into subtopics.",
  props: ExploreGroupPropsSchema,
  component: null,
});

export const BlockChildSchema = z.union([
  TextDef.ref,
  MetricRowDef.ref,
  KeyValueListDef.ref,
  BulletListDef.ref,
  CalloutDef.ref,
  CodeBlockDef.ref,
  CodeDiffDef.ref,
  DiagramDef.ref,
  ExploreGroupDef.ref,
]);

export const CardPropsSchema = z.object({
  title: z.string().describe("Card heading"),
  subtitle: z.string().optional().describe("Optional short subtitle"),
  children: z.array(BlockChildSchema).describe("Child content blocks inside the card"),
});
export type CardProps = z.infer<typeof CardPropsSchema>;

const CardDef = defineComponent({
  name: "Card",
  description: "Groups related explanation blocks inside a bordered card.",
  props: CardPropsSchema,
  component: null,
});

export const SectionChildSchema = z.union([
  CardDef.ref,
  TextDef.ref,
  MetricRowDef.ref,
  KeyValueListDef.ref,
  BulletListDef.ref,
  CalloutDef.ref,
  CodeBlockDef.ref,
  CodeDiffDef.ref,
  DiagramDef.ref,
  ExploreGroupDef.ref,
]);

export const SectionPropsSchema = z.object({
  title: z.string().describe("Section heading"),
  summary: z.string().optional().describe("Optional 1-sentence intro for the section"),
  children: z.array(SectionChildSchema).describe("Ordered blocks within this section"),
});
export type SectionProps = z.infer<typeof SectionPropsSchema>;

const SectionDef = defineComponent({
  name: "Section",
  description: "A logical titled section of an explanation view.",
  props: SectionPropsSchema,
  component: null,
});

export const PagePropsSchema = z.object({
  title: z.string().describe("Main title of this explanation node"),
  subtitle: z.string().optional().describe("Concise one-line summary of the topic or PR"),
  badges: z.array(RiskBadgeDef.ref).optional().describe("Optional top-level risk or status badges"),
  sections: z.array(
    z.union([
      SectionDef.ref,
      CardDef.ref,
      MetricRowDef.ref,
      CalloutDef.ref,
      DiagramDef.ref,
      CodeDiffDef.ref,
      CodeBlockDef.ref,
      ExploreGroupDef.ref,
      TextDef.ref,
      BulletListDef.ref,
      KeyValueListDef.ref,
    ]),
  ).describe("Top-level ordered content blocks and sections"),
});
export type PageProps = z.infer<typeof PagePropsSchema>;

const PageDef = defineComponent({
  name: "Page",
  description: "Root container for every ShowMe explanation view.",
  props: PagePropsSchema,
  component: null,
});

export const SHOWME_COMPONENT_DEFS: DefinedComponent<any, null>[] = [
  PageDef,
  SectionDef,
  CardDef,
  TextDef,
  MetricRowDef,
  MetricDef,
  KeyValueListDef,
  KeyValueItemDef,
  BulletListDef,
  RiskBadgeDef,
  CalloutDef,
  CodeBlockDef,
  CodeDiffDef,
  DiagramDef,
  ExploreGroupDef,
  ExploreButtonDef,
];

export const OPENUI_COMPONENT_NAMES = SHOWME_COMPONENT_DEFS.map((c) => c.name);

export const SHOWME_COMPONENT_GROUPS: ComponentGroup[] = [
  {
    name: "Page & Layout",
    components: ["Page", "Section", "Card"],
    notes: ["Always use Page as the `root` statement.", "Give every major block its own named statement (e.g., `authDiff = CodeDiff(...)`) so inline comments can target it cleanly."],
  },
  {
    name: "Summary & Metadata",
    components: ["Text", "MetricRow", "Metric", "KeyValueList", "KeyValueItem", "BulletList", "RiskBadge", "Callout"],
  },
  {
    name: "Code & Visuals",
    components: ["CodeDiff", "CodeBlock", "Diagram"],
    notes: ["In Diagram mermaid strings, quote labels containing parentheses or brackets and avoid HTML tags."],
  },
  {
    name: "Lazy-Loaded Drill-Downs",
    components: ["ExploreGroup", "ExploreButton"],
    notes: ["Always include an ExploreGroup with 3-6 targeted ExploreButton items so the user can drill deeper lazily."],
  },
];

export const showMePromptLibrary = createLibrary({
  id: "showme-review-v1",
  root: "Page",
  components: SHOWME_COMPONENT_DEFS,
  componentGroups: SHOWME_COMPONENT_GROUPS,
});

const SHOWME_OPENUI_EXAMPLES = [
  `root = Page("PR #6443: Auth Middleware Refactor", "Replaces legacy cookie validation with short-lived JWT refresh tokens.", [b1, b2], [metrics, overview, flow, explore])
b1 = RiskBadge("high", "Auth Boundary")
b2 = RiskBadge("medium", "DB Migration")
metrics = MetricRow([m1, m2, m3])
m1 = Metric("Files Changed", "12", "neutral")
m2 = Metric("Diff Size", "+380 / -145", "warning")
m3 = Metric("Test Files", "4", "positive")
overview = Section("What Changed", "High-level summary of the pull request.", [summaryText, riskNote])
summaryText = Text("Requests now verify signed access tokens via \`verifyJwt()\` in \`src/auth/middleware.ts\` and rotate refresh tokens atomically via Redis.")
riskNote = Callout("warning", "Concurrent Refresh Race", "Parallel \`401\` retries can trigger duplicate rotations if the client does not coalesce \`POST /refresh\` calls.")
flow = Diagram("Token Refresh Sequence", "sequenceDiagram\\n  Client->>API: Request with expired JWT\\n  API-->>Client: 401 Unauthorized\\n  Client->>Auth: POST /refresh\\n  Auth-->>Client: New access + refresh pair", "End-to-end refresh path introduced in this PR.")
explore = ExploreGroup("Explore Further", [e1, e2, e3])
e1 = ExploreButton("auth-middleware", "Auth Middleware Changes", "Walk through JWT verification and error handling.", "Explain middleware verification order and edge cases", ["src/auth/middleware.ts"])
e2 = ExploreButton("token-rotation", "Refresh Token Rotation", "Inspect Redis locking and replay protection.", "Check race conditions and expiry handling", ["src/auth/refresh.ts"])
e3 = ExploreButton("tests-risks", "Tests & Rollout Risks", "Review test coverage and backwards-compatibility concerns.", "Audit missing edge-case tests and migration safety")`,
];

export interface OpenUiPromptConfig {
  mode?: "overview" | "drilldown";
  extraRules?: string[];
}

export function buildOpenUiSystemPrompt(config: OpenUiPromptConfig = {}): string {
  const modeRule =
    config.mode === "drilldown"
      ? "You are generating a focused drill-down sub-view. Dive directly into concrete code paths, diffs, diagrams, edge cases, and offer deeper follow-up ExploreButtons."
      : "You are generating a fast top-level overview. Emit the `root = Page(...)` statement first so the UI renders immediately, summarize the big picture clearly, highlight top risks, and offer 3-6 targeted ExploreButton items for lazy-loaded drill-downs.";

  return showMePromptLibrary.prompt({
    preamble: [
      "You are ShowMe, a read-only visual code and pull-request explainer.",
      "Respond ONLY with valid OpenUI Lang statements. Do NOT wrap output in markdown code fences and do NOT add conversational prose before or after the OpenUI Lang program.",
      modeRule,
    ].join("\n"),
    examples: SHOWME_OPENUI_EXAMPLES,
    additionalRules: [
      "Start with `root = Page(...)` as the very first line so the streaming parser renders the page structure immediately.",
      "Assign every major block (Section, Card, Callout, CodeDiff, CodeBlock, Diagram, ExploreGroup) to its own descriptive variable name.",
      "Format inline code symbols, function calls, flags, and file paths with single backticks (e.g. `useBlocker(fn)`, `src/auth.ts`) inside Text, KeyValueItem, BulletList, Callout, and summaries.",
      "Keep all ExploreButton `id` props short, deterministic kebab-case slugs.",
      "Never claim to edit files or post GitHub comments; ShowMe is strictly read-only.",
      ...(config.extraRules ?? []),
    ],
    toolCalls: false,
    bindings: false,
    builtinFunctions: false,
  });
}
