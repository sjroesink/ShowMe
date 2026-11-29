import {
  createLibrary,
  defineComponent,
  useTriggerAction,
} from "@openuidev/react-lang";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Compass,
  Info,
  ShieldAlert,
} from "lucide-react";
import {
  BulletListPropsSchema,
  CalloutPropsSchema,
  CardPropsSchema,
  CodeBlockPropsSchema,
  CodeDiffPropsSchema,
  DiagramPropsSchema,
  ExploreButtonPropsSchema,
  ExploreGroupPropsSchema,
  KeyValueItemPropsSchema,
  KeyValueListPropsSchema,
  MetricPropsSchema,
  MetricRowPropsSchema,
  PagePropsSchema,
  RiskBadgePropsSchema,
  SHOWME_COMPONENT_GROUPS,
  SectionPropsSchema,
  TextPropsSchema,
} from "@showme/shared";
import { useShowMeStore } from "../store/session-store";
import { CodeDiffView, CodeSnippetView } from "./CodeViewer";
import { CommentableBlock } from "./CommentableBlock";
import { InlineRichText } from "./InlineRichText";
import { MermaidDiagramView } from "./MermaidDiagram";

// Status colours are faint tints; "high" and "critical" share the danger tint and differ in weight.
const RISK_STYLES: Record<string, string> = {
  low: "bg-ok-bg text-ok border-ok/30",
  medium: "bg-warn-bg text-warn border-warn/30",
  high: "bg-bad-bg text-bad border-bad/30",
  critical: "bg-bad-bg text-bad border-bad/60 font-semibold",
};

const METRIC_TONE: Record<string, string> = {
  neutral: "text-fg-strong",
  positive: "text-ok",
  warning: "text-warn",
  danger: "text-bad",
};

const CALLOUT_STYLES: Record<
  "info" | "warning" | "danger" | "success",
  { wrap: string; icon: typeof Info; iconClass: string }
> = {
  info: {
    wrap: "border-line bg-chip text-fg",
    icon: Info,
    iconClass: "text-fg-muted",
  },
  warning: {
    wrap: "border-warn/30 bg-warn-bg text-fg",
    icon: AlertTriangle,
    iconClass: "text-warn",
  },
  danger: {
    wrap: "border-bad/30 bg-bad-bg text-fg",
    icon: ShieldAlert,
    iconClass: "text-bad",
  },
  success: {
    wrap: "border-ok/30 bg-ok-bg text-fg",
    icon: CheckCircle2,
    iconClass: "text-ok",
  },
};

