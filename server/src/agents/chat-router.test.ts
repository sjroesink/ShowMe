import { describe, expect, it } from "vitest";
import {
  CHAT_OPENUI_END,
  CHAT_OPENUI_START,
  ChatStreamRouter,
  OPENUI_UPDATE_END,
  OPENUI_UPDATE_START,
} from "./chat-router.js";

describe("ChatStreamRouter", () => {
  it("forwards normal markdown Q&A solely to chat", () => {
    const chat: string[] = [];
    const chatUi: string[] = [];
    const openui: string[] = [];
    let started = 0;

    const router = new ChatStreamRouter({
      onChatDelta: (d) => chat.push(d),
      onChatOpenUiDelta: (d) => chatUi.push(d),
      onOpenUiStart: () => {
        started += 1;
      },
      onOpenUiDelta: (d) => openui.push(d),
    });

    router.push("React Router handles this via ");
    router.push("`useBlocker`.");
    router.flush();

    expect(started).toBe(0);
    expect(router.didUpdateOpenUi()).toBe(false);
    expect(router.didRenderChatOpenUi()).toBe(false);
    expect(chat.join("")).toBe("React Router handles this via `useBlocker`.");
    expect(chatUi.join("")).toBe("");
    expect(openui.join("")).toBe("");
  });

  it("splits explicit OPENUI_UPDATE markers across chunk boundaries to update the active page", () => {
    const chat: string[] = [];
    const openui: string[] = [];
    let started = 0;

    const router = new ChatStreamRouter({
      onChatDelta: (d) => chat.push(d),
      onOpenUiStart: () => {
        started += 1;
      },
      onOpenUiDelta: (d) => openui.push(d),
    });

    const chunks = [
      "I updated the diagram to English.\n<<<OPEN",
      "UI_UPDATE>>>\n",
      'root = Page("PR #6443", "English summary", [], [])\n',
      "<<<END_OPENUI",
      "_UPDATE>>>",
    ];
    for (const c of chunks) router.push(c);
    router.flush();

    expect(started).toBe(1);
    expect(router.didUpdateOpenUi()).toBe(true);
    expect(router.didRenderChatOpenUi()).toBe(false);
    expect(chat.join("")).toBe("I updated the diagram to English.");
    expect(openui.join("").trim()).toBe('root = Page("PR #6443", "English summary", [], [])');
    expect(router.getOpenUiText().trim()).toBe('root = Page("PR #6443", "English summary", [], [])');
    expect(OPENUI_UPDATE_START).toContain("OPENUI_UPDATE");
    expect(OPENUI_UPDATE_END).toContain("END_OPENUI_UPDATE");
  });

  it("routes explicit CHAT_OPENUI blocks inline to the chat bubble without modifying the active page", () => {
    const chat: string[] = [];
    const chatUi: string[] = [];
    const pageUi: string[] = [];
    let pageStarted = 0;
    let chatUiStarted = 0;

    const router = new ChatStreamRouter({
      onChatDelta: (d) => chat.push(d),
      onChatOpenUiStart: () => {
        chatUiStarted += 1;
      },
      onChatOpenUiDelta: (d) => chatUi.push(d),
      onOpenUiStart: () => {
        pageStarted += 1;
      },
      onOpenUiDelta: (d) => pageUi.push(d),
    });

    const chunks = [
      "Hier is mijn aanbeveling:\n<<<CHAT_",
      "OPENUI>>>\n",
      'root = Page("Advies", "", [], [c1])\n',
      'c1 = Callout("info", "Aanpak", "Houd het in Python.")\n',
      "<<<END_CHAT_",
      "OPENUI>>>",
    ];
    for (const c of chunks) router.push(c);
    router.flush();

    expect(pageStarted).toBe(0);
    expect(chatUiStarted).toBe(1);
    expect(router.didUpdateOpenUi()).toBe(false);
    expect(router.didRenderChatOpenUi()).toBe(true);
    expect(chat.join("")).toBe("Hier is mijn aanbeveling:");
    expect(pageUi.join("")).toBe("");
    expect(chatUi.join("").trim()).toBe(
      'root = Page("Advies", "", [], [c1])\nc1 = Callout("info", "Aanpak", "Houd het in Python.")',
    );
    expect(CHAT_OPENUI_START).toContain("CHAT_OPENUI");
    expect(CHAT_OPENUI_END).toContain("END_CHAT_OPENUI");
  });

  it("routes accidental raw root = Page(...) output to inline chat UI instead of overwriting the active page", () => {
    const chat: string[] = [];
    const chatUi: string[] = [];
    const pageUi: string[] = [];
    let pageStarted = 0;
    let chatUiStarted = 0;

    const router = new ChatStreamRouter({
      onChatDelta: (d) => chat.push(d),
      onChatOpenUiStart: () => {
        chatUiStarted += 1;
      },
      onChatOpenUiDelta: (d) => chatUi.push(d),
      onOpenUiStart: () => {
        pageStarted += 1;
      },
      onOpenUiDelta: (d) => pageUi.push(d),
    });

    router.push("root = Pa");
    router.push('ge("Advies", "Kort overzicht", [], [t1])\n');
    router.push('t1 = Text("All good")');
    router.flush();

    expect(pageStarted).toBe(0);
    expect(chatUiStarted).toBe(1);
    expect(router.didUpdateOpenUi()).toBe(false);
    expect(router.didRenderChatOpenUi()).toBe(true);
    expect(chat.join("")).toBe("");
    expect(pageUi.join("")).toBe("");
    expect(chatUi.join("")).toBe(
      'root = Page("Advies", "Kort overzicht", [], [t1])\nt1 = Text("All good")',
    );
  });
});
