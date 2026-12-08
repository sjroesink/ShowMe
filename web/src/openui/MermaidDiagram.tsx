import React, { useEffect, useId, useState } from "react";
import { useIsStreaming } from "@openuidev/react-lang";
import { GitBranch, Maximize2 } from "lucide-react";
import { useThemeMode, type ThemeMode } from "../theme";
import { InlineRichText } from "./InlineRichText";
import { MediaLightbox } from "./MediaLightbox";

// Mermaid derives shades from real colours and cannot read CSS variables, so the
// greys from index.css are repeated here per mode.
const MERMAID_PALETTE: Record<ThemeMode, Record<string, string>> = {
  light: {
    background: "#ffffff",
    surface: "#ffffff",
    surfaceAlt: "#efefef",
    panel: "#fafafa",
    line: "#cfcfcf",
    edge: "#6b6b6b",
    text: "#111111",
    muted: "#525252",
  },
  dark: {
    background: "#1c1c1c",
    surface: "#262626",
    surfaceAlt: "#2a2a2a",
    panel: "#161616",
    line: "#3d3d3d",
    edge: "#8c8c8c",
    text: "#f5f5f5",
    muted: "#a6a6a6",
  },
};

function mermaidConfig(mode: ThemeMode) {
  const p = MERMAID_PALETTE[mode];
  return {
    startOnLoad: false,
    theme: "base" as const,
    securityLevel: "strict" as const,
    themeVariables: {
      darkMode: mode === "dark",
      fontFamily: '"Karla Variable", "Karla", -apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif',
      fontSize: "15px",
      background: p.background,
      primaryColor: p.surface,
      primaryTextColor: p.text,
      primaryBorderColor: p.line,
      secondaryColor: p.surfaceAlt,
      secondaryTextColor: p.text,
      secondaryBorderColor: p.line,
      tertiaryColor: p.panel,
      tertiaryTextColor: p.text,
      tertiaryBorderColor: p.line,
      lineColor: p.edge,
      textColor: p.text,
      mainBkg: p.surface,
      nodeBorder: p.line,
      clusterBkg: p.panel,
      clusterBorder: p.line,
      edgeLabelBackground: p.background,
      titleColor: p.text,
      noteBkgColor: p.surfaceAlt,
      noteTextColor: p.text,
      noteBorderColor: p.line,
      actorBkg: p.surface,
      actorBorder: p.line,
      actorTextColor: p.text,
      signalColor: p.edge,
      signalTextColor: p.text,
      labelBoxBkgColor: p.surfaceAlt,
      labelTextColor: p.text,
      loopTextColor: p.muted,
    },
  };
}

export function MermaidDiagramCanvas({
  title,
  mermaidSource,
  caption,
  isStreaming = false,
  compact = false,
}: {
  title: string;
  mermaidSource: string;
  caption?: string;
  isStreaming?: boolean;
  compact?: boolean;
}) {
  const reactId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const mode = useThemeMode();
  const [svg, setSvg] = useState<string | null>(null);
  const [renderFailed, setRenderFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const src = (mermaidSource ?? "").trim();
    if (!src) return;

    const timer = setTimeout(
      () => {
        void (async () => {
          try {
            const mermaid = (await import("mermaid")).default;
            // Re-initialise on every render so a theme switch redraws in the new greys.
            mermaid.initialize(mermaidConfig(mode));
            const result = await mermaid.render(`showme_mmd_${reactId}_${Date.now()}`, src);
            if (!cancelled) {
              setSvg(result.svg);
              setRenderFailed(false);
            }
          } catch {
            if (!cancelled) {
              setSvg(null);
              setRenderFailed(true);
            }
          }
        })();
      },
      isStreaming ? 300 : 20,
    );

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [mermaidSource, isStreaming, reactId, mode]);

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-card">
      <div
        className={`flex items-center justify-between gap-2 border-b border-line-soft ${
          compact ? "px-3.5 py-2" : "px-5 py-3.5 pr-12"
        }`}
      >
        <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
          <GitBranch className={`${compact ? "h-3.5 w-3.5" : "h-4 w-4"} shrink-0 text-fg-muted`} />
          <span
            className={`font-heading min-w-0 font-semibold text-fg-strong ${
              compact ? "text-xs" : "text-[15px]"
            }`}
          >
            <InlineRichText text={title} />
          </span>
        </div>

        {svg && (
          <button
            type="button"
            aria-label="Enlarge diagram"
            title="Enlarge diagram"
            onClick={() => setExpanded(true)}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-line bg-panel px-2 py-1 text-xs font-medium text-fg-muted transition-colors hover:border-line-strong hover:bg-chip hover:text-fg-strong cursor-pointer"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            {!compact && <span className="hidden sm:inline">Enlarge</span>}
          </button>
        )}
      </div>

      <div className={compact ? "p-3.5" : "p-6 sm:p-7"}>
        {svg ? (
          <div
            data-testid="mermaid-svg"
            role="button"
            tabIndex={0}
            aria-label={`Open enlarged diagram: ${title}`}
            title="Click to enlarge diagram"
            onClick={() => setExpanded(true)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setExpanded(true);
              }
            }}
            className="flex cursor-zoom-in overflow-x-auto rounded-lg transition-opacity hover:opacity-95 [&>svg]:mx-auto [&>svg]:max-w-full"
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        ) : (
          <div data-testid="mermaid-fallback" className="space-y-2.5">
            <div className={`${compact ? "text-xs" : "text-sm"} text-fg-muted`}>
              {isStreaming
                ? "Streaming diagram..."
                : renderFailed
                  ? "Showing Mermaid source (diagram syntax could not be rendered):"
                  : "Rendering diagram..."}
            </div>
            <pre
              className={`overflow-x-auto rounded-lg bg-code font-mono text-[color:var(--code-plain)] ${
                compact ? "p-3 text-xs leading-5" : "p-4 text-[14px] leading-7"
              }`}
            >
              <code>{mermaidSource}</code>
            </pre>
          </div>
        )}
        {caption && (
          <p
            className={`${compact ? "mt-2.5 text-xs" : "mt-4 text-[0.86em]"} leading-[1.65] text-fg-muted`}
          >
            <InlineRichText text={caption} />
          </p>
        )}
      </div>

      {expanded && svg && (
        <MediaLightbox
          title={title}
          content={{ kind: "svg", svg }}
          caption={caption}
          icon={<GitBranch className="h-4 w-4 shrink-0 text-fg-muted" />}
          ariaLabel={`Enlarged diagram: ${title}`}
          closeLabel="Close diagram preview"
          testId="diagram-lightbox"
          contentTestId="diagram-lightbox-svg"
          onClose={() => setExpanded(false)}
        />
      )}
    </div>
  );
}

export function MermaidDiagramView({
  title,
  mermaidSource,
  caption,
}: {
  title: string;
  mermaidSource: string;
  caption?: string;
}) {
  const isStreaming = useIsStreaming();
  return (
    <MermaidDiagramCanvas
      title={title}
      mermaidSource={mermaidSource}
      caption={caption}
      isStreaming={isStreaming}
    />
  );
}
