#!/usr/bin/env node
import fs from "node:fs";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import {
  AgentDriverIdSchema,
  SHOWME_VERSION,
  type AgentDriverId,
  type SessionSummary,
} from "@showme/shared";
import { resolveAgentDriver, type AgentDriver } from "./agents/index.js";
import { createApp } from "./app.js";
import {
  DEFAULT_SHOWME_PORT,
  handleProtocolUrl,
  installWindowsProtocol,
  isServerHealthy,
  openBrowser,
  uninstallWindowsProtocol,
} from "./protocol.js";
import {
  SessionManager,
  ShowMeSession,
  buildSourcePlaceholder,
  type LazyDriverFactory,
} from "./session-store.js";
import { resolveAndLoadSource } from "./sources/index.js";
import { SessionRepository } from "./storage/index.js";

export { openBrowser };

export interface ParsedCliArgs {
  target?: string;
  prompt?: string;
  agent?: AgentDriverId;
  model?: string;
  host: string;
  port: number;
  portExplicit: boolean;
  allowLocalPaths: boolean;
  noOpen: boolean;
  help: boolean;
  list: boolean;
  serve: boolean;
  installProtocol: boolean;
  uninstallProtocol: boolean;
  handleUrl?: string;
  resume?: string;
  name?: string;
  rename?: { idOrName: string; newName: string };
  forceNew: boolean;
}

function isTruthyEnv(value: string | undefined): boolean {
  const normalized = value?.trim().toLowerCase();
  return normalized === "1" || normalized === "true" || normalized === "yes";
}

