// ==UserScript==
// @name         ShowMe — GitHub PR Explainer
// @namespace    https://github.com/showme-dev/showme
// @version      0.4.0
// @description  Adds a ShowMe button to GitHub pull request pages to open the PR in your local ShowMe server (with showme:// cold-start fallback).
// @match        https://github.com/*
// @grant        GM.xmlHttpRequest
// @grant        GM_xmlhttpRequest
// @connect      127.0.0.1
// @connect      localhost
// @run-at       document-idle
// ==/UserScript==

(function () {
  "use strict";

  const DEFAULT_SERVER_URL = "http://127.0.0.1:4173";
  const HEALTH_TIMEOUT_MS = 2000;
  const PROBE_THROTTLE_MS = 3000;
  const REPROBE_AFTER_PROTOCOL_MS = 2500;
  const BUTTON_ID = "showme-open-pr-btn";
  const BUTTON_ATTR = "data-showme-button";
  const STYLE_ID = "showme-userscript-styles";

  const FALLBACK_CONTAINER_SELECTORS = [
    '[data-component="PH_Actions"]',
    '[data-component="PageHeader.ContextAreaActions"]',
    '[data-component="PageHeader"] [data-component="Actions"]',
    ".gh-header-actions",
    '[data-testid="issue-header-actions"]',
    '[class*="HeaderActions"]',
    ".gh-header-show .d-flex",
  ];

  const MERGE_STATUS_EXACT_RE = /^merge status$/i;
  const MERGE_STATUS_LOOSE_RE = /\bmerge status\b/i;
  const VIEW_MERGE_STATUS_RE = /\bview merge status\b/i;
  const SUBMIT_REVIEW_EXACT_RE = /^(submit review|review changes|finish your review)$/i;
  const SUBMIT_REVIEW_LOOSE_RE = /\b(submit review|review changes|finish your review)\b/i;

  /**
   * Extract canonical GitHub PR URL (`https://github.com/<owner>/<repo>/pull/<number>`)
   * from any PR page or sub-tab (`/files`, `/commits`, `/checks`, query/hash).
   */
  function extractCanonicalPrUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== "string") return null;
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
      if (parsed.hostname.toLowerCase() !== "github.com") return null;
      const match = parsed.pathname.match(/^\/([^/]+)\/([^/]+)\/pull\/(\d+)(?:\/.*)?$/i);
      if (!match) return null;
      const owner = match[1];
      const repo = match[2];
      const num = Number.parseInt(match[3], 10);
      if (!Number.isFinite(num) || num <= 0) return null;
      return `https://github.com/${owner}/${repo}/pull/${num}`;
    } catch {
      return null;
    }
  }

  function buildHttpOpenUrl(prUrl, baseUrl = DEFAULT_SERVER_URL) {
    const normalizedBase = baseUrl.replace(/\/+$/, "");
    return `${normalizedBase}/open?url=${encodeURIComponent(prUrl)}`;
  }

  function buildProtocolOpenUrl(prUrl) {
    return `showme://open?url=${encodeURIComponent(prUrl)}`;
  }

  function isLocalServerUrl(baseUrl = DEFAULT_SERVER_URL) {
    try {
      const host = new URL(baseUrl).hostname.toLowerCase();
      return host === "127.0.0.1" || host === "localhost" || host === "::1";
    } catch {
      return true;
    }
  }

  function resolveGmXhr(win) {
    const target = win || (typeof window !== "undefined" ? window : globalThis);
    if (target && target.GM && typeof target.GM.xmlHttpRequest === "function") {
      return target.GM.xmlHttpRequest.bind(target.GM);
    }
    if (typeof GM !== "undefined" && GM && typeof GM.xmlHttpRequest === "function") {
      return GM.xmlHttpRequest.bind(GM);
    }
    if (target && typeof target.GM_xmlhttpRequest === "function") {
      return target.GM_xmlhttpRequest;
    }
    if (typeof GM_xmlhttpRequest === "function") {
      return GM_xmlhttpRequest;
    }
    return null;
  }

  function isHealthyResponse(status, bodyText) {
    if (typeof status !== "number" || status < 200 || status >= 300) {
      return false;
    }
    try {
      const parsed = JSON.parse(bodyText || "{}");
      return Boolean(parsed && parsed.ok === true);
    } catch {
      return false;
    }
  }

  function probeViaGmXhr(gmXhr, healthUrl, timeoutMs) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (ok) => {
        if (!settled) {
          settled = true;
          clearTimeout(safetyTimer);
          resolve(ok);
        }
      };

      const safetyTimer = setTimeout(() => finish(false), timeoutMs + 300);

      try {
        const ret = gmXhr({
          method: "GET",
          url: healthUrl,
          timeout: timeoutMs,
          onload(response) {
            finish(isHealthyResponse(response && response.status, response && response.responseText));
          },
          onerror() {
            finish(false);
          },
          ontimeout() {
            finish(false);
          },
        });

        // Some GM4 wrappers resolve the returned Promise instead of (or alongside) onload
        if (ret && typeof ret.then === "function") {
          ret.then(
            (response) => {
              if (response && typeof response.status === "number") {
                finish(isHealthyResponse(response.status, response.responseText));
              }
            },
            () => finish(false),
          );
        }
      } catch {
        finish(false);
      }
    });
  }

  function probeViaFetch(fetchImpl, healthUrl, timeoutMs) {
    if (!fetchImpl) return Promise.resolve(false);

    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

    return fetchImpl(healthUrl, {
      method: "GET",
      mode: "cors",
      cache: "no-store",
      ...(controller ? { signal: controller.signal } : {}),
    })
      .then((res) => {
        if (!res.ok) return false;
        return res.json().then((body) => Boolean(body && body.ok === true));
      })
      .catch(() => false)
      .finally(() => {
        if (timer) clearTimeout(timer);
      });
  }

  async function probeServerHealth(options = {}) {
    const baseUrl = (options.baseUrl || DEFAULT_SERVER_URL).replace(/\/+$/, "");
    const timeoutMs = options.timeoutMs ?? HEALTH_TIMEOUT_MS;
    const healthUrl = `${baseUrl}/api/health`;
    const gmXhr = options.gmRequest !== undefined ? options.gmRequest : resolveGmXhr(options.window);

    // When a GM XHR API is available, never fall back to window.fetch():
    // GitHub's connect-src CSP always blocks localhost fetch and logs noisy console errors.
    if (typeof gmXhr === "function") {
      return probeViaGmXhr(gmXhr, healthUrl, timeoutMs);
    }

    const fetchImpl = options.fetchImpl || (typeof fetch === "function" ? fetch : null);
    return probeViaFetch(fetchImpl, healthUrl, timeoutMs);
  }

  function ensureStyles(doc) {
    if (!doc || !doc.head || doc.getElementById(STYLE_ID)) return;
    const style = doc.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      `#${BUTTON_ID} {`,
      `  display: inline-flex;`,
      `  align-items: center;`,
      `  gap: 6px;`,
      `  height: 28px;`,
      `  padding: 0 10px;`,
      `  border-radius: 6px;`,
      `  font-size: 12px;`,
      `  font-weight: 500;`,
      `  line-height: 20px;`,
      `  text-decoration: none;`,
      `  white-space: nowrap;`,
      `  vertical-align: middle;`,
      `  cursor: pointer;`,
      `  color: var(--button-default-fgColor-rest, var(--fgColor-default, #c9d1d9));`,
      `  background-color: var(--button-default-bgColor-rest, var(--bgColor-muted, #212830));`,
      `  border: 1px solid var(--button-default-borderColor-rest, var(--borderColor-default, #3d444d));`,
      `  box-shadow: var(--button-default-shadow-resting, none);`,
      `  transition: background-color 120ms ease, border-color 120ms ease;`,
      `}`,
      `#${BUTTON_ID}:hover {`,
      `  text-decoration: none;`,
      `  background-color: var(--button-default-bgColor-hover, var(--bgColor-neutral-muted, #262c36));`,
      `  border-color: var(--button-default-borderColor-hover, var(--borderColor-emphasis, #59636e));`,
      `}`,
      `#${BUTTON_ID}:active {`,
      `  background-color: var(--button-default-bgColor-active, var(--bgColor-neutral-muted, #2a313c));`,
      `}`,
      `#${BUTTON_ID} [data-showme-status-dot="true"] {`,
      `  width: 7px;`,
      `  height: 7px;`,
      `  border-radius: 9999px;`,
      `  display: inline-block;`,
      `  flex-shrink: 0;`,
      `  transition: background-color 150ms ease;`,
      `}`,
      `#${BUTTON_ID}[data-showme-reachable="true"] [data-showme-status-dot="true"] { background-color: #2da44e; }`,
      `#${BUTTON_ID}[data-showme-reachable="false"] [data-showme-status-dot="true"] { background-color: #8b949e; }`,
    ].join("\n");
    doc.head.appendChild(style);
  }

  function normalizeLabel(el) {
    return (el.textContent || "").replace(/\s+/g, " ").trim();
  }

  /**
   * Walks up past single-child wrapper elements (e.g. Primer Tooltip/Popover wrappers)
   * so our button is inserted as a true sibling inside the flex action row.
   */
  function resolveAnchorBeforeElement(targetEl) {
    let anchor = targetEl;
    for (let depth = 0; depth < 3; depth++) {
      const parent = anchor.parentElement;
      if (!parent || parent.tagName === "BODY" || parent.tagName === "MAIN") break;
      const nonShowMeChildren = Array.from(parent.children).filter(
        (child) => child.getAttribute(BUTTON_ATTR) !== "true",
      );
      if (nonShowMeChildren.length > 1) {
        return { container: parent, beforeNode: anchor };
      }
      anchor = parent;
    }
    return targetEl.parentElement
      ? { container: targetEl.parentElement, beforeNode: targetEl }
      : null;
  }

  function findActionControlByLabel(root, exactRegex, looseRegex, excludeRegex) {
    if (!root) return null;
    const candidates = root.querySelectorAll('button, a, [role="button"]');
    let looseMatch = null;
    for (const el of candidates) {
      if (el.getAttribute(BUTTON_ATTR) === "true") continue;
      const text = normalizeLabel(el);
      const aria = (el.getAttribute("aria-label") || "").trim();
      if (excludeRegex && (excludeRegex.test(text) || excludeRegex.test(aria))) {
        continue;
      }
      if (exactRegex.test(text) || exactRegex.test(aria)) {
        return el;
      }
      if (
        !looseMatch &&
        text.length <= 80 &&
        (looseRegex.test(text) || (aria.length <= 80 && looseRegex.test(aria)))
      ) {
        looseMatch = el;
      }
    }
    return looseMatch;
  }

  /**
   * Resolves the best insertion point on both GitHub's new Pull Request Preview UI
   * (directly to the left of "Merge status" in the sticky bar next to "Submit review")
   * and classic/Primer PR headers.
   */
  function findInsertionPoint(doc) {
    if (!doc) return null;

    // 1. Anchor via "Submit review" in the sticky top bar so we never accidentally
    //    match "View merge status" inside the lower merge-readiness card.
    const submitReviewBtn = findActionControlByLabel(
      doc,
      SUBMIT_REVIEW_EXACT_RE,
      SUBMIT_REVIEW_LOOSE_RE,
    );
    if (submitReviewBtn) {
      const reviewPoint = resolveAnchorBeforeElement(submitReviewBtn);
      if (reviewPoint) {
        // Search the sticky action bar (and one ancestor up) for the companion "Merge status" button
        const searchRoots = [reviewPoint.container, reviewPoint.container.parentElement].filter(
          Boolean,
        );
        for (const barRoot of searchRoots) {
          const mergeBtn = findActionControlByLabel(
            barRoot,
            MERGE_STATUS_EXACT_RE,
            MERGE_STATUS_LOOSE_RE,
            VIEW_MERGE_STATUS_RE,
          );
          if (mergeBtn) {
            const mergePoint = resolveAnchorBeforeElement(mergeBtn);
            if (mergePoint) return mergePoint;
          }
        }
        return reviewPoint;
      }
    }

    // 2. Fallback: direct "Merge status" button (explicitly excluding "View merge status")
    const mergeStatusBtn = findActionControlByLabel(
      doc,
      MERGE_STATUS_EXACT_RE,
      MERGE_STATUS_LOOSE_RE,
      VIEW_MERGE_STATUS_RE,
    );
    if (mergeStatusBtn) {
      const point = resolveAnchorBeforeElement(mergeStatusBtn);
      if (point) return point;
    }

    // 3. Primer React PageHeader actions or classic GitHub PR header actions
    for (const selector of FALLBACK_CONTAINER_SELECTORS) {
      const container = doc.querySelector(selector);
      if (container) {
        const firstForeignChild =
          Array.from(container.children).find(
            (child) => child.getAttribute(BUTTON_ATTR) !== "true",
          ) || null;
        return { container, beforeNode: firstForeignChild };
      }
    }

    return null;
  }

  function updateButtonAppearance(linkEl, prUrl, reachable, baseUrl) {
    const localServer = isLocalServerUrl(baseUrl);
    const useHttpDirect = reachable || !localServer;

    linkEl.dataset.prUrl = prUrl;
    linkEl.dataset.showmeReachable = reachable ? "true" : "false";

    if (useHttpDirect) {
      linkEl.setAttribute("href", buildHttpOpenUrl(prUrl, baseUrl));
      linkEl.setAttribute("target", "_blank");
      linkEl.setAttribute("rel", "noopener noreferrer");
    } else {
      linkEl.setAttribute("href", buildProtocolOpenUrl(prUrl));
      linkEl.removeAttribute("target");
      linkEl.removeAttribute("rel");
    }

    const dot = linkEl.querySelector('[data-showme-status-dot="true"]');
    if (dot) {
      dot.style.backgroundColor = reachable ? "#2da44e" : "#8b949e";
    }
    linkEl.title = reachable
      ? `Open PR in ShowMe (${baseUrl})`
      : localServer
        ? "Open PR in ShowMe (local server offline — will launch via showme://)"
        : `Open PR in ShowMe (${baseUrl})`;
    linkEl.setAttribute(
      "aria-label",
      useHttpDirect ? "Open pull request in ShowMe" : "Launch ShowMe for this pull request",
    );
  }

  function createButtonElement(doc, prUrl, reachable, baseUrl, onClick) {
    const link = doc.createElement("a");
    link.id = BUTTON_ID;
    link.setAttribute(BUTTON_ATTR, "true");
    link.setAttribute("data-turbo", "false");
    link.setAttribute("role", "button");
    link.className = "Button Button--secondary Button--small";
    Object.assign(link.style, {
      display: "inline-flex",
      alignItems: "center",
      gap: "6px",
      height: "28px",
      padding: "0 10px",
      borderRadius: "6px",
      fontSize: "12px",
      fontWeight: "500",
      lineHeight: "20px",
      textDecoration: "none",
      whiteSpace: "nowrap",
      verticalAlign: "middle",
      cursor: "pointer",
      color: "var(--button-default-fgColor-rest, var(--fgColor-default, #c9d1d9))",
      backgroundColor: "var(--button-default-bgColor-rest, var(--bgColor-muted, #212830))",
      border: "1px solid var(--button-default-borderColor-rest, var(--borderColor-default, #3d444d))",
    });

    const icon = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.setAttribute("width", "14");
    icon.setAttribute("height", "14");
    icon.setAttribute("viewBox", "0 0 16 16");
    icon.setAttribute("fill", "none");
    icon.setAttribute("aria-hidden", "true");

    const pathEl = doc.createElementNS("http://www.w3.org/2000/svg", "path");
    pathEl.setAttribute(
      "d",
      "M8 1.5L14 4.75L8 8L2 4.75L8 1.5ZM2 8.25L8 11.5L14 8.25M2 11.25L8 14.5L14 11.25",
    );
    pathEl.setAttribute("stroke", "currentColor");
    pathEl.setAttribute("stroke-width", "1.4");
    pathEl.setAttribute("stroke-linecap", "round");
    pathEl.setAttribute("stroke-linejoin", "round");
    icon.appendChild(pathEl);

    const label = doc.createElement("span");
    label.textContent = "ShowMe";

    const dot = doc.createElement("span");
    dot.setAttribute("data-showme-status-dot", "true");
    dot.setAttribute("aria-hidden", "true");
    Object.assign(dot.style, {
      width: "7px",
      height: "7px",
      borderRadius: "9999px",
      display: "inline-block",
      flexShrink: "0",
    });

    link.appendChild(icon);
    link.appendChild(label);
    link.appendChild(dot);

    updateButtonAppearance(link, prUrl, reachable, baseUrl);
    link.addEventListener("click", onClick);
    return link;
  }

  function createShowMeController(options = {}) {
    const doc = options.document || (typeof document !== "undefined" ? document : null);
    const win = options.window || (typeof window !== "undefined" ? window : null);
    const baseUrl = (options.baseUrl || DEFAULT_SERVER_URL).replace(/\/+$/, "");
    const throttleMs = options.throttleMs ?? PROBE_THROTTLE_MS;
    const reprobeDelayMs = options.reprobeDelayMs ?? REPROBE_AFTER_PROTOCOL_MS;
    const getHref = options.getHref || (() => (win && win.location ? win.location.href : ""));
    const customOpenTab = options.openTab || null;
    const customNavigateProtocol = options.navigateProtocol || null;
    const probeImpl =
      options.probeHealth ||
      (() =>
        probeServerHealth({
          baseUrl,
          timeoutMs: options.timeoutMs ?? HEALTH_TIMEOUT_MS,
          gmRequest: options.gmRequest,
          fetchImpl: options.fetchImpl,
          window: win,
        }));
    const nowImpl = options.now || (() => Date.now());
    const setTimeoutImpl = options.setTimeout || ((fn, ms) => setTimeout(fn, ms));
    const clearTimeoutImpl = options.clearTimeout || ((id) => clearTimeout(id));

    let serverReachable = Boolean(options.initialReachable);
    let lastProbeAt = 0;
    let lastPrUrl = null;
    let probeInFlight = null;
    let observer = null;
    let scheduledEnsureTimer = null;
    let scheduledReprobeTimer = null;

    function syncAllButtons() {
      if (!doc) return;
      const prUrl = extractCanonicalPrUrl(getHref());
      const buttons = doc.querySelectorAll(`[${BUTTON_ATTR}="true"]`);
      buttons.forEach((btn) => {
        if (prUrl) {
          updateButtonAppearance(btn, prUrl, serverReachable, baseUrl);
        }
      });
    }

    function probeHealth(force = false) {
      const currentNow = nowImpl();
      if (probeInFlight) {
        return probeInFlight;
      }
      if (!force && lastProbeAt > 0 && currentNow - lastProbeAt < throttleMs) {
        return Promise.resolve(serverReachable);
      }

      lastProbeAt = currentNow;
      probeInFlight = Promise.resolve()
        .then(() => probeImpl())
        .then((reachable) => {
          serverReachable = Boolean(reachable);
          syncAllButtons();
          return serverReachable;
        })
        .catch(() => {
          serverReachable = false;
          syncAllButtons();
          return false;
        })
        .finally(() => {
          probeInFlight = null;
        });

      return probeInFlight;
    }

    /**
     * Synchronous click handler: in real browsers, lets the native <a href="...">
     * navigate directly (immune to popup blockers and Greasemonkey sandbox quirks)
     * while stopping propagation so GitHub's Turbo/React handlers cannot intercept it.
     */
    function handleButtonClick(event) {
      if (event && typeof event.stopPropagation === "function") {
        event.stopPropagation();
      }
      const prUrl = extractCanonicalPrUrl(getHref());
      if (!prUrl) {
        if (event && typeof event.preventDefault === "function") {
          event.preventDefault();
        }
        return null;
      }

      if (serverReachable || !isLocalServerUrl(baseUrl)) {
        const httpUrl = buildHttpOpenUrl(prUrl, baseUrl);
        if (customOpenTab) {
          if (event && typeof event.preventDefault === "function") {
            event.preventDefault();
          }
          customOpenTab(httpUrl);
        }
        return { mode: "http", url: httpUrl };
      }

      const protocolUrl = buildProtocolOpenUrl(prUrl);
      if (customNavigateProtocol) {
        if (event && typeof event.preventDefault === "function") {
          event.preventDefault();
        }
        customNavigateProtocol(protocolUrl);
      }
      if (scheduledReprobeTimer !== null) {
        clearTimeoutImpl(scheduledReprobeTimer);
      }
      scheduledReprobeTimer = setTimeoutImpl(() => {
        scheduledReprobeTimer = null;
        void probeHealth(true);
      }, reprobeDelayMs);
      return { mode: "protocol", url: protocolUrl };
    }

    function ensureButton() {
      if (!doc) return null;
      const prUrl = extractCanonicalPrUrl(getHref());
      const existingButtons = Array.from(doc.querySelectorAll(`[${BUTTON_ATTR}="true"]`));

      if (!prUrl) {
        lastPrUrl = null;
        existingButtons.forEach((el) => el.remove());
        return null;
      }

      if (prUrl !== lastPrUrl) {
        lastPrUrl = prUrl;
        void probeHealth(false);
      }

      const insertion = findInsertionPoint(doc);
      if (!insertion) {
        return null;
      }

      ensureStyles(doc);

      const { container, beforeNode } = insertion;
      let activeButton = existingButtons[0] || null;
      for (let i = 1; i < existingButtons.length; i++) {
        existingButtons[i].remove();
      }

      if (activeButton) {
        updateButtonAppearance(activeButton, prUrl, serverReachable, baseUrl);
        const alreadyInPlace =
          activeButton.parentElement === container &&
          (beforeNode === activeButton ||
            (beforeNode ? activeButton.nextSibling === beforeNode : true));
        if (!alreadyInPlace) {
          container.insertBefore(activeButton, beforeNode || null);
        }
        return activeButton;
      }

      activeButton = createButtonElement(doc, prUrl, serverReachable, baseUrl, handleButtonClick);
      activeButton.addEventListener("mouseenter", () => {
        void probeHealth(false);
      });

      container.insertBefore(activeButton, beforeNode || null);
      return activeButton;
    }

    function scheduleEnsure() {
      if (scheduledEnsureTimer !== null) return;
      scheduledEnsureTimer = setTimeoutImpl(() => {
        scheduledEnsureTimer = null;
        ensureButton();
      }, 60);
    }

    function onRouteChange() {
      ensureButton();
      void probeHealth(false);
    }

    function onFocusOrVisible() {
      if (doc && doc.visibilityState === "hidden") return;
      ensureButton();
      void probeHealth(false);
    }

    function start() {
      ensureButton();
      if (extractCanonicalPrUrl(getHref())) {
        void probeHealth(true);
      }

      if (win && typeof win.addEventListener === "function") {
        win.addEventListener("focus", onFocusOrVisible);
        win.addEventListener("popstate", onRouteChange);
      }
      if (doc && typeof doc.addEventListener === "function") {
        doc.addEventListener("turbo:load", onRouteChange);
        doc.addEventListener("pjax:end", onRouteChange);
        doc.addEventListener("visibilitychange", onFocusOrVisible);
      }
      const MutationObserverCtor =
        (win && win.MutationObserver) ||
        (typeof MutationObserver !== "undefined" ? MutationObserver : null);
      if (MutationObserverCtor && doc && doc.body) {
        observer = new MutationObserverCtor(() => {
          scheduleEnsure();
        });
        observer.observe(doc.body, { childList: true, subtree: true });
      }
    }

    function stop() {
      if (observer) {
        observer.disconnect();
        observer = null;
      }
      if (scheduledEnsureTimer !== null) {
        clearTimeoutImpl(scheduledEnsureTimer);
        scheduledEnsureTimer = null;
      }
      if (scheduledReprobeTimer !== null) {
        clearTimeoutImpl(scheduledReprobeTimer);
        scheduledReprobeTimer = null;
      }
      if (win && typeof win.removeEventListener === "function") {
        win.removeEventListener("focus", onFocusOrVisible);
        win.removeEventListener("popstate", onRouteChange);
      }
      if (doc && typeof doc.removeEventListener === "function") {
        doc.removeEventListener("turbo:load", onRouteChange);
        doc.removeEventListener("pjax:end", onRouteChange);
        doc.removeEventListener("visibilitychange", onFocusOrVisible);
      }
    }

    return {
      start,
      stop,
      ensureButton,
      probeHealth,
      handleButtonClick,
      isServerReachable: () => serverReachable,
      setServerReachable: (val) => {
        serverReachable = Boolean(val);
        syncAllButtons();
      },
    };
  }

  const exported = {
    DEFAULT_SERVER_URL,
    BUTTON_ID,
    BUTTON_ATTR,
    extractCanonicalPrUrl,
    buildHttpOpenUrl,
    buildProtocolOpenUrl,
    isLocalServerUrl,
    probeServerHealth,
    findInsertionPoint,
    createShowMeController,
  };

  if (typeof globalThis !== "undefined") {
    globalThis.__SHOWME_USERSCRIPT__ = exported;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = exported;
  }

  const isTestEnv = typeof globalThis !== "undefined" && Boolean(globalThis.__SHOWME_USERSCRIPT_TEST__);
  if (!isTestEnv && typeof window !== "undefined" && typeof document !== "undefined") {
    const controller = createShowMeController();
    controller.start();
  }
})();
