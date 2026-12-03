import { useMemo } from "react";
import { FileCode2 } from "lucide-react";
import {
  createHighlighterCoreSync,
  type HighlighterCore,
  type ThemedToken,
} from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import langBash from "@shikijs/langs/bash";
import langCsharp from "@shikijs/langs/csharp";
import langCss from "@shikijs/langs/css";
import langDiff from "@shikijs/langs/diff";
import langGo from "@shikijs/langs/go";
import langHtml from "@shikijs/langs/html";
import langJava from "@shikijs/langs/java";
import langJs from "@shikijs/langs/javascript";
import langJson from "@shikijs/langs/json";
import langJsx from "@shikijs/langs/jsx";
import langMarkdown from "@shikijs/langs/markdown";
import langPowershell from "@shikijs/langs/powershell";
import langPython from "@shikijs/langs/python";
import langRust from "@shikijs/langs/rust";
import langScss from "@shikijs/langs/scss";
import langSql from "@shikijs/langs/sql";
import langTsx from "@shikijs/langs/tsx";
import langTs from "@shikijs/langs/typescript";
import langXml from "@shikijs/langs/xml";
import langYaml from "@shikijs/langs/yaml";
import { showMeCodeTheme } from "./codeTheme";
import { InlineRichText } from "./InlineRichText";

const LOADED_LANGS = new Set([
  "bash",
  "csharp",
  "css",
  "diff",
  "go",
  "html",
  "java",
  "javascript",
  "json",
  "jsx",
  "markdown",
  "powershell",
  "python",
  "rust",
  "scss",
  "sql",
  "tsx",
  "typescript",
  "xml",
  "yaml",
]);

const LANG_ALIASES: Record<string, string> = {
  ts: "typescript",
  tsx: "tsx",
  js: "javascript",
  jsx: "jsx",
  mjs: "javascript",
  cjs: "javascript",
  cs: "csharp",
  "c#": "csharp",
  csharp: "csharp",
  py: "python",
  python: "python",
  json: "json",
  jsonc: "json",
  yml: "yaml",
  yaml: "yaml",
  sql: "sql",
  css: "css",
  scss: "scss",
  html: "html",
  htm: "html",
  xml: "xml",
  csproj: "xml",
  props: "xml",
  targets: "xml",
  md: "markdown",
  markdown: "markdown",
  sh: "bash",
  shell: "bash",
  bash: "bash",
  zsh: "bash",
  ps1: "powershell",
  pwsh: "powershell",
  powershell: "powershell",
  go: "go",
  rs: "rust",
  rust: "rust",
  java: "java",
  diff: "diff",
};

let highlighterSingleton: HighlighterCore | null = null;

function getHighlighter(): HighlighterCore {
  if (!highlighterSingleton) {
    highlighterSingleton = createHighlighterCoreSync({
      themes: [showMeCodeTheme],
      langs: [
        langBash,
        langCsharp,
        langCss,
        langDiff,
        langGo,
        langHtml,
        langJava,
        langJs,
        langJson,
        langJsx,
        langMarkdown,
        langPowershell,
        langPython,
        langRust,
        langScss,
        langSql,
        langTsx,
        langTs,
        langXml,
        langYaml,
      ],
      engine: createJavaScriptRegexEngine({ forgiving: true }),
    });
  }
  return highlighterSingleton;
}

function resolveLang(lang?: string, filePath?: string): string | null {
  const direct = (lang ?? "").trim().toLowerCase();
  if (direct) {
    const mapped = LANG_ALIASES[direct] ?? direct;
    if (LOADED_LANGS.has(mapped)) return mapped;
  }
  if (filePath) {
    const ext = filePath.split(".").pop()?.trim().toLowerCase();
    if (ext) {
      const mapped = LANG_ALIASES[ext] ?? ext;
      if (LOADED_LANGS.has(mapped)) return mapped;
    }
  }
  return null;
}

function tokenizeSync(
  code: string,
  lang?: string,
  filePath?: string,
): ThemedToken[][] | null {
  const resolved = resolveLang(lang, filePath);
  if (!resolved || !code) return null;
  try {
    const result = getHighlighter().codeToTokens(code, {
      lang: resolved,
      theme: showMeCodeTheme.name ?? "showme-subtle",
    });
    return result.tokens;
  } catch {
    return null;
  }
}

// Shiki's FontStyle bit flags.
const ITALIC = 1;
const BOLD = 2;

function TokenLine({ tokens }: { tokens: ThemedToken[] }) {
  return (
    <>
      {tokens.map((token, i) => (
        <span
          key={i}
          style={{
            color: token.color,
            fontStyle: token.fontStyle && token.fontStyle & ITALIC ? "italic" : undefined,
            fontWeight: token.fontStyle && token.fontStyle & BOLD ? 600 : undefined,
          }}
        >
          {token.content}
        </span>
      ))}
    </>
  );
}

