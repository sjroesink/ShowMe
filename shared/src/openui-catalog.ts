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
    .describe(
      "Clear, concise prose explanation; wrap code identifiers, expressions, and paths in backticks like `fn()` and inline math in `$...$`",
    ),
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
  value: z
    .string()
    .describe("Corresponding value; wrap code symbols, expressions, and paths in backticks like `useBlocker(...)`"),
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
  body: z
    .string()
    .describe("Detailed explanation of the risk, change, or insight; wrap code symbols and paths in backticks"),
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
  mermaid: z
    .string()
    .describe("Valid Mermaid diagram source (flowchart TD/LR, sequenceDiagram, stateDiagram-v2, classDiagram)"),
  caption: z.string().optional().describe("Optional 1-sentence caption"),
});
export type DiagramProps = z.infer<typeof DiagramPropsSchema>;

export const SvgPropsSchema = z.object({
  title: z.string().describe("Title of the custom SVG illustration or schematic"),
  svg: z
    .string()
    .describe(
      "Clean, self-contained <svg viewBox=\"...\"> markup with no <script>, event handlers, <foreignObject>, or external hrefs; prefer currentColor or theme-neutral strokes",
    ),
  caption: z.string().optional().describe("Optional 1-sentence caption"),
  background: z
    .enum(["auto", "light", "dark", "checker"])
    .optional()
    .describe("Canvas background behind the SVG; use 'light' if the SVG relies on dark strokes/fills"),
});
export type SvgProps = z.infer<typeof SvgPropsSchema>;

export const ImagePropsSchema = z.object({
  title: z.string().describe("Title or label for the image"),
  src: z
    .string()
    .describe("Public https:// image URL or repository-relative image path (e.g. 'docs/architecture.png')"),
  alt: z.string().describe("Concise accessibility description of the image"),
  caption: z.string().optional().describe("Optional 1-sentence caption"),
  aspect: z.enum(["auto", "16:9", "4:3", "1:1"]).optional().describe("Optional aspect-ratio hint"),
});
export type ImageProps = z.infer<typeof ImagePropsSchema>;

export const CompareImagesPropsSchema = z.object({
  title: z.string().describe("Title of the before/after visual comparison"),
  beforeSrc: z.string().describe("Before image URL (https://) or repository-relative path"),
  afterSrc: z.string().describe("After image URL (https://) or repository-relative path"),
  beforeLabel: z.string().optional().describe("Label for the before image (default 'Before')"),
  afterLabel: z.string().optional().describe("Label for the after image (default 'After')"),
  caption: z.string().optional().describe("Optional 1-sentence caption"),
});
export type CompareImagesProps = z.infer<typeof CompareImagesPropsSchema>;

export const MathPropsSchema = z.object({
  latex: z.string().describe("LaTeX mathematical expression rendered in display mode via KaTeX"),
  title: z.string().optional().describe("Optional short title for the formula"),
  caption: z.string().optional().describe("Optional 1-sentence explanation of variables or meaning"),
});
export type MathProps = z.infer<typeof MathPropsSchema>;

export const TableColumnSchema = z.object({
  key: z.string().describe("Row property key matching this column"),
  label: z.string().describe("Column header label"),
  type: z
    .enum(["text", "number", "badge", "code"])
    .optional()
    .describe("Formatting and sort semantics (default 'text')"),
  align: z.enum(["left", "center", "right"]).optional().describe("Cell text alignment"),
  sortable: z.boolean().optional().describe("Whether clicking the header sorts this column (default true)"),
});
export type TableColumn = z.infer<typeof TableColumnSchema>;

export const TableCellValueSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);
export type TableCellValue = z.infer<typeof TableCellValueSchema>;

export const TableRowSchema = z.union([
  z.record(z.string(), TableCellValueSchema),
  z.array(TableCellValueSchema),
]);
export type TableRow = z.infer<typeof TableRowSchema>;

export const TablePropsSchema = z.object({
  title: z.string().optional().describe("Optional heading above the table"),
  columns: z.array(TableColumnSchema).describe("Column definitions with key, label, and optional type/align/sortable"),
  rows: z.array(TableRowSchema).describe("Array of row objects keyed by column.key (or positional cell arrays)"),
  caption: z.string().optional().describe("Optional caption below the table"),
  searchable: z.boolean().optional().describe("Show live search filter input (defaults to auto when rows > 6)"),
  defaultSortKey: z.string().optional().describe("Optional initial column key to sort by"),
  defaultSortDir: z.enum(["asc", "desc"]).optional().describe("Optional initial sort direction (default 'asc')"),
});
export type TableProps = z.infer<typeof TablePropsSchema>;

