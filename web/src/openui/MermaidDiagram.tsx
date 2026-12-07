import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useIsStreaming } from "@openuidev/react-lang";
import { GitBranch, Maximize2, RotateCcw, X, ZoomIn, ZoomOut } from "lucide-react";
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

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.25;

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(value * 100) / 100));
}

function parseSvgIntrinsicWidth(svgMarkup: string): number | null {
  const viewBoxMatch = svgMarkup.match(/viewBox=["']\s*[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+([\d.]+)\s*["']/i);
  if (viewBoxMatch) {
    const w = Number(viewBoxMatch[1]);
    if (Number.isFinite(w) && w > 0) return w;
  }
  const widthMatch = svgMarkup.match(/<svg[^>]*\bwidth=["']([\d.]+)(?:px)?["']/i);
  if (widthMatch) {
    const w = Number(widthMatch[1]);
    if (Number.isFinite(w) && w > 0) return w;
  }
  return null;
}

function DiagramLightbox({
  title,
  svg,
  caption,
  onClose,
}: {
  title: string;
  svg: string;
  caption?: string;
  onClose: () => void;
}) {
  const [zoom, setZoom] = useState(1.25);
  const [dragging, setDragging] = useState(false);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const dragOrigin = useRef<{ x: number; y: number; scrollLeft: number; scrollTop: number } | null>(
    null,
  );

  const intrinsicWidth = useMemo(() => parseSvgIntrinsicWidth(svg), [svg]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        setZoom((z) => clampZoom(z + ZOOM_STEP));
      } else if (e.key === "-" || e.key === "_") {
        e.preventDefault();
        setZoom((z) => clampZoom(z - ZOOM_STEP));
      } else if (e.key === "0") {
        e.preventDefault();
        setZoom(1);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP;
    setZoom((z) => clampZoom(z + delta));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !viewportRef.current) return;
    dragOrigin.current = {
      x: e.clientX,
      y: e.clientY,
      scrollLeft: viewportRef.current.scrollLeft,
      scrollTop: viewportRef.current.scrollTop,
    };
    setDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragOrigin.current || !viewportRef.current) return;
    const dx = e.clientX - dragOrigin.current.x;
    const dy = e.clientY - dragOrigin.current.y;
    viewportRef.current.scrollLeft = dragOrigin.current.scrollLeft - dx;
    viewportRef.current.scrollTop = dragOrigin.current.scrollTop - dy;
  };

  const stopDragging = () => {
    dragOrigin.current = null;
    setDragging(false);
  };

  const zoomedWidthPx = intrinsicWidth ? Math.round(intrinsicWidth * zoom) : null;

  const modal = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Enlarged diagram: ${title}`}
      data-testid="diagram-lightbox"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex flex-col bg-canvas/95 p-3 backdrop-blur-sm sm:p-6"
    >
      <div className="mx-auto flex h-full w-full max-w-[96rem] flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-soft bg-panel px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <GitBranch className="h-4 w-4 shrink-0 text-fg-muted" />
            <span className="font-heading truncate text-sm font-semibold text-fg-strong sm:text-base">
              <InlineRichText text={title} />
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Zoom out"
              disabled={zoom <= MIN_ZOOM}
              onClick={() => setZoom((z) => clampZoom(z - ZOOM_STEP))}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-card text-fg-strong transition-colors hover:bg-chip disabled:opacity-35 cursor-pointer"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Reset zoom"
              onClick={() => setZoom(1)}
              className="inline-flex h-8 min-w-[3.75rem] items-center justify-center rounded-lg border border-line bg-card px-2 font-mono text-xs font-medium text-fg-strong transition-colors hover:bg-chip cursor-pointer"
              title="Reset zoom (0)"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              aria-label="Zoom in"
              disabled={zoom >= MAX_ZOOM}
              onClick={() => setZoom((z) => clampZoom(z + ZOOM_STEP))}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-card text-fg-strong transition-colors hover:bg-chip disabled:opacity-35 cursor-pointer"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Reset zoom to fit"
              onClick={() => setZoom(1)}
              className="hidden h-8 items-center gap-1 rounded-lg border border-line bg-card px-2.5 text-xs font-medium text-fg-muted transition-colors hover:bg-chip hover:text-fg-strong sm:inline-flex cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Fit</span>
            </button>
            <button
              type="button"
              aria-label="Close diagram preview"
              onClick={onClose}
              className="ml-1 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-card text-fg-muted transition-colors hover:bg-chip hover:text-fg-strong cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div
          ref={viewportRef}
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={stopDragging}
          onPointerLeave={stopDragging}
          className={`flex-1 overflow-auto bg-card p-6 sm:p-10 ${
            dragging ? "cursor-grabbing select-none" : "cursor-grab"
          }`}
        >
          <div className="flex min-h-full min-w-full items-center justify-center">
            <div
              data-testid="diagram-lightbox-svg"
              style={
                zoomedWidthPx
                  ? { width: `${zoomedWidthPx}px` }
                  : { transform: `scale(${zoom})`, transformOrigin: "top center" }
              }
              className={
                zoomedWidthPx
                  ? "shrink-0 [&_svg]:h-auto [&_svg]:w-full [&_svg]:max-w-none"
                  : "shrink-0 [&_svg]:max-w-none"
              }
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          </div>
        </div>

        {caption && (
          <div className="border-t border-line-soft bg-panel px-5 py-3 text-sm leading-relaxed text-fg-muted">
            <InlineRichText text={caption} />
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modal, document.body) : modal;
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
            className="flex cursor-zoom-in justify-center overflow-x-auto rounded-lg transition-opacity hover:opacity-95 [&_svg]:max-w-full"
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
        <DiagramLightbox
          title={title}
          svg={svg}
          caption={caption}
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
