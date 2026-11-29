import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

interface UserscriptExports {
  DEFAULT_SERVER_URL: string;
  BUTTON_ID: string;
  BUTTON_ATTR: string;
  extractCanonicalPrUrl(rawUrl: string): string | null;
  buildHttpOpenUrl(prUrl: string, baseUrl?: string): string;
  buildProtocolOpenUrl(prUrl: string): string;
  probeServerHealth(options?: Record<string, unknown>): Promise<boolean>;
  createShowMeController(options?: Record<string, unknown>): {
    start(): void;
    stop(): void;
    ensureButton(): HTMLButtonElement | null;
    probeHealth(force?: boolean): Promise<boolean>;
    handleButtonClick(event?: Event): { mode: "http" | "protocol"; url: string } | null;
    isServerReachable(): boolean;
    setServerReachable(val: boolean): void;
  };
}

let userscript: UserscriptExports;

beforeAll(() => {
  (globalThis as Record<string, unknown>).__SHOWME_USERSCRIPT_TEST__ = true;
  const scriptPath = path.resolve(__dirname, "showme-github.user.js");
  const code = fs.readFileSync(scriptPath, "utf8");
  const runner = new Function(code);
  runner();
  userscript = (globalThis as Record<string, unknown>).__SHOWME_USERSCRIPT__ as UserscriptExports;
});

afterEach(() => {
  document.body.innerHTML = "";
  document.head.innerHTML = "";
  vi.useRealTimers();
});

