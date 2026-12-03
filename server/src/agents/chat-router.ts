import { OpenUiStreamSanitizer } from "./openui-sanitizer.js";

export const OPENUI_UPDATE_START = "<<<OPENUI_UPDATE>>>";
export const OPENUI_UPDATE_END = "<<<END_OPENUI_UPDATE>>>";

export const CHAT_OPENUI_START = "<<<CHAT_OPENUI>>>";
export const CHAT_OPENUI_END = "<<<END_CHAT_OPENUI>>>";

export interface ChatStreamRouterCallbacks {
  onChatDelta: (chunk: string) => void;
  onChatOpenUiStart?: () => void;
  onChatOpenUiDelta?: (chunk: string) => void;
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
  const candidates = [
    "root = Page(",
    "```openui-lang\nroot = Page(",
    "```openui\nroot = Page(",
    "```\nroot = Page(",
    OPENUI_UPDATE_START,
    CHAT_OPENUI_START,
  ];
  return candidates.some((c) => c.startsWith(trimmed));
}

function findNextStartMarker(text: string): { kind: "page" | "chat_ui"; index: number; length: number } | null {
  const pageIdx = text.indexOf(OPENUI_UPDATE_START);
  const chatUiIdx = text.indexOf(CHAT_OPENUI_START);

  if (pageIdx === -1 && chatUiIdx === -1) return null;
  if (pageIdx !== -1 && (chatUiIdx === -1 || pageIdx <= chatUiIdx)) {
    return { kind: "page", index: pageIdx, length: OPENUI_UPDATE_START.length };
  }
  return { kind: "chat_ui", index: chatUiIdx, length: CHAT_OPENUI_START.length };
}

/**
 * Stateful streaming router for chat turns.
 *
 * Routes three output streams cleanly:
 * 1. Normal conversational Markdown -> chat sidebar (`onChatDelta`)
 * 2. Inline chat UI (`<<<CHAT_OPENUI>>>...<<<END_CHAT_OPENUI>>>`, OR accidental raw
 *    `root = Page(...)` output without an explicit page-update marker) -> rendered
 *    as compact OpenUI directly inside the chat bubble (`onChatOpenUiDelta`), NEVER
 *    silently overwriting the active center page.
 * 3. Explicit active page edits (`<<<OPENUI_UPDATE>>>...<<<END_OPENUI_UPDATE>>>`) ->
 *    updates the active center node (`onOpenUiDelta`).
 */
