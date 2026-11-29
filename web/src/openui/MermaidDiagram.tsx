import { useEffect, useId, useState } from "react";
import { useIsStreaming } from "@openuidev/react-lang";
import { GitBranch } from "lucide-react";
import { useThemeMode, type ThemeMode } from "../theme";
import { InlineRichText } from "./InlineRichText";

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
      fontFamily: '"Noto Sans Variable", "Noto Sans", system-ui, sans-serif',
      fontSize: "14px",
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

export function MermaidDiagramView({
  title,
  mermaidSource,
  caption,
}: {
  title: string;
  mermaidSource: string;
  caption?: string;
}) {
  const reactId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const isStreaming = useIsStreaming();
  const mode = useThemeMode();
  const [svg, setSvg] = useState<string | null>(null);
  const [renderFailed, setRenderFailed] = useState(false);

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
      <div className="flex items-center gap-2 border-b border-line-soft px-4 py-3 pr-12">
        <GitBranch className="h-4 w-4 shrink-0 text-fg-muted" />
        <span className="text-[15px] font-semibold text-fg-strong">{title}</span>
      </div>
      <div className="p-5">
        {svg ? (
          <div
            data-testid="mermaid-svg"
            className="flex justify-center overflow-x-auto [&_svg]:max-w-full"
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        ) : (
          <div data-testid="mermaid-fallback" className="space-y-2">
            <div className="text-[13px] text-fg-muted">
              {isStreaming
                ? "Streaming diagram..."
                : renderFailed
                  ? "Showing Mermaid source (diagram syntax could not be rendered):"
                  : "Rendering diagram..."}
            </div>
            <pre className="overflow-x-auto rounded-lg bg-code p-3 font-mono text-[13px] leading-6 text-[color:var(--code-plain)]">
              <code>{mermaidSource}</code>
            </pre>
          </div>
        )}
        {caption && (
          <p className="mt-3 text-[13px] text-fg-muted">
            <InlineRichText text={caption} />
          </p>
        )}
      </div>
    </div>
  );
}
