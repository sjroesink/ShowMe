import React, { createContext, useContext, useEffect, useId, useMemo, useState } from "react";
import { AlertCircle, AlertTriangle, Check, ChevronDown, CircleDot } from "lucide-react";
import type {
  AccordionItemProps,
  AccordionProps,
  ColumnsProps,
  StepProps,
  StepsProps,
  TabProps,
  TabsProps,
} from "@showme/shared";
import { CommentableBlock } from "./CommentableBlock";
import { InlineRichText } from "./InlineRichText";
import { RevealScope } from "./RevealContext";

type RenderNodeFn = (node: unknown) => React.ReactNode;

interface OpenUiElementLike<P = Record<string, unknown>> {
  type?: string;
  typeName?: string;
  props?: Partial<P>;
  statementId?: string;
}

function asElement<P>(node: unknown): OpenUiElementLike<P> | null {
  if (!node || typeof node !== "object") return null;
  return node as OpenUiElementLike<P>;
}

export function TabsView({
  props,
  renderNode,
  statementId,
}: {
  props: TabsProps;
  renderNode: RenderNodeFn;
  statementId?: string;
}) {
  const instanceId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const tabEntries = useMemo(() => {
    return (props.tabs ?? []).map((node, idx) => {
      const el = asElement<TabProps>(node);
      const id = el?.props?.id?.trim() || `tab-${idx}`;
      const label = el?.props?.label?.trim() || `Tab ${idx + 1}`;
      const badge = el?.props?.badge;
      return { node, id, label, badge };
    });
  }, [props.tabs]);

  const initialId = useMemo(() => {
    if (props.defaultTabId && tabEntries.some((t) => t.id === props.defaultTabId)) {
      return props.defaultTabId;
    }
    return tabEntries[0]?.id ?? "";
  }, [props.defaultTabId, tabEntries]);

  const [selectedId, setSelectedId] = useState<string>(initialId);

  useEffect(() => {
    if (tabEntries.length === 0) return;
    if (!selectedId || !tabEntries.some((t) => t.id === selectedId)) {
      setSelectedId(initialId || tabEntries[0]!.id);
    }
  }, [tabEntries, selectedId, initialId]);

  const activeId =
    selectedId && tabEntries.some((t) => t.id === selectedId)
      ? selectedId
      : (tabEntries[0]?.id ?? "");

  return (
    <CommentableBlock
      blockType="Tabs"
      label={props.title ?? "Tabbed View"}
      excerpt={tabEntries.map((t) => t.label).join(" | ")}
      statementId={statementId}
    >
      <div className="overflow-hidden rounded-2xl border border-line bg-card">
        <div className="border-b border-line bg-panel px-4 pt-3 sm:px-6 sm:pt-4">
          {props.title && (
            <h3 className="font-heading mb-3 pr-10 text-[length:var(--reading-h4)] font-semibold leading-snug text-fg-strong">
              <InlineRichText text={props.title} />
            </h3>
          )}
          <div
            role="tablist"
            aria-label={props.title ?? "Tabs"}
            className="flex flex-wrap gap-1 overflow-x-auto"
          >
            {tabEntries.map((tab) => {
              const isActive = tab.id === activeId;
              const tabBtnId = `tab-${instanceId}-${tab.id}`;
              const panelId = `panel-${instanceId}-${tab.id}`;
              return (
                <button
                  key={tab.id}
                  id={tabBtnId}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  aria-controls={panelId}
                  onClick={() => setSelectedId(tab.id)}
                  className={`inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                    isActive
                      ? "border-fg-strong text-fg-strong"
                      : "border-transparent text-fg-muted hover:border-line-strong hover:text-fg-strong"
                  }`}
                >
                  <span>
                    <InlineRichText text={tab.label} />
                  </span>
                  {tab.badge && (
                    <span className="rounded-full border border-line bg-chip px-2 py-0.5 text-[11px] font-medium leading-none text-fg-muted">
                      <InlineRichText text={tab.badge} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-5 sm:p-6">
          {tabEntries.length === 0 ? (
            <div className="text-sm text-fg-muted">Loading tabs...</div>
          ) : (
            tabEntries.map((tab) => {
              const isActive = tab.id === activeId;
              const tabBtnId = `tab-${instanceId}-${tab.id}`;
              const panelId = `panel-${instanceId}-${tab.id}`;
              return (
                <div
                  key={tab.id}
                  id={panelId}
                  role="tabpanel"
                  aria-labelledby={tabBtnId}
                  hidden={!isActive}
                  data-tab-panel={tab.id}
                >
                  <RevealScope onReveal={() => setSelectedId(tab.id)}>
                    {renderNode(tab.node)}
                  </RevealScope>
                </div>
              );
            })
          )}
        </div>
      </div>
    </CommentableBlock>
  );
}

export function TabContentView({
  props,
  renderNode,
}: {
  props: TabProps;
  renderNode: RenderNodeFn;
}) {
  return (
    <div className="space-y-5">
      {(props.children ?? []).map((child, idx) => (
        <div key={idx}>{renderNode(child)}</div>
      ))}
    </div>
  );
}

export function AccordionView({
  props,
  renderNode,
  statementId,
}: {
  props: AccordionProps;
  renderNode: RenderNodeFn;
  statementId?: string;
}) {
  const items = props.items ?? [];
  return (
    <CommentableBlock
      blockType="Accordion"
      label={props.title ?? "Details"}
      excerpt={props.title ?? `${items.length} collapsible sections`}
      statementId={statementId}
    >
      <div className="space-y-3">
        {props.title && (
          <h3 className="font-heading pr-10 text-[length:var(--reading-h4)] font-semibold text-fg-strong">
            <InlineRichText text={props.title} />
          </h3>
        )}
        <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">
          {items.map((item, idx) => (
            <div key={idx}>{renderNode(item)}</div>
          ))}
        </div>
      </div>
    </CommentableBlock>
  );
}

export function AccordionItemView({
  props,
  renderNode,
}: {
  props: AccordionItemProps;
  renderNode: RenderNodeFn;
}) {
  const panelId = useId();
  const [open, setOpen] = useState(Boolean(props.defaultOpen));

  return (
    <div data-accordion-item={props.id}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-start justify-between gap-4 bg-card px-5 py-4 text-left transition-colors hover:bg-panel cursor-pointer"
      >
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-heading text-[0.95em] font-semibold leading-snug text-fg-strong">
              <InlineRichText text={props.title} />
            </span>
            {props.badge && (
              <span className="rounded-full border border-line bg-chip px-2 py-0.5 text-[11px] font-medium leading-none text-fg-muted">
                <InlineRichText text={props.badge} />
              </span>
            )}
          </div>
          {props.summary && (
            <p className="text-[0.86em] leading-relaxed text-fg-muted">
              <InlineRichText text={props.summary} />
            </p>
          )}
        </div>
        <ChevronDown
          className={`mt-1 h-4 w-4 shrink-0 text-fg-muted transition-transform duration-200 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      <div
        id={panelId}
        hidden={!open}
        data-accordion-panel={props.id}
        className="border-t border-line-soft bg-panel/40 px-5 py-5"
      >
        <RevealScope onReveal={() => setOpen(true)}>
          <div className="space-y-5">
            {(props.children ?? []).map((child, idx) => (
              <div key={idx}>{renderNode(child)}</div>
            ))}
          </div>
        </RevealScope>
      </div>
    </div>
  );
}

export function ColumnsView({
  props,
  renderNode,
}: {
  props: ColumnsProps;
  renderNode: RenderNodeFn;
}) {
  const colCount = props.columns === 3 ? 3 : 2;
  const gridClass =
    colCount === 3
      ? "grid grid-cols-1 gap-5 lg:grid-cols-3"
      : "grid grid-cols-1 gap-5 lg:grid-cols-2";

  return (
    <div data-columns={colCount} className={gridClass}>
      {(props.children ?? []).map((child, idx) => (
        <div key={idx} className="min-w-0">
          {renderNode(child)}
        </div>
      ))}
    </div>
  );
}

const StepContext = createContext<{ index: number; isLast: boolean }>({ index: 0, isLast: true });

export function StepsView({
  props,
  renderNode,
  statementId,
}: {
  props: StepsProps;
  renderNode: RenderNodeFn;
  statementId?: string;
}) {
  const items = props.items ?? [];
  return (
    <CommentableBlock
      blockType="Steps"
      label={props.title ?? "Walkthrough"}
      excerpt={props.title ?? `${items.length} steps`}
      statementId={statementId}
    >
      <div className="rounded-2xl border border-line bg-card p-5 sm:p-7">
        {props.title && (
          <h3 className="font-heading mb-5 pr-10 text-[length:var(--reading-h4)] font-semibold text-fg-strong">
            <InlineRichText text={props.title} />
          </h3>
        )}
        <ol className="space-y-0">
          {items.map((item, idx) => (
            <StepContext.Provider key={idx} value={{ index: idx, isLast: idx === items.length - 1 }}>
              {renderNode(item)}
            </StepContext.Provider>
          ))}
        </ol>
      </div>
    </CommentableBlock>
  );
}

const STEP_BADGE_STYLES: Record<
  NonNullable<StepProps["status"]>,
  { ring: string; icon?: React.ReactNode }
> = {
  neutral: { ring: "border-line-strong bg-panel text-fg-strong" },
  active: {
    ring: "border-fg-strong bg-fg-strong text-canvas",
    icon: <CircleDot className="h-3.5 w-3.5" />,
  },
  done: {
    ring: "border-ok/40 bg-ok-bg text-ok",
    icon: <Check className="h-3.5 w-3.5" />,
  },
  warning: {
    ring: "border-warn/40 bg-warn-bg text-warn",
    icon: <AlertTriangle className="h-3.5 w-3.5" />,
  },
  error: {
    ring: "border-bad/40 bg-bad-bg text-bad",
    icon: <AlertCircle className="h-3.5 w-3.5" />,
  },
};

export function StepItemView({
  props,
  renderNode,
}: {
  props: StepProps;
  renderNode: RenderNodeFn;
}) {
  const { index, isLast } = useContext(StepContext);
  const status = props.status ?? "neutral";
  const style = STEP_BADGE_STYLES[status] ?? STEP_BADGE_STYLES.neutral;

  return (
    <li className="relative flex gap-4 pb-6 last:pb-0">
      <div className="flex flex-col items-center">
        <span
          aria-label={`Step ${index + 1} (${status})`}
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold ${style.ring}`}
        >
          {style.icon ?? index + 1}
        </span>
        {!isLast && <span aria-hidden="true" className="mt-1.5 w-px flex-1 bg-line" />}
      </div>

      <div className="min-w-0 flex-1 space-y-2.5 pt-0.5">
        <div className="font-heading text-[0.96em] font-semibold leading-snug text-fg-strong">
          <InlineRichText text={props.title} />
        </div>
        {props.summary && (
          <p className="text-[0.9em] leading-[1.68] text-fg-muted">
            <InlineRichText text={props.summary} />
          </p>
        )}
        {props.children && props.children.length > 0 && (
          <div className="space-y-4 pt-1">
            {props.children.map((child, idx) => (
              <div key={idx}>{renderNode(child)}</div>
            ))}
          </div>
        )}
      </div>
    </li>
  );
}