export class ChatStreamRouter {
  private readonly cb: ChatStreamRouterCallbacks;
  private mode: "chat" | "page_openui" | "chat_openui" = "chat";
  private pending = "";
  private emittedAnyChat = false;
  private hasPageOpenUiUpdate = false;
  private hasChatOpenUi = false;
  private chatText = "";
  private pageSanitizer = new OpenUiStreamSanitizer();
  private chatUiSanitizer = new OpenUiStreamSanitizer();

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
    return this.hasPageOpenUiUpdate;
  }

  didRenderChatOpenUi(): boolean {
    return this.hasChatOpenUi;
  }

  getChatText(): string {
    return this.chatText;
  }

  getOpenUiText(): string {
    return this.pageSanitizer.getFullText();
  }

  getChatOpenUiText(): string {
    return this.chatUiSanitizer.getFullText();
  }

  private emitChat(text: string): void {
    if (!text) return;
    this.emittedAnyChat = true;
    this.chatText += text;
    this.cb.onChatDelta(text);
  }

  private enterPageOpenUi(initialPayload: string): void {
    if (!this.hasPageOpenUiUpdate) {
      this.hasPageOpenUiUpdate = true;
      this.cb.onOpenUiStart();
    }
    this.mode = "page_openui";
    this.pending = initialPayload;
  }

  private enterChatOpenUi(initialPayload: string): void {
    if (!this.hasChatOpenUi) {
      this.hasChatOpenUi = true;
      this.cb.onChatOpenUiStart?.();
    }
    this.mode = "chat_openui";
    this.pending = initialPayload;
  }

  private emitPageOpenUi(raw: string): void {
    if (!raw) return;
    const cleaned = this.pageSanitizer.push(raw);
    if (cleaned) {
      this.cb.onOpenUiDelta(cleaned);
    }
  }

  private emitChatOpenUi(raw: string): void {
    if (!raw) return;
    const cleaned = this.chatUiSanitizer.push(raw);
    if (cleaned) {
      this.cb.onChatOpenUiDelta?.(cleaned);
    }
  }

  private drain(isFinal: boolean): void {
    while (this.pending.length > 0 || isFinal) {
      if (this.mode === "chat") {
        // 1. Check for explicit page-update or inline-chat-UI start markers
        const marker = findNextStartMarker(this.pending);
        if (marker) {
          const before = this.pending.slice(0, marker.index).replace(/\s+$/, "");
          const after = this.pending
            .slice(marker.index + marker.length)
            .replace(/^\r?\n/, "");
          if (before) this.emitChat(before);
          if (marker.kind === "page") {
            this.enterPageOpenUi(after);
          } else {
            this.enterChatOpenUi(after);
          }
          continue;
        }

        // 2. Safety-net: before any chat prose or UI is emitted, detect accidental raw OpenUI Lang
        //    and render it inline inside the chat bubble rather than silently overwriting the active page.
        if (!this.emittedAnyChat && !this.hasPageOpenUiUpdate && !this.hasChatOpenUi) {
          const trimmed = this.pending.trimStart();
          if (looksLikeRawOpenUiStart(trimmed)) {
            this.enterChatOpenUi(trimmed);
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

        // 3. Hold back any potential partial start marker (and preceding newline)
        let overlap = Math.max(
          longestPrefixOverlap(this.pending, OPENUI_UPDATE_START),
          longestPrefixOverlap(this.pending, CHAT_OPENUI_START),
        );
        if (
          overlap > 0 &&
          this.pending.length > overlap &&
          this.pending[this.pending.length - overlap - 1] === "\n"
        ) {
          overlap += 1;
          if (
            this.pending.length > overlap &&
            this.pending[this.pending.length - overlap - 1] === "\r"
          ) {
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

      if (this.mode === "page_openui") {
        const endIdx = this.pending.indexOf(OPENUI_UPDATE_END);
        if (endIdx !== -1) {
          const openUiPart = this.pending.slice(0, endIdx).replace(/\r?\n$/, "");
          const after = this.pending
            .slice(endIdx + OPENUI_UPDATE_END.length)
            .replace(/^\r?\n/, "");
          this.emitPageOpenUi(openUiPart);
          const flushed = this.pageSanitizer.flush();
          if (flushed) this.cb.onOpenUiDelta(flushed);
          this.mode = "chat";
          this.pending = after.trimStart()
            ? (this.chatText ? "\n" : "") + after.trimStart()
            : "";
          continue;
        }

        if (isFinal) {
          if (this.pending) {
            this.emitPageOpenUi(this.pending);
            this.pending = "";
          }
          const flushed = this.pageSanitizer.flush();
          if (flushed) this.cb.onOpenUiDelta(flushed);
          return;
        }

        let overlap = longestPrefixOverlap(this.pending, OPENUI_UPDATE_END);
        if (
          overlap > 0 &&
          this.pending.length > overlap &&
          this.pending[this.pending.length - overlap - 1] === "\n"
        ) {
          overlap += 1;
        }
        const safeLen = this.pending.length - overlap;
        if (safeLen > 0) {
          this.emitPageOpenUi(this.pending.slice(0, safeLen));
          this.pending = this.pending.slice(safeLen);
        }
        return;
      }

      // mode === "chat_openui"
      const endIdx = this.pending.indexOf(CHAT_OPENUI_END);
      if (endIdx !== -1) {
        const openUiPart = this.pending.slice(0, endIdx).replace(/\r?\n$/, "");
        const after = this.pending
          .slice(endIdx + CHAT_OPENUI_END.length)
          .replace(/^\r?\n/, "");
        this.emitChatOpenUi(openUiPart);
        const flushed = this.chatUiSanitizer.flush();
        if (flushed) this.cb.onChatOpenUiDelta?.(flushed);
        this.mode = "chat";
        this.pending = after.trimStart()
          ? (this.chatText ? "\n" : "") + after.trimStart()
          : "";
        continue;
      }

      if (isFinal) {
        if (this.pending) {
          this.emitChatOpenUi(this.pending);
          this.pending = "";
        }
        const flushed = this.chatUiSanitizer.flush();
        if (flushed) this.cb.onChatOpenUiDelta?.(flushed);
        return;
      }

      let overlap = longestPrefixOverlap(this.pending, CHAT_OPENUI_END);
      if (
        overlap > 0 &&
        this.pending.length > overlap &&
        this.pending[this.pending.length - overlap - 1] === "\n"
      ) {
        overlap += 1;
      }
      const safeLen = this.pending.length - overlap;
      if (safeLen > 0) {
        this.emitChatOpenUi(this.pending.slice(0, safeLen));
        this.pending = this.pending.slice(safeLen);
      }
      return;
    }
  }
}
