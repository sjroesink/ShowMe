import React, { useEffect, useState } from "react";
import { renderKatex, renderKatexSyncIfLoaded } from "./katexLoader";

const INLINE_TOKEN_RE =
  /(`[^`\n]+`|\[([^\]]+)\]\((https?:\/\/(?:[^\s()]|\([^\s()]*\))+)\)|\*\*[^*\n]+\*\*|\*[^*\n]+\*|(?<![\\\w])\$([^\s$`]|[^\s$`][^$\n`]*?[^\s$`])\$(?!\d))/g;

function InlineMathSpan({ expr }: { expr: string }) {
  const [html, setHtml] = useState<string | null>(() => renderKatexSyncIfLoaded(expr, false));

  useEffect(() => {
    let cancelled = false;
    const syncHtml = renderKatexSyncIfLoaded(expr, false);
    if (syncHtml) {
      setHtml(syncHtml);
      return;
    }
    void renderKatex(expr, false)
      .then((rendered) => {
        if (!cancelled) setHtml(rendered);
      })
      .catch(() => {
        if (!cancelled) setHtml(null);
      });
    return () => {
      cancelled = true;
    };
  }, [expr]);

  if (!html) {
    return (
      <code data-inline-math={expr} className="font-mono text-[0.9em] text-fg-strong">
        {expr}
      </code>
    );
  }

  return (
    <span
      data-inline-math={expr}
      className="inline-block align-baseline text-fg-strong"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

export function InlineRichText({ text }: { text?: string | null }) {
  if (!text) return null;

  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  INLINE_TOKEN_RE.lastIndex = 0;
  while ((match = INLINE_TOKEN_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const linkLabel = match[2];
    const linkHref = match[3];
    const mathExpr = match[4];

    if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code
          key={key++}
          className="break-words rounded border border-line bg-chip px-1.5 py-0.5 font-mono text-[0.82em] font-normal text-fg-strong"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (linkLabel && linkHref) {
      parts.push(
        <a
          key={key++}
          href={linkHref}
          target="_blank"
          rel="noopener noreferrer"
          className="break-words underline decoration-line-strong underline-offset-2 transition-colors hover:text-fg-strong"
        >
          <InlineRichText text={linkLabel} />
        </a>,
      );
    } else if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <strong key={key++} className="font-semibold text-fg-strong">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      parts.push(
        <em key={key++} className="italic">
          {token.slice(1, -1)}
        </em>,
      );
    } else if (mathExpr) {
      parts.push(<InlineMathSpan key={key++} expr={mathExpr} />);
    } else {
      parts.push(token);
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return <>{parts}</>;
}
