import { execFile, spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { AgentDriverIdSchema, type AgentDriverId } from "@showme/shared";
import { parseGitHubPrUrl, parsePublicWebUrl } from "./sources/index.js";

const execFileAsync = promisify(execFile);

export const DEFAULT_SHOWME_PORT = 4173;
export const SHOWME_PROTOCOL_REGISTRY_KEY = "HKCU\\Software\\Classes\\showme";

export interface ParsedShowMeProtocolUrl {
  kind: "github-pr" | "web-url";
  targetUrl: string;
  prUrl?: string;
  owner?: string;
  repo?: string;
  number?: number;
  hostname?: string;
  forceNew: boolean;
  agent?: AgentDriverId;
}

export type ExecFileRunner = (
  file: string,
  args: string[],
) => Promise<{ stdout: string; stderr: string }>;

export interface ProtocolInstallOptions {
  nodePath?: string;
  cliPath?: string;
  platform?: NodeJS.Platform;
  execFile?: ExecFileRunner;
}

export interface HandleProtocolUrlOptions {
  port?: number;
  nodePath?: string;
  cliPath?: string;
  healthCheck?: (port: number) => Promise<boolean>;
  spawnServer?: (nodePath: string, args: string[]) => void;
  openBrowser?: (url: string) => void;
  pollIntervalMs?: number;
  startupTimeoutMs?: number;
}

export function openBrowser(url: string): void {
  const platform = process.platform;
  try {
    if (platform === "win32") {
      const cmdEscapedUrl = url.replace(/&/g, "^&");
      spawn("cmd", ["/c", "start", "", cmdEscapedUrl], {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
      }).unref();
    } else if (platform === "darwin") {
      spawn("open", [url], { detached: true, stdio: "ignore" }).unref();
    } else {
      spawn("xdg-open", [url], { detached: true, stdio: "ignore" }).unref();
    }
  } catch {
    // Non-fatal: caller may still print the URL
  }
}

function resolveAllowedTarget(
  rawTarget: string,
  forceNew: boolean,
  agent?: AgentDriverId,
): ParsedShowMeProtocolUrl {
  const pr = parseGitHubPrUrl(rawTarget);
  if (pr) {
    return {
      kind: "github-pr",
      targetUrl: pr.url,
      prUrl: pr.url,
      owner: pr.owner,
      repo: pr.repo,
      number: pr.number,
      hostname: "github.com",
      forceNew,
      ...(agent ? { agent } : {}),
    };
  }

  const webUrl = parsePublicWebUrl(rawTarget);
  if (webUrl) {
    return {
      kind: "web-url",
      targetUrl: webUrl.url,
      hostname: webUrl.hostname,
      forceNew,
      ...(agent ? { agent } : {}),
    };
  }

  throw new Error(
    "Invalid showme:// target URL. Only GitHub pull request URLs and public https:// web URLs are allowed (local paths and private network addresses are blocked).",
  );
}

export function parseShowMeProtocolUrl(rawUri: string): ParsedShowMeProtocolUrl {
  const trimmed = rawUri.trim();
  if (!trimmed) {
    throw new Error("Missing showme:// URI.");
  }

  if (!/^showme:/i.test(trimmed)) {
    let protocol = "";
    try {
      protocol = new URL(trimmed).protocol;
    } catch {
      throw new Error(`Malformed showme:// URI: '${trimmed}'`);
    }
    throw new Error(`Unsupported protocol '${protocol}'. Expected 'showme:'.`);
  }

  // Form 1: Prefixed HTTPS URL, e.g. `showme://https://news.ycombinator.com/item?id=1` or `showme:https://...`
  const prefixedHttps = trimmed.match(/^showme:(?:\/\/)?(https:\/\/.+)$/i);
  if (prefixedHttps) {
    return resolveAllowedTarget(prefixedHttps[1]!, false);
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Malformed showme:// URI: '${trimmed}'`);
  }

  if (parsed.protocol !== "showme:") {
    throw new Error(`Unsupported protocol '${parsed.protocol}'. Expected 'showme:'.`);
  }

  const action = (parsed.hostname || parsed.pathname.replace(/^\/+/, "")).toLowerCase();

  // Form 2: Explicit `showme://open?url=<encoded-url>[&new=1][&agent=claude|codex]`
  if (action === "open") {
    const rawTarget = parsed.searchParams.get("url")?.trim() ?? "";
    const rawNew = parsed.searchParams.get("new")?.trim().toLowerCase();
    const forceNew = rawNew === "1" || rawNew === "true";

    const rawAgent = parsed.searchParams.get("agent")?.trim();
    let agent: AgentDriverId | undefined;
    if (rawAgent) {
      const checked = AgentDriverIdSchema.safeParse(rawAgent);
      if (!checked.success) {
        throw new Error(`Invalid showme://open 'agent' parameter '${rawAgent}'.`);
      }
      agent = checked.data;
    }

    return resolveAllowedTarget(rawTarget, forceNew, agent);
  }

  // Form 3: Replacing `https://` with `showme://` in the address bar,
  // e.g. `showme://news.ycombinator.com/item?id=123` or `showme://github.com/org/repo/pull/6510`
  const restAfterScheme = trimmed.replace(/^showme:\/\//i, "");
  if (restAfterScheme && !restAfterScheme.includes("://")) {
    const asHttps = `https://${restAfterScheme}`;
    if (parseGitHubPrUrl(asHttps) || parsePublicWebUrl(asHttps)) {
      return resolveAllowedTarget(asHttps, false);
    }
  }

  throw new Error(
    `Unsupported showme:// URI '${trimmed}'. Use 'showme://open?url=...' or replace 'https://' with 'showme://' on a public website.`,
  );
}

export function buildOpenHttpUrl(
  parsed: ParsedShowMeProtocolUrl,
  port = DEFAULT_SHOWME_PORT,
): string {
  const params = new URLSearchParams();
  params.set("url", parsed.targetUrl);
  if (parsed.forceNew) {
    params.set("new", "1");
  }
  if (parsed.agent) {
    params.set("agent", parsed.agent);
  }
  return `http://127.0.0.1:${port}/open?${params.toString()}`;
}

export async function isServerHealthy(
  port = DEFAULT_SHOWME_PORT,
  timeoutMs = 800,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  try {
    const res = await fetchImpl(`http://127.0.0.1:${port}/api/health`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return false;
    const body = (await res.json()) as { ok?: unknown } | null;
    return Boolean(body && body.ok === true);
  } catch {
    return false;
  }
}

export function buildProtocolCommand(nodePath: string, cliPath: string): string {
  return `"${nodePath}" "${cliPath}" --handle-url "%1"`;
}

function defaultExecFileRunner(): ExecFileRunner {
  return async (file, args) => {
    const { stdout, stderr } = await execFileAsync(file, args, { windowsHide: true });
    return { stdout: String(stdout ?? ""), stderr: String(stderr ?? "") };
  };
}

function defaultCliPath(): string {
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), "cli.js");
}

export async function installWindowsProtocol(
  opts: ProtocolInstallOptions = {},
): Promise<{ key: string; command: string }> {
  const platform = opts.platform ?? process.platform;
  if (platform !== "win32") {
    throw new Error(
      "show-me --install-protocol is currently supported on Windows only. On macOS/Linux, run `show-me --serve` in the background and use the GitHub userscript directly.",
    );
  }

  const nodePath = opts.nodePath ?? process.execPath;
  const cliPath = opts.cliPath ?? defaultCliPath();
  const command = buildProtocolCommand(nodePath, cliPath);
  const run = opts.execFile ?? defaultExecFileRunner();

  await run("reg.exe", [
    "add",
    SHOWME_PROTOCOL_REGISTRY_KEY,
    "/ve",
    "/d",
    "URL:ShowMe Protocol",
    "/f",
  ]);
  await run("reg.exe", [
    "add",
    SHOWME_PROTOCOL_REGISTRY_KEY,
    "/v",
    "URL Protocol",
    "/d",
    "",
    "/f",
  ]);
  await run("reg.exe", [
    "add",
    `${SHOWME_PROTOCOL_REGISTRY_KEY}\\shell\\open\\command`,
    "/ve",
    "/d",
    command,
    "/f",
  ]);

  return { key: SHOWME_PROTOCOL_REGISTRY_KEY, command };
}

export async function uninstallWindowsProtocol(
  opts: Pick<ProtocolInstallOptions, "platform" | "execFile"> = {},
): Promise<{ key: string; existed: boolean }> {
  const platform = opts.platform ?? process.platform;
  if (platform !== "win32") {
    throw new Error("show-me --uninstall-protocol is currently supported on Windows only.");
  }

  const run = opts.execFile ?? defaultExecFileRunner();
  try {
    await run("reg.exe", ["delete", SHOWME_PROTOCOL_REGISTRY_KEY, "/f"]);
    return { key: SHOWME_PROTOCOL_REGISTRY_KEY, existed: true };
  } catch (err) {
    const details =
      err instanceof Error
        ? `${err.message} ${String((err as { stderr?: unknown }).stderr ?? "")}`
        : String(err);
    if (/unable to find|cannot find/i.test(details)) {
      return { key: SHOWME_PROTOCOL_REGISTRY_KEY, existed: false };
    }
    throw err;
  }
}

export async function handleProtocolUrl(
  rawUri: string,
  opts: HandleProtocolUrlOptions = {},
): Promise<{ openUrl: string; spawnedServer: boolean }> {
  const parsed = parseShowMeProtocolUrl(rawUri);
  const port = opts.port ?? DEFAULT_SHOWME_PORT;
  const openUrl = buildOpenHttpUrl(parsed, port);
  const checkHealth = opts.healthCheck ?? ((p) => isServerHealthy(p, 600));
  const openTarget = opts.openBrowser ?? openBrowser;

  let spawnedServer = false;
  if (!(await checkHealth(port))) {
    const nodePath = opts.nodePath ?? process.execPath;
    const cliPath = opts.cliPath ?? defaultCliPath();
    const spawnArgs = [cliPath, "--serve", "--port", String(port), "--no-open"];

    if (opts.spawnServer) {
      opts.spawnServer(nodePath, spawnArgs);
    } else {
      spawn(nodePath, spawnArgs, {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
      }).unref();
    }
    spawnedServer = true;

    const pollIntervalMs = opts.pollIntervalMs ?? 150;
    const startupTimeoutMs = opts.startupTimeoutMs ?? 8000;
    const deadline = Date.now() + startupTimeoutMs;

    let ready = false;
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
      if (await checkHealth(port)) {
        ready = true;
        break;
      }
    }

    if (!ready) {
      throw new Error(
        `Timed out waiting for ShowMe server to start on http://127.0.0.1:${port}/api/health.`,
      );
    }
  }

  openTarget(openUrl);
  return { openUrl, spawnedServer };
}
