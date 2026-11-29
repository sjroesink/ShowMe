import fs from "node:fs/promises";
import path from "node:path";
import { loadGitHubPrSource, parseGitHubPrUrl } from "./github-pr.js";
import { loadFreeformPromptSource, loadLocalPathSource } from "./local-path.js";
import { ensureWebSandboxDir, loadWebUrlSource, parsePublicWebUrl } from "./web-url.js";
import type { CommandExecutor, LoadedSourceContext } from "./types.js";

export * from "./types.js";
export * from "./github-pr.js";
export * from "./local-path.js";
export * from "./web-url.js";

export class LocalPathsDisabledError extends Error {
  readonly code = "LOCAL_PATHS_DISABLED";
  constructor() {
    super(
      "Local filesystem paths are disabled on this server (--no-local-paths). Provide a GitHub PR URL, a public https:// web URL, or a freeform prompt.",
    );
    this.name = "LocalPathsDisabledError";
  }
}

function looksLikePath(value: string): boolean {
  return (
    value.startsWith("./") ||
    value.startsWith("../") ||
    value.startsWith(".\\") ||
    value.startsWith("..\\") ||
    value.startsWith("/") ||
    value.startsWith("~/") ||
    value.startsWith("~\\") ||
    /^file:\/\//i.test(value) ||
    /^[a-zA-Z]:[\\/]/.test(value) ||
    value === "." ||
    value === ".."
  );
}

export async function isLocalPathTarget(target: string, cwd: string = process.cwd()): Promise<boolean> {
  const trimmed = target.trim();
  if (!trimmed) return false;
  if (parseGitHubPrUrl(trimmed) || /^https?:\/\//i.test(trimmed)) {
    return false;
  }
  if (looksLikePath(trimmed)) {
    return true;
  }
  const candidate = path.resolve(cwd, trimmed);
  return fs
    .access(candidate)
    .then(() => true)
    .catch(() => false);
}

export interface ResolveSourceInput {
  target?: string;
  prompt?: string;
  cwd?: string;
  allowLocalPaths?: boolean;
  executor?: CommandExecutor;
  onStage2Change?: (status: "loading" | "ready" | "error", error?: string) => void;
}

export async function resolveAndLoadSource(
  input: ResolveSourceInput,
): Promise<LoadedSourceContext> {
  const cwd = input.cwd ?? process.cwd();
  const allowLocalPaths = input.allowLocalPaths ?? true;
  const target = input.target?.trim();
  const extraPrompt = input.prompt?.trim();

  if (!target && !extraPrompt) {
    throw new Error("Provide a GitHub PR URL, a local file/directory path, or a prompt.");
  }

  if (target && parseGitHubPrUrl(target)) {
    return loadGitHubPrSource(target, {
      prompt: extraPrompt,
      executor: input.executor,
      onStage2Change: input.onStage2Change,
    });
  }

  if (target && /^https?:\/\//i.test(target)) {
    const publicWeb = parsePublicWebUrl(target);
    if (!publicWeb) {
      throw new Error(
        `Unsupported or blocked URL '${target}'. Only GitHub pull request URLs and public https:// web pages are allowed.`,
      );
    }
    return loadWebUrlSource(publicWeb.url, { prompt: extraPrompt });
  }

  if (target) {
    const isLocal = await isLocalPathTarget(target, cwd);
    if (isLocal) {
      if (!allowLocalPaths) {
        throw new LocalPathsDisabledError();
      }
      return loadLocalPathSource(target, { prompt: extraPrompt, cwd });
    }

    // Target wasn't a URL or path -> treat combined string as freeform prompt
    const combinedPrompt = extraPrompt ? `${target} ${extraPrompt}` : target;
    const promptCwd = allowLocalPaths ? cwd : await ensureWebSandboxDir();
    return loadFreeformPromptSource(combinedPrompt, { cwd: promptCwd });
  }

  const promptCwd = allowLocalPaths ? cwd : await ensureWebSandboxDir();
  return loadFreeformPromptSource(extraPrompt!, { cwd: promptCwd });
}
