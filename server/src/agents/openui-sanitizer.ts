/**
 * Stateful streaming sanitizer for OpenUI Lang output.
 *
 * LLMs occasionally wrap OpenUI Lang in markdown fences (```openui ... ```)
 * or prepend a brief prose line before `root = Page(...)`. This sanitizer
 * strips leading fences/preamble and buffers potential trailing closing fences
 * incrementally so the frontend receives clean OpenUI Lang token-by-token.
 */
export class OpenUiStreamSanitizer {
  private started = false;
  private startBuffer = "";
  private tailBuffer = "";
  private accumulated = "";

  push(chunk: string): string {
    if (!chunk) return "";

    if (!this.started) {
      this.startBuffer += chunk;
      const trimmed = this.startBuffer.trimStart();

      // Wait if we might still be in the middle of an opening fence line like ```openui-lang\n
      if (trimmed.startsWith("`")) {
        const nl = trimmed.indexOf("\n");
        if (nl === -1) {
          // Still receiving the opening fence line
          if (trimmed.length < 40) return "";
        } else {
          const afterFence = trimmed.slice(nl + 1).replace(/^\r?\n/, "");
          this.started = true;
          this.startBuffer = "";
          return this.emitClean(afterFence);
        }
      }

      // If `root =` appears after brief accidental prose, jump straight to it
      const rootIdx = trimmed.indexOf("root =");
      if (rootIdx !== -1) {
        this.started = true;
        this.startBuffer = "";
        return this.emitClean(trimmed.slice(rootIdx));
      }

      // Wait briefly if buffer is still short and might be a preamble or fence
      if (trimmed.length < 24 && !trimmed.includes("\n")) {
        return "";
      }

      // If there's a newline and the first line doesn't look like OpenUI assignment, wait up to 200 chars for `root =`
      if (!/^[a-zA-Z_$][a-zA-Z0-9_$]*\s*=/.test(trimmed) && trimmed.length < 200) {
        return "";
      }

      this.started = true;
      const toEmit = trimmed;
      this.startBuffer = "";
      return this.emitClean(toEmit);
    }

    return this.emitClean(chunk);
  }

  flush(): string {
    let remaining = "";
    if (!this.started && this.startBuffer) {
      let text = this.startBuffer.trimStart();
      if (text.startsWith("```")) {
        const nl = text.indexOf("\n");
        text = nl === -1 ? "" : text.slice(nl + 1);
      }
      const rootIdx = text.indexOf("root =");
      if (rootIdx !== -1) {
        text = text.slice(rootIdx);
      }
      this.started = true;
      this.startBuffer = "";
      remaining = text;
    }

    const combined = `${this.tailBuffer}${remaining}`;
    this.tailBuffer = "";
    const cleaned = combined.replace(/\r?\n?```[a-zA-Z0-9_-]*\s*$/g, "");
    if (cleaned) {
      this.accumulated += cleaned;
    }
    return cleaned;
  }

  getFullText(): string {
    return this.accumulated;
  }

  private emitClean(text: string): string {
    if (!text) return "";
    const combined = `${this.tailBuffer}${text}`;

    // Hold back any trailing partial/complete closing fence (or a trailing newline that might precede one)
    // until we either see non-fence content after it or flush() strips it at stream end.
    const fenceSuffix = /(\r?\n(?:`{1,3}[a-zA-Z0-9_-]*\s*)?|`{1,3}[a-zA-Z0-9_-]*\s*)$/.exec(
      combined,
    );
    if (fenceSuffix && fenceSuffix.index !== undefined) {
      const safe = combined.slice(0, fenceSuffix.index);
      this.tailBuffer = fenceSuffix[1] ?? "";
      if (safe) this.accumulated += safe;
      return safe;
    }

    this.tailBuffer = "";
    if (combined) this.accumulated += combined;
    return combined;
  }
}

export function normalizeAgentError(driver: string, err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err);
  if (/ENOENT/i.test(raw)) {
    return new Error(
      `Agent CLI '${driver}' was not found on PATH. Install it or switch drivers using --agent.`,
    );
  }
  if (/auth|login|unauthorized|401|credential/i.test(raw)) {
    return new Error(
      `Agent CLI '${driver}' authentication failed. Verify your local login and retry. (${raw})`,
    );
  }
  return err instanceof Error ? err : new Error(raw);
}