export function parseCliArgs(
  argv: string[],
  env: NodeJS.ProcessEnv = process.env,
): ParsedCliArgs {
  let agent: AgentDriverId | undefined;
  const envAgent = env.SHOWME_AGENT?.trim();
  if (envAgent) {
    const parsedEnvAgent = AgentDriverIdSchema.safeParse(envAgent);
    if (!parsedEnvAgent.success) {
      throw new Error(
        `Invalid SHOWME_AGENT value '${envAgent}'. Expected 'claude' or 'codex'.`,
      );
    }
    agent = parsedEnvAgent.data;
  }

  let model: string | undefined = env.SHOWME_MODEL?.trim() || undefined;
  let host = env.SHOWME_HOST?.trim() || "127.0.0.1";
  let port = DEFAULT_SHOWME_PORT;
  let portExplicit = false;

  const envPort = env.SHOWME_PORT?.trim();
  if (envPort) {
    const num = Number.parseInt(envPort, 10);
    if (!Number.isFinite(num) || num < 0 || num > 65535) {
      throw new Error(`Invalid SHOWME_PORT value '${envPort}'.`);
    }
    port = num;
    portExplicit = true;
  }

  let allowLocalPaths = !isTruthyEnv(env.SHOWME_DISABLE_LOCAL_PATHS);
  let noOpen = false;
  let help = false;
  let list = false;
  let serveMode = false;
  let installProtocol = false;
  let uninstallProtocol = false;
  let handleUrl: string | undefined;
  let resume: string | undefined;
  let name: string | undefined;
  let rename: { idOrName: string; newName: string } | undefined;
  let forceNew = false;
  const positional: string[] = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "-h" || arg === "--help") {
      help = true;
    } else if (arg === "--no-open") {
      noOpen = true;
    } else if (arg === "--no-local-paths") {
      allowLocalPaths = false;
    } else if (arg === "--list" || arg === "-l") {
      list = true;
    } else if (arg === "--new") {
      forceNew = true;
    } else if (arg === "--serve") {
      serveMode = true;
      noOpen = true;
    } else if (arg === "--host") {
      const val = argv[++i]?.trim();
      if (!val) throw new Error("Missing value for --host <address>");
      host = val;
    } else if (arg.startsWith("--host=")) {
      const val = arg.slice("--host=".length).trim();
      if (!val) throw new Error("Missing value for --host=<address>");
      host = val;
    } else if (arg === "--install-protocol") {
      installProtocol = true;
    } else if (arg === "--uninstall-protocol") {
      uninstallProtocol = true;
    } else if (arg === "--handle-url") {
      const val = argv[++i];
      if (!val) throw new Error("Missing value for --handle-url <uri>");
      handleUrl = val;
    } else if (arg.startsWith("--handle-url=")) {
      const val = arg.slice("--handle-url=".length);
      if (!val) throw new Error("Missing value for --handle-url=<uri>");
      handleUrl = val;
    } else if (arg === "--resume" || arg === "-r") {
      const val = argv[++i];
      if (!val) throw new Error("Missing value for --resume <id|name>");
      resume = val;
    } else if (arg.startsWith("--resume=")) {
      const val = arg.slice("--resume=".length);
      if (!val) throw new Error("Missing value for --resume=<id|name>");
      resume = val;
    } else if (arg === "--name" || arg === "-n") {
      const val = argv[++i];
      if (!val?.trim()) throw new Error("Missing value for --name <name>");
      name = val.trim();
    } else if (arg.startsWith("--name=")) {
      const val = arg.slice("--name=".length).trim();
      if (!val) throw new Error("Missing value for --name=<name>");
      name = val;
    } else if (arg === "--rename") {
      const idOrName = argv[++i];
      const newName = argv[++i];
      if (!idOrName || !newName) {
        throw new Error("Usage: --rename <id|name> <new-name>");
      }
      rename = { idOrName, newName };
    } else if (arg === "--agent" || arg === "-a") {
      const val = argv[++i];
      const parsed = AgentDriverIdSchema.safeParse(val);
      if (!parsed.success) {
        throw new Error(`Invalid --agent value '${val ?? ""}'. Expected 'claude' or 'codex'.`);
      }
      agent = parsed.data;
    } else if (arg.startsWith("--agent=")) {
      const val = arg.slice("--agent=".length);
      const parsed = AgentDriverIdSchema.safeParse(val);
      if (!parsed.success) {
        throw new Error(`Invalid --agent value '${val}'. Expected 'claude' or 'codex'.`);
      }
      agent = parsed.data;
    } else if (arg === "--model" || arg === "-m") {
      const val = argv[++i];
      if (!val) throw new Error("Missing value for --model");
      model = val;
    } else if (arg === "--port" || arg === "-p") {
      const val = argv[++i];
      const num = Number.parseInt(val ?? "", 10);
      if (!Number.isFinite(num) || num < 0 || num > 65535) {
        throw new Error(`Invalid --port value '${val ?? ""}'.`);
      }
      port = num;
      portExplicit = true;
    } else if (arg.startsWith("--port=")) {
      const val = arg.slice("--port=".length);
      const num = Number.parseInt(val, 10);
      if (!Number.isFinite(num) || num < 0 || num > 65535) {
        throw new Error(`Invalid --port value '${val}'.`);
      }
      port = num;
      portExplicit = true;
    } else if (arg.startsWith("-")) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      positional.push(arg);
    }
  }

  const target = positional[0];
  const prompt = positional.length > 1 ? positional.slice(1).join(" ") : undefined;
  return {
    target,
    prompt,
    agent,
    model,
    host,
    port,
    portExplicit,
    allowLocalPaths,
    noOpen,
    help,
    list,
    serve: serveMode,
    installProtocol,
    uninstallProtocol,
    handleUrl,
    resume,
    name,
    rename,
    forceNew,
  };
}

