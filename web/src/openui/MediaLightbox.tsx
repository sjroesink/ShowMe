import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Maximize2, RotateCcw, X, ZoomIn, ZoomOut } from "lucide-react";
import { InlineRichText } from "./InlineRichText";

export type MediaSurfaceBackground = "auto" | "light" | "dark" | "checker";

export const MEDIA_SURFACE_CLASS: Record<MediaSurfaceBackground, string> = {
  auto: "bg-card",
  light: "bg-[#ffffff] text-[#111111]",
  dark: "bg-[#161616] text-[#f5f5f5]",
  checker:
    "bg-[length:16px_16px] bg-[image:linear-gradient(45deg,var(--sm-chip)_25%,transparent_25%),linear-gradient(-45deg,var(--sm-chip)_25%,transparent_25%),linear-gradient(45deg,transparent_75%,var(--sm-chip)_75%),linear-gradient(-45deg,transparent_75%,var(--sm-chip)_75%)] bg-[position:0_0,0_8px,8px_-8px,-8px_0] bg-card",
};

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.25;

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(value * 100) / 100));
}

export function parseSvgIntrinsicSize(svgMarkup: string): { width: number; height: number } | null {
  const viewBoxMatch = svgMarkup.match(
    /viewBox=["']\s*[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+([\d.]+)\s*["']/i,
  );
  if (viewBoxMatch) {
    const width = Number(viewBoxMatch[1]);
    const height = Number(viewBoxMatch[2]);
    if (Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0) {
      return { width, height };
    }
  }
  const widthMatch = svgMarkup.match(/<svg[^>]*\bwidth=["']([\d.]+)(?:px)?["']/i);
  const heightMatch = svgMarkup.match(/<svg[^>]*\bheight=["']([\d.]+)(?:px)?["']/i);
  if (widthMatch) {
    const width = Number(widthMatch[1]);
    const height = heightMatch ? Number(heightMatch[1]) : width * 0.6;
    if (Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0) {
      return { width, height };
    }
  }
  return null;
}

export type MediaLightboxContent =
  | { kind: "svg"; svg: string }
  | { kind: "image"; src: string; alt: string };

export interface MediaLightboxProps {
  title: string;
  content: MediaLightboxContent;
  caption?: string;
  background?: MediaSurfaceBackground;
  icon?: React.ReactNode;
  ariaLabel?: string;
  closeLabel?: string;
  testId?: string;
  contentTestId?: string;
  onClose: () => void;
}

export function MediaLightbox({
  title,
  content,
  caption,
  background = "auto",
  icon,
  ariaLabel,
  closeLabel = "Close media preview",
  testId = "media-lightbox",
  contentTestId = "media-lightbox-content",
  onClose,
}: MediaLightboxProps) {
  const [zoom, setZoom] = useState(1);
  const [dragging, setDragging] = useState(false);
  const [imageSize, setImageSize] = useState<{ width: number; height: number } | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const dragOrigin = useRef<{ x: number; y: number; scrollLeft: number; scrollTop: number } | null>(
    null,
  );

  const svgIntrinsic = useMemo(
    () => (content.kind === "svg" ? parseSvgIntrinsicSize(content.svg) : null),
    [content],
  );
  const intrinsic = content.kind === "svg" ? svgIntrinsic : imageSize;

  const computeFitZoom = (): number => {
    const vp = viewportRef.current;
    if (!vp || !intrinsic) return 1;
    const availW = vp.clientWidth - 64;
    const availH = vp.clientHeight - 64;
    if (availW <= 0 || availH <= 0) return 1;
    const ratio = Math.min(availW / intrinsic.width, availH / intrinsic.height, 2);
    return clampZoom(ratio);
  };

  useEffect(() => {
    setZoom(computeFitZoom());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content, imageSize]);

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
        setZoom(computeFitZoom());
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose, intrinsic]);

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

  const zoomedWidthPx = intrinsic ? Math.round(intrinsic.width * zoom) : null;
  const surfaceClass = MEDIA_SURFACE_CLASS[background] ?? MEDIA_SURFACE_CLASS.auto;

  const modal = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel ?? `Enlarged media: ${title}`}
      data-testid={testId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex flex-col bg-canvas/95 p-3 backdrop-blur-sm sm:p-6"
    >
      <div className="mx-auto flex h-full w-full max-w-[96rem] flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-soft bg-panel px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            {icon ?? <Maximize2 className="h-4 w-4 shrink-0 text-fg-muted" />}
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
              title="Set zoom to 100%"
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
              onClick={() => setZoom(computeFitZoom())}
              className="hidden h-8 items-center gap-1 rounded-lg border border-line bg-card px-2.5 text-xs font-medium text-fg-muted transition-colors hover:bg-chip hover:text-fg-strong sm:inline-flex cursor-pointer"
              title="Fit to window (0)"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Fit</span>
            </button>
            <button
              type="button"
              aria-label={closeLabel}
              onClick={onClose}
              className="ml-1 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-card text-fg-muted transition-colors hover:bg-chip hover:text-fg-strong cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div
          ref={viewportRef}
          data-surface={background}
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={stopDragging}
          onPointerLeave={stopDragging}
          className={`flex-1 overflow-auto p-6 sm:p-10 ${surfaceClass} ${
            dragging ? "cursor-grabbing select-none" : "cursor-grab"
          }`}
        >
          <div className="flex min-h-full w-max min-w-full">
            {content.kind === "svg" ? (
              <div
                data-testid={contentTestId}
                style={
                  zoomedWidthPx
                    ? { width: `${zoomedWidthPx}px` }
                    : { transform: `scale(${zoom})`, transformOrigin: "top left" }
                }
                className={
                  zoomedWidthPx
                    ? "m-auto shrink-0 [&_svg]:!h-auto [&_svg]:!w-full [&_svg]:!max-w-none"
                    : "m-auto shrink-0 [&_svg]:!max-w-none"
                }
                dangerouslySetInnerHTML={{ __html: content.svg }}
              />
            ) : (
              <div
                data-testid={contentTestId}
                style={
                  zoomedWidthPx
                    ? { width: `${zoomedWidthPx}px` }
                    : { transform: `scale(${zoom})`, transformOrigin: "top left" }
                }
                className="m-auto shrink-0"
              >
                <img
                  src={content.src}
                  alt={content.alt}
                  referrerPolicy="no-referrer"
                  draggable={false}
                  onLoad={(e) => {
                    const img = e.currentTarget;
                    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                      setImageSize({ width: img.naturalWidth, height: img.naturalHeight });
                    }
                  }}
                  className={
                    zoomedWidthPx
                      ? "block h-auto w-full max-w-none rounded-md"
                      : "block max-w-none rounded-md"
                  }
                />
              </div>
            )}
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
