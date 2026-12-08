import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  LocalPathsDisabledError,
  loadFreeformPromptSource,
  loadLocalPathSource,
  resolveAndLoadSource,
} from "./index.js";

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

async function makeTempFixture(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "showme-fixture-"));
  tempDirs.push(dir);
  await fs.mkdir(path.join(dir, "src"), { recursive: true });
  await fs.mkdir(path.join(dir, "node_modules", "pkg"), { recursive: true });
  await fs.mkdir(path.join(dir, ".git"), { recursive: true });
  await fs.writeFile(path.join(dir, "README.md"), "# Fixture App\nHello world\n", "utf8");
  await fs.writeFile(path.join(dir, "src", "auth.ts"), "export function login() { return true; }\n", "utf8");
  await fs.writeFile(path.join(dir, "node_modules", "pkg", "index.js"), "ignored\n", "utf8");
  await fs.writeFile(path.join(dir, ".git", "HEAD"), "ref: refs/heads/main\n", "utf8");
  return dir;
}

describe("Local path and freeform prompt source loaders", () => {
  it("walks a directory while ignoring .git and node_modules and loads targeted drill-down files", async () => {
    const dir = await makeTempFixture();
    const loaded = await loadLocalPathSource(dir, { prompt: "Explain auth" });

    expect(loaded.metadata.kind).toBe("local-path");
    if (loaded.metadata.kind === "local-path") {
      expect(loaded.metadata.isDirectory).toBe(true);
      expect(loaded.metadata.fileCount).toBe(2);
    }
    expect(loaded.stage1PromptContext).toContain("src/auth.ts");
    expect(loaded.stage1PromptContext).not.toContain("node_modules");
    expect(loaded.stage1PromptContext).not.toContain(".git/HEAD");

    const drill = await loaded.getDrilldownContext({
      title: "Auth logic",
      filePaths: ["src/auth.ts"],
    });
    expect(drill).toContain("export function login()");
  });

  it("loads a single file target directly", async () => {
    const dir = await makeTempFixture();
    const filePath = path.join(dir, "src", "auth.ts");
    const loaded = await loadLocalPathSource(filePath);
    expect(loaded.metadata.kind).toBe("local-path");
    expect(loaded.stage1PromptContext).toContain("export function login()");
  });

  it("fails clearly on a non-existent local path", async () => {
    await expect(loadLocalPathSource("./does-not-exist-xyz")).rejects.toThrow(/not found/i);
  });

  it("normalizes freeform prompts cleanly", async () => {
    const direct = loadFreeformPromptSource("Explain OAuth PKCE");
    expect(direct.metadata.kind).toBe("prompt");
    expect(direct.stage1PromptContext).toContain("Explain OAuth PKCE");

    const viaResolver = await resolveAndLoadSource({ target: "Explain OAuth PKCE" });
    expect(viaResolver.metadata.kind).toBe("prompt");
  });

  it("rejects local filesystem paths when allowLocalPaths is false and isolates freeform prompts in the sandbox directory", async () => {
    const dir = await makeTempFixture();

    await expect(
      resolveAndLoadSource({ target: dir, allowLocalPaths: false }),
    ).rejects.toBeInstanceOf(LocalPathsDisabledError);

    await expect(
      resolveAndLoadSource({ target: "./README.md", cwd: dir, allowLocalPaths: false }),
    ).rejects.toBeInstanceOf(LocalPathsDisabledError);

    await expect(
      resolveAndLoadSource({ target: "/etc/passwd", allowLocalPaths: false }),
    ).rejects.toBeInstanceOf(LocalPathsDisabledError);

    const promptRes = await resolveAndLoadSource({
      target: "Explain Raft consensus",
      cwd: dir,
      allowLocalPaths: false,
    });
    expect(promptRes.metadata.kind).toBe("prompt");
    expect(promptRes.workingDirectory).toContain("showme-web-sandbox");
    expect(promptRes.workingDirectory).not.toBe(dir);
  });

  it("discovers repository images separately from text files and includes them in stage-1 context", async () => {
    const dir = await makeTempFixture();
    await fs.mkdir(path.join(dir, "docs"), { recursive: true });
    await fs.writeFile(path.join(dir, "docs", "architecture.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    await fs.writeFile(path.join(dir, "docs", "flow.webp"), Buffer.from([0x52, 0x49, 0x46, 0x46]));

    const loaded = await loadLocalPathSource(dir);
    expect(loaded.metadata.kind).toBe("local-path");
    if (loaded.metadata.kind === "local-path") {
      // Raster images stay excluded from text-file count
      expect(loaded.metadata.fileCount).toBe(2);
    }
    expect(loaded.stage1PromptContext).toContain("Repository Images (usable in Image / CompareImages)");
    expect(loaded.stage1PromptContext).toContain("docs/architecture.png");
    expect(loaded.stage1PromptContext).toContain("docs/flow.webp");
  });
});
