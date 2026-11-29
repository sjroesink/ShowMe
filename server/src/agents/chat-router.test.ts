import { describe, expect, it } from "vitest";
import {
  ChatStreamRouter,
  OPENUI_UPDATE_END,
  OPENUI_UPDATE_START,
} from "./chat-router.js";

describe("ChatStreamRouter", () => {
  it("forwards normal markdown Q&A solely to chat", () => {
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

    router.push("React Router handles this via ");
    router.push("`useBlocker`.");
    router.flush();

    expect(started).toBe(0);
    expect(router.didUpdateOpenUi()).toBe(false);
    expect(chat.join("")).toBe("React Router handles this via `useBlocker`.");
    expect(openui.join("")).toBe("");
  });

  it("splits explicit OPENUI_UPDATE markers across chunk boundaries", () => {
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
    expect(chat.join("")).toBe("I updated the diagram to English.");
    expect(openui.join("").trim()).toBe('root = Page("PR #6443", "English summary", [], [])');
    expect(router.getOpenUiText().trim()).toBe('root = Page("PR #6443", "English summary", [], [])');
  });

  it("intercepts accidental raw root = Page(...) output so OpenUI never leaks into chat", () => {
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

    router.push("root = Pa");
    router.push('ge("English PR", "Translated", [], [t1])\n');
    router.push('t1 = Text("All good")');
    router.flush();

    expect(started).toBe(1);
    expect(router.didUpdateOpenUi()).toBe(true);
    expect(chat.join("")).toBe("");
    expect(openui.join("")).toBe(
      'root = Page("English PR", "Translated", [], [t1])\nt1 = Text("All good")',
    );
    expect(OPENUI_UPDATE_START).toContain("OPENUI_UPDATE");
    expect(OPENUI_UPDATE_END).toContain("END_OPENUI_UPDATE");
  });
});
