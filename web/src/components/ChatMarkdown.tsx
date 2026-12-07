import React from "react";
import { CodeDiffView, CodeSnippetView } from "../openui/CodeViewer";
import { InlineRichText } from "../openui/InlineRichText";
import { MermaidDiagramCanvas } from "../openui/MermaidDiagram";

type MarkdownBlock =
  | { kind: "code"; lang: string; content: string }
  | { kind: "heading"; level: number; text: string }
  | { kind: "ul"; items: string[] }
  | { kind: "ol"; items: string[] }
  | { kind: "blockquote"; lines: string[] }
  | { kind: "table"; headers: string[]; rows: string[][] }
  | { kind: "hr" }
  | { kind: "paragraph"; text: string };

const FENCE_OPEN_RE = /^```([a-zA-Z0-9_+-]*)\s*$/;
const FENCE_CLOSE_RE = /^```\s*$/;
const HEADING_RE = /^(#{1,6})\s+(.+)$/;
const UL_RE = /^[-*•]\s+(.+)$/;
const OL_RE = /^\d+\.\s+(.+)$/;
const HR_RE = /^(?:---+|\*\*\*+|___+)\s*$/;
const TABLE_SEP_RE = /^\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?$/;

function splitTableCells(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

function isBlockStart(lines: string[], idx: number): boolean {
  const line = lines[idx] ?? "";
  const trimmed = line.trim();
  if (!trimmed) return true;
  if (FENCE_OPEN_RE.test(trimmed)) return true;
  if (HEADING_RE.test(trimmed)) return true;
  if (UL_RE.test(trimmed)) return true;
  if (OL_RE.test(trimmed)) return true;
  if (trimmed.startsWith(">")) return true;
  if (HR_RE.test(trimmed)) return true;
  if (trimmed.includes("|") && idx + 1 < lines.length && TABLE_SEP_RE.test((lines[idx + 1] ?? "").trim())) {
    return true;
  }
  return false;
}

export function parseChatMarkdown(source: string): MarkdownBlock[] {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i]!;
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code / mermaid / diff block (supports unclosed fences while streaming)
    const fenceMatch = trimmed.match(FENCE_OPEN_RE);
    if (fenceMatch) {
      const lang = (fenceMatch[1] ?? "").toLowerCase();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !FENCE_CLOSE_RE.test(lines[i]!.trim())) {
        codeLines.push(lines[i]!);
        i += 1;
      }
      if (i < lines.length && FENCE_CLOSE_RE.test(lines[i]!.trim())) {
        i += 1;
      }
      blocks.push({ kind: "code", lang, content: codeLines.join("\n") });
      continue;
    }

    // Horizontal rule
    if (HR_RE.test(trimmed)) {
      blocks.push({ kind: "hr" });
      i += 1;
      continue;
    }

    // Heading
    const headingMatch = trimmed.match(HEADING_RE);
    if (headingMatch) {
      blocks.push({
        kind: "heading",
        level: headingMatch[1]!.length,
        text: headingMatch[2]!.trim(),
      });
      i += 1;
      continue;
    }

    // Markdown table
    if (trimmed.includes("|") && i + 1 < lines.length && TABLE_SEP_RE.test(lines[i + 1]!.trim())) {
      const headers = splitTableCells(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i]!.trim().includes("|")) {
        rows.push(splitTableCells(lines[i]!));
        i += 1;
      }
      blocks.push({ kind: "table", headers, rows });
      continue;
    }

    // Blockquote
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i]!.trim().startsWith(">")) {
        quoteLines.push(lines[i]!.trim().replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push({ kind: "blockquote", lines: quoteLines });
      continue;
    }

    // Unordered list
    if (UL_RE.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const m = lines[i]!.trim().match(UL_RE);
        if (!m) break;
        items.push(m[1]!);
        i += 1;
      }
      blocks.push({ kind: "ul", items });
      continue;
    }

    // Ordered list
    if (OL_RE.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const m = lines[i]!.trim().match(OL_RE);
        if (!m) break;
        items.push(m[1]!);
        i += 1;
      }
      blocks.push({ kind: "ol", items });
      continue;
    }

    // Paragraph (join consecutive non-block lines)
    const paraLines: string[] = [rawLine];
    i += 1;
    while (i < lines.length && !isBlockStart(lines, i)) {
      paraLines.push(lines[i]!);
      i += 1;
    }
    blocks.push({ kind: "paragraph", text: paraLines.join("\n") });
  }

  return blocks;
}

