#!/usr/bin/env node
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
  port: number;
  portExplicit: boolean;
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

export function parseCliArgs(argv: string[]): ParsedCliArgs {
  let agent: AgentDriverId | undefined;
  let model: string | undefined;
  let port = DEFAULT_SHOWME_PORT;
  let portExplicit = false;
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
    } else if (arg === "--list" || arg === "-l") {
      list = true;
    } else if (arg === "--new") {
      forceNew = true;
    } else if (arg === "--serve") {
      serveMode = true;
      noOpen = true;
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
    port,
    portExplicit,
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
    "  show-me                                   Resume most recent saved session (or open new-session view)",
    "  show-me <github-pr-url> [prompt] [opts]   Explore PR (auto-resumes existing session unless --new)",
    "  show-me <local-path> [prompt] [opts]      Explore local file or directory",
    '  show-me "<freeform prompt>" [opts]        Explore a technical question',
    "  show-me --serve [--port 4173]             Run local server in the background for browser/userscript launches",
    "  show-me --install-protocol                Register Windows showme:// protocol handler (HKCU, no admin)",
    "  show-me --uninstall-protocol              Remove Windows showme:// protocol handler",
    "  show-me --list                            List saved sessions",
    "  show-me --resume <id|name> [opts]         Resume a specific saved session",
    "  show-me --rename <id|name> <new-name>     Rename a saved session",
    "",
    "Options:",
    "  --agent, -a <claude|codex>  Select local CLI agent driver (auto-detects by default)",
    "  --model, -m <name>          Optional model override passed to the CLI driver",
    "  --name, -n <name>           Assign a custom name to the session",
    "  --resume, -r <id|name>      Resume a saved session by generated ID or custom name",
    "  --rename <id|name> <name>   Rename a saved session without launching the browser",
    "  --list, -l                  List saved sessions and exit",
    "  --new                       Force creating a new session even if a matching saved one exists",
    `  --serve                     Run local HTTP server without opening a browser (default port: ${DEFAULT_SHOWME_PORT})`,
    "  --install-protocol          Register Windows per-user showme:// protocol handler for cold-start fallback",
    "  --uninstall-protocol        Unregister Windows per-user showme:// protocol handler",
    "  --handle-url <uri>          Internal entry point used by the OS showme:// protocol handler",
    `  --port, -p <number>         Local HTTP port (default: ${DEFAULT_SHOWME_PORT}, falls back to free port if busy)`,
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
  port: number,
  allowEphemeralFallback: boolean,
): Promise<ReturnType<typeof serve>> {
  const tryListen = (requestedPort: number): Promise<ReturnType<typeof serve>> =>
    new Promise((resolve, reject) => {
      const candidate = serve({
        fetch: fetchHandler,
        hostname: "127.0.0.1",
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
  driverOverride?: AgentDriver;
}): Promise<RunningShowMeServer> {
  const cwd = opts.cwd ?? process.cwd();
  const repository = new SessionRepository(opts.dataDir);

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
        initialTitle: placeholder.title,
        initialSource: placeholder.source,
        onPersist: (st) => repository.save(st),
        sourceLoader: () =>
          resolveAndLoadSource({
            target: opts.args.target,
            prompt: opts.args.prompt,
            cwd,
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
  });

  const allowEphemeralFallback = !opts.args.portExplicit && !opts.args.serve;
  const server = await bindServerWithFallback(app.fetch, opts.args.port, allowEphemeralFallback);

  const address = server.address() as AddressInfo;
  const sessionId = activeSession?.id ?? null;
  const url = sessionId
    ? `http://127.0.0.1:${address.port}/?session=${sessionId}`
    : `http://127.0.0.1:${address.port}/`;

  if (activeSession && !resumed) {
    void activeSession.start();
  }

  if (!opts.args.noOpen && !opts.args.serve) {
    openBrowser(url);
  }

  const state = activeSession?.getState();
  return {
    url,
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

  if (args.serve && (await isServerHealthy(args.port))) {
    console.log(`ShowMe is already serving at http://127.0.0.1:${args.port}/`);
    process.exit(0);
    return;
  }

  try {
    const running = await startShowMeServer({ args });
    if (args.serve) {
      console.log(`ShowMe server listening at http://127.0.0.1:${running.port}/`);
      console.log(`Install GitHub userscript: http://127.0.0.1:${running.port}/showme-github.user.js`);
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

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  void main();
}
