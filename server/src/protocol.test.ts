import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_SHOWME_PORT,
  SHOWME_PROTOCOL_REGISTRY_KEY,
  buildOpenHttpUrl,
  buildProtocolCommand,
  handleProtocolUrl,
  installWindowsProtocol,
  parseShowMeProtocolUrl,
  uninstallWindowsProtocol,
} from "./protocol.js";

describe("showme:// protocol handler", () => {
  it("parses valid showme://open GitHub PR URIs and builds canonical HTTP /open URLs", () => {
    const parsed = parseShowMeProtocolUrl(
      "showme://open?url=https%3A%2F%2Fgithub.com%2Facme-dev%2Fdemo-app%2Fpull%2F6443%2Ffiles&new=1&agent=codex",
    );
    expect(parsed).toEqual({
      kind: "github-pr",
      targetUrl: "https://github.com/acme-dev/demo-app/pull/6443",
      prUrl: "https://github.com/acme-dev/demo-app/pull/6443",
      owner: "acme-dev",
      repo: "demo-app",
      number: 6443,
      hostname: "github.com",
      forceNew: true,
      agent: "codex",
    });

    expect(buildOpenHttpUrl(parsed, DEFAULT_SHOWME_PORT)).toBe(
      "http://127.0.0.1:4173/open?url=https%3A%2F%2Fgithub.com%2Facme-dev%2Fdemo-app%2Fpull%2F6443&new=1&agent=codex",
    );
  });

  it("supports replacing https:// with showme:// and showme://https:// for public web pages and PRs", () => {
    expect(parseShowMeProtocolUrl("showme://news.ycombinator.com")).toEqual({
      kind: "web-url",
      targetUrl: "https://news.ycombinator.com/",
      hostname: "news.ycombinator.com",
      forceNew: false,
    });

    expect(parseShowMeProtocolUrl("showme://news.ycombinator.com/item?id=42")).toEqual({
      kind: "web-url",
      targetUrl: "https://news.ycombinator.com/item?id=42",
      hostname: "news.ycombinator.com",
      forceNew: false,
    });

    expect(parseShowMeProtocolUrl("showme://https://example.com/docs/intro")).toEqual({
      kind: "web-url",
      targetUrl: "https://example.com/docs/intro",
      hostname: "example.com",
      forceNew: false,
    });

    expect(parseShowMeProtocolUrl("showme://github.com/acme-dev/demo-app/pull/6510/files")).toEqual({
      kind: "github-pr",
      targetUrl: "https://github.com/acme-dev/demo-app/pull/6510",
      prUrl: "https://github.com/acme-dev/demo-app/pull/6510",
      owner: "acme-dev",
      repo: "demo-app",
      number: 6510,
      hostname: "github.com",
      forceNew: false,
    });
  });

  it("strictly rejects local paths, non-https URLs, localhost/private hosts, and invalid actions", () => {
    for (const badUri of [
      "",
      "http://github.com/org/repo/pull/1",
      "showme://exec?url=https%3A%2F%2Fgithub.com%2Forg%2Frepo%2Fpull%2F1",
      "showme://open?url=C%3A%2FWindows%2Fwin.ini",
      "showme://open?url=%2Fetc%2Fpasswd",
      "showme://open?url=file%3A%2F%2F%2Fetc%2Fpasswd",
      "showme://open?url=http%3A%2F%2Fexample.com%2Fplain-http",
      "showme://open?url=https%3A%2F%2F127.0.0.1%2Fsecret",
      "showme://open?url=https%3A%2F%2F192.168.1.1%2Frouter",
      "showme://localhost:4173/api/health",
      "showme://127.0.0.1/secret",
      "showme://169.254.169.254/latest/meta-data/",
      "showme://open?url=https%3A%2F%2Fgithub.com%2Forg%2Frepo%2Fpull%2F5&agent=evil",
    ]) {
      expect(() => parseShowMeProtocolUrl(badUri)).toThrow();
    }
  });

  it("writes and removes Windows HKCU registry entries via reg.exe without admin rights", async () => {
    const calls: Array<{ file: string; args: string[] }> = [];
    const execMock = vi.fn(async (file: string, args: string[]) => {
      calls.push({ file, args });
      return { stdout: "", stderr: "" };
    });

    const installed = await installWindowsProtocol({
      platform: "win32",
      nodePath: "C:\\Program Files\\nodejs\\node.exe",
      cliPath: "C:\\Projects\\ShowMe\\server\\dist\\cli.js",
      execFile: execMock,
    });

    const expectedCmd = buildProtocolCommand(
      "C:\\Program Files\\nodejs\\node.exe",
      "C:\\Projects\\ShowMe\\server\\dist\\cli.js",
    );
    expect(installed).toEqual({
      key: SHOWME_PROTOCOL_REGISTRY_KEY,
      command: expectedCmd,
    });
    expect(calls).toEqual([
      {
        file: "reg.exe",
        args: ["add", SHOWME_PROTOCOL_REGISTRY_KEY, "/ve", "/d", "URL:ShowMe Protocol", "/f"],
      },
      {
        file: "reg.exe",
        args: ["add", SHOWME_PROTOCOL_REGISTRY_KEY, "/v", "URL Protocol", "/d", "", "/f"],
      },
      {
        file: "reg.exe",
        args: [
          "add",
          `${SHOWME_PROTOCOL_REGISTRY_KEY}\\shell\\open\\command`,
          "/ve",
          "/d",
          expectedCmd,
          "/f",
        ],
      },
    ]);

    const removed = await uninstallWindowsProtocol({
      platform: "win32",
      execFile: execMock,
    });
    expect(removed).toEqual({ key: SHOWME_PROTOCOL_REGISTRY_KEY, existed: true });
    expect(calls[calls.length - 1]).toEqual({
      file: "reg.exe",
      args: ["delete", SHOWME_PROTOCOL_REGISTRY_KEY, "/f"],
    });

    // Missing key uninstall resolves cleanly with existed: false
    const missingRes = await uninstallWindowsProtocol({
      platform: "win32",
      execFile: async () => {
        throw new Error("ERROR: The system was unable to find the specified registry key or value.");
      },
    });
    expect(missingRes).toEqual({ key: SHOWME_PROTOCOL_REGISTRY_KEY, existed: false });

    // Non-Windows platforms fail with clear guidance
    await expect(installWindowsProtocol({ platform: "linux" })).rejects.toThrow(/Windows only/i);
  });

  it("reuses a healthy running server without spawning a second instance", async () => {
    const spawnServer = vi.fn();
    const openBrowser = vi.fn();

    const result = await handleProtocolUrl(
      "showme://open?url=https%3A%2F%2Fgithub.com%2Forg%2Frepo%2Fpull%2F42",
      {
        port: 4173,
        healthCheck: async () => true,
        spawnServer,
        openBrowser,
      },
    );

    expect(result.spawnedServer).toBe(false);
    expect(result.openUrl).toBe(
      "http://127.0.0.1:4173/open?url=https%3A%2F%2Fgithub.com%2Forg%2Frepo%2Fpull%2F42",
    );
    expect(spawnServer).not.toHaveBeenCalled();
    expect(openBrowser).toHaveBeenCalledWith(result.openUrl);
  });

  it("cold-starts a detached background server when stopped, waits for health, and opens browser", async () => {
    let checks = 0;
    const spawnServer = vi.fn();
    const openBrowser = vi.fn();

    const result = await handleProtocolUrl(
      "showme://open?url=https%3A%2F%2Fgithub.com%2Forg%2Frepo%2Fpull%2F99",
      {
        port: 4173,
        nodePath: "C:\\node.exe",
        cliPath: "C:\\ShowMe\\cli.js",
        pollIntervalMs: 5,
        startupTimeoutMs: 500,
        healthCheck: async () => {
          checks++;
          return checks >= 3;
        },
        spawnServer,
        openBrowser,
      },
    );

    expect(result.spawnedServer).toBe(true);
    expect(spawnServer).toHaveBeenCalledWith("C:\\node.exe", [
      "C:\\ShowMe\\cli.js",
      "--serve",
      "--port",
      "4173",
      "--no-open",
    ]);
    expect(openBrowser).toHaveBeenCalledWith(
      "http://127.0.0.1:4173/open?url=https%3A%2F%2Fgithub.com%2Forg%2Frepo%2Fpull%2F99",
    );
  });

  it("rejects malformed URIs before checking health, spawning, or opening a browser", async () => {
    const healthCheck = vi.fn(async () => false);
    const spawnServer = vi.fn();
    const openBrowser = vi.fn();

    await expect(
      handleProtocolUrl("showme://open?url=C:/Windows/win.ini", {
        healthCheck,
        spawnServer,
        openBrowser,
      }),
    ).rejects.toThrow(/Only GitHub pull request URLs and public https:\/\/ web URLs/i);

    expect(healthCheck).not.toHaveBeenCalled();
    expect(spawnServer).not.toHaveBeenCalled();
    expect(openBrowser).not.toHaveBeenCalled();
  });
});