export function formatCliHelp(): string {
  return [
    `ShowMe v${SHOWME_VERSION} — Interactive OpenUI Explainer & Reviewer`,
    "",
    "Usage:",
    "  showme                                   Resume most recent saved session (or open new-session view)",
    "  showme <github-pr-url> [prompt] [opts]   Explore PR (auto-resumes existing session unless --new)",
    "  showme <https-url> [prompt] [opts]       Explore a public https:// web page",
    "  showme <local-path> [prompt] [opts]      Explore local file or directory",
    '  showme "<freeform prompt>" [opts]        Explore a technical question',
    "  showme --serve [--host 0.0.0.0]          Run HTTP server for browser/userscript or container hosting",
    "  showme --install-protocol                Register Windows showme:// protocol handler (HKCU, no admin)",
    "  showme --uninstall-protocol              Remove Windows showme:// protocol handler",
    "  showme --list                            List saved sessions",
    "  showme --resume <id|name> [opts]         Resume a specific saved session",
    "  showme --rename <id|name> <new-name>     Rename a saved session",
    "  (alias: show-me)",
    "",
    "Options:",
    "  --agent, -a <claude|codex>  Select local CLI agent driver (env: SHOWME_AGENT)",
    "  --model, -m <name>          Optional model override passed to the CLI driver (env: SHOWME_MODEL)",
    "  --name, -n <name>           Assign a custom name to the session",
    "  --resume, -r <id|name>      Resume a saved session by generated ID or custom name",
    "  --rename <id|name> <name>   Rename a saved session without launching the browser",
    "  --list, -l                  List saved sessions and exit",
    "  --new                       Force creating a new session even if a matching saved one exists",
    `  --serve                     Run HTTP server without opening a browser (default port: ${DEFAULT_SHOWME_PORT})`,
    "  --host <address>            Bind host address (default: 127.0.0.1, env: SHOWME_HOST)",
    "  --no-local-paths            Disable reading local filesystem paths via API/CLI (env: SHOWME_DISABLE_LOCAL_PATHS=1)",
    "  --install-protocol          Register Windows per-user showme:// protocol handler for cold-start fallback",
    "  --uninstall-protocol        Unregister Windows per-user showme:// protocol handler",
    "  --handle-url <uri>          Internal entry point used by the OS showme:// protocol handler",
    `  --port, -p <number>         HTTP port (default: ${DEFAULT_SHOWME_PORT}, env: SHOWME_PORT)`,
    "  --no-open                   Start server and print URL without opening the browser",
    "  --help, -h                  Show this help message",
  ].join("\n");
}

export function formatSessionList(summaries: SessionSummary[]): string {
  if (summaries.length === 0) {
    return "No saved ShowMe sessions found.";
  }
  const lines = ["Saved ShowMe sessions (most recent first):", ""];
  for (const s of summaries) {
    const nameCol = s.name ? `${s.name} (${s.id})` : s.id;
    lines.push(
      `  ${nameCol}  [${s.driver}]  ${s.updatedAt}  — ${s.title} (${s.nodeCount} nodes, ${s.messageCount} msgs)`,
    );
  }
  return lines.join("\n");
}

async function bindServerWithFallback(
  fetchHandler: ReturnType<typeof createApp>["fetch"],
  host: string,
  port: number,
  allowEphemeralFallback: boolean,
): Promise<ReturnType<typeof serve>> {
  const tryListen = (requestedPort: number): Promise<ReturnType<typeof serve>> =>
    new Promise((resolve, reject) => {
      const candidate = serve({
        fetch: fetchHandler,
        hostname: host,
        port: requestedPort,
      });
      candidate.once("listening", () => resolve(candidate));
      candidate.once("error", (err) => reject(err));
    });

  try {
    return await tryListen(port);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | undefined)?.code;
    if (code === "EADDRINUSE" && allowEphemeralFallback && port !== 0) {
      return await tryListen(0);
    }
    throw err;
  }
}

export interface RunningShowMeServer {
  url: string;
  host: string;
  port: number;
  sessionId: string | null;
  resumed: boolean;
  resumedDisplayName?: string;
  close(): Promise<void>;
}

