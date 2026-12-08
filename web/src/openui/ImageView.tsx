import React, { useEffect, useState } from "react";
import { ExternalLink, Image as ImageIcon, ImageOff, Maximize2 } from "lucide-react";
import type { ImageProps } from "@showme/shared";
import { useShowMeStore } from "../store/session-store";
import { CommentableBlock } from "./CommentableBlock";
import { InlineRichText } from "./InlineRichText";
import { MediaLightbox } from "./MediaLightbox";
import { resolveImageSrc } from "./imageSrc";

const ASPECT_CLASS: Record<NonNullable<ImageProps["aspect"]>, string> = {
  auto: "",
  "16:9": "aspect-video",
  "4:3": "aspect-[4/3]",
  "1:1": "aspect-square",
};

export function ImageView({
  props,
  statementId,
}: {
  props: ImageProps;
  statementId?: string;
}) {
  const sessionId = useShowMeStore((s) => s.session?.id ?? null);
  const resolved = resolveImageSrc(props.src, sessionId);
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [props.src, sessionId]);

  const aspectCls = props.aspect ? (ASPECT_CLASS[props.aspect] ?? "") : "";
  const canRenderImg = resolved.ok && !failed;

  return (
    <CommentableBlock
      blockType="Image"
      label={props.title}
      excerpt={props.alt || props.caption || props.title}
      statementId={statementId}
    >
      <figure className="overflow-hidden rounded-xl border border-line bg-card">
        <div className="flex items-center justify-between gap-2 border-b border-line-soft bg-panel px-5 py-3.5 pr-12">
          <div className="flex min-w-0 items-center gap-2.5">
            <ImageIcon className="h-4 w-4 shrink-0 text-fg-muted" />
            <span className="font-heading min-w-0 truncate text-[15px] font-semibold text-fg-strong">
              <InlineRichText text={props.title} />
            </span>
          </div>

          {canRenderImg && (
            <button
              type="button"
              aria-label="Enlarge image"
              title="Enlarge image"
              onClick={() => setExpanded(true)}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-line bg-card px-2 py-1 text-xs font-medium text-fg-muted transition-colors hover:border-line-strong hover:bg-chip hover:text-fg-strong cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Enlarge</span>
            </button>
          )}
        </div>

        <div className="p-5 sm:p-6">
          {canRenderImg ? (
            <div
              role="button"
              tabIndex={0}
              aria-label={`Open enlarged image: ${props.title}`}
              title="Click to enlarge image"
              onClick={() => setExpanded(true)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setExpanded(true);
                }
              }}
              className={`flex cursor-zoom-in items-center justify-center overflow-hidden rounded-lg border border-line-soft bg-panel/60 ${aspectCls}`}
            >
              <img
                src={resolved.url}
                alt={props.alt}
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={() => setFailed(true)}
                className={
                  aspectCls
                    ? "h-full w-full object-contain"
                    : "max-h-[34rem] w-auto max-w-full object-contain"
                }
              />
            </div>
          ) : (
            <div
              data-testid="image-fallback"
              className="flex flex-col items-start gap-2 rounded-lg border border-line-soft bg-panel p-4 text-sm text-fg-muted"
            >
              <div className="flex items-center gap-2 font-medium text-fg-strong">
                <ImageOff className="h-4 w-4 text-fg-faint" />
                <span>{resolved.ok ? "Image could not be loaded" : resolved.reason}</span>
              </div>
              {props.alt && <p className="text-xs leading-relaxed text-fg-muted">{props.alt}</p>}
              {resolved.ok && resolved.isExternal && (
                <a
                  href={resolved.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-fg-strong underline underline-offset-2 hover:opacity-80"
                >
                  <span>Open image in new tab</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          )}

          {props.caption && (
            <figcaption className="mt-4 text-[0.86em] leading-[1.65] text-fg-muted">
              <InlineRichText text={props.caption} />
            </figcaption>
          )}
        </div>

        {expanded && canRenderImg && (
          <MediaLightbox
            title={props.title}
            content={{ kind: "image", src: resolved.url, alt: props.alt }}
            caption={props.caption}
            icon={<ImageIcon className="h-4 w-4 shrink-0 text-fg-muted" />}
            ariaLabel={`Enlarged image: ${props.title}`}
            closeLabel="Close image preview"
            testId="image-lightbox"
            contentTestId="image-lightbox-img"
            onClose={() => setExpanded(false)}
          />
        )}
      </figure>
    </CommentableBlock>
  );
}
