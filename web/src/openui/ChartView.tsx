import React, { useMemo, useState } from "react";
import { BarChart3 } from "lucide-react";
import type { ChartProps, ChartSeries } from "@showme/shared";
import { CommentableBlock } from "./CommentableBlock";
import { InlineRichText } from "./InlineRichText";

const DEFAULT_SERIES_COLORS = [
  "var(--code-function)",
  "var(--code-string)",
  "var(--code-keyword)",
  "var(--code-number)",
  "var(--code-type)",
  "var(--sm-fg-faint)",
];

const TONE_COLOR: Record<NonNullable<ChartSeries["tone"]>, string> = {
  accent: "var(--sm-fg-strong)",
  positive: "var(--sm-ok)",
  warning: "var(--sm-warn)",
  danger: "var(--sm-bad)",
  muted: "var(--sm-fg-faint)",
};

function seriesColor(series: ChartSeries, index: number): string {
  if (series.tone && TONE_COLOR[series.tone]) {
    return TONE_COLOR[series.tone];
  }
  return DEFAULT_SERIES_COLORS[index % DEFAULT_SERIES_COLORS.length]!;
}

function formatNumber(value: number, unit?: string): string {
  const formatted = Number.isInteger(value)
    ? value.toLocaleString("en-US")
    : value.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (!unit) return formatted;
  return unit === "%" ? `${formatted}%` : `${formatted} ${unit}`;
}

interface TooltipDatum {
  label: string;
  seriesName: string;
  value: number;
  pct?: number;
  color: string;
}

function computeNiceMax(maxVal: number): number {
  if (!Number.isFinite(maxVal) || maxVal <= 0) return 10;
  const exp = Math.floor(Math.log10(maxVal));
  const mag = 10 ** exp;
  const norm = maxVal / mag;
  let step = 1;
  if (norm <= 1.2) step = 1.2;
  else if (norm <= 2) step = 2;
  else if (norm <= 5) step = 5;
  else step = 10;
  return step * mag;
}