const RiskBadgeComponent = defineComponent({
  name: "RiskBadge",
  description: "Displays a compact risk or status badge.",
  props: RiskBadgePropsSchema,
  component: ({ props }) => (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
        RISK_STYLES[props.level] ?? RISK_STYLES.low
      }`}
    >
      {props.label}
    </span>
  ),
});

const TextComponent = defineComponent({
  name: "Text",
  description: "Displays a concise paragraph of explanatory prose.",
  props: TextPropsSchema,
  component: ({ props }) => (
    <p className="whitespace-pre-line text-sm leading-relaxed text-fg">
      <InlineRichText text={props.content} />
    </p>
  ),
});

const MetricComponent = defineComponent({
  name: "Metric",
  description: "Displays a single KPI or summary statistic.",
  props: MetricPropsSchema,
  component: ({ props }) => (
    <div className="rounded-xl border border-line bg-card px-4 py-3">
      <div className="text-xs font-medium text-fg-muted">{props.label}</div>
      <div
        className={`mt-1 text-lg font-semibold ${
          METRIC_TONE[props.tone ?? "neutral"] ?? METRIC_TONE.neutral
        }`}
      >
        {props.value}
      </div>
    </div>
  ),
});

const MetricRowComponent = defineComponent({
  name: "MetricRow",
  description: "Lays out a horizontal row of Metric cards.",
  props: MetricRowPropsSchema,
  component: ({ props, renderNode, statementId }) => (
    <CommentableBlock
      blockType="MetricRow"
      label="Key Metrics"
      excerpt="Summary statistics"
      statementId={statementId}
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {(props.items ?? []).map((item, idx) => (
          <div key={idx}>{renderNode(item)}</div>
        ))}
      </div>
    </CommentableBlock>
  ),
});

const KeyValueItemComponent = defineComponent({
  name: "KeyValueItem",
  description: "Displays a single key/value entry inside KeyValueList.",
  props: KeyValueItemPropsSchema,
  component: ({ props }) => (
    <div className="flex flex-col gap-1 border-b border-line-soft py-2 last:border-b-0 sm:flex-row sm:items-baseline sm:gap-4">
      <span className="shrink-0 text-xs font-medium text-fg-muted sm:w-40">
        {props.key}
      </span>
      <span className="break-words text-sm leading-relaxed text-fg">
        <InlineRichText text={props.value} />
      </span>
    </div>
  ),
});

const KeyValueListComponent = defineComponent({
  name: "KeyValueList",
  description: "Renders structured key-value metadata.",
  props: KeyValueListPropsSchema,
  component: ({ props, renderNode, statementId }) => (
    <CommentableBlock
      blockType="KeyValueList"
      label={props.title ?? "Metadata"}
      excerpt={props.title ?? "Key-value details"}
      statementId={statementId}
    >
      <div className="rounded-xl border border-line bg-card p-4 pr-12">
        {props.title && (
          <h4 className="mb-2 text-sm font-semibold text-fg-strong">
            {props.title}
          </h4>
        )}
        <div>
          {(props.items ?? []).map((item, idx) => (
            <div key={idx}>{renderNode(item)}</div>
          ))}
        </div>
      </div>
    </CommentableBlock>
  ),
});

const BulletListComponent = defineComponent({
  name: "BulletList",
  description: "Displays a structured bulleted list of points.",
  props: BulletListPropsSchema,
  component: ({ props, statementId }) => (
    <CommentableBlock
      blockType="BulletList"
      label={props.title ?? "Key Points"}
      excerpt={(props.items ?? []).slice(0, 3).join("; ")}
      statementId={statementId}
    >
      <div className="rounded-xl border border-line bg-card p-4 pr-12">
        {props.title && (
          <h4 className="mb-2 text-sm font-semibold text-fg-strong">{props.title}</h4>
        )}
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-fg marker:text-fg-faint">
          {(props.items ?? []).map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              <InlineRichText text={item} />
            </li>
          ))}
        </ul>
      </div>
    </CommentableBlock>
  ),
});

const CalloutComponent = defineComponent({
  name: "Callout",
  description: "Highlights important risks, breaking changes, security notes, or takeaways.",
  props: CalloutPropsSchema,
  component: ({ props, statementId }) => {
    const style = CALLOUT_STYLES[props.variant] ?? CALLOUT_STYLES.info;
    const Icon = style.icon;
    return (
      <CommentableBlock
        blockType="Callout"
        label={props.title}
        excerpt={props.body}
        statementId={statementId}
      >
        <div className={`rounded-xl border p-4 pr-12 ${style.wrap}`}>
          <div className="flex items-start gap-3">
            <Icon className={`mt-1 h-4 w-4 shrink-0 ${style.iconClass}`} />
            <div className="space-y-1">
              <div className="text-sm font-semibold">
                <InlineRichText text={props.title} />
              </div>
              <p className="text-sm opacity-90 leading-relaxed">
                <InlineRichText text={props.body} />
              </p>
            </div>
          </div>
        </div>
      </CommentableBlock>
    );
  },
});

const CodeBlockComponent = defineComponent({
  name: "CodeBlock",
  description: "Shows a syntax-highlighted code snippet.",
  props: CodeBlockPropsSchema,
  component: ({ props, statementId }) => (
    <CommentableBlock
      blockType="CodeBlock"
      label={props.filePath ? `${props.title} (${props.filePath})` : props.title}
      excerpt={props.code}
      statementId={statementId}
    >
      <CodeSnippetView
        title={props.title}
        filePath={props.filePath}
        language={props.language}
        startLine={props.startLine}
        code={props.code}
      />
    </CommentableBlock>
  ),
});

const CodeDiffComponent = defineComponent({
  name: "CodeDiff",
  description: "Shows a unified code diff hunk.",
  props: CodeDiffPropsSchema,
  component: ({ props, statementId }) => (
    <CommentableBlock
      blockType="CodeDiff"
      label={`${props.title} (${props.filePath})`}
      excerpt={props.diff}
      statementId={statementId}
    >
      <CodeDiffView
        title={props.title}
        filePath={props.filePath}
        language={props.language}
        diff={props.diff}
      />
    </CommentableBlock>
  ),
});

const DiagramComponent = defineComponent({
  name: "Diagram",
  description: "Renders a Mermaid diagram.",
  props: DiagramPropsSchema,
  component: ({ props, statementId }) => (
    <CommentableBlock
      blockType="Diagram"
      label={props.title}
      excerpt={props.mermaid}
      statementId={statementId}
    >
      <MermaidDiagramView
        title={props.title}
        mermaidSource={props.mermaid}
        caption={props.caption}
      />
    </CommentableBlock>
  ),
});

const ExploreButtonComponent = defineComponent({
  name: "ExploreButton",
  description: "Interactive lazy-load drill-down trigger.",
  props: ExploreButtonPropsSchema,
  component: ({ props }) => {
    const triggerAction = useTriggerAction();
    const activeNodeId = useShowMeStore((s) => s.activeNodeId);
    const existingChild = useShowMeStore((s) => {
      const parent = s.session?.nodes[activeNodeId];
      if (!parent) return undefined;
      for (const cid of parent.childIds) {
        const child = s.session?.nodes[cid];
        if (child?.triggerKey === props.id) return child;
      }
      return undefined;
    });

    const handleClick = () => {
      void triggerAction(`Explore: ${props.title}`, undefined, {
        type: "explore_drilldown",
        params: {
          triggerKey: props.id,
          title: props.title,
          focusHint: props.focusHint ?? props.description,
          filePaths: props.filePaths,
        },
      });
    };

    return (
      <button
        type="button"
        onClick={handleClick}
        className="group/btn flex w-full items-start justify-between gap-3 rounded-xl border border-line bg-card p-4 text-left transition-colors hover:border-line-strong hover:bg-chip cursor-pointer"
      >
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-fg-strong">{props.title}</span>
            {existingChild && (
              <span className="rounded-full border border-line px-2 text-[11px] font-medium text-fg-muted">
                Loaded
              </span>
            )}
          </div>
          <p className="text-[13px] leading-relaxed text-fg-muted">
            <InlineRichText text={props.description} />
          </p>
        </div>
        <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-fg-faint transition-transform group-hover/btn:translate-x-0.5 group-hover/btn:text-fg-strong" />
      </button>
    );
  },
});

const ExploreGroupComponent = defineComponent({
  name: "ExploreGroup",
  description: "Groups ExploreButton drill-down triggers.",
  props: ExploreGroupPropsSchema,
  component: ({ props, renderNode }) => (
    <div className="space-y-3 rounded-2xl border border-line bg-panel p-5">
      <div className="flex items-center gap-2 text-sm font-semibold text-fg-strong">
        <Compass className="h-4 w-4" />
        <span>{props.title}</span>
      </div>
      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
        {(props.items ?? []).map((item, idx) => (
          <div key={idx}>{renderNode(item)}</div>
        ))}
      </div>
    </div>
  ),
});

const CardComponent = defineComponent({
  name: "Card",
  description: "Groups related explanation blocks inside a bordered card.",
  props: CardPropsSchema,
  component: ({ props, renderNode, statementId }) => (
    <CommentableBlock
      blockType="Card"
      label={props.title}
      excerpt={props.subtitle ?? props.title}
      statementId={statementId}
    >
      <div className="space-y-4 rounded-2xl border border-line bg-card p-5">
        <div className="pr-12">
          <h3 className="text-base font-semibold text-fg-strong">{props.title}</h3>
          {props.subtitle && (
            <p className="mt-0.5 text-[13px] text-fg-muted">
              <InlineRichText text={props.subtitle} />
            </p>
          )}
        </div>
        <div className="space-y-3">
          {(props.children ?? []).map((child, idx) => (
            <div key={idx}>{renderNode(child)}</div>
          ))}
        </div>
      </div>
    </CommentableBlock>
  ),
});

const SectionComponent = defineComponent({
  name: "Section",
  description: "A logical titled section of an explanation view.",
  props: SectionPropsSchema,
  component: ({ props, renderNode, statementId }) => (
    <CommentableBlock
      blockType="Section"
      label={props.title}
      excerpt={props.summary ?? props.title}
      statementId={statementId}
    >
      <section className="space-y-4 rounded-2xl border border-line bg-panel p-6">
        <div className="pr-12">
          <h2 className="text-xl font-semibold tracking-tight text-fg-strong">{props.title}</h2>
          {props.summary && (
            <p className="mt-1 text-sm text-fg-muted">
              <InlineRichText text={props.summary} />
            </p>
          )}
        </div>
        <div className="space-y-3">
          {(props.children ?? []).map((child, idx) => (
            <div key={idx}>{renderNode(child)}</div>
          ))}
        </div>
      </section>
    </CommentableBlock>
  ),
});

const PageComponent = defineComponent({
  name: "Page",
  description: "Root container for every ShowMe explanation view.",
  props: PagePropsSchema,
  component: ({ props, renderNode }) => (
    <div className="space-y-5">
      <div className="space-y-2 border-b border-line pb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-fg-strong">
          {props.title}
        </h1>
        {props.subtitle && (
          <p className="text-sm leading-relaxed text-fg-muted">
            <InlineRichText text={props.subtitle} />
          </p>
        )}
        {props.badges && props.badges.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {props.badges.map((badge, idx) => (
              <span key={idx}>{renderNode(badge)}</span>
            ))}
          </div>
        )}
      </div>
      <div className="space-y-4">
        {(props.sections ?? []).map((section, idx) => (
          <div key={idx}>{renderNode(section)}</div>
        ))}
      </div>
    </div>
  ),
});

export const showMeReactLibrary = createLibrary({
  id: "showme-review-v1",
  root: "Page",
  components: [
    PageComponent,
    SectionComponent,
    CardComponent,
    TextComponent,
    MetricRowComponent,
    MetricComponent,
    KeyValueListComponent,
    KeyValueItemComponent,
    BulletListComponent,
    RiskBadgeComponent,
    CalloutComponent,
    CodeBlockComponent,
    CodeDiffComponent,
    DiagramComponent,
    ExploreGroupComponent,
    ExploreButtonComponent,
  ],
  componentGroups: SHOWME_COMPONENT_GROUPS,
});