export async function startShowMeServer(opts: {
  args: ParsedCliArgs;
  cwd?: string;
  staticDir?: string;
  dataDir?: string;
  publicUrl?: string;
  driverOverride?: AgentDriver;
}): Promise<RunningShowMeServer> {
  const cwd = opts.cwd ?? process.cwd();
  const repository = new SessionRepository(opts.dataDir);
  const allowLocalPaths = opts.args.allowLocalPaths;

  const driverFactory: LazyDriverFactory = async (preferred?: AgentDriverId) => {
    if (opts.driverOverride) return opts.driverOverride;
    const resolved = await resolveAgentDriver(opts.args.agent ?? preferred, {
      claude: { model: opts.args.model },
      codex: { model: opts.args.model },
    });
    return resolved.driver;
  };

  const manager = new SessionManager({
    repository,
    driverFactory,
    cwd,
    allowLocalPaths,
  });

  let activeSession: ShowMeSession | null = null;
  let resumed = false;

  if (opts.args.serve) {
    // Background server mode: do not eagerly hydrate or start any session
  } else if (opts.args.resume) {
    const found = await repository.findByIdOrName(opts.args.resume);
    if (!found) {
      throw new Error(
        `Saved session '${opts.args.resume}' not found. Run \`show-me --list\` to see available sessions.`,
      );
    }
    const hydrated = ShowMeSession.fromPersisted(found, {
      driverFactory,
      cwd,
      allowLocalPaths,
      onPersist: (st) => repository.save(st),
    });
    manager.register(hydrated, true);
    activeSession = hydrated;
    resumed = true;
  } else if (opts.args.target || opts.args.prompt) {
    // Auto-resume matching saved session unless --new was passed
    if (!opts.args.forceNew && opts.args.target) {
      const matched = await repository.findMatchingTarget(
        opts.args.target,
        opts.args.prompt,
        cwd,
      );
      if (matched) {
        const hydrated = ShowMeSession.fromPersisted(matched, {
          driverFactory,
          cwd,
          allowLocalPaths,
          onPersist: (st) => repository.save(st),
        });
        manager.register(hydrated, true);
        if (opts.args.name && matched.name !== opts.args.name) {
          await manager.renameSession(hydrated.id, opts.args.name);
        }
        activeSession = hydrated;
        resumed = true;
      }
    }

    if (!activeSession) {
      if (opts.args.name) {
        await repository.assertNameAvailable(opts.args.name);
      }
      const driver = await driverFactory(opts.args.agent);
      const placeholder = buildSourcePlaceholder(
        opts.args.target ?? opts.args.prompt ?? "ShowMe Session",
        opts.args.target ? opts.args.prompt : undefined,
        cwd,
      );
      let sessionRef: ShowMeSession | null = null;
      const session = new ShowMeSession({
        name: opts.args.name,
        driver,
        driverFactory,
        cwd,
        allowLocalPaths,
        initialTitle: placeholder.title,
        initialSource: placeholder.source,
        onPersist: (st) => repository.save(st),
        sourceLoader: () =>
          resolveAndLoadSource({
            target: opts.args.target,
            prompt: opts.args.prompt,
            cwd,
            allowLocalPaths,
            onStage2Change: (status, err) => {
              sessionRef?.setStage2Status(status, err);
            },
          }),
      });
      sessionRef = session;
      manager.register(session, true);
      await repository.save(session.getState());
      activeSession = session;
    }
  } else {
    // Bare `show-me`: resume most recent saved session if available, else open empty start shell
    const list = await repository.list();
    if (list[0]) {
      const loaded = await repository.load(list[0].id);
      if (loaded) {
        const hydrated = ShowMeSession.fromPersisted(loaded, {
          driverFactory,
          cwd,
          allowLocalPaths,
          onPersist: (st) => repository.save(st),
        });
        manager.register(hydrated, true);
        activeSession = hydrated;
        resumed = true;
      }
    }
  }

  const defaultStaticDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../web/dist",
  );
  const app = createApp(manager, {
    staticDir: opts.staticDir ?? defaultStaticDir,
    publicUrl: opts.publicUrl,
  });

  const allowEphemeralFallback = !opts.args.portExplicit && !opts.args.serve;
  const server = await bindServerWithFallback(
    app.fetch,
    opts.args.host,
    opts.args.port,
    allowEphemeralFallback,
  );

  const address = server.address() as AddressInfo;
  const displayHost =
    opts.args.host === "0.0.0.0" || opts.args.host === "::" ? "127.0.0.1" : opts.args.host;
  const sessionId = activeSession?.id ?? null;
  const url = sessionId
    ? `http://${displayHost}:${address.port}/?session=${sessionId}`
    : `http://${displayHost}:${address.port}/`;

  if (activeSession && !resumed) {
    void activeSession.start();
  }

  if (!opts.args.noOpen && !opts.args.serve) {
    openBrowser(url);
  }

  const state = activeSession?.getState();
  return {
    url,
    host: opts.args.host,
    port: address.port,
    sessionId,
    resumed,
    resumedDisplayName: state ? (state.name ?? state.id) : undefined,
    async close() {
      await manager.disposeAll();
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    },
  };
}