export const ChartSeriesSchema = z.object({
  name: z.string().describe("Series display name shown in legend and tooltips"),
  values: z.array(z.number()).describe("Numeric values aligned by index with Chart.labels"),
  tone: z
    .enum(["accent", "positive", "warning", "danger", "muted"])
    .optional()
    .describe("Optional semantic color tone"),
});
export type ChartSeries = z.infer<typeof ChartSeriesSchema>;

export const ChartPropsSchema = z.object({
  title: z.string().describe("Chart heading"),
  type: z
    .enum(["bar", "horizontal-bar", "line", "area", "donut"])
    .describe("Chart visualization type"),
  labels: z.array(z.string()).describe("Category or X-axis labels"),
  series: z.array(ChartSeriesSchema).describe("One or more numeric data series (donut uses the first series)"),
  unit: z.string().optional().describe("Optional value suffix such as 'ms', '%', 'KB', or 'LOC'"),
  stacked: z.boolean().optional().describe("Stack multiple bar/area series when true"),
  caption: z.string().optional().describe("Optional 1-sentence takeaway"),
});
export type ChartProps = z.infer<typeof ChartPropsSchema>;

export const FileTreeEntrySchema = z.object({
  path: z.string().describe("Repository-relative path using forward slashes, e.g. 'src/auth/middleware.ts'"),
  status: z
    .enum(["added", "modified", "deleted", "renamed", "unchanged"])
    .optional()
    .describe("Optional change status indicator"),
  additions: z.number().optional().describe("Optional added lines count"),
  deletions: z.number().optional().describe("Optional deleted lines count"),
  annotation: z.string().optional().describe("Optional concise note explaining the file's role or change"),
});
export type FileTreeEntry = z.infer<typeof FileTreeEntrySchema>;

export const FileTreePropsSchema = z.object({
  title: z.string().optional().describe("Optional heading above the file tree"),
  entries: z.array(FileTreeEntrySchema).describe("Files to organize into a collapsible directory tree"),
  caption: z.string().optional().describe("Optional 1-sentence caption"),
});
export type FileTreeProps = z.infer<typeof FileTreePropsSchema>;

export const ChecklistItemSchema = z.object({
  id: z.string().describe("Stable short item identifier unique within this checklist"),
  label: z.string().describe("Actionable check label"),
  detail: z.string().optional().describe("Optional clarifying note; supports backticks and links"),
  checked: z.boolean().optional().describe("Optional default checked state (default false)"),
  severity: z
    .enum(["low", "medium", "high", "critical"])
    .optional()
    .describe("Optional severity tag for review checklists"),
});
export type ChecklistItem = z.infer<typeof ChecklistItemSchema>;

export const ChecklistPropsSchema = z.object({
  title: z.string().describe("Checklist heading, e.g. 'Review Verification Checklist'"),
  items: z.array(ChecklistItemSchema).describe("Interactive checkable items"),
  caption: z.string().optional().describe("Optional caption"),
});
export type ChecklistProps = z.infer<typeof ChecklistPropsSchema>;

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

const SvgDef = defineComponent({
  name: "Svg",
  description: "Renders a sanitized custom inline SVG graphic or schematic with zoomable lightbox.",
  props: SvgPropsSchema,
  component: null,
});

const ImageDef = defineComponent({
  name: "Image",
  description: "Displays a validated https:// image or local repository image with caption and zoom lightbox.",
  props: ImagePropsSchema,
  component: null,
});

const CompareImagesDef = defineComponent({
  name: "CompareImages",
  description: "Interactive before/after image comparison slider for UI or visual diffs.",
  props: CompareImagesPropsSchema,
  component: null,
});

const MathDef = defineComponent({
  name: "Math",
  description: "Renders a display-mode LaTeX mathematical formula via KaTeX.",
  props: MathPropsSchema,
  component: null,
});

const TableDef = defineComponent({
  name: "Table",
  description: "Renders a sortable, optionally searchable structured data table with typed columns.",
  props: TablePropsSchema,
  component: null,
});

const ChartDef = defineComponent({
  name: "Chart",
  description: "Renders a lightweight interactive SVG chart (bar, horizontal-bar, line, area, or donut).",
  props: ChartPropsSchema,
  component: null,
});

