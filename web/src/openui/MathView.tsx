import React, { useEffect, useState } from "react";
import { Sigma } from "lucide-react";
import type { MathProps } from "@showme/shared";
import { CommentableBlock } from "./CommentableBlock";
import { InlineRichText } from "./InlineRichText";
import { renderKatex, renderKatexSyncIfLoaded } from "./katexLoader";

export function MathView({
  props,
  statementId,
}: {
  props: MathProps;
  statementId?: string;
}) {
  const latex = (props.latex ?? "").trim();
  const [html, setHtml] = useState<string | null>(() =>
    latex ? renderKatexSyncIfLoaded(latex, true) : null,
  );

  useEffect(() => {
    let cancelled = false;
    if (!latex) {
      setHtml(null);
      return;
    }
    const syncHtml = renderKatexSyncIfLoaded(latex, true);
    if (syncHtml) {
      setHtml(syncHtml);
      return;
    }
    void renderKatex(latex, true)
      .then((rendered) => {
        if (!cancelled) setHtml(rendered);
      })
      .catch(() => {
        if (!cancelled) setHtml(null);
      });
    return () => {
      cancelled = true;
    };
  }, [latex]);

  return (
    <CommentableBlock
      blockType="Math"
      label={props.title ?? "Formula"}
      excerpt={latex}
      statementId={statementId}
    >
      <div className="overflow-hidden rounded-xl border border-line bg-card">
        {props.title && (
          <div className="flex items-center gap-2 border-b border-line-soft bg-panel px-5 py-3 pr-12">
            <Sigma className="h-4 w-4 shrink-0 text-fg-muted" />
            <h4 className="font-heading text-[length:var(--reading-h4)] font-semibold text-fg-strong">
              <InlineRichText text={props.title} />
            </h4>
          </div>
        )}

        <div className="p-5 sm:p-6">
          {html ? (
            <div
              data-testid="math-rendered"
              className="overflow-x-auto py-1 text-center text-fg-strong"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          ) : (
            <pre
              data-testid="math-fallback"
              className="overflow-x-auto rounded-lg bg-code p-3 font-mono text-sm text-[color:var(--code-plain)]"
            >
              <code>{latex}</code>
            </pre>
          )}

          {props.caption && (
            <p className="mt-3 text-[0.86em] leading-relaxed text-fg-muted">
              <InlineRichText text={props.caption} />
            </p>
          )}
        </div>
      </div>
    </CommentableBlock>
  );
}
