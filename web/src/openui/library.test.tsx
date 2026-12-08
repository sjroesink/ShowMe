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
    expect(screen.getByRole("button", { name: "Reset zoom" })).toHaveTextContent("100%");

    // Zoom in and reset
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(screen.getByRole("button", { name: "Reset zoom" })).toHaveTextContent("125%");

    fireEvent.click(screen.getByRole("button", { name: "Reset zoom" }));
    expect(screen.getByRole("button", { name: "Reset zoom" })).toHaveTextContent("100%");

    // Close via Escape
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("diagram-lightbox")).not.toBeInTheDocument();
  });

  it("renders a full combined page using both legacy and all new rich UI components together", async () => {
    useShowMeStore.setState({
      session: {
        id: "sess_combo",
        driver: "claude",
        title: "Combined",
        source: { kind: "prompt", prompt: "combined" },
        stage2Status: "idle",
        createdAt: "",
        rootNodeId: "root",
        nodes: {},
        messages: [],
      },
      activeNodeId: "root",
    });

    const combined = [
      'root = Page("Combined Showcase", "Legacy + Rich UI", [b1], [metrics, cols, tabs, acc, steps, tbl, ch, ft, chk, svg1, img1, cmp1, math1, exp])',
      'b1 = RiskBadge("low", "Verified")',
      'metrics = MetricRow([m1, m2])',
      'm1 = Metric("Components", "31", "positive")',
      'm2 = Metric("Tests", "Passing", "neutral")',
      'cols = Columns([t1, c1], 2)',
      't1 = Text("Complexity $O(n)$ with `fastPath()`.")',
      'c1 = Callout("info", "Note", "All blocks render cleanly.")',
      'tabs = Tabs([tab1, tab2], "Views")',
      'tab1 = Tab("v1", "Summary", [t1])',
      'tab2 = Tab("v2", "More", [c1])',
      'acc = Accordion([ai1], "Extra")',
      'ai1 = AccordionItem("a1", "Deep Note", [t1])',
      'steps = Steps([s1], "Plan")',
      's1 = Step("Step One", "Initialize", "done")',
      'tbl = Table("Stats", [{key: "k", label: "Name"}, {key: "v", label: "Count", type: "number"}], [{k: "A", v: 10}, {k: "B", v: 2}])',
      'ch = Chart("Trend", "line", ["T1", "T2"], [{name: "Score", values: [10, 25]}])',
      'ft = FileTree("Files", [{path: "web/src/openui/library.tsx", status: "modified", additions: 50, deletions: 2}])',
      'chk = Checklist("Checks", [{id: "c-1", label: "All green"}])',
      'svg1 = Svg("Box", "<svg viewBox=\\"0 0 40 20\\"><rect width=\\"40\\" height=\\"20\\" /></svg>")',
      'img1 = Image("Arch", "docs/arch.png", "Arch image")',
      'cmp1 = CompareImages("Diff", "docs/a.png", "docs/b.png")',
      'math1 = Math("E = mc^2", "Energy")',
      'exp = ExploreGroup("Next", [e1])',
      'e1 = ExploreButton("next-1", "Dig deeper", "More details")',
    ].join("\n");

    render(<Renderer library={showMeReactLibrary} response={combined} isStreaming={false} />);

    expect(screen.getByText("Combined Showcase")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Summary" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Deep Note/i })).toBeInTheDocument();
    expect(screen.getByText("Step One")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Count" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Trend" })).toBeInTheDocument();
    expect(screen.getByText("library.tsx")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "All green" })).toBeInTheDocument();
    expect(screen.getByTestId("svg-rendered")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Arch image" })).toBeInTheDocument();
    expect(screen.getByRole("slider", { name: /Diff comparison slider/i })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByTestId("math-rendered")).toBeInTheDocument();
    });
  });
});
