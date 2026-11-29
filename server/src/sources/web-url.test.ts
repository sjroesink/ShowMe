import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  extractReadableFromHtml,
  isPrivateIpAddress,
  loadWebUrlSource,
  parsePublicWebUrl,
} from "./web-url.js";

describe("web-url source validator and loader", () => {
  it("accepts public https:// URLs and rejects http, credentials, localhost, single-label hosts, and private IPs", () => {
    expect(parsePublicWebUrl("https://news.ycombinator.com/item?id=123#comments")).toEqual({
      url: "https://news.ycombinator.com/item?id=123",
      hostname: "news.ycombinator.com",
    });

    for (const blocked of [
      "",
      "http://news.ycombinator.com",
      "file:///etc/passwd",
      "C:\\Windows\\win.ini",
      "https://user:pass@example.com/secret",
      "https://localhost:4173/api/health",
      "https://foo.localhost/test",
      "https://printer.local/status",
      "https://metadata.internal/latest",
      "https://intranet/dashboard",
      "https://127.0.0.1/secret",
      "https://10.0.0.5/internal",
      "https://172.16.0.1/internal",
      "https://192.168.1.1/router",
      "https://169.254.169.254/latest/meta-data/",
      "https://[::1]/secret",
      "https://[::ffff:127.0.0.1]/secret",
    ]) {
      expect(parsePublicWebUrl(blocked)).toBeNull();
    }

    expect(isPrivateIpAddress("93.184.216.34")).toBe(false);
    expect(isPrivateIpAddress("127.0.0.1")).toBe(true);
    expect(isPrivateIpAddress("fc00::1")).toBe(true);
    expect(isPrivateIpAddress("fe80::1")).toBe(true);
  });

  it("extracts readable text and title from HTML while stripping scripts and styles", () => {
    const html = `
      <!doctype html>
      <html>
        <head>
          <title>Hacker News &amp; Tech</title>
          <style>body { color: red; }</style>
        </head>
        <body>
          <script>alert("ignore me")</script>
          <h1>Top Stories</h1>
          <p>First story about <b>ShowMe</b> &quot;OpenUI&quot;.</p>
        </body>
      </html>
    `;
    const extracted = extractReadableFromHtml(html);
    expect(extracted.title).toBe("Hacker News & Tech");
    expect(extracted.text).toContain("Top Stories");
    expect(extracted.text).toContain('First story about ShowMe "OpenUI".');
    expect(extracted.text).not.toContain("alert(");
    expect(extracted.text).not.toContain("color: red");
  });

  it("loads a public web page into an isolated sandbox directory with untrusted-content delimiters", async () => {
    const tmpSandbox = await fs.mkdtemp(path.join(os.tmpdir(), "showme-web-sandbox-test-"));
    try {
      const fetchMock = vi.fn(async () => {
        return new Response(
          "<html><head><title>Example Article</title></head><body><main><p>Deep dive into QUIC congestion control.</p></main></body></html>",
          {
            status: 200,
            headers: { "Content-Type": "text/html; charset=utf-8" },
          },
        );
      });

      const loaded = await loadWebUrlSource("https://example.com/quic", {
        prompt: "Focus on congestion control",
        fetchImpl: fetchMock as unknown as typeof fetch,
        dnsLookup: async () => [{ address: "93.184.216.34", family: 4 }],
        sandboxDir: tmpSandbox,
      });

      expect(loaded.title).toBe("Example Article");
      expect(loaded.metadata).toEqual({
        kind: "web-url",
        url: "https://example.com/quic",
        hostname: "example.com",
        title: "Example Article",
        contentType: "text/html",
        prompt: "Focus on congestion control",
      });
      expect(loaded.workingDirectory).toBe(tmpSandbox);
      expect(loaded.stage1PromptContext).toContain("<<<UNTRUSTED_WEB_PAGE_CONTENT>>>");
      expect(loaded.stage1PromptContext).toContain("Deep dive into QUIC congestion control.");

      const drill = await loaded.getDrilldownContext({
        title: "Congestion Control",
        focusHint: "QUIC",
      });
      expect(drill).toContain("Deep dive into QUIC congestion control.");
    } finally {
      await fs.rm(tmpSandbox, { recursive: true, force: true });
    }
  });

  it("blocks DNS resolving to private IPs and redirects to private/non-https URLs", async () => {
    const fetchMock = vi.fn();

    await expect(
      loadWebUrlSource("https://rebind.example.com/secret", {
        fetchImpl: fetchMock as unknown as typeof fetch,
        dnsLookup: async () => [{ address: "169.254.169.254", family: 4 }],
      }),
    ).rejects.toThrow(/private\/loopback/i);
    expect(fetchMock).not.toHaveBeenCalled();

    const redirectFetch = vi.fn(async () => {
      return new Response(null, {
        status: 302,
        headers: { Location: "http://127.0.0.1:4173/api/health" },
      });
    });

    await expect(
      loadWebUrlSource("https://example.com/bounce", {
        fetchImpl: redirectFetch as unknown as typeof fetch,
        dnsLookup: async () => [{ address: "93.184.216.34", family: 4 }],
      }),
    ).rejects.toThrow(/Blocked redirect/i);
  });
});
