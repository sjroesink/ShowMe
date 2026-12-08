import { Renderer } from "@openuidev/react-lang";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useShowMeStore } from "../store/session-store";
import { showMeReactLibrary } from "./library";
import { compareTableValues, parseSortableNumber } from "./TableView";

beforeEach(() => {
  useShowMeStore.getState().reset();
  window.localStorage.clear();
});

describe("Rich UI Layout & Interactive Containers", () => {
  it("switches tabs, handles streaming partial tabs, and auto-reveals a tab on comment highlight", () => {
    const partial = [
      'root = Page("Tabs Test", "", [], [t])',
      't = Tabs([tab1], "Layers")',
      'tab1 = Tab("fe", "Frontend", [c1], "1")',
      'c1 = Callout("info", "Frontend Note", "React UI")',
    ].join("\n");

    const { rerender } = render(
      <Renderer library={showMeReactLibrary} response={partial} isStreaming={true} />,
    );

    expect(screen.getByRole("tab", { name: /Frontend/i })).toHaveAttribute("aria-selected", "true");

    const full = [
      'root = Page("Tabs Test", "", [], [t])',
      't = Tabs([tab1, tab2], "Layers")',
      'tab1 = Tab("fe", "Frontend", [c1], "1")',
      'c1 = Callout("info", "Frontend Note", "React UI")',
      'tab2 = Tab("be", "Backend", [c2], "2")',
      'c2 = Callout("warning", "Backend Note", "Hono API")',
    ].join("\n");

    rerender(<Renderer library={showMeReactLibrary} response={full} isStreaming={false} />);

    const feTab = screen.getByRole("tab", { name: /Frontend/i });
    const beTab = screen.getByRole("tab", { name: /Backend/i });
    expect(feTab).toHaveAttribute("aria-selected", "true");
    expect(beTab).toHaveAttribute("aria-selected", "false");
    expect(document.querySelector('[data-tab-panel="be"]')).toHaveAttribute("hidden");

    // Clicking Backend switches tabs
    fireEvent.click(beTab);
    expect(beTab).toHaveAttribute("aria-selected", "true");
    expect(document.querySelector('[data-tab-panel="be"]')).not.toHaveAttribute("hidden");

    // Switch back to Frontend, then highlight a CommentableBlock inside Backend -> auto-reveals Backend tab
    fireEvent.click(feTab);
    expect(beTab).toHaveAttribute("aria-selected", "false");

    const hiddenBlock = document.querySelector('[data-tab-panel="be"] [data-block-id]');
    const hiddenBlockId = hiddenBlock?.getAttribute("data-block-id");
    expect(hiddenBlockId).toBeTruthy();

    act(() => {
      useShowMeStore.setState({ highlightedBlockId: hiddenBlockId! });
    });

    expect(beTab).toHaveAttribute("aria-selected", "true");
    expect(document.querySelector('[data-tab-panel="be"]')).not.toHaveAttribute("hidden");
  });

  it("toggles Accordion items, respects defaultOpen, and auto-expands on comment highlight", () => {
    const prog = [
      'root = Page("Accordion Test", "", [], [acc])',
      'acc = Accordion([a1, a2], "Edge Cases")',
      'a1 = AccordionItem("open-item", "Already Open", [c1], "Shown first", "info", true)',
      'c1 = Callout("info", "Visible Detail", "Expanded initially")',
      'a2 = AccordionItem("closed-item", "Hidden Edge Case", [c2], "Collapsed initially", "high", false)',
      'c2 = Callout("danger", "Race Condition", "Needs Redis lock")',
    ].join("\n");

    render(<Renderer library={showMeReactLibrary} response={prog} isStreaming={false} />);

    const openBtn = screen.getByRole("button", { name: /Already Open/i });
    const closedBtn = screen.getByRole("button", { name: /Hidden Edge Case/i });
    expect(openBtn).toHaveAttribute("aria-expanded", "true");
    expect(closedBtn).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(closedBtn);
    expect(closedBtn).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(closedBtn);
    expect(closedBtn).toHaveAttribute("aria-expanded", "false");

    const nestedBlockId = document
      .querySelector('[data-accordion-panel="closed-item"] [data-block-id]')
      ?.getAttribute("data-block-id");
    expect(nestedBlockId).toBeTruthy();

    act(() => {
      useShowMeStore.setState({ highlightedBlockId: nestedBlockId! });
    });

    expect(closedBtn).toHaveAttribute("aria-expanded", "true");
  });

  it("renders Columns and Steps walkthroughs", () => {
    const prog = [
      'root = Page("Flow", "", [], [cols, steps])',
      'cols = Columns([t1, t2], 2)',
      't1 = Text("Left side")',
      't2 = Text("Right side")',
      'steps = Steps([s1, s2], "Lifecycle")',
      's1 = Step("Parse token", "Reads Authorization header", "done")',
      's2 = Step("Verify signature", "Checks RS256 key", "warning", [t2])',
    ].join("\n");

    render(<Renderer library={showMeReactLibrary} response={prog} isStreaming={false} />);

    expect(document.querySelector('[data-columns="2"]')).not.toBeNull();
    expect(screen.getByText("Left side")).toBeInTheDocument();
    expect(screen.getByText("Parse token")).toBeInTheDocument();
    expect(screen.getByText("Verify signature")).toBeInTheDocument();
  });
});

