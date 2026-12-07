import { Renderer, type ActionEvent } from "@openuidev/react-lang";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useShowMeStore } from "../store/session-store";
import { showMeReactLibrary } from "./library";

vi.mock("mermaid", () => ({
  default: {
    initialize: vi.fn(),
    render: vi.fn(async (_id: string, src: string) => {
      if (src.includes("INVALID")) {
        throw new Error("Syntax error");
      }
      return { svg: '<svg data-mock="mermaid">diagram</svg>' };
    }),
  },
}));

beforeEach(() => {
  useShowMeStore.getState().reset();
});

describe("ShowMe OpenUI component library", () => {
  it("renders progressive OpenUI Lang components and fires drill-down actions on ExploreButton click", () => {
    const actions: ActionEvent[] = [];
    const partialProgram = [
      'root = Page("PR #6443", "Auth Refactor", [b1], [diff1, callout1, exp])',
      'b1 = RiskBadge("high", "Auth Boundary")',
      'diff1 = CodeDiff("Middleware update", "src/auth.ts", "ts", "+ verifyJwt(req)")',
      'callout1 = Callout("warning", "Retry Race", "Coalesce concurrent 401 refreshes.")',
      'exp = ExploreGroup("Explore Further", [e1])',
      'e1 = ExploreButton("token-refresh", "Token Refresh", "Inspect rotation logic", "Check expiry", ["src/refresh.ts"])',
    ].join("\n");

    render(
      <Renderer
        library={showMeReactLibrary}
        response={partialProgram}
        isStreaming={false}
        onAction={(ev) => actions.push(ev)}
      />,
    );

    expect(screen.getByText("PR #6443")).toBeInTheDocument();
    expect(screen.getByText("Auth Boundary")).toBeInTheDocument();
    // The diff renders the +/- marker in its own column, so match on the whole row.
    expect(
      screen.getByText(
        (_, el) =>
          el?.getAttribute("data-diff-line") === "add" && el.textContent === "+ verifyJwt(req)",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Retry Race")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Token Refresh/i }));
    expect(actions).toHaveLength(1);
    expect(actions[0]?.type).toBe("explore_drilldown");
    expect(actions[0]?.params).toMatchObject({
      triggerKey: "token-refresh",
      title: "Token Refresh",
      filePaths: ["src/refresh.ts"],
    });
  });

  it("renders valid Mermaid diagrams and gracefully falls back on invalid/streaming syntax", async () => {
    const validProg = [
      'root = Page("Diagrams", "", [], [d1])',
      'd1 = Diagram("Auth Flow", "flowchart TD\\nA-->B", "Simple flow")',
    ].join("\n");

    const { rerender } = render(
      <Renderer library={showMeReactLibrary} response={validProg} isStreaming={false} />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("mermaid-svg")).toBeInTheDocument();
    });

    const invalidProg = [
      'root = Page("Diagrams", "", [], [d1])',
      'd1 = Diagram("Broken Flow", "INVALID >>> SYNTAX", "")',
    ].join("\n");

    rerender(<Renderer library={showMeReactLibrary} response={invalidProg} isStreaming={false} />);

    await waitFor(() => {
      expect(screen.getByTestId("mermaid-fallback")).toBeInTheDocument();
      expect(screen.getByText(/INVALID >>> SYNTAX/)).toBeInTheDocument();
    });
  });

  it("renders inline backtick code formatting inside Text, KeyValueItem keys & values, headings, BulletList, and Callout", () => {
    const prog = [
      'root = Page("`Blocker` Fix", "Guards `findBlockingGuard` safely.", [], [sec1])',
      'sec1 = Section("`Fence` layers", "Summary", [t1, kv1, bl1])',
      't1 = Text("Calls `useBlocker(args => !isSuppressed())` when navigating.")',
      'kv1 = KeyValueList("`Mechanismen`", [kvItem])',
      'kvItem = KeyValueItem("`check_foundations`", "Checks `!isSuppressed()` before **confirm**")',
      'bl1 = BulletList("Details", ["Avoids `Suspense` deadlock"])',
    ].join("\n");

    const { container } = render(
      <Renderer library={showMeReactLibrary} response={prog} isStreaming={false} />,
    );

    const codeNodes = Array.from(container.querySelectorAll("code")).map((el) => el.textContent);
    expect(codeNodes).toContain("Blocker");
    expect(codeNodes).toContain("Fence");
    expect(codeNodes).toContain("Mechanismen");
    expect(codeNodes).toContain("check_foundations");
    expect(codeNodes).toContain("findBlockingGuard");
    expect(codeNodes).toContain("useBlocker(args => !isSuppressed())");
    expect(codeNodes).toContain("!isSuppressed()");
    expect(codeNodes).toContain("Suspense");
    expect(container.textContent).not.toContain("`");
    expect(container.querySelector("strong")?.textContent).toBe("confirm");
  });

  it("renders safe https markdown links inside OpenUI text and captions and supports diagram enlargement with zoom controls", async () => {
    const prog = [
      'root = Page("ESO", "See [Wikipedia](https://en.wikipedia.org/wiki/Kubernetes_(software)).", [], [d1, t1])',
      'd1 = Diagram("Secret Flow", "flowchart LR\\nA-->B", "Read [ESO API-referentie](https://external-secrets.io/latest/api/spec/)")',
      't1 = Text("Ignore [bad](javascript:alert(1)).\\n\\n- Bullet one\\n- Bullet two")',
    ].join("\n");

    const { container } = render(
      <Renderer library={showMeReactLibrary} response={prog} isStreaming={false} />,
    );

    const wikiLink = screen.getByRole("link", { name: "Wikipedia" });
    expect(wikiLink).toHaveAttribute("href", "https://en.wikipedia.org/wiki/Kubernetes_(software)");
    expect(screen.queryByRole("link", { name: "bad" })).not.toBeInTheDocument();
    expect(container.querySelectorAll("ul li")).toHaveLength(2);

    const captionLink = screen.getByRole("link", { name: "ESO API-referentie" });
    expect(captionLink).toHaveAttribute("href", "https://external-secrets.io/latest/api/spec/");

    await waitFor(() => {
      expect(screen.getByTestId("mermaid-svg")).toBeInTheDocument();
    });

    // Open fullscreen diagram lightbox via Enlarge button
    fireEvent.click(screen.getByRole("button", { name: "Enlarge diagram" }));
    const dialog = screen.getByTestId("diagram-lightbox");
    expect(dialog).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reset zoom" })).toHaveTextContent("125%");

    // Zoom in and reset
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(screen.getByRole("button", { name: "Reset zoom" })).toHaveTextContent("150%");

    fireEvent.click(screen.getByRole("button", { name: "Reset zoom" }));
    expect(screen.getByRole("button", { name: "Reset zoom" })).toHaveTextContent("100%");

    // Close via Escape
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("diagram-lightbox")).not.toBeInTheDocument();
  });
});
