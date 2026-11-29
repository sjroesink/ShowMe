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
    expect(promptA).toContain("strictly read-only");
  });

  it("differentiates overview vs drilldown guidance", () => {
    const overview = buildOpenUiSystemPrompt({ mode: "overview" });
    const drilldown = buildOpenUiSystemPrompt({ mode: "drilldown" });
    expect(overview).not.toBe(drilldown);
    expect(drilldown).toContain("drill-down");
  });

  it("parses a valid OpenUI Lang program using the shared catalog schema", () => {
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
});
