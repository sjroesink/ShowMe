import { createParser } from "@openuidev/lang-core";
import { describe, expect, it } from "vitest";
import {
  OPENUI_COMPONENT_NAMES,
  buildOpenUiSystemPrompt,
  showMePromptLibrary,
} from "./openui-catalog.js";

describe("shared OpenUI component catalog", () => {
  it("generates a deterministic OpenUI Lang prompt covering all registered components", () => {
    const promptA = buildOpenUiSystemPrompt({ mode: "overview" });
    const promptB = buildOpenUiSystemPrompt({ mode: "overview" });

    expect(promptA).toBe(promptB);
    for (const name of OPENUI_COMPONENT_NAMES) {
      expect(promptA).toContain(name);
    }
    expect(promptA).toContain("ExploreButton");
    expect(promptA).toContain("CodeDiff");
    expect(promptA).toContain("Diagram");
    expect(promptA).toContain("Table");
    expect(promptA).toContain("Tabs");
    expect(promptA).toContain("Svg");
    expect(promptA).toContain("Image");
    expect(promptA).toContain("CompareImages");
    expect(promptA).toContain("Chart");
    expect(promptA).toContain("FileTree");
    expect(promptA).toContain("Checklist");
    expect(promptA).toContain("Math");
    expect(promptA).toContain("strictly read-only");
  });

  it("differentiates overview vs drilldown guidance", () => {
    const overview = buildOpenUiSystemPrompt({ mode: "overview" });
    const drilldown = buildOpenUiSystemPrompt({ mode: "drilldown" });
    expect(overview).not.toBe(drilldown);
    expect(drilldown).toContain("drill-down");
  });

  it("parses a legacy OpenUI Lang program using the original 16 components", () => {
    const parser = createParser(showMePromptLibrary.toJSONSchema());
    const program = [
      'root = Page("PR #6443", "Auth cleanup", [b1], [diff1, exp])',
      'b1 = RiskBadge("high", "Auth")',
      'diff1 = CodeDiff("Middleware update", "src/auth.ts", "ts", "+ verifyJwt(req)")',
      'exp = ExploreGroup("Dig Deeper", [e1])',
      'e1 = ExploreButton("token-refresh", "Token Refresh", "Inspect rotation logic", "Check race conditions", ["src/refresh.ts"])',
    ].join("\n");

    const parsed = parser.parse(program);
    expect(parsed.meta.errors).toEqual([]);
    expect(parsed.root?.typeName).toBe("Page");
    expect(parsed.root?.props.title).toBe("PR #6443");
  });

  it("parses a rich UI OpenUI Lang program covering all new layout, data, visual, and math components", () => {
    const parser = createParser(showMePromptLibrary.toJSONSchema());
    const program = [
      'root = Page("Rich UI Showcase", "All extended blocks", [b1], [tabs1, acc1, cols1, steps1, tbl1, chart1, tree1, chk1, svg1, img1, cmp1, math1])',
      'b1 = RiskBadge("low", "Safe")',
      'tabs1 = Tabs([tabA, tabB], "Perspectives", "tab-a")',
      'tabA = Tab("tab-a", "Overview", [txtA], "1")',
      'txtA = Text("Inline formula $O(n \\\\log n)$ and `verifyJwt()`.")',
      'tabB = Tab("tab-b", "Details", [txtB])',
      'txtB = Text("Secondary view")',
      'acc1 = Accordion([accItem1], "Edge Cases")',
      'accItem1 = AccordionItem("edge-1", "Token Replay", [txtB], "Redis lock details", "high", false)',
      'cols1 = Columns([txtA, txtB], 2)',
      'steps1 = Steps([step1], "Request Lifecycle")',
      'step1 = Step("Validate JWT", "Checks signature and expiry", "done", [txtA])',
      'tbl1 = Table("Benchmarks", [{key: "name", label: "Case", type: "text"}, {key: "ms", label: "Latency", type: "number", align: "right"}, {key: "risk", label: "Risk", type: "badge"}], [{name: "Cold", ms: 42, risk: "low"}, {name: "Warm", ms: 8, risk: "medium"}], "Latency comparison", true, "ms", "asc")',
      'chart1 = Chart("Latency", "bar", ["Cold", "Warm"], [{name: "p95", values: [42, 8], tone: "accent"}], "ms", false, "Lower is better")',
      'tree1 = FileTree("Touched Files", [{path: "src/auth/jwt.ts", status: "modified", additions: 24, deletions: 5, annotation: "Verify aud"}])',
      'chk1 = Checklist("Review Checks", [{id: "chk-tests", label: "Unit tests pass", detail: "Run `npm test`", checked: false, severity: "high"}])',
      'svg1 = Svg("Packet Layout", "<svg viewBox=\\"0 0 100 40\\"><rect width=\\"100\\" height=\\"40\\" /></svg>", "Header bytes", "light")',
      'img1 = Image("Architecture", "docs/arch.png", "System architecture diagram", "From docs", "16:9")',
      'cmp1 = CompareImages("UI Polish", "docs/before.png", "docs/after.png", "Before", "After", "Header spacing fix")',
      'math1 = Math("\\\\sum_{i=1}^{n} x_i", "Summation", "Total across n items")',
    ].join("\n");

    const parsed = parser.parse(program);
    expect(parsed.meta.errors).toEqual([]);
    expect(parsed.root?.typeName).toBe("Page");
    expect(Array.isArray(parsed.root?.props.sections)).toBe(true);
    expect(parsed.root?.props.sections).toHaveLength(12);
  });
});
