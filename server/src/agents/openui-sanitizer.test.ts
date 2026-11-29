import { describe, expect, it } from "vitest";
import { OpenUiStreamSanitizer, normalizeAgentError } from "./openui-sanitizer.js";
import { resolveAgentDriver } from "./index.js";
import type { CommandExecutor } from "../sources/index.js";

describe("OpenUiStreamSanitizer", () => {
  it("strips split opening/closing markdown fences incrementally", () => {
    const sanitizer = new OpenUiStreamSanitizer();
    const chunks = [
      "``",
      "`openui-lang\n",
      'root = Page("Title", "Sub", [], [t1])\n',
      't1 = Text("Hello")\n',
      "``",
      "`\n",
    ];

    let streamed = "";
    for (const c of chunks) {
      streamed += sanitizer.push(c);
    }
    streamed += sanitizer.flush();

    expect(streamed).toBe('root = Page("Title", "Sub", [], [t1])\nt1 = Text("Hello")');
    expect(sanitizer.getFullText()).toBe(streamed);
  });

  it("strips brief accidental prose before root = Page(...)", () => {
    const sanitizer = new OpenUiStreamSanitizer();
    let out = "";
    out += sanitizer.push("Sure, here is the overview:\n\n");
    out += sanitizer.push('root = Page("PR #1", "", [], [])');
    out += sanitizer.flush();
    expect(out).toBe('root = Page("PR #1", "", [], [])');
  });

  it("preserves single backticks used for inline code inside OpenUI strings across chunks", () => {
    const sanitizer = new OpenUiStreamSanitizer();
    const chunks = [
      'root = Page("Fix", "", [], [t1])\n',
      't1 = Text("Calls `',
      "useBlocker(fn)` inside `",
      'Suspense` tree.")',
    ];
    let out = "";
    for (const c of chunks) {
      out += sanitizer.push(c);
    }
    out += sanitizer.flush();
    expect(out).toBe(
      'root = Page("Fix", "", [], [t1])\nt1 = Text("Calls `useBlocker(fn)` inside `Suspense` tree.")',
    );
  });

  it("normalizes missing executable and auth errors clearly", () => {
    expect(normalizeAgentError("claude", new Error("spawn claude ENOENT")).message).toContain(
      "--agent",
    );
    expect(normalizeAgentError("codex", new Error("401 Unauthorized")).message).toContain(
      "authentication failed",
    );
  });
});

describe("resolveAgentDriver", () => {
  it("falls back to codex when claude is missing and no explicit flag is passed", async () => {
    const executor: CommandExecutor = {
      exec: async (cmd) =>
        cmd === "codex"
          ? { stdout: "codex-cli 0.172.0", stderr: "", exitCode: 0 }
          : { stdout: "", stderr: "ENOENT", exitCode: 1, notFound: true },
    };

    const resolved = await resolveAgentDriver(undefined, {
      claude: { executor },
      codex: { executor },
    });
    expect(resolved.driver.id).toBe("codex");
    expect(resolved.availability.version).toBe("codex-cli 0.172.0");
  });

  it("throws an actionable error suggesting the alternate driver when preferred is missing", async () => {
    const executor: CommandExecutor = {
      exec: async () => ({ stdout: "", stderr: "ENOENT", exitCode: 1, notFound: true }),
    };

    await expect(
      resolveAgentDriver("claude", { claude: { executor } }),
    ).rejects.toThrow(/--agent codex/);
  });
});
