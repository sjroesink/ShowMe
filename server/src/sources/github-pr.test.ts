import { describe, expect, it, vi } from "vitest";
import {
  loadGitHubPrSource,
  parseGitHubPrUrl,
  parseUnifiedDiffByFile,
} from "./github-pr.js";
import type { CommandExecutor } from "./types.js";

describe("GitHub PR source loader", () => {
  it("parses valid GitHub PR URLs and rejects non-PR URLs", () => {
    expect(
      parseGitHubPrUrl("https://github.com/acme-dev/demo-app/pull/6443/files"),
    ).toEqual({
      url: "https://github.com/acme-dev/demo-app/pull/6443",
      owner: "acme-dev",
      repo: "demo-app",
      number: 6443,
    });

    expect(parseGitHubPrUrl("https://github.com/acme-dev/demo-app/issues/12")).toBeNull();
    expect(parseGitHubPrUrl("./src/auth")).toBeNull();
  });

  it("splits unified diff output per file path", () => {
    const rawDiff = [
      "diff --git a/src/auth.ts b/src/auth.ts",
      "index 111..222 100644",
      "--- a/src/auth.ts",
      "+++ b/src/auth.ts",
      "@@ -1,2 +1,3 @@",
      "+export const auth = true;",
      "diff --git a/src/db.ts b/src/db.ts",
      "index 333..444 100644",
      "@@ -1 +1 @@",
      "-old",
      "+new",
    ].join("\n");

    const map = parseUnifiedDiffByFile(rawDiff);
    expect(map.size).toBe(2);
    expect(map.get("src/auth.ts")).toContain("+export const auth = true;");
    expect(map.get("src/db.ts")).toContain("+new");
  });

  it("loads Stage 1 metadata immediately and serves targeted file diffs after Stage 2", async () => {
    let resolveDiff!: (val: { stdout: string; stderr: string; exitCode: number }) => void;
    const diffDeferred = new Promise<{ stdout: string; stderr: string; exitCode: number }>(
      (res) => {
        resolveDiff = res;
      },
    );

    const executor: CommandExecutor = {
      exec: vi.fn(async (_cmd, args) => {
        if (args[1] === "view") {
          return {
            exitCode: 0,
            stderr: "",
            stdout: JSON.stringify({
              title: "Auth middleware refactor",
              body: "Moves token verification into middleware.",
              state: "OPEN",
              author: { login: "sander" },
              baseRefName: "main",
              headRefName: "feat/auth",
              additions: 55,
              deletions: 12,
              changedFiles: 2,
              files: [
                { path: "src/auth.ts", additions: 40, deletions: 10 },
                { path: "src/db.ts", additions: 15, deletions: 2 },
              ],
            }),
          };
        }
        return diffDeferred;
      }),
    };

    const statuses: string[] = [];
    const loaded = await loadGitHubPrSource(
      "https://github.com/acme-dev/demo-app/pull/6443",
      {
        executor,
        onStage2Change: (s) => statuses.push(s),
      },
    );

    // Stage 1 is already ready while Stage 2 is still in flight
    expect(loaded.title).toBe("PR #6443: Auth middleware refactor");
    expect(loaded.metadata.kind).toBe("github-pr");
    expect(loaded.stage1PromptContext).toContain("src/auth.ts (+40 / -10)");
    expect(statuses).toEqual(["loading"]);

    // Resolve Stage 2 diff
    resolveDiff({
      exitCode: 0,
      stderr: "",
      stdout: [
        "diff --git a/src/auth.ts b/src/auth.ts",
        "+verifyJwt();",
        "diff --git a/src/db.ts b/src/db.ts",
        "+migrate();",
      ].join("\n"),
    });

    const drilldown = await loaded.getDrilldownContext({
      title: "Auth Middleware",
      filePaths: ["src/auth.ts"],
    });
    expect(statuses).toEqual(["loading", "ready"]);
    expect(drilldown).toContain("+verifyJwt();");
    expect(drilldown).not.toContain("+migrate();");
    expect(drilldown).toContain("Other PR files");
  });

  it("reports actionable errors when gh is missing or unauthenticated", async () => {
    const missingGh: CommandExecutor = {
      exec: async () => ({ stdout: "", stderr: "spawn gh ENOENT", exitCode: 1, notFound: true }),
    };

    await expect(
      loadGitHubPrSource("https://github.com/org/repo/pull/1", { executor: missingGh }),
    ).rejects.toThrow(/gh auth login/i);

    const authErr: CommandExecutor = {
      exec: async () => ({ stdout: "", stderr: "HTTP 401: Bad credentials", exitCode: 1 }),
    };

    await expect(
      loadGitHubPrSource("https://github.com/org/repo/pull/1", { executor: authErr }),
    ).rejects.toThrow(/gh auth login/i);
  });
});
