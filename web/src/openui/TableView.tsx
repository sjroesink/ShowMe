import React, { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Search, X } from "lucide-react";
import type { TableCellValue, TableColumn, TableProps, TableRow } from "@showme/shared";
import { CommentableBlock } from "./CommentableBlock";
import { InlineRichText } from "./InlineRichText";

const SEVERITY_RANK: Record<string, number> = {
  critical: 5,
  error: 4,
  danger: 4,
  high: 4,
  failed: 4,
  fail: 4,
  medium: 3,
  warn: 3,
  warning: 3,
  moderate: 3,
  low: 2,
  info: 2,
  neutral: 1,
  ok: 1,
  pass: 1,
  passed: 1,
  positive: 1,
  success: 1,
  none: 0,
};

const BADGE_TONE_CLASS: Record<string, string> = {
  critical: "bg-bad-bg text-bad border-bad/60 font-semibold",
  high: "bg-bad-bg text-bad border-bad/30",
  error: "bg-bad-bg text-bad border-bad/30",
  danger: "bg-bad-bg text-bad border-bad/30",
  fail: "bg-bad-bg text-bad border-bad/30",
  failed: "bg-bad-bg text-bad border-bad/30",
  medium: "bg-warn-bg text-warn border-warn/30",
  warning: "bg-warn-bg text-warn border-warn/30",
  warn: "bg-warn-bg text-warn border-warn/30",
  low: "bg-ok-bg text-ok border-ok/30",
  ok: "bg-ok-bg text-ok border-ok/30",
  pass: "bg-ok-bg text-ok border-ok/30",
  passed: "bg-ok-bg text-ok border-ok/30",
  positive: "bg-ok-bg text-ok border-ok/30",
  success: "bg-ok-bg text-ok border-ok/30",
};

const UNIT_MULTIPLIER: Record<string, number> = {
  ns: 1e-6,
  us: 1e-3,
  ms: 1,
  s: 1e3,
  b: 1,
  kb: 1024,
  kib: 1024,
  mb: 1024 ** 2,
  mib: 1024 ** 2,
  gb: 1024 ** 3,
  gib: 1024 ** 3,
  k: 1e3,
  m: 1e6,
};

export function parseSortableNumber(raw: TableCellValue | undefined): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().replace(/,/g, "");
  if (!cleaned) return null;
  const match = /^([+-]?\d+(?:\.\d+)?)\s*(ns|us|ms|s|kib|mib|gib|kb|mb|gb|b|k|m|%)?$/i.exec(
    cleaned,
  );
  if (!match) {
    // Handle signed deltas like "+420 / -118" by sorting on the leading signed number
    const leading = /^([+-]?\d+(?:\.\d+)?)\b/.exec(cleaned);
    if (leading) {
      const n = Number(leading[1]);
      return Number.isFinite(n) ? n : null;
    }
    return null;
  }
  const value = Number(match[1]);
  if (!Number.isFinite(value)) return null;
  const unit = match[2]?.toLowerCase();
  if (unit && unit in UNIT_MULTIPLIER) {
    return value * UNIT_MULTIPLIER[unit]!;
  }
  return value;
}

function getCellValue(row: TableRow, col: TableColumn, colIdx: number): TableCellValue {
  if (Array.isArray(row)) {
    return row[colIdx] ?? null;
  }
  if (row && typeof row === "object") {
    return (row as Record<string, TableCellValue>)[col.key] ?? null;
  }
  return null;
}

function formatCellText(value: TableCellValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}