export function ChatMarkdown({
  content,
  isStreaming = false,
}: {
  content: string;
  isStreaming?: boolean;
}) {
  const blocks = parseChatMarkdown(content);
  if (blocks.length === 0) return null;

  return (
    <div data-testid="chat-markdown" className="space-y-3 break-words">
      {blocks.map((block, idx) => {
        switch (block.kind) {
          case "code": {
            if (block.lang === "mermaid") {
              return (
                <div key={idx} className="my-1">
                  <MermaidDiagramCanvas
                    title="Diagram"
                    mermaidSource={block.content}
                    isStreaming={isStreaming}
                    compact
                  />
                </div>
              );
            }
            if (block.lang === "diff") {
              return (
                <div key={idx} className="showme-chat-code my-1">
                  <CodeDiffView title="Diff" filePath="" diff={block.content} />
                </div>
              );
            }
            return (
              <div key={idx} className="showme-chat-code my-1">
                <CodeSnippetView
                  title="Code"
                  language={block.lang || undefined}
                  code={block.content}
                />
              </div>
            );
          }

          case "heading": {
            const cls =
              block.level <= 2
                ? "font-heading text-[15px] font-bold leading-snug text-fg-strong pt-1"
                : "font-heading text-[14px] font-semibold leading-snug text-fg-strong pt-0.5";
            return (
              <div key={idx} role="heading" aria-level={Math.min(block.level + 2, 6)} className={cls}>
                <InlineRichText text={block.text} />
              </div>
            );
          }

          case "ul":
            return (
              <ul
                key={idx}
                className="list-disc space-y-1.5 pl-5 text-fg marker:text-fg-faint"
              >
                {block.items.map((item, itemIdx) => (
                  <li key={itemIdx} className="leading-[1.62]">
                    <InlineRichText text={item} />
                  </li>
                ))}
              </ul>
            );

          case "ol":
            return (
              <ol
                key={idx}
                className="list-decimal space-y-1.5 pl-5 text-fg marker:text-fg-faint"
              >
                {block.items.map((item, itemIdx) => (
                  <li key={itemIdx} className="leading-[1.62]">
                    <InlineRichText text={item} />
                  </li>
                ))}
              </ol>
            );

          case "blockquote":
            return (
              <blockquote
                key={idx}
                className="border-l-2 border-line-strong pl-3 text-fg-muted italic space-y-1"
              >
                {block.lines.map((line, lIdx) => (
                  <p key={lIdx} className="leading-[1.6]">
                    <InlineRichText text={line} />
                  </p>
                ))}
              </blockquote>
            );

          case "table":
            return (
              <div key={idx} className="overflow-x-auto rounded-lg border border-line">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="bg-chip text-fg-strong">
                    <tr>
                      {block.headers.map((h, hIdx) => (
                        <th key={hIdx} className="border-b border-line px-2.5 py-1.5 font-semibold">
                          <InlineRichText text={h} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="border-b border-line-soft last:border-b-0">
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="px-2.5 py-1.5 align-top text-fg">
                            <InlineRichText text={cell} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );

          case "hr":
            return <hr key={idx} className="border-line-soft my-1" />;

          case "paragraph":
            return (
              <p key={idx} className="whitespace-pre-wrap break-words leading-[1.65]">
                <InlineRichText text={block.text} />
              </p>
            );
        }
      })}
    </div>
  );
}
