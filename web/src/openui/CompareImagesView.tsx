import React, { useEffect, useRef, useState } from "react";
import { Columns2, GripVertical, ImageOff } from "lucide-react";
import type { CompareImagesProps } from "@showme/shared";
import { useShowMeStore } from "../store/session-store";
import { CommentableBlock } from "./CommentableBlock";
import { InlineRichText } from "./InlineRichText";
import { resolveImageSrc } from "./imageSrc";

function clampPct(value: number): number {
  return Math.min(100, Math.max(0, Math.round(value * 10) / 10));
}

export function CompareImagesView({
  props,
  statementId,
}: {
  props: CompareImagesProps;
  statementId?: string;
}) {
  const sessionId = useShowMeStore((s) => s.session?.id ?? null);
  const before = resolveImageSrc(props.beforeSrc, sessionId);
  const after = resolveImageSrc(props.afterSrc, sessionId);
  const beforeLabel = props.beforeLabel?.trim() || "Before";
  const afterLabel = props.afterLabel?.trim() || "After";

  const [position, setPosition] = useState(50);
  const [dragging, setDragging] = useState(false);
  const [beforeErr, setBeforeErr] = useState(false);
  const [afterErr, setAfterErr] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setBeforeErr(false);
    setAfterErr(false);
  }, [props.beforeSrc, props.afterSrc, sessionId]);

  const updateFromClientX = (clientX: number) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setPosition(clampPct(pct));
  };

  const canCompare = before.ok && after.ok && !beforeErr && !afterErr;

  return (
    <CommentableBlock
      blockType="CompareImages"
      label={props.title}
      excerpt={`${beforeLabel} vs ${afterLabel}`}
      statementId={statementId}
    >
      <div className="overflow-hidden rounded-xl border border-line bg-card">
        <div className="flex items-center justify-between gap-2 border-b border-line-soft bg-panel px-5 py-3.5 pr-12">
          <div className="flex min-w-0 items-center gap-2.5">
            <Columns2 className="h-4 w-4 shrink-0 text-fg-muted" />
            <span className="font-heading min-w-0 truncate text-[15px] font-semibold text-fg-strong">
              <InlineRichText text={props.title} />
            </span>
          </div>
          <span className="font-mono text-xs text-fg-muted">{Math.round(position)}%</span>
        </div>

        <div className="space-y-3 p-5 sm:p-6">
          {canCompare ? (
            <>
              <div
                ref={stageRef}
                data-testid="compare-images-stage"
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  setDragging(true);
                  updateFromClientX(e.clientX);
                }}
                onPointerMove={(e) => {
                  if (!dragging) return;
                  updateFromClientX(e.clientX);
                }}
                onPointerUp={() => setDragging(false)}
                onPointerLeave={() => setDragging(false)}
                className="relative select-none overflow-hidden rounded-lg border border-line-soft bg-panel cursor-ew-resize"
              >
                {/* After (base) image */}
                <img
                  src={after.url}
                  alt={afterLabel}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  draggable={false}
                  onError={() => setAfterErr(true)}
                  className="block max-h-[32rem] w-full object-contain"
                />

                {/* Before (clipped overlay) image */}
                <div
                  data-testid="compare-before-layer"
                  style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
                  className="pointer-events-none absolute inset-0"
                >
                  <img
                    src={before.url}
                    alt={beforeLabel}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    draggable={false}
                    onError={() => setBeforeErr(true)}
                    className="block h-full w-full object-contain"
                  />
                </div>

                {/* Divider handle */}
                <div
                  aria-hidden="true"
                  style={{ left: `${position}%` }}
                  className="pointer-events-none absolute inset-y-0 -translate-x-1/2 flex items-center"
                >
                  <div className="h-full w-0.5 bg-fg-strong shadow" />
                  <div className="absolute left-1/2 top-1/2 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-line-strong bg-card text-fg-strong shadow-md">
                    <GripVertical className="h-4 w-4" />
                  </div>
                </div>

                {/* Corner labels */}
                <span className="pointer-events-none absolute left-3 top-3 rounded-md border border-line bg-card/90 px-2 py-0.5 text-xs font-semibold text-fg-strong backdrop-blur-xs">
                  {beforeLabel}
                </span>
                <span className="pointer-events-none absolute right-3 top-3 rounded-md border border-line bg-card/90 px-2 py-0.5 text-xs font-semibold text-fg-strong backdrop-blur-xs">
                  {afterLabel}
                </span>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-xs font-medium text-fg-muted">{beforeLabel}</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(position)}
                  aria-label={`${props.title} comparison slider`}
                  onChange={(e) => setPosition(clampPct(Number(e.target.value)))}
                  className="h-1.5 flex-1 cursor-pointer accent-fg-strong"
                />
                <span className="text-xs font-medium text-fg-muted">{afterLabel}</span>
              </div>
            </>
          ) : (
            <div
              data-testid="compare-images-fallback"
              className="flex items-center gap-2 rounded-lg border border-line-soft bg-panel p-4 text-sm text-fg-muted"
            >
              <ImageOff className="h-4 w-4 shrink-0 text-fg-faint" />
              <span>
                {!before.ok
                  ? `Before image blocked: ${before.reason}`
                  : !after.ok
                    ? `After image blocked: ${after.reason}`
                    : "Unable to load one or both comparison images."}
              </span>
            </div>
          )}

          {props.caption && (
            <p className="text-[0.86em] leading-[1.65] text-fg-muted">
              <InlineRichText text={props.caption} />
            </p>
          )}
        </div>
      </div>
    </CommentableBlock>
  );
}