describe("Rich UI Data Components (Table, Chart, FileTree, Checklist)", () => {
  it("parses sortable numeric values and compares severity badges accurately", () => {
    expect(parseSortableNumber("+420 / -118")).toBe(420);
    expect(parseSortableNumber("1.5 KB")).toBe(1536);
    expect(parseSortableNumber("250ms")).toBe(250);
    expect(compareTableValues("low", "critical", "badge")).toBeLessThan(0);
    expect(compareTableValues("high", "medium", "badge")).toBeGreaterThan(0);
  });

  it("sorts Table columns numerically and by severity, and filters rows with live search", () => {
    const prog = [
      'root = Page("Tables", "", [], [tbl])',
      'tbl = Table("Benchmarks", [{key: "name", label: "Module", type: "code"}, {key: "delta", label: "Delta", type: "number"}, {key: "risk", label: "Risk", type: "badge"}], [{name: "auth.ts", delta: "+420", risk: "critical"}, {name: "cache.ts", delta: "+12", risk: "low"}, {name: "db.ts", delta: "+95", risk: "medium"}], "Impact summary", true)',
    ].join("\n");

    const { container } = render(
      <Renderer library={showMeReactLibrary} response={prog} isStreaming={false} />,
    );

    const getModuleOrder = () =>
      Array.from(container.querySelectorAll("tbody tr td:first-child")).map((td) =>
        td.textContent?.trim(),
      );

    expect(getModuleOrder()).toEqual(["auth.ts", "cache.ts", "db.ts"]);

    // Click Delta -> ascending numeric (+12, +95, +420)
    const deltaBtn = screen.getByRole("button", { name: "Delta" });
    fireEvent.click(deltaBtn);
    expect(deltaBtn.closest("th")).toHaveAttribute("aria-sort", "ascending");
    expect(getModuleOrder()).toEqual(["cache.ts", "db.ts", "auth.ts"]);

    // Click Delta again -> descending (+420, +95, +12)
    fireEvent.click(deltaBtn);
    expect(deltaBtn.closest("th")).toHaveAttribute("aria-sort", "descending");
    expect(getModuleOrder()).toEqual(["auth.ts", "db.ts", "cache.ts"]);

    // Click Risk -> ascending severity (low, medium, critical)
    const riskBtn = screen.getByRole("button", { name: "Risk" });
    fireEvent.click(riskBtn);
    expect(getModuleOrder()).toEqual(["cache.ts", "db.ts", "auth.ts"]);

    // Filter rows
    const search = screen.getByRole("searchbox", { name: /Filter Benchmarks/i });
    fireEvent.change(search, { target: { value: "cache" } });
    expect(getModuleOrder()).toEqual(["cache.ts"]);

    // Empty state
    fireEvent.change(search, { target: { value: "nonexistent" } });
    expect(screen.getByText(/No matching rows/i)).toBeInTheDocument();
  });

  it("renders bar, line, area, horizontal-bar, and donut Charts with hover tooltips", () => {
    const prog = [
      'root = Page("Charts", "", [], [c1, c2, c3])',
      'c1 = Chart("Latency", "bar", ["Cold", "Warm"], [{name: "p95", values: [42, 8], tone: "accent"}], "ms", false, "Lower is better")',
      'c2 = Chart("Throughput", "area", ["v1", "v2"], [{name: "rps", values: [120, 340], tone: "positive"}], "req/s")',
      'c3 = Chart("Diff Split", "donut", ["Server", "Web"], [{name: "Lines", values: [75, 25]}], "LOC")',
    ].join("\n");

    render(<Renderer library={showMeReactLibrary} response={prog} isStreaming={false} />);

    expect(screen.getByRole("img", { name: "Latency" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Throughput" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Diff Split" })).toBeInTheDocument();
    expect(screen.getByText(/75 LOC \(75%\)/)).toBeInTheDocument();

    const barEl = screen.getByLabelText("Cold - p95: 42 ms");
    fireEvent.mouseEnter(barEl);
    expect(screen.getAllByTestId("chart-tooltip")[0]).toHaveTextContent("Cold (p95): 42 ms");
  });

  it("renders collapsible FileTree with diff stats and persists Checklist state in localStorage", () => {
    useShowMeStore.setState({
      session: {
        id: "sess-1",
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
      'root = Page("Tree & Checks", "", [], [ft, cl])',
      'ft = FileTree("Impacted Files", [{path: "src/auth/jwt.ts", status: "modified", additions: 24, deletions: 5, annotation: "JWT verify"}, {path: "src/auth/refresh.ts", status: "added", additions: 80, deletions: 0}])',
      'cl = Checklist("Review Checklist", [{id: "chk-1", label: "Check token expiry", severity: "high"}, {id: "chk-2", label: "Verify tests", checked: true}])',
    ].join("\n");

    const { unmount } = render(
      <Renderer library={showMeReactLibrary} response={prog} isStreaming={false} />,
    );

    // FileTree folder collapse/expand
    expect(screen.getByText("jwt.ts")).toBeInTheDocument();
    expect(screen.getByText("+24")).toBeInTheDocument();
    const authFolderBtn = screen.getByRole("button", { name: "auth" });
    fireEvent.click(authFolderBtn);
    expect(screen.queryByText("jwt.ts")).not.toBeInTheDocument();
    fireEvent.click(authFolderBtn);
    expect(screen.getByText("jwt.ts")).toBeInTheDocument();

    // Checklist toggling & localStorage persistence
    expect(screen.getByTestId("checklist-progress")).toHaveTextContent("1 / 2");
    const chk1 = screen.getByRole("checkbox", { name: /Check token expiry/i });
    expect(chk1).not.toBeChecked();
    fireEvent.click(chk1);
    expect(chk1).toBeChecked();
    expect(screen.getByTestId("checklist-progress")).toHaveTextContent("2 / 2");

    // Remount -> restored from localStorage
    unmount();
    render(<Renderer library={showMeReactLibrary} response={prog} isStreaming={false} />);
    expect(screen.getByRole("checkbox", { name: /Check token expiry/i })).toBeChecked();
    expect(screen.getByTestId("checklist-progress")).toHaveTextContent("2 / 2");
  });
});