describe("GitHub PR ShowMe userscript", () => {
  it("extracts canonical PR URLs across PR sub-tabs and ignores non-PR GitHub pages", () => {
    expect(
      userscript.extractCanonicalPrUrl("https://github.com/acme-dev/demo-app/pull/6443"),
    ).toBe("https://github.com/acme-dev/demo-app/pull/6443");

    expect(
      userscript.extractCanonicalPrUrl(
        "https://github.com/acme-dev/demo-app/pull/6443/files?w=1#diff-123",
      ),
    ).toBe("https://github.com/acme-dev/demo-app/pull/6443");

    expect(
      userscript.extractCanonicalPrUrl(
        "https://github.com/acme-dev/demo-app/pull/6443/commits/abcdef123",
      ),
    ).toBe("https://github.com/acme-dev/demo-app/pull/6443");

    expect(
      userscript.extractCanonicalPrUrl("https://github.com/acme-dev/demo-app/issues/6443"),
    ).toBeNull();
    expect(userscript.extractCanonicalPrUrl("https://example.com/org/repo/pull/1")).toBeNull();
  });

  it("injects ShowMe directly to the left of the Merge status button in GitHub's new PR Preview bar", () => {
    document.body.innerHTML = `
      <div class="sticky-pr-bar">
        <div class="pr-bar-actions" data-testid="sticky-actions">
          <span class="tooltip-wrapper">
            <button type="button" id="merge-status-btn"><span>Merge status</span></button>
          </span>
          <button type="button" id="submit-review-btn">Submit review</button>
        </div>
      </div>
    `;

    const controller = userscript.createShowMeController({
      document,
      window,
      getHref: () => "https://github.com/acme-dev/demo-app/pull/6507",
      probeHealth: async () => true,
    });

    const btn = controller.ensureButton();
    expect(btn).not.toBeNull();

    const bar = document.querySelector('[data-testid="sticky-actions"]')!;
    const children = Array.from(bar.children);
    expect(children[0]).toBe(btn);
    expect(children[1]?.querySelector("#merge-status-btn")).not.toBeNull();
    expect(children[2]?.id).toBe("submit-review-btn");

    // Repeated calls keep the exact same button directly before Merge status
    controller.ensureButton();
    expect(document.querySelectorAll(`[${userscript.BUTTON_ATTR}="true"]`)).toHaveLength(1);
    expect(Array.from(bar.children)[0]).toBe(btn);

    controller.stop();
  });

  it("ignores 'View merge status' inside the lower merge card and always targets 'Merge status' next to 'Submit review'", () => {
    document.body.innerHTML = `
      <div class="readiness-card">
        <span class="blocked-icon">X</span>
        <button type="button" id="view-merge-status">View merge status</button>
      </div>
      <div class="sticky-pr-bar">
        <div class="pr-bar-actions" data-testid="sticky-actions">
          <button type="button" id="top-merge-status">Merge status</button>
          <button type="button" id="submit-review-btn">Submit review</button>
        </div>
      </div>
    `;
    const controller = userscript.createShowMeController({
      document,
      window,
      getHref: () => "https://github.com/acme-dev/demo-app/pull/6510",
      probeHealth: async () => true,
    });
    const btn = controller.ensureButton();
    expect(btn).not.toBeNull();
    expect(btn?.tagName).toBe("A");
    expect(btn?.getAttribute("data-turbo")).toBe("false");
    expect(btn?.nextElementSibling?.id).toBe("top-merge-status");
    expect(document.querySelector(".readiness-card")?.contains(btn!)).toBe(false);
    controller.stop();
  });

  it("also matches Merge status when rendered as an anchor with screen-reader text", () => {
    document.body.innerHTML = `
      <div class="pr-bar-actions">
        <a href="#merge-box" id="merge-link">Merge status <span class="sr-only">Some checks pending</span></a>
        <button type="button">Submit review</button>
      </div>
    `;
    const controller = userscript.createShowMeController({
      document,
      window,
      getHref: () => "https://github.com/acme-dev/demo-app/pull/6507",
      probeHealth: async () => true,
    });
    const btn = controller.ensureButton();
    expect(btn).not.toBeNull();
    expect(btn?.nextElementSibling?.id).toBe("merge-link");
    controller.stop();
  });

  it("injects exactly one native-styled ShowMe button idempotently across repeated DOM mutations and Turbo navigations", () => {
    document.body.innerHTML = `
      <div class="gh-header-show">
        <div class="gh-header-actions">
          <button class="Button Button--secondary Button--small">Edit</button>
        </div>
      </div>
    `;

    let currentHref = "https://github.com/acme-dev/demo-app/pull/6443/files";
    const controller = userscript.createShowMeController({
      document,
      window,
      getHref: () => currentHref,
      probeHealth: async () => true,
    });

    const btn1 = controller.ensureButton();
    expect(btn1).not.toBeNull();
    expect(btn1?.textContent).toContain("ShowMe");
    expect(btn1?.className).toContain("Button--secondary");
    expect(btn1?.dataset.prUrl).toBe("https://github.com/acme-dev/demo-app/pull/6443");

    // Repeated ensure calls and simulated DOM mutations never duplicate or detach/re-insert the button
    const container = document.querySelector(".gh-header-actions")!;
    const insertBeforeSpy = vi.spyOn(container, "insertBefore");
    controller.ensureButton();
    controller.ensureButton();
    expect(insertBeforeSpy).not.toHaveBeenCalled();
    expect(document.querySelectorAll(`[${userscript.BUTTON_ATTR}="true"]`)).toHaveLength(1);

    // Navigating via Turbo to another PR updates the existing button in-place
    currentHref = "https://github.com/acme-dev/demo-app/pull/7000/commits";
    const btn2 = controller.ensureButton();
    expect(btn2).toBe(btn1);
    expect(btn2?.dataset.prUrl).toBe("https://github.com/acme-dev/demo-app/pull/7000");
    expect(document.querySelectorAll(`[${userscript.BUTTON_ATTR}="true"]`)).toHaveLength(1);

    // Navigating away from a PR removes the button
    currentHref = "https://github.com/acme-dev/demo-app/pulls";
    expect(controller.ensureButton()).toBeNull();
    expect(document.querySelectorAll(`[${userscript.BUTTON_ATTR}="true"]`)).toHaveLength(0);

    controller.stop();
  });

  it("routes clicks synchronously to Option A (HTTP /open) when server is reachable and Option B (showme://) when stopped", async () => {
    vi.useFakeTimers();

    document.body.innerHTML = `<div class="gh-header-actions"></div>`;

    let reachable = true;
    const probeSpy = vi.fn(async () => reachable);
    const openTab = vi.fn();
    const navigateProtocol = vi.fn();

    const controller = userscript.createShowMeController({
      document,
      window,
      getHref: () => "https://github.com/acme-dev/demo-app/pull/6443/files",
      probeHealth: probeSpy,
      openTab,
      navigateProtocol,
    });

    controller.ensureButton();
    await controller.probeHealth(true);
    expect(controller.isServerReachable()).toBe(true);

    const btn = document.getElementById(userscript.BUTTON_ID)!;
    expect(btn.dataset.showmeReachable).toBe("true");
    expect(btn.getAttribute("href")).toBe(
      "http://127.0.0.1:4173/open?url=https%3A%2F%2Fgithub.com%2Facme-dev%2Fdemo-app%2Fpull%2F6443",
    );
    expect(btn.getAttribute("target")).toBe("_blank");

    // Option A: synchronous click to http://127.0.0.1:4173/open?url=...
    btn.click();
    expect(openTab).toHaveBeenCalledTimes(1);
    expect(openTab).toHaveBeenCalledWith(
      "http://127.0.0.1:4173/open?url=https%3A%2F%2Fgithub.com%2Facme-dev%2Fdemo-app%2Fpull%2F6443",
    );
    expect(navigateProtocol).not.toHaveBeenCalled();

    // Simulate server going offline -> re-probe flips button status and native href to showme://
    reachable = false;
    await controller.probeHealth(true);
    expect(controller.isServerReachable()).toBe(false);
    expect(btn.dataset.showmeReachable).toBe("false");
    expect(btn.getAttribute("href")).toBe(
      "showme://open?url=https%3A%2F%2Fgithub.com%2Facme-dev%2Fdemo-app%2Fpull%2F6443",
    );
    expect(btn.getAttribute("target")).toBeNull();

    // Option B fallback: synchronous showme://open?url=... + scheduled re-probe
    btn.click();
    expect(navigateProtocol).toHaveBeenCalledTimes(1);
    expect(navigateProtocol).toHaveBeenCalledWith(
      "showme://open?url=https%3A%2F%2Fgithub.com%2Facme-dev%2Fdemo-app%2Fpull%2F6443",
    );
    expect(openTab).toHaveBeenCalledTimes(1);

    // Server comes up after protocol cold-start -> delayed re-probe updates status to reachable
    reachable = true;
    const probesBeforeTimer = probeSpy.mock.calls.length;
    await vi.advanceTimersByTimeAsync(2600);
    expect(probeSpy.mock.calls.length).toBeGreaterThan(probesBeforeTimer);
    expect(controller.isServerReachable()).toBe(true);
    expect(btn.dataset.showmeReachable).toBe("true");

    controller.stop();
  });

  it("supports GM.xmlHttpRequest probing and never falls back to window.fetch when GM XHR is available", async () => {
    const fetchSpy = vi.fn();
    const ok = await userscript.probeServerHealth({
      baseUrl: "http://127.0.0.1:4173",
      gmRequest: (req: { onload: (res: { status: number; responseText: string }) => void }) => {
        req.onload({ status: 200, responseText: JSON.stringify({ ok: true }) });
      },
      fetchImpl: fetchSpy,
    });
    expect(ok).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();

    const fail = await userscript.probeServerHealth({
      baseUrl: "http://127.0.0.1:4173",
      gmRequest: (req: { onerror: () => void }) => {
        req.onerror();
      },
      fetchImpl: fetchSpy,
    });
    expect(fail).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("always uses direct HTTPS /open in a new tab (never showme://) when configured for a remote self-hosted server", async () => {
    document.body.innerHTML = `<div class="gh-header-actions"></div>`;
    const openTab = vi.fn();
    const navigateProtocol = vi.fn();

    const controller = userscript.createShowMeController({
      document,
      window,
      baseUrl: "https://showme.my-tailnet.ts.net",
      getHref: () => "https://github.com/acme-dev/demo-app/pull/6443/files",
      probeHealth: async () => false,
      openTab,
      navigateProtocol,
    });

    const btn = controller.ensureButton()!;
    await controller.probeHealth(true);

    expect(btn.getAttribute("href")).toBe(
      "https://showme.my-tailnet.ts.net/open?url=https%3A%2F%2Fgithub.com%2Facme-dev%2Fdemo-app%2Fpull%2F6443",
    );
    expect(btn.getAttribute("target")).toBe("_blank");

    btn.click();
    expect(openTab).toHaveBeenCalledWith(
      "https://showme.my-tailnet.ts.net/open?url=https%3A%2F%2Fgithub.com%2Facme-dev%2Fdemo-app%2Fpull%2F6443",
    );
    expect(navigateProtocol).not.toHaveBeenCalled();

    controller.stop();
  });
});