async function main(): Promise<void> {
  let args: ParsedCliArgs;
  try {
    args = parseCliArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    console.error("\nRun `show-me --help` for usage.");
    process.exit(1);
    return;
  }

  if (args.help) {
    console.log(formatCliHelp());
    process.exit(0);
    return;
  }

  if (args.installProtocol) {
    try {
      const cliPath = path.resolve(fileURLToPath(import.meta.url));
      const { key, command } = await installWindowsProtocol({ cliPath });
      console.log(`Registered showme:// protocol handler at ${key}`);
      console.log(`Command: ${command}`);
      process.exit(0);
      return;
    } catch (err) {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
      return;
    }
  }

  if (args.uninstallProtocol) {
    try {
      const { key, existed } = await uninstallWindowsProtocol();
      if (existed) {
        console.log(`Removed showme:// protocol handler at ${key}.`);
      } else {
        console.log(`showme:// protocol handler was not registered (${key}).`);
      }
      process.exit(0);
      return;
    } catch (err) {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
      return;
    }
  }

  if (args.handleUrl) {
    try {
      const cliPath = path.resolve(fileURLToPath(import.meta.url));
      const { openUrl } = await handleProtocolUrl(args.handleUrl, {
        port: args.port,
        cliPath,
      });
      console.log(`Opening ${openUrl}`);
      process.exit(0);
      return;
    } catch (err) {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
      return;
    }
  }

  const repository = new SessionRepository();

  if (args.list) {
    const summaries = await repository.list();
    console.log(formatSessionList(summaries));
    process.exit(0);
    return;
  }

  if (args.rename) {
    try {
      const updated = await repository.rename(args.rename.idOrName, args.rename.newName);
      if (!updated) {
        console.error(
          `Saved session '${args.rename.idOrName}' not found. Run \`show-me --list\` to see available sessions.`,
        );
        process.exit(1);
        return;
      }
      console.log(`Renamed session ${updated.id} to '${updated.name ?? updated.id}'.`);
      process.exit(0);
      return;
    } catch (err) {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
      return;
    }
  }

  if (args.serve && args.host === "127.0.0.1" && (await isServerHealthy(args.port))) {
    console.log(`ShowMe is already serving at http://127.0.0.1:${args.port}/`);
    process.exit(0);
    return;
  }

  try {
    const running = await startShowMeServer({ args });
    if (args.serve) {
      const publicBase =
        process.env.SHOWME_PUBLIC_URL?.trim().replace(/\/+$/, "") ||
        `http://${running.host === "0.0.0.0" || running.host === "::" ? "127.0.0.1" : running.host}:${running.port}`;
      console.log(`ShowMe server listening on ${running.host}:${running.port} (${publicBase}/)`);
      if (!args.allowLocalPaths) {
        console.log("Local filesystem paths: disabled (--no-local-paths)");
      }
      console.log(`Install GitHub userscript: ${publicBase}/showme-github.user.js`);
    } else {
      if (running.resumed && running.resumedDisplayName) {
        console.log(
          `Resumed session ${running.resumedDisplayName} (use --new to start fresh).`,
        );
      }
      console.log(`ShowMe (${args.agent ?? "auto"}) running at ${running.url}`);
    }
    console.log("Press Ctrl+C to stop.");

    let shuttingDown = false;
    const shutdown = async () => {
      if (shuttingDown) return;
      shuttingDown = true;
      console.log("\nShutting down ShowMe...");
      await running.close();
      process.exit(0);
    };

    process.on("SIGINT", () => void shutdown());
    process.on("SIGTERM", () => void shutdown());
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}

function resolveRealPathForCompare(p: string): string {
  try {
    const real = fs.realpathSync(p);
    return process.platform === "win32" ? real.toLowerCase() : real;
  } catch {
    const resolved = path.resolve(p);
    return process.platform === "win32" ? resolved.toLowerCase() : resolved;
  }
}

const isMain = Boolean(
  process.argv[1] &&
    resolveRealPathForCompare(process.argv[1]) ===
      resolveRealPathForCompare(fileURLToPath(import.meta.url)),
);

if (isMain) {
  void main();
}