export function compareTableValues(
  a: TableCellValue,
  b: TableCellValue,
  type: TableColumn["type"] = "text",
): number {
  const aEmpty = a === null || a === undefined || a === "";
  const bEmpty = b === null || b === undefined || b === "";
  if (aEmpty && bEmpty) return 0;
  if (aEmpty) return 1;
  if (bEmpty) return -1;

  if (type === "number") {
    const na = parseSortableNumber(a);
    const nb = parseSortableNumber(b);
    if (na !== null && nb !== null) return na - nb;
    if (na !== null) return -1;
    if (nb !== null) return 1;
  }

  if (type === "badge") {
    const ka = formatCellText(a).trim().toLowerCase();
    const kb = formatCellText(b).trim().toLowerCase();
    const ra = SEVERITY_RANK[ka];
    const rb = SEVERITY_RANK[kb];
    if (ra !== undefined && rb !== undefined && ra !== rb) {
      return ra - rb;
    }
  }

  return formatCellText(a).localeCompare(formatCellText(b), undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

function alignClass(align: TableColumn["align"], type: TableColumn["type"]): string {
  const resolved = align ?? (type === "number" ? "right" : "left");
  if (resolved === "right") return "text-right";
  if (resolved === "center") return "text-center";
  return "text-left";
}

export function TableView({
  props,
  statementId,
}: {
  props: TableProps;
  statementId?: string;
}) {
  const columns = props.columns ?? [];
  const rows = props.rows ?? [];

  const [sortState, setSortState] = useState<{ key: string; dir: "asc" | "desc" } | null>(() => {
    if (!props.defaultSortKey) return null;
    return { key: props.defaultSortKey, dir: props.defaultSortDir ?? "asc" };
  });
  const [query, setQuery] = useState("");

  const showSearch = props.searchable === true || (props.searchable !== false && rows.length > 6);

  const toggleSort = (col: TableColumn) => {
    if (col.sortable === false) return;
    setSortState((prev) => {
      if (!prev || prev.key !== col.key) return { key: col.key, dir: "asc" };
      if (prev.dir === "asc") return { key: col.key, dir: "desc" };
      return null;
    });
  };

  const visibleRows = useMemo(() => {
    const indexed = rows.map((row, idx) => ({ row, idx }));
    const needle = query.trim().toLowerCase();
    const filtered = needle
      ? indexed.filter(({ row }) =>
          columns.some((col, colIdx) =>
            formatCellText(getCellValue(row, col, colIdx)).toLowerCase().includes(needle),
          ),
        )
      : indexed;

    if (!sortState) return filtered;
    const colIdx = columns.findIndex((c) => c.key === sortState.key);
    if (colIdx === -1) return filtered;
    const col = columns[colIdx]!;

    return [...filtered].sort((left, right) => {
      const cmp = compareTableValues(
        getCellValue(left.row, col, colIdx),
        getCellValue(right.row, col, colIdx),
        col.type,
      );
      if (cmp !== 0) return sortState.dir === "asc" ? cmp : -cmp;
      return left.idx - right.idx;
    });
  }, [rows, columns, query, sortState]);

  return (
    <CommentableBlock
      blockType="Table"
      label={props.title ?? "Data Table"}
      excerpt={`${columns.map((c) => c.label).join(", ")} (${rows.length} rows)`}
      statementId={statementId}
    >
      <div className="overflow-hidden rounded-xl border border-line bg-card">
        {(props.title || showSearch) && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft bg-panel px-4 py-3 pr-12 sm:px-5">
            {props.title ? (
              <h4 className="font-heading text-[length:var(--reading-h4)] font-semibold text-fg-strong">
                <InlineRichText text={props.title} />
              </h4>
            ) : (
              <span className="text-xs font-medium text-fg-muted">{rows.length} rows</span>
            )}

            {showSearch && (
              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg-faint" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter rows..."
                  aria-label={props.title ? `Filter ${props.title}` : "Filter table rows"}
                  className="w-full rounded-lg border border-line bg-card py-1.5 pl-8 pr-7 text-xs text-fg placeholder:text-fg-faint focus:border-line-strong focus:outline-none"
                />
                {query && (
                  <button
                    type="button"
                    aria-label="Clear filter"
                    onClick={() => setQuery("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-fg-faint hover:text-fg-strong cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[0.86em]">
            <thead className="bg-panel/80 text-fg-muted">
              <tr>
                {columns.map((col) => {
                  const isSortable = col.sortable !== false;
                  const isSorted = sortState?.key === col.key;
                  const ariaSort = isSorted
                    ? sortState.dir === "asc"
                      ? "ascending"
                      : "descending"
                    : "none";
                  const align = alignClass(col.align, col.type);
                  return (
                    <th
                      key={col.key}
                      scope="col"
                      aria-sort={isSortable ? ariaSort : undefined}
                      className={`border-b border-line px-4 py-2.5 font-semibold whitespace-nowrap ${align}`}
                    >
                      {isSortable ? (
                        <button
                          type="button"
                          onClick={() => toggleSort(col)}
                          className={`inline-flex items-center gap-1.5 font-semibold text-fg-muted transition-colors hover:text-fg-strong cursor-pointer ${
                            align === "text-right" ? "flex-row-reverse" : ""
                          }`}
                        >
                          <span>
                            <InlineRichText text={col.label} />
                          </span>
                          {isSorted ? (
                            sortState.dir === "asc" ? (
                              <ArrowUp className="h-3.5 w-3.5 text-fg-strong" />
                            ) : (
                              <ArrowDown className="h-3.5 w-3.5 text-fg-strong" />
                            )
                          ) : (
                            <ArrowUpDown className="h-3.5 w-3.5 opacity-40" />
                          )}
                        </button>
                      ) : (
                        <InlineRichText text={col.label} />
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-line-soft">
              {visibleRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={Math.max(columns.length, 1)}
                    className="px-4 py-6 text-center text-sm text-fg-muted"
                  >
                    {query.trim()
                      ? `No matching rows for "${query.trim()}".`
                      : "No rows to display."}
                  </td>
                </tr>
              ) : (
                visibleRows.map(({ row, idx }) => (
                  <tr key={idx} className="transition-colors hover:bg-panel/50">
                    {columns.map((col, colIdx) => {
                      const raw = getCellValue(row, col, colIdx);
                      const text = formatCellText(raw);
                      const align = alignClass(col.align, col.type);
                      return (
                        <td
                          key={col.key}
                          className={`px-4 py-3 align-top text-fg ${align} ${
                            col.type === "number" ? "font-mono tabular-nums whitespace-nowrap" : ""
                          }`}
                        >
                          {col.type === "code" ? (
                            <code className="break-all rounded border border-line bg-chip px-1.5 py-0.5 font-mono text-[0.86em] text-fg-strong">
                              {text}
                            </code>
                          ) : col.type === "badge" ? (
                            text ? (
                              <span
                                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium leading-tight ${
                                  BADGE_TONE_CLASS[text.trim().toLowerCase()] ??
                                  "border-line bg-chip text-fg-strong"
                                }`}
                              >
                                <InlineRichText text={text} />
                              </span>
                            ) : null
                          ) : (
                            <InlineRichText text={text} />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {props.caption && (
          <div className="border-t border-line-soft bg-panel/40 px-4 py-2.5 text-[0.82em] text-fg-muted sm:px-5">
            <InlineRichText text={props.caption} />
          </div>
        )}
      </div>
    </CommentableBlock>
  );
}
