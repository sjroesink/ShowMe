import { OpenUiStreamSanitizer } from "./openui-sanitizer.js";

export const OPENUI_UPDATE_START = "<<<OPENUI_UPDATE>>>";
export const OPENUI_UPDATE_END = "<<<END_OPENUI_UPDATE>>>";

export interface ChatStreamRouterCallbacks {
  onChatDelta: (chunk: string) => void;
  onOpenUiStart: () => void;
  onOpenUiDelta: (chunk: string) => void;
}

function longestPrefixOverlap(haystack: string, needle: string): number {
  const max = Math.min(haystack.length, needle.length - 1);
  for (let len = max; len >= 1; len--) {
    if (haystack.endsWith(needle.slice(0, len))) {
      return len;
    }
  }
  return 0;
}

function looksLikeRawOpenUiStart(trimmed: string): boolean {
  if (/^root\s*=\s*Page\s*\(/.test(trimmed)) return true;
  if (/^```(?:openui(?:-lang)?)?\r?\n\s*root\s*=\s*Page\s*\(/.test(trimmed)) return true;
  return false;
}

function couldStillBeRawOpenUiPrefix(trimmed: string): boolean {
  if (!trimmed) return true;
  if (trimmed.length > 48) return false;
  const candidates = ["root = Page(", "```openui-lang\nroot = Page(", "```openui\nroot = Page(", "```\nroot = Page(", OPENUI_UPDATE_START];
  return candidates.some((c) => c.startsWith(trimmed));
}

/**
 * Stateful streaming router for chat turns.
 *
 * Keeps normal conversational Markdown in the chat sidebar while automatically
 * routing OpenUI updates (`<<<OPENUI_UPDATE>>>...<<<END_OPENUI_UPDATE>>>`, or
 * accidental raw `root = Page(...)` output) directly to the active center node.
 */
export class ChatStreamRouter {
  private readonly cb: ChatStreamRouterCallbacks;
  private mode: "chat" | "openui" | "after_openui" = "chat";
  private pending = "";
  private emittedAnyChat = false;
  private hasOpenUiUpdate = false;
  private chatText = "";
  private sanitizer = new OpenUiStreamSanitizer();

  constructor(callbacks: ChatStreamRouterCallbacks) {
    this.cb = callbacks;
  }

  push(chunk: string): void {
    if (!chunk) return;
    this.pending += chunk;
    this.drain(false);
  }

  flush(): void {
    this.drain(true);
  }

  didUpdateOpenUi(): boolean {
    return this.hasOpenUiUpdate;
  }

  getChatText(): string {
    return this.chatText;
  }

  getOpenUiText(): string {
    return this.sanitizer.getFullText();
  }

  private emitChat(text: string): void {
    if (!text) return;
    this.emittedAnyChat = true;
    this.chatText += text;
    this.cb.onChatDelta(text);
  }

  private enterOpenUi(initialPayload: string): void {
    if (!this.hasOpenUiUpdate) {
      this.hasOpenUiUpdate = true;
      this.cb.onOpenUiStart();
    }
    this.mode = "openui";
    this.pending = initialPayload;
  }

  private emitOpenUi(raw: string): void {
    if (!raw) return;
    const cleaned = this.sanitizer.push(raw);
    if (cleaned) {
      this.cb.onOpenUiDelta(cleaned);
    }
  }

  private drain(isFinal: boolean): void {
    while (this.pending.length > 0 || isFinal) {
      if (this.mode === "chat") {
        // 1. Check for explicit OPENUI_UPDATE_START marker
        const startIdx = this.pending.indexOf(OPENUI_UPDATE_START);
        if (startIdx !== -1) {
          const before = this.pending.slice(0, startIdx).replace(/\s+$/, "");
          const after = this.pending
            .slice(startIdx + OPENUI_UPDATE_START.length)
            .replace(/^\r?\n/, "");
          if (before) this.emitChat(before);
          this.enterOpenUi(after);
          continue;
        }

        // 2. Safety-net: before any chat prose is emitted, detect accidental raw OpenUI Lang
        if (!this.emittedAnyChat) {
          const trimmed = this.pending.trimStart();
          if (looksLikeRawOpenUiStart(trimmed)) {
            this.enterOpenUi(trimmed);
            continue;
          }
          if (!isFinal && couldStillBeRawOpenUiPrefix(trimmed)) {
            return;
          }
        }

        if (isFinal) {
          if (this.pending) {
            this.emitChat(this.pending);
            this.pending = "";
          }
          return;
        }

        // 3. Emit safe prefix while holding back any potential partial start marker (and preceding newline)
        let overlap = longestPrefixOverlap(this.pending, OPENUI_UPDATE_START);
        if (overlap > 0 && this.pending.length > overlap && this.pending[this.pending.length - overlap - 1] === "\n") {
          overlap += 1;
          if (this.pending.length > overlap && this.pending[this.pending.length - overlap - 1] === "\r") {
            overlap += 1;
          }
        }
        const safeLen = this.pending.length - overlap;
        if (safeLen > 0) {
          this.emitChat(this.pending.slice(0, safeLen));
          this.pending = this.pending.slice(safeLen);
        }
        return;
      }

      if (this.mode === "openui") {
        const endIdx = this.pending.indexOf(OPENUI_UPDATE_END);
        if (endIdx !== -1) {
          const openUiPart = this.pending.slice(0, endIdx).replace(/\r?\n$/, "");
          const after = this.pending
            .slice(endIdx + OPENUI_UPDATE_END.length)
            .replace(/^\r?\n/, "");
          this.emitOpenUi(openUiPart);
          const flushed = this.sanitizer.flush();
          if (flushed) this.cb.onOpenUiDelta(flushed);
          this.mode = "after_openui";
          this.pending = after;
          continue;
        }

        if (isFinal) {
          if (this.pending) {
            this.emitOpenUi(this.pending);
            this.pending = "";
          }
          const flushed = this.sanitizer.flush();
          if (flushed) this.cb.onOpenUiDelta(flushed);
          return;
        }

        let overlap = longestPrefixOverlap(this.pending, OPENUI_UPDATE_END);
        if (overlap > 0 && this.pending.length > overlap && this.pending[this.pending.length - overlap - 1] === "\n") {
          overlap += 1;
        }
        const safeLen = this.pending.length - overlap;
        if (safeLen > 0) {
          this.emitOpenUi(this.pending.slice(0, safeLen));
          this.pending = this.pending.slice(safeLen);
        }
        return;
      }

      // mode === "after_openui"
      if (this.pending.trim()) {
        this.emitChat((this.chatText ? "\n" : "") + this.pending.trimStart());
      }
      this.pending = "";
      return;
    }
  }
}