function truncateLabel(text: string, maxLen = 14): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1)}...`;
}

export function ChartView({
  props,
  statementId,
}: {
  props: ChartProps;
  statementId?: string;
}) {
  const labels = props.labels ?? [];
  const seriesList = props.series ?? [];
  const [hovered, setHovered] = useState<TooltipDatum | null>(null);

  const hasData = labels.length > 0 && seriesList.length > 0;

  const { maxVal, minVal } = useMemo(() => {
    if (!hasData) return { maxVal: 10, minVal: 0 };
    if (props.stacked && (props.type === "bar" || props.type === "horizontal-bar" || props.type === "area")) {
      let maxSum = 0;
      for (let i = 0; i < labels.length; i++) {
        let sum = 0;
        for (const s of seriesList) {
          sum += Math.max(0, Number(s.values?.[i] ?? 0));
        }
        if (sum > maxSum) maxSum = sum;
      }
      return { maxVal: computeNiceMax(maxSum), minVal: 0 };
    }
    let max = 0;
    let min = 0;
    for (const s of seriesList) {
      for (let i = 0; i < labels.length; i++) {
        const v = Number(s.values?.[i] ?? 0);
        if (Number.isFinite(v)) {
          if (v > max) max = v;
          if (v < min) min = v;
        }
      }
    }
    return { maxVal: computeNiceMax(max), minVal: min < 0 ? min : 0 };
  }, [hasData, labels, seriesList, props.stacked, props.type]);

  const donutSlices = useMemo(() => {
    if (props.type !== "donut" || !hasData) return [];
    const primary = seriesList[0]!;
    const values = labels.map((_, idx) => Math.max(0, Number(primary.values?.[idx] ?? 0)));
    const total = values.reduce((acc, v) => acc + v, 0);
    if (total <= 0) return [];
    const radius = 66;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;
    return labels.map((label, idx) => {
      const value = values[idx]!;
      const ratio = value / total;
      const length = ratio * circumference;
      const slice = {
        label,
        value,
        pct: Math.round(ratio * 1000) / 10,
        color: DEFAULT_SERIES_COLORS[idx % DEFAULT_SERIES_COLORS.length]!,
        dashArray: `${length} ${Math.max(0, circumference - length)}`,
        dashOffset: -offset,
      };
      offset += length;
      return slice;
    });
  }, [props.type, hasData, labels, seriesList]);

  const renderCartesian = () => {
    const isHorizontal = props.type === "horizontal-bar";
    if (isHorizontal) {
      const rowHeight = 36;
      const padLeft = 112;
      const padRight = 56;
      const padTop = 12;
      const padBottom = 24;
      const width = 560;
      const innerW = width - padLeft - padRight;
      const height = Math.max(120, padTop + padBottom + labels.length * rowHeight);
      const range = Math.max(maxVal - minVal, 1);

      return (
        <svg
          role="img"
          aria-label={props.title}
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full max-w-full overflow-visible"
        >
          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
            const x = padLeft + t * innerW;
            const tickVal = Math.round((minVal + t * range) * 100) / 100;
            return (
              <g key={t}>
                <line
                  x1={x}
                  y1={padTop}
                  x2={x}
                  y2={height - padBottom}
                  stroke="var(--sm-line-soft)"
                  strokeWidth={1}
                />
                <text
                  x={x}
                  y={height - 6}
                  textAnchor="middle"
                  fill="var(--sm-fg-faint)"
                  fontSize="11"
                >
                  {formatNumber(tickVal)}
                </text>
              </g>
            );
          })}

          {labels.map((label, i) => {
            const yBase = padTop + i * rowHeight;
            const barBand = rowHeight - 10;
            let stackedX = padLeft;
            return (
              <g key={i}>
                <text
                  x={padLeft - 10}
                  y={yBase + rowHeight / 2 + 4}
                  textAnchor="end"
                  fill="var(--sm-fg)"
                  fontSize="12"
                >
                  {truncateLabel(label, 15)}
                </text>
                {seriesList.map((series, sIdx) => {
                  const val = Math.max(0, Number(series.values?.[i] ?? 0));
                  const barW = Math.max(1, (val / range) * innerW);
                  const color = seriesColor(series, sIdx);
                  const barH = props.stacked ? barBand : Math.max(6, barBand / seriesList.length - 2);
                  const y = props.stacked ? yBase + 5 : yBase + 5 + sIdx * (barH + 2);
                  const x = props.stacked ? stackedX : padLeft;
                  if (props.stacked) stackedX += barW;

                  const datum: TooltipDatum = {
                    label,
                    seriesName: series.name,
                    value: val,
                    color,
                  };

                  return (
                    <rect
                      key={sIdx}
                      x={x}
                      y={y}
                      width={barW}
                      height={barH}
                      rx={3}
                      fill={color}
                      opacity={hovered && hovered.label === label && hovered.seriesName === series.name ? 1 : 0.85}
                      tabIndex={0}
                      aria-label={`${label} - ${series.name}: ${formatNumber(val, props.unit)}`}
                      onMouseEnter={() => setHovered(datum)}
                      onMouseLeave={() => setHovered(null)}
                      onFocus={() => setHovered(datum)}
                      onBlur={() => setHovered(null)}
                      className="cursor-pointer transition-opacity outline-none"
                    />
                  );
                })}
              </g>
            );
          })}
        </svg>
      );
    }

    // Vertical bar, line, or area chart
    const width = 580;
    const height = 240;
    const padLeft = 48;
    const padRight = 20;
    const padTop = 16;
    const padBottom = 38;
    const innerW = width - padLeft - padRight;
    const innerH = height - padTop - padBottom;
    const range = Math.max(maxVal - minVal, 1);

    const yFor = (val: number) => padTop + innerH - ((val - minVal) / range) * innerH;
    const baselineY = yFor(0);

    return (
      <svg
        role="img"
        aria-label={props.title}
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full max-w-full overflow-visible"
      >
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const val = minVal + t * range;
          const y = yFor(val);
          return (
            <g key={t}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="var(--sm-line-soft)"
                strokeWidth={1}
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                fill="var(--sm-fg-faint)"
                fontSize="11"
              >
                {formatNumber(Math.round(val * 100) / 100)}
              </text>
            </g>
          );
        })}

        {props.type === "bar" &&
          labels.map((label, i) => {
            const slotW = innerW / Math.max(labels.length, 1);
            const groupPad = Math.min(12, slotW * 0.2);
            const groupW = Math.max(8, slotW - groupPad * 2);
            const xStart = padLeft + i * slotW + groupPad;
            let stackedTop = baselineY;

            return (
              <g key={i}>
                {seriesList.map((series, sIdx) => {
                  const val = Number(series.values?.[i] ?? 0);
                  const color = seriesColor(series, sIdx);
                  const barH = Math.max(1, Math.abs(yFor(val) - baselineY));
                  const barW = props.stacked
                    ? groupW
                    : Math.max(4, groupW / seriesList.length - (seriesList.length > 1 ? 2 : 0));
                  const x = props.stacked ? xStart : xStart + sIdx * (barW + 2);
                  const y = props.stacked
                    ? stackedTop - barH
                    : val >= 0
                      ? yFor(val)
                      : baselineY;
                  if (props.stacked) stackedTop -= barH;

                  const datum: TooltipDatum = {
                    label,
                    seriesName: series.name,
                    value: val,
                    color,
                  };

                  return (
                    <rect
                      key={sIdx}
                      x={x}
                      y={y}
                      width={barW}
                      height={barH}
                      rx={3}
                      fill={color}
                      opacity={hovered && hovered.label === label && hovered.seriesName === series.name ? 1 : 0.85}
                      tabIndex={0}
                      aria-label={`${label} - ${series.name}: ${formatNumber(val, props.unit)}`}
                      onMouseEnter={() => setHovered(datum)}
                      onMouseLeave={() => setHovered(null)}
                      onFocus={() => setHovered(datum)}
                      onBlur={() => setHovered(null)}
                      className="cursor-pointer transition-opacity outline-none"
                    />
                  );
                })}
                <text
                  x={padLeft + i * slotW + slotW / 2}
                  y={height - 12}
                  textAnchor="middle"
                  fill="var(--sm-fg-muted)"
                  fontSize="11"
                >
                  {truncateLabel(label, 12)}
                </text>
              </g>
            );
          })}

        {(props.type === "line" || props.type === "area") && (
          <>
            {labels.map((label, i) => {
              const x =
                labels.length === 1
                  ? padLeft + innerW / 2
                  : padLeft + (i / (labels.length - 1)) * innerW;
              return (
                <text
                  key={i}
                  x={x}
                  y={height - 12}
                  textAnchor="middle"
                  fill="var(--sm-fg-muted)"
                  fontSize="11"
                >
                  {truncateLabel(label, 12)}
                </text>
              );
            })}

            {seriesList.map((series, sIdx) => {
              const color = seriesColor(series, sIdx);
              const pts = labels.map((label, i) => {
                const rawVal = Number(series.values?.[i] ?? 0);
                const x =
                  labels.length === 1
                    ? padLeft + innerW / 2
                    : padLeft + (i / (labels.length - 1)) * innerW;
                const y = yFor(rawVal);
                return { label, rawVal, x, y };
              });
              const linePath = pts
                .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
                .join(" ");
              const areaPath =
                pts.length > 0
                  ? `${linePath} L ${pts[pts.length - 1]!.x.toFixed(1)} ${baselineY.toFixed(1)} L ${pts[0]!.x.toFixed(1)} ${baselineY.toFixed(1)} Z`
                  : "";

              return (
                <g key={sIdx}>
                  {props.type === "area" && areaPath && (
                    <path d={areaPath} fill={color} opacity={0.18} />
                  )}
                  <path
                    d={linePath}
                    fill="none"
                    stroke={color}
                    strokeWidth={2.25}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {pts.map((p, idx) => {
                    const datum: TooltipDatum = {
                      label: p.label,
                      seriesName: series.name,
                      value: p.rawVal,
                      color,
                    };
                    const isFocused =
                      hovered?.label === p.label && hovered?.seriesName === series.name;
                    return (
                      <circle
                        key={idx}
                        cx={p.x}
                        cy={p.y}
                        r={isFocused ? 5.5 : 3.8}
                        fill="var(--sm-card)"
                        stroke={color}
                        strokeWidth={2.25}
                        tabIndex={0}
                        aria-label={`${p.label} - ${series.name}: ${formatNumber(p.rawVal, props.unit)}`}
                        onMouseEnter={() => setHovered(datum)}
                        onMouseLeave={() => setHovered(null)}
                        onFocus={() => setHovered(datum)}
                        onBlur={() => setHovered(null)}
                        className="cursor-pointer outline-none"
                      />
                    );
                  })}
                </g>
              );
            })}
          </>
        )}
      </svg>
    );
  };

  const renderDonut = () => {
    const primaryName = seriesList[0]?.name ?? props.title;
    const total = donutSlices.reduce((acc, s) => acc + s.value, 0);
    return (
      <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center sm:justify-center">
        <svg
          role="img"
          aria-label={props.title}
          viewBox="0 0 180 180"
          className="h-44 w-44 shrink-0"
        >
          <g transform="rotate(-90 90 90)">
            {donutSlices.map((slice, idx) => {
              const datum: TooltipDatum = {
                label: slice.label,
                seriesName: primaryName,
                value: slice.value,
                pct: slice.pct,
                color: slice.color,
              };
              const isFocused = hovered?.label === slice.label;
              return (
                <circle
                  key={idx}
                  cx={90}
                  cy={90}
                  r={66}
                  fill="none"
                  stroke={slice.color}
                  strokeWidth={isFocused ? 24 : 20}
                  strokeDasharray={slice.dashArray}
                  strokeDashoffset={slice.dashOffset}
                  tabIndex={0}
                  aria-label={`${slice.label}: ${formatNumber(slice.value, props.unit)} (${slice.pct}%)`}
                  onMouseEnter={() => setHovered(datum)}
                  onMouseLeave={() => setHovered(null)}
                  onFocus={() => setHovered(datum)}
                  onBlur={() => setHovered(null)}
                  className="cursor-pointer transition-all outline-none"
                />
              );
            })}
          </g>
          <text
            x={90}
            y={86}
            textAnchor="middle"
            fill="var(--sm-fg-strong)"
            fontSize="16"
            fontWeight="700"
          >
            {formatNumber(total, props.unit)}
          </text>
          <text
            x={90}
            y={104}
            textAnchor="middle"
            fill="var(--sm-fg-faint)"
            fontSize="10"
          >
            Total
          </text>
        </svg>

        <ul className="w-full max-w-xs space-y-2 text-xs">
          {donutSlices.map((slice, idx) => (
            <li
              key={idx}
              className="flex items-center justify-between gap-3 rounded-lg border border-line-soft bg-panel/60 px-3 py-1.5"
            >
              <span className="flex min-w-0 items-center gap-2 text-fg">
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: slice.color }}
                />
                <span className="truncate">{slice.label}</span>
              </span>
              <span className="shrink-0 font-mono tabular-nums text-fg-muted">
                {formatNumber(slice.value, props.unit)} ({slice.pct}%)
              </span>
            </li>
          ))}
        </ul>
      </div>
    );
  };

  return (
    <CommentableBlock
      blockType="Chart"
      label={props.title}
      excerpt={`${props.type} chart: ${labels.slice(0, 5).join(", ")}`}
      statementId={statementId}
    >
      <div className="overflow-hidden rounded-xl border border-line bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-soft bg-panel px-4 py-3 pr-12 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <BarChart3 className="h-4 w-4 shrink-0 text-fg-muted" />
            <h4 className="font-heading truncate text-[length:var(--reading-h4)] font-semibold text-fg-strong">
              <InlineRichText text={props.title} />
            </h4>
          </div>

          <div
            data-testid="chart-tooltip"
            aria-live="polite"
            className="min-h-[1.25rem] text-xs text-fg-muted"
          >
            {hovered ? (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-line bg-card px-2 py-0.5 font-mono text-fg-strong">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: hovered.color }}
                />
                <span>
                  {hovered.label} ({hovered.seriesName}): {formatNumber(hovered.value, props.unit)}
                  {hovered.pct !== undefined ? ` · ${hovered.pct}%` : ""}
                </span>
              </span>
            ) : (
              props.unit && <span className="font-mono text-[11px] text-fg-faint">Unit: {props.unit}</span>
            )}
          </div>
        </div>

        <div className="space-y-4 p-5 sm:p-6">
          {!hasData ? (
            <div className="text-sm text-fg-muted">Waiting for chart data...</div>
          ) : props.type === "donut" ? (
            renderDonut()
          ) : (
            <>
              {renderCartesian()}
              {seriesList.length > 0 && (
                <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-fg-muted">
                  {seriesList.map((series, idx) => (
                    <span key={idx} className="inline-flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 rounded-sm"
                        style={{ backgroundColor: seriesColor(series, idx) }}
                      />
                      <span>{series.name}</span>
                    </span>
                  ))}
                </div>
              )}
            </>
          )}

          {props.caption && (
            <p className="text-[0.84em] leading-relaxed text-fg-muted">
              <InlineRichText text={props.caption} />
            </p>
          )}
        </div>
      </div>
    </CommentableBlock>
  );
}
