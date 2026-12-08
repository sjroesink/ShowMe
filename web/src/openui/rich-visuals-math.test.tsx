import { Renderer } from "@openuidev/react-lang";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useShowMeStore } from "../store/session-store";
import { InlineRichText } from "./InlineRichText";
import { resolveImageSrc } from "./imageSrc";
import { showMeReactLibrary } from "./library";
import { sanitizeSvgMarkup } from "./SvgView";

beforeEach(() => {
  useShowMeStore.getState().reset();
});

describe("SVG Sanitization & Rendering", () => {
  it("strips script tags, event handlers, foreignObject, and external hrefs while preserving safe SVG", () => {
    const dirty = [
      '<svg viewBox="0 0 120 60" onload="alert(1)">',
      "<script>alert('xss')</script>",
      '<foreignObject><div>evil</div></foreignObject>',
      '<a href="javascript:alert(2)"><rect width="50" height="50" onclick="hack()" /></a>',
      '<image href="https://evil.example/track.png" width="10" height="10" />',
      '<defs><linearGradient id="g1"><stop offset="0%" stop-color="#000" /></linearGradient></defs>',
      '<circle cx="30" cy="30" r="20" fill="url(#g1)" />',
      "</svg>",
    ].join("");

    const clean = sanitizeSvgMarkup(dirty);
    expect(clean).not.toBeNull();
    expect(clean).not.toMatch(/<script/i);
    expect(clean).not.toMatch(/foreignObject/i);
    expect(clean).not.toMatch(/onload/i);
    expect(clean).not.toMatch(/onclick/i);
    expect(clean).not.toMatch(/javascript:/i);
    expect(clean).not.toMatch(/evil\.example/i);
    expect(clean).toContain('fill="url(#g1)"');
    expect(clean).toContain("<circle");
  });

  it("renders Svg component with requested background and opens MediaLightbox", () => {
    const prog = [
      'root = Page("SVG", "", [], [g1])',
      'g1 = Svg("Memory Frame", "<svg viewBox=\\"0 0 100 40\\"><rect width=\\"100\\" height=\\"40\\" /></svg>", "Stack frame", "light")',
    ].join("\n");

    render(<Renderer library={showMeReactLibrary} response={prog} isStreaming={false} />);

    const rendered = screen.getByTestId("svg-rendered");
    expect(rendered).toHaveAttribute("data-surface", "light");
    expect(rendered.querySelector("svg")).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Enlarge SVG" }));
    expect(screen.getByTestId("svg-lightbox")).toBeInTheDocument();
    expect(document.querySelector('[data-testid="svg-lightbox"] [data-surface="light"]')).not.toBeNull();
  });
});