function CodeHeader({
  title,
  filePath,
  language,
}: {
  title: string;
  filePath?: string;
  language?: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line-soft px-5 py-3.5 pr-12">
      <FileCode2 className="h-4 w-4 shrink-0 text-fg-muted" />
      <span className="font-heading min-w-0 text-[15px] font-semibold text-fg-strong">
        <InlineRichText text={title} />
      </span>
      {filePath && (
        <span className="min-w-0 max-w-full flex-1 basis-48 truncate rounded-md bg-chip px-2.5 py-0.5 font-mono text-xs text-fg-muted">
          {filePath}
        </span>
      )}
      {language && (
        <span className="shrink-0 rounded border border-line px-2 py-0.5 font-mono text-[11px] font-semibold uppercase text-fg-muted">
          {language}
        </span>
      )}
    </div>
  );
}

export function CodeSnippetView({
  title,
  filePath,
  language,
  startLine,
  code,
}: {
  title: string;
  filePath?: string;
  language?: string;
  startLine?: number;
  code: string;
}) {
  const tokenLines = useMemo(
    () => tokenizeSync(code, language, filePath),
    [code, language, filePath],
  );

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-card">
      <CodeHeader
        title={title}
        filePath={filePath ? `${filePath}${startLine ? `:${startLine}` : ""}` : undefined}
        language={language}
      />
      <pre className="overflow-x-auto bg-code px-6 py-5 font-mono text-[14px] leading-7 text-[color:var(--code-plain)]">
        <code>
          {tokenLines
            ? tokenLines.map((line, i) => (
                <div key={i}>
                  {line.length > 0 ? <TokenLine tokens={line} /> : "\n"}
                </div>
              ))
            : code}
        </code>
      </pre>
    </div>
  );
}

type DiffRowKind = "add" | "del" | "ctx" | "hunk" | "meta";

interface DiffRow {
  kind: DiffRowKind;
  marker: string;
  text: string;
}

function parseDiff(diff: string): DiffRow[] {
  return (diff ?? "").split(/\r?\n/).map((line): DiffRow => {
    if (line.startsWith("+++") || line.startsWith("---") || line.startsWith("\\")) {
      return { kind: "meta", marker: "", text: line };
    }
    if (line.startsWith("@@")) return { kind: "hunk", marker: "", text: line };
    if (line.startsWith("+")) return { kind: "add", marker: "+", text: line.slice(1) };
    if (line.startsWith("-")) return { kind: "del", marker: "-", text: line.slice(1) };
    if (line.startsWith(" ")) return { kind: "ctx", marker: " ", text: line.slice(1) };
    return { kind: "ctx", marker: "", text: line };
  });
}

const ROW_STYLES: Record<DiffRowKind, { row: string; marker: string }> = {
  add: { row: "bg-ok-bg", marker: "text-ok" },
  del: { row: "bg-bad-bg", marker: "text-bad" },
  ctx: { row: "", marker: "text-fg-faint" },
  hunk: { row: "bg-chip text-fg-muted", marker: "" },
  meta: { row: "text-fg-faint", marker: "" },
};

export function CodeDiffView({
  title,
  filePath,
  language,
  diff,
}: {
  title: string;
  filePath: string;
  language?: string;
  diff: string;
}) {
  const rows = useMemo(() => parseDiff(diff), [diff]);
  const codeRows = useMemo(
    () => rows.filter((r) => r.kind === "add" || r.kind === "del" || r.kind === "ctx"),
    [rows],
  );
  const tokens = useMemo(() => {
    if (codeRows.length === 0) return null;
    const result = tokenizeSync(codeRows.map((r) => r.text).join("\n"), language, filePath);
    return result && result.length === codeRows.length ? result : null;
  }, [codeRows, language, filePath]);

  let codeIndex = 0;

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-card">
      <CodeHeader title={title} filePath={filePath} language={language} />
      <div className="overflow-x-auto bg-code py-4 font-mono text-[14px] leading-7 text-[color:var(--code-plain)]">
        {rows.map((row, i) => {
          const style = ROW_STYLES[row.kind];
          const isCode = row.kind === "add" || row.kind === "del" || row.kind === "ctx";
          const lineTokens = isCode ? tokens?.[codeIndex++] : undefined;
          return (
            <div key={i} data-diff-line={row.kind} className={`flex min-w-fit ${style.row}`}>
              <span
                className={`w-9 shrink-0 select-none text-center ${style.marker}`}
                aria-hidden={row.marker.trim() ? undefined : true}
              >
                {row.marker}
              </span>
              <span className="whitespace-pre pr-5">
                {lineTokens ? <TokenLine tokens={lineTokens} /> : row.text || " "}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
