import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { AgentDriver } from "./agents/index.js";
import { formatCliHelp, formatSessionList, parseCliArgs, startShowMeServer } from "./cli.js";
import { DEFAULT_SHOWME_PORT } from "./protocol.js";
import { SessionRepository } from "./storage/index.js";

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    await fs.rm(tempDirs.pop()!, { recursive: true, force: true });
  }
});

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "showme-cli-test-"));
  tempDirs.push(dir);
  return dir;
}

function makeFakeDriver(onDispose?: () => void): AgentDriver {
  return {
    id: "claude",
    async checkAvailability() {
      return { driver: "claude", ok: true };
    },
    async startSession() {},
    async streamNode(req, onDelta) {
      const s = `root = Page("${req.title}", "Live", [], [])`;
      onDelta(s);
      return { openUiSource: s };
    },
    async streamChat(_req, onDelta) {
      onDelta("ok");
      return { content: "ok" };
    },
    async cancel() {},
    async dispose() {
      onDispose?.();
    },
  };
}

describe("show-me CLI", () => {
  it("parses PR URLs, local paths with prompts, --agent, --no-open, --list, --name, --resume, --rename, and --new flags", () => {
    const pr = parseCliArgs([
      "https://github.com/acme-dev/demo-app/pull/6443",
      "--agent",
      "codex",
      "--no-open",
      "-n",
      "demo-e2e",
      "--new",
    ]);
    expect(pr.target).toBe("https://github.com/acme-dev/demo-app/pull/6443");
    expect(pr.agent).toBe("codex");
    expect(pr.noOpen).toBe(true);
    expect(pr.name).toBe("demo-e2e");
    expect(pr.forceNew).toBe(true);

    const local = parseCliArgs(["./src/auth", "Explain", "token", "refresh", "--agent=claude"]);
    expect(local.target).toBe("./src/auth");
    expect(local.prompt).toBe("Explain token refresh");
    expect(local.agent).toBe("claude");

    expect(parseCliArgs(["--list"]).list).toBe(true);
    expect(parseCliArgs(["--resume", "demo-e2e"]).resume).toBe("demo-e2e");
    expect(parseCliArgs(["--rename", "sess_1", "my-review"]).rename).toEqual({
      idOrName: "sess_1",
      newName: "my-review",
    });

    // Default port is 4173 (portExplicit = false), explicit --port overrides
    const defaults = parseCliArgs([]);
    expect(defaults.port).toBe(DEFAULT_SHOWME_PORT);
    expect(defaults.portExplicit).toBe(false);
    expect(defaults.serve).toBe(false);

    const serveArgs = parseCliArgs(["--serve", "--port=4200"]);
    expect(serveArgs.serve).toBe(true);
    expect(serveArgs.noOpen).toBe(true);
    expect(serveArgs.port).toBe(4200);
    expect(serveArgs.portExplicit).toBe(true);

    expect(parseCliArgs(["--install-protocol"]).installProtocol).toBe(true);
    expect(parseCliArgs(["--uninstall-protocol"]).uninstallProtocol).toBe(true);
    expect(
      parseCliArgs(["--handle-url", "showme://open?url=https%3A%2F%2Fgithub.com%2Fa%2Fb%2Fpull%2F1"])
        .handleUrl,
    ).toBe("showme://open?url=https%3A%2F%2Fgithub.com%2Fa%2Fb%2Fpull%2F1");

    const help = formatCliHelp();
    expect(help).toContain("--serve");
    expect(help).toContain("--host");
    expect(help).toContain("--no-local-paths");
    expect(help).toContain("--install-protocol");
    expect(help).toContain("--uninstall-protocol");
    expect(help).toContain(String(DEFAULT_SHOWME_PORT));

    expect(() => parseCliArgs(["test", "--agent", "invalid"])).toThrow(/Invalid --agent/);
    expect(() => parseCliArgs(["--handle-url"])).toThrow(/Missing value for --handle-url/);
    expect(() => parseCliArgs(["--host"])).toThrow(/Missing value for --host/);
  });

  it("reads SHOWME_* environment defaults and lets explicit CLI flags override them", () => {
    const fromEnv = parseCliArgs(["--serve"], {
      SHOWME_HOST: "0.0.0.0",
      SHOWME_PORT: "4500",
      SHOWME_AGENT: "codex",
      SHOWME_MODEL: "gpt-5.3-codex",
      SHOWME_DISABLE_LOCAL_PATHS: "1",
    });
    expect(fromEnv.host).toBe("0.0.0.0");
    expect(fromEnv.port).toBe(4500);
    expect(fromEnv.portExplicit).toBe(true);
    expect(fromEnv.agent).toBe("codex");
    expect(fromEnv.model).toBe("gpt-5.3-codex");
    expect(fromEnv.allowLocalPaths).toBe(false);

    const overridden = parseCliArgs(
      ["--serve", "--host", "127.0.0.1", "--port", "4600", "--agent", "claude"],
      {
        SHOWME_HOST: "0.0.0.0",
        SHOWME_PORT: "4500",
        SHOWME_AGENT: "codex",
      },
    );
    expect(overridden.host).toBe("127.0.0.1");
    expect(overridden.port).toBe(4600);
    expect(overridden.agent).toBe("claude");
    expect(overridden.allowLocalPaths).toBe(true);

    expect(parseCliArgs(["--no-local-paths"]).allowLocalPaths).toBe(false);
    expect(() => parseCliArgs([], { SHOWME_AGENT: "invalid" })).toThrow(/Invalid SHOWME_AGENT/);
    expect(() => parseCliArgs([], { SHOWME_PORT: "99999" })).toThrow(/Invalid SHOWME_PORT/);
  });

  it("supports --serve background mode and falls back to an ephemeral port if the default port is busy", async () => {
    const dataDir = await makeTempDir();

    // 1. --serve starts cleanly on an explicit port with no active session
    const bgServer = await startShowMeServer({
      args: parseCliArgs(["--serve", "--port", "0"]),
      dataDir,
      driverOverride: makeFakeDriver(),
    });
    try {
      expect(bgServer.sessionId).toBeNull();
      expect(bgServer.resumed).toBe(false);
      const health = await fetch(`http://127.0.0.1:${bgServer.port}/api/health`);
      expect(health.status).toBe(200);
      expect(health.headers.get("Access-Control-Allow-Origin")).toBe("*");

      const script = await fetch(`http://127.0.0.1:${bgServer.port}/showme-github.user.js`);
      expect(script.status).toBe(200);
      expect(await script.text()).toContain("==UserScript==");
    } finally {
      await bgServer.close();
    }

    // 2. When default (non-explicit) port is already occupied, normal launch falls back to a free ephemeral port
    const blocker = net.createServer();
    await new Promise<void>((resolve) => blocker.listen(0, "127.0.0.1", () => resolve()));
    const occupiedPort = (blocker.address() as net.AddressInfo).port;
    try {
      const fallbackArgs = {
        ...parseCliArgs(["--no-open"]),
        port: occupiedPort,
        portExplicit: false,
      };
      const fallbackServer = await startShowMeServer({
        args: fallbackArgs,
        dataDir,
        driverOverride: makeFakeDriver(),
      });
      try {
        expect(fallbackServer.port).not.toBe(occupiedPort);
        expect(fallbackServer.port).toBeGreaterThan(0);
      } finally {
        await fallbackServer.close();
      }
    } finally {
      await new Promise<void>((resolve) => blocker.close(() => resolve()));
    }
  });

  it("starts a local server on a free 127.0.0.1 port with --no-open, persists, auto-resumes, supports --new, --resume, and bare show-me", async () => {
    const dataDir = await makeTempDir();
    const projectDir = await makeTempDir();
    await fs.writeFile(path.join(projectDir, "index.ts"), "export const x = 1;\n", "utf8");

    let disposed = false;
    const fakeDriver = makeFakeDriver(() => {
      disposed = true;
    });

    // 1. Initial named launch on local path
    const first = await startShowMeServer({
      args: parseCliArgs([projectDir, "-n", "my-project", "--no-open"]),
      dataDir,
      driverOverride: fakeDriver,
    });

    let firstId: string;
    try {
      expect(first.resumed).toBe(false);
      expect(first.sessionId).toBeTruthy();
      firstId = first.sessionId!;
      expect(first.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/\?session=/);
      await new Promise((r) => setTimeout(r, 30));
      const res = await fetch(`http://127.0.0.1:${first.port}/api/health`);
      expect(res.status).toBe(200);
    } finally {
      await first.close();
    }
    expect(disposed).toBe(true);

    // Verify list output formatting includes custom name + id
    const repo = new SessionRepository(dataDir);
    const listText = formatSessionList(await repo.list());
    expect(listText).toContain("my-project");
    expect(listText).toContain(firstId!);

    // 2. Re-running on same local path auto-resumes existing session
    const autoResumed = await startShowMeServer({
      args: parseCliArgs([projectDir, "--no-open"]),
      dataDir,
      driverOverride: makeFakeDriver(),
    });
    try {
      expect(autoResumed.resumed).toBe(true);
      expect(autoResumed.sessionId).toBe(firstId!);
    } finally {
      await autoResumed.close();
    }

    // 3. Passing --new creates a distinct fresh session
    const forcedNew = await startShowMeServer({
      args: parseCliArgs([projectDir, "--new", "--no-open"]),
      dataDir,
      driverOverride: makeFakeDriver(),
    });
    try {
      expect(forcedNew.resumed).toBe(false);
      expect(forcedNew.sessionId).not.toBe(firstId!);
    } finally {
      await forcedNew.close();
    }

    // 4. Explicit --resume by custom name restores the first session
    const byName = await startShowMeServer({
      args: parseCliArgs(["--resume", "my-project", "--no-open"]),
      dataDir,
      driverOverride: makeFakeDriver(),
    });
    try {
      expect(byName.resumed).toBe(true);
      expect(byName.sessionId).toBe(firstId!);
    } finally {
      await byName.close();
    }

    // 5. Bare show-me with empty dataDir starts cleanly with sessionId = null
    const emptyDataDir = await makeTempDir();
    const emptyServer = await startShowMeServer({
      args: parseCliArgs(["--no-open"]),
      dataDir: emptyDataDir,
      driverOverride: makeFakeDriver(),
    });
    try {
      expect(emptyServer.sessionId).toBeNull();
      expect(emptyServer.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/);
    } finally {
      await emptyServer.close();
    }
  });
});