describe("Image & CompareImages", () => {
  it("resolves https:// URLs and session-scoped local paths while rejecting unsafe schemes and traversal", () => {
    expect(resolveImageSrc("https://example.com/a.png", "s1")).toMatchObject({
      ok: true,
      url: "https://example.com/a.png",
      isExternal: true,
    });
    expect(resolveImageSrc("docs/arch.png", "s1")).toMatchObject({
      ok: true,
      url: "/api/sessions/s1/asset?path=docs%2Farch.png",
      isExternal: false,
    });
    expect(resolveImageSrc("http://example.com/a.png", "s1").ok).toBe(false);
    expect(resolveImageSrc("javascript:alert(1)", "s1").ok).toBe(false);
    expect(resolveImageSrc("file:///etc/passwd", "s1").ok).toBe(false);
    expect(resolveImageSrc("data:image/png;base64,AAAA", "s1").ok).toBe(false);
    expect(resolveImageSrc("../secret.png", "s1").ok).toBe(false);
  });

  it("renders external and local Images, handles load failure fallback, and slides CompareImages", () => {
    useShowMeStore.setState({
      session: {
        id: "sess-42",
        driver: "claude",
        title: "Test",
        source: { kind: "prompt", prompt: "test" },
        stage2Status: "idle",
        createdAt: "",
        updatedAt: "",
        rootNodeId: "root",
        rootNodeIds: ["root"],
        nodes: {},
        messages: [],
      },
      activeNodeId: "root",
    });

    const prog = [
      'root = Page("Media", "", [], [i1, i2, i3, cmp])',
      'i1 = Image("Remote Shot", "https://example.com/pr.png", "PR screenshot", "Uploaded on GitHub")',
      'i2 = Image("Local Arch", "docs/arch.png", "Local architecture")',
      'i3 = Image("Blocked", "javascript:alert(1)", "Unsafe image")',
      'cmp = CompareImages("Header Fix", "docs/before.png", "docs/after.png", "Old", "New")',
    ].join("\n");

    render(<Renderer library={showMeReactLibrary} response={prog} isStreaming={false} />);

    const remoteImg = screen.getByRole("img", { name: "PR screenshot" });
    expect(remoteImg).toHaveAttribute("src", "https://example.com/pr.png");
    expect(remoteImg).toHaveAttribute("referrerpolicy", "no-referrer");

    const localImg = screen.getByRole("img", { name: "Local architecture" });
    expect(localImg).toHaveAttribute("src", "/api/sessions/sess-42/asset?path=docs%2Farch.png");

    // Unsafe scheme immediately renders fallback
    expect(screen.getAllByTestId("image-fallback")).toHaveLength(1);

    // Load error triggers fallback with external link
    fireEvent.error(remoteImg);
    expect(screen.getAllByTestId("image-fallback")).toHaveLength(2);
    expect(screen.getByRole("link", { name: /Open image in new tab/i })).toHaveAttribute(
      "href",
      "https://example.com/pr.png",
    );

    // CompareImages slider updates clipPath
    const slider = screen.getByRole("slider", { name: /Header Fix comparison slider/i });
    expect(screen.getByTestId("compare-before-layer")).toHaveStyle({
      clipPath: "inset(0 50% 0 0)",
    });
    fireEvent.change(slider, { target: { value: "25" } });
    expect(screen.getByTestId("compare-before-layer")).toHaveStyle({
      clipPath: "inset(0 75% 0 0)",
    });
  });
});

describe("Math & Safe Inline LaTeX", () => {
  it("renders display-mode Math block via KaTeX without throwing on malformed input", async () => {
    const prog = [
      'root = Page("Math", "", [], [m1, m2])',
      'm1 = Math("\\\\sum_{i=1}^{n} i = \\\\frac{n(n+1)}{2}", "Gauss Sum", "Closed form")',
      'm2 = Math("\\\\invalidcommand{", "Malformed")',
    ].join("\n");

    render(<Renderer library={showMeReactLibrary} response={prog} isStreaming={false} />);

    await waitFor(() => {
      expect(screen.getAllByTestId("math-rendered")).toHaveLength(2);
    });
    expect(document.querySelector(".katex")).not.toBeNull();
  });

  it("renders inline LaTeX while leaving currency amounts literal", async () => {
    const { container } = render(
      <InlineRichText text="Runs in $O(n \log n)$ time and costs $100 or $5 to $10 (range $5-$10), code `$x$`." />,
    );

    await waitFor(() => {
      const mathEls = container.querySelectorAll("[data-inline-math]");
      expect(mathEls).toHaveLength(1);
      expect(mathEls[0]?.getAttribute("data-inline-math")).toBe("O(n \\log n)");
      expect(mathEls[0]?.querySelector(".katex")).not.toBeNull();
    });

    expect(container.textContent).toContain("$100");
    expect(container.textContent).toContain("$5 to $10");
    expect(container.textContent).toContain("$5-$10");
    expect(container.querySelector("code")?.textContent).toBe("$x$");
    expect(container.querySelectorAll("[data-inline-math]")).toHaveLength(1);
  });
});
