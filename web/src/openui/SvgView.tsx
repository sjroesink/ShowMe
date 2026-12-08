import React, { useMemo, useState } from "react";
import { useIsStreaming } from "@openuidev/react-lang";
import DOMPurify from "dompurify";
import { Maximize2, Shapes } from "lucide-react";
import type { SvgProps } from "@showme/shared";
import { CommentableBlock } from "./CommentableBlock";
import { InlineRichText } from "./InlineRichText";
import {
  MEDIA_SURFACE_CLASS,
  MediaLightbox,
  type MediaSurfaceBackground,
} from "./MediaLightbox";

const FORBIDDEN_SVG_TAGS = [
  "script",
  "foreignObject",
  "foreignobject",
  "iframe",
  "object",
  "embed",
  "audio",
  "video",
  "animate",
  "animateMotion",
  "animateTransform",
  "set",
  "meta",
  "link",
];

export function sanitizeSvgMarkup(rawSvg: string): string | null {
  const trimmed = (rawSvg ?? "").trim();
  if (!trimmed || !/<svg[\s>]/i.test(trimmed)) return null;

  const purified = DOMPurify.sanitize(trimmed, {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: FORBIDDEN_SVG_TAGS,
    FORBID_ATTR: ["xlink:href"],
  });

  if (!purified || !/<svg[\s>]/i.test(purified)) return null;

  // Defense-in-depth pass: strip any event handlers, non-fragment hrefs, or external style urls.
  if (typeof document !== "undefined") {
    const template = document.createElement("template");
    template.innerHTML = purified;
    const svgEl = template.content.querySelector("svg");
    if (!svgEl) return null;

    const allNodes = [svgEl, ...Array.from(svgEl.querySelectorAll("*"))];
    for (const el of allNodes) {
      const tag = el.tagName.toLowerCase();
      if (FORBIDDEN_SVG_TAGS.includes(tag)) {
        el.remove();
        continue;
      }
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        const val = attr.value.trim();
        if (name.startsWith("on")) {
          el.removeAttribute(attr.name);
        } else if (name === "href" || name === "xlink:href" || name.endsWith(":href")) {
          if (!val.startsWith("#")) {
            el.removeAttribute(attr.name);
          }
        } else if (name === "style" && /url\s*\(\s*['"]?(?!#)/i.test(val)) {
          el.removeAttribute(attr.name);
        }
      }
    }
    return svgEl.outerHTML;
  }

  return purified;
}

export function SvgView({
  props,
  statementId,
}: {
  props: SvgProps;
  statementId?: string;
}) {
  const isStreaming = useIsStreaming();
  const [expanded, setExpanded] = useState(false);

  const sanitizedSvg = useMemo(() => sanitizeSvgMarkup(props.svg ?? ""), [props.svg]);
  const background: MediaSurfaceBackground = props.background ?? "auto";
  const surfaceClass = MEDIA_SURFACE_CLASS[background] ?? MEDIA_SURFACE_CLASS.auto;

  return (
    <CommentableBlock
      blockType="Svg"
      label={props.title}
      excerpt={props.caption ?? props.title}
      statementId={statementId}
    >
      <div className="overflow-hidden rounded-xl border border-line bg-card">
        <div className="flex items-center justify-between gap-2 border-b border-line-soft bg-panel px-5 py-3.5 pr-12">
          <div className="flex min-w-0 items-center gap-2.5">
            <Shapes className="h-4 w-4 shrink-0 text-fg-muted" />
            <span className="font-heading min-w-0 truncate text-[15px] font-semibold text-fg-strong">
              <InlineRichText text={props.title} />
            </span>
          </div>

          {sanitizedSvg && (
            <button
              type="button"
              aria-label="Enlarge SVG"
              title="Enlarge SVG"
              onClick={() => setExpanded(true)}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-line bg-card px-2 py-1 text-xs font-medium text-fg-muted transition-colors hover:border-line-strong hover:bg-chip hover:text-fg-strong cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Enlarge</span>
            </button>
          )}
        </div>

        <div className="p-5 sm:p-6">
          {sanitizedSvg ? (
            <div
              data-testid="svg-rendered"
              data-surface={background}
              role="button"
              tabIndex={0}
              aria-label={`Open enlarged SVG: ${props.title}`}
              title="Click to enlarge SVG"
              onClick={() => setExpanded(true)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setExpanded(true);
                }
              }}
              className={`flex cursor-zoom-in overflow-x-auto rounded-lg border border-line-soft p-4 transition-opacity hover:opacity-95 [&>svg]:mx-auto [&>svg]:max-w-full [&>svg]:h-auto ${surfaceClass}`}
              dangerouslySetInnerHTML={{ __html: sanitizedSvg }}
            />
          ) : (
            <div data-testid="svg-fallback" className="space-y-2 rounded-lg border border-line-soft bg-panel p-4">
              <div className="text-sm text-fg-muted">
                {isStreaming
                  ? "Streaming SVG graphic..."
                  : "Unable to render SVG graphic (missing or invalid <svg> markup)."}
              </div>
              {props.svg && (
                <pre className="max-h-48 overflow-auto rounded-md bg-code p-3 font-mono text-xs text-[color:var(--code-plain)]">
                  <code>{props.svg}</code>
                </pre>
              )}
            </div>
          )}

          {props.caption && (
            <p className="mt-4 text-[0.86em] leading-[1.65] text-fg-muted">
              <InlineRichText text={props.caption} />
            </p>
          )}
        </div>

        {expanded && sanitizedSvg && (
          <MediaLightbox
            title={props.title}
            content={{ kind: "svg", svg: sanitizedSvg }}
            caption={props.caption}
            background={background}
            icon={<Shapes className="h-4 w-4 shrink-0 text-fg-muted" />}
            ariaLabel={`Enlarged SVG: ${props.title}`}
            closeLabel="Close SVG preview"
            testId="svg-lightbox"
            contentTestId="svg-lightbox-svg"
            onClose={() => setExpanded(false)}
          />
        )}
      </div>
    </CommentableBlock>
  );
}