const FileTreeDef = defineComponent({
  name: "FileTree",
  description: "Renders a collapsible directory/file tree with optional change status and diff statistics.",
  props: FileTreePropsSchema,
  component: null,
});

const ChecklistDef = defineComponent({
  name: "Checklist",
  description: "Renders an interactive checklist with progress tracking persisted locally in the browser.",
  props: ChecklistPropsSchema,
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
  SvgDef.ref,
  ImageDef.ref,
  CompareImagesDef.ref,
  MathDef.ref,
  TableDef.ref,
  ChartDef.ref,
  FileTreeDef.ref,
  ChecklistDef.ref,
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

export const ContainerChildSchema = z.union([
  CardDef.ref,
  TextDef.ref,
  MetricRowDef.ref,
  KeyValueListDef.ref,
  BulletListDef.ref,
  CalloutDef.ref,
  CodeBlockDef.ref,
  CodeDiffDef.ref,
  DiagramDef.ref,
  SvgDef.ref,
  ImageDef.ref,
  CompareImagesDef.ref,
  MathDef.ref,
  TableDef.ref,
  ChartDef.ref,
  FileTreeDef.ref,
  ChecklistDef.ref,
  ExploreGroupDef.ref,
]);

export const TabPropsSchema = z.object({
  id: z.string().describe("Stable kebab-case tab identifier unique within its Tabs container"),
  label: z.string().describe("Short tab button label"),
  children: z.array(ContainerChildSchema).describe("Ordered blocks rendered when this tab is active"),
  badge: z.string().optional().describe("Optional short badge or count shown on the tab button"),
});
export type TabProps = z.infer<typeof TabPropsSchema>;

const TabDef = defineComponent({
  name: "Tab",
  description: "A single selectable panel inside a Tabs container.",
  props: TabPropsSchema,
  component: null,
});

export const TabsPropsSchema = z.object({
  tabs: z.array(TabDef.ref).describe("Ordered list of Tab panels"),
  title: z.string().optional().describe("Optional heading above the tab bar"),
  defaultTabId: z.string().optional().describe("Optional id of the initially active tab"),
});
export type TabsProps = z.infer<typeof TabsPropsSchema>;

const TabsDef = defineComponent({
  name: "Tabs",
  description: "Organizes alternative views, layers, or before/after explanations into switchable tabs.",
  props: TabsPropsSchema,
  component: null,
});

export const AccordionItemPropsSchema = z.object({
  id: z.string().describe("Stable kebab-case identifier unique within its Accordion"),
  title: z.string().describe("Clickable summary heading"),
  children: z.array(ContainerChildSchema).describe("Blocks revealed when this item is expanded"),
  summary: z.string().optional().describe("Optional short subtitle shown under the heading"),
  badge: z.string().optional().describe("Optional compact badge on the header"),
  defaultOpen: z.boolean().optional().describe("Whether this item starts expanded (default false)"),
});
export type AccordionItemProps = z.infer<typeof AccordionItemPropsSchema>;

const AccordionItemDef = defineComponent({
  name: "AccordionItem",
  description: "A collapsible disclosure panel inside an Accordion.",
  props: AccordionItemPropsSchema,
  component: null,
});

export const AccordionPropsSchema = z.object({
  items: z.array(AccordionItemDef.ref).describe("Ordered AccordionItem panels"),
  title: z.string().optional().describe("Optional heading above the accordion"),
});
export type AccordionProps = z.infer<typeof AccordionPropsSchema>;

const AccordionDef = defineComponent({
  name: "Accordion",
  description: "Groups collapsible secondary details, edge cases, or deep-dive notes to keep pages scannable.",
  props: AccordionPropsSchema,
  component: null,
});

export const ColumnsPropsSchema = z.object({
  children: z.array(ContainerChildSchema).describe("Blocks arranged side-by-side in equal columns"),
  columns: z.number().optional().describe("Column count on wide screens: 2 or 3 (default 2)"),
});
export type ColumnsProps = z.infer<typeof ColumnsPropsSchema>;

const ColumnsDef = defineComponent({
  name: "Columns",
  description: "Arranges 2 or 3 blocks side-by-side on wide screens and stacks them on mobile.",
  props: ColumnsPropsSchema,
  component: null,
});

export const StepPropsSchema = z.object({
  title: z.string().describe("Step headline"),
  summary: z.string().optional().describe("Concise explanation of this step"),
  status: z
    .enum(["neutral", "active", "done", "warning", "error"])
    .optional()
    .describe("Visual status marker (default 'neutral')"),
  children: z.array(ContainerChildSchema).optional().describe("Optional nested blocks (code, diagram, callout) for this step"),
});
export type StepProps = z.infer<typeof StepPropsSchema>;

const StepDef = defineComponent({
  name: "Step",
  description: "A single numbered or status-marked item inside a Steps walkthrough.",
  props: StepPropsSchema,
  component: null,
});

export const StepsPropsSchema = z.object({
  items: z.array(StepDef.ref).describe("Ordered Step items forming a sequence or timeline"),
  title: z.string().optional().describe("Optional heading above the steps"),
});
export type StepsProps = z.infer<typeof StepsPropsSchema>;

const StepsDef = defineComponent({
  name: "Steps",
  description: "Presents an ordered walkthrough, request lifecycle, migration plan, or timeline.",
  props: StepsPropsSchema,
  component: null,
});

export const SectionChildSchema = z.union([
  CardDef.ref,
  TabsDef.ref,
  AccordionDef.ref,
  ColumnsDef.ref,
  StepsDef.ref,
  TextDef.ref,
  MetricRowDef.ref,
  KeyValueListDef.ref,
  BulletListDef.ref,
  CalloutDef.ref,
  CodeBlockDef.ref,
  CodeDiffDef.ref,
  DiagramDef.ref,
  SvgDef.ref,
  ImageDef.ref,
  CompareImagesDef.ref,
  MathDef.ref,
  TableDef.ref,
  ChartDef.ref,
  FileTreeDef.ref,
  ChecklistDef.ref,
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
  sections: z
    .array(
      z.union([
        SectionDef.ref,
        CardDef.ref,
        TabsDef.ref,
        AccordionDef.ref,
        ColumnsDef.ref,
        StepsDef.ref,
        MetricRowDef.ref,
        CalloutDef.ref,
        DiagramDef.ref,
        SvgDef.ref,
        ImageDef.ref,
        CompareImagesDef.ref,
        MathDef.ref,
        TableDef.ref,
        ChartDef.ref,
        FileTreeDef.ref,
        ChecklistDef.ref,
        CodeDiffDef.ref,
        CodeBlockDef.ref,
        ExploreGroupDef.ref,
        TextDef.ref,
        BulletListDef.ref,
        KeyValueListDef.ref,
      ]),
    )
    .describe("Top-level ordered content blocks and sections"),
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
  TabsDef,
  TabDef,
  AccordionDef,
  AccordionItemDef,
  ColumnsDef,
  StepsDef,
  StepDef,
  TextDef,
  MetricRowDef,
  MetricDef,
  KeyValueListDef,
  KeyValueItemDef,
  BulletListDef,
  RiskBadgeDef,
  CalloutDef,
  TableDef,
  ChartDef,
  FileTreeDef,
  ChecklistDef,
  CodeBlockDef,
  CodeDiffDef,
  DiagramDef,
  SvgDef,
  ImageDef,
  CompareImagesDef,
  MathDef,
  ExploreGroupDef,
  ExploreButtonDef,
];

export const OPENUI_COMPONENT_NAMES = SHOWME_COMPONENT_DEFS.map((c) => c.name);

export const SHOWME_COMPONENT_GROUPS: ComponentGroup[] = [
  {
    name: "Page & Layout",
    components: ["Page", "Section", "Card", "Columns"],
    notes: [
      "Always use Page as the `root` statement.",
      "Give every major block its own named statement (e.g., `authDiff = CodeDiff(...)`) so inline comments can target it cleanly.",
      "Use Columns to place 2 or 3 related cards/visuals side-by-side for comparison.",
    ],
  },
  {
    name: "Interactive Containers & Flow",
    components: ["Tabs", "Tab", "Accordion", "AccordionItem", "Steps", "Step"],
    notes: [
      "Use Tabs when showing mutually exclusive perspectives (e.g., Frontend vs Backend, Option A vs B, Before vs After).",
      "Use Accordion for optional deep details or edge cases that would otherwise clutter the main scan path.",
      "Use Steps for ordered request lifecycles, migration sequences, or step-by-step walkthroughs.",
    ],
  },
  {
    name: "Summary & Structured Data",
    components: [
      "Text",
      "MetricRow",
      "Metric",
      "KeyValueList",
      "KeyValueItem",
      "BulletList",
      "RiskBadge",
      "Callout",
      "Table",
      "Chart",
      "FileTree",
      "Checklist",
    ],
    notes: [
      "Use Table (sortable/searchable) for multi-column comparisons, benchmarks, API matrices, or changed-file summaries; use KeyValueList for simple 2-column metadata.",
      "Use Chart (bar, horizontal-bar, line, area, donut) for numeric trends, diff breakdowns, or performance comparisons.",
      "Use FileTree to visualize directory structure and impacted paths; use Checklist for actionable review or rollout checks.",
    ],
  },
  {
    name: "Code, Visuals & Math",
    components: ["CodeDiff", "CodeBlock", "Diagram", "Svg", "Image", "CompareImages", "Math"],
    notes: [
      "In Diagram mermaid strings, quote labels containing parentheses or brackets and avoid HTML tags.",
      "Use Diagram for flowcharts/sequences/state machines; use Svg for custom schematics, memory layouts, or UI wireframes (never include <script>, on* handlers, <foreignObject>, or external hrefs; set background to 'light' if using dark ink).",
      "Use Image with public https:// URLs or repository-relative image paths discovered in the source context; use CompareImages for before/after visual comparisons.",
      "Use Math for display-mode LaTeX formulas and `$...$` inside Text for inline math.",
    ],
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
  `root = Page("PR #6443: Auth Middleware Refactor", "Replaces legacy cookie validation with short-lived JWT refresh tokens.", [b1, b2], [metrics, overview, layerTabs, fileTable, explore])
b1 = RiskBadge("high", "Auth Boundary")
b2 = RiskBadge("medium", "DB Migration")
metrics = MetricRow([m1, m2, m3])
m1 = Metric("Files Changed", "12", "neutral")
m2 = Metric("Diff Size", "+380 / -145", "warning")
m3 = Metric("Test Files", "4", "positive")
overview = Section("What Changed", "High-level summary of the pull request.", [summaryText, riskNote])
summaryText = Text("Requests now verify signed access tokens via \`verifyJwt()\` in \`src/auth/middleware.ts\` and rotate refresh tokens atomically via Redis.")
riskNote = Callout("warning", "Concurrent Refresh Race", "Parallel \`401\` retries can trigger duplicate rotations if the client does not coalesce \`POST /refresh\` calls.")
layerTabs = Tabs([flowTab, treeTab], "Architecture & Scope")
flowTab = Tab("flow", "Token Flow", [flow])
flow = Diagram("Token Refresh Sequence", "sequenceDiagram\\n  Client->>API: Request with expired JWT\\n  API-->>Client: 401 Unauthorized\\n  Client->>Auth: POST /refresh\\n  Auth-->>Client: New access + refresh pair", "End-to-end refresh path introduced in this PR.")
treeTab = Tab("files", "Impacted Tree", [tree], "2 files")
tree = FileTree("Changed Modules", [{path: "src/auth/middleware.ts", status: "modified", additions: 120, deletions: 45, annotation: "JWT verification"}, {path: "src/auth/refresh.ts", status: "added", additions: 180, deletions: 0, annotation: "Atomic Redis rotation"}])
fileTable = Table("Key Changes by Module", [{key: "module", label: "Module", type: "code"}, {key: "delta", label: "Delta", type: "number", align: "right"}, {key: "risk", label: "Risk", type: "badge"}], [{module: "src/auth/middleware.ts", delta: "+120", risk: "high"}, {module: "src/auth/refresh.ts", delta: "+180", risk: "medium"}])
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
      ? "You are generating a focused drill-down sub-view. Dive directly into concrete code paths, diffs, diagrams, tables, charts, or visuals, and offer deeper follow-up ExploreButtons."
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
      "Assign every major block (Section, Card, Tabs, Accordion, Steps, Table, Chart, FileTree, Checklist, Callout, CodeDiff, CodeBlock, Diagram, Svg, Image, CompareImages, Math, ExploreGroup) to its own descriptive variable name.",
      "Format inline code symbols, function calls, flags, and file paths with single backticks (e.g. `useBlocker(fn)`, `src/auth.ts`) inside Text, KeyValueItem, BulletList, Callout, Table cells, and summaries.",
      "Prefer Table for multi-column structured data, Tabs for alternative perspectives, Accordion for optional details, Svg for custom schematics when Mermaid is insufficient, and Image only for real https:// URLs or local image paths present in the source context.",
      "Keep all ExploreButton, Tab, AccordionItem, and Checklist item `id` props short, deterministic kebab-case slugs.",
      "Never claim to edit files or post GitHub comments; ShowMe is strictly read-only.",
      ...(config.extraRules ?? []),
    ],
    toolCalls: false,
    bindings: false,
    builtinFunctions: false,
  });
}
