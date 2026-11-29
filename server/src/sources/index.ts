import fs from "node:fs/promises";
import path from "node:path";
import { loadGitHubPrSource, parseGitHubPrUrl } from "./github-pr.js";
import { loadFreeformPromptSource, loadLocalPathSource } from "./local-path.js";
import { loadWebUrlSource, parsePublicWebUrl } from "./web-url.js";
import type { CommandExecutor, LoadedSourceContext } from "./types.js";

export * from "./types.js";
export * from "./github-pr.js";
export * from "./local-path.js";
export * from "./web-url.js";

function looksLikePath(value: string): boolean {
  return (
    value.startsWith("./") ||
    value.startsWith("../") ||
    value.startsWith(".\\") ||
    value.startsWith("..\\") ||
    value.startsWith("/") ||
    /^[a-zA-Z]:[\\/]/.test(value) ||
    value === "." ||
    value === ".."
  );
}

export interface ResolveSourceInput {
  target?: string;
  prompt?: string;
  cwd?: string;
  executor?: CommandExecutor;
  onStage2Change?: (status: "loading" | "ready" | "error", error?: string) => void;
}

export async function resolveAndLoadSource(
  input: ResolveSourceInput,
): Promise<LoadedSourceContext> {
  const cwd = input.cwd ?? process.cwd();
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
    const candidate = path.resolve(cwd, target);
    const exists = await fs
      .access(candidate)
      .then(() => true)
      .catch(() => false);

    if (exists || looksLikePath(target)) {
      return loadLocalPathSource(target, { prompt: extraPrompt, cwd });
    }

    // Target wasn't a URL or path -> treat combined string as freeform prompt
    const combinedPrompt = extraPrompt ? `${target} ${extraPrompt}` : target;
    return loadFreeformPromptSource(combinedPrompt, { cwd });
  }

  return loadFreeformPromptSource(extraPrompt!, { cwd });
}
