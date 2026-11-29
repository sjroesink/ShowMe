import { spawn } from "node:child_process";
import type { GitHubPrSource, PrFileStat } from "@showme/shared";
import type {
  CommandExecutor,
  CommandResult,
  DrilldownContextRequest,
  LoadedSourceContext,
} from "./types.js";

const GITHUB_PR_URL_RE =
  /^https?:\/\/github\.com\/([^/\s]+)\/([^/\s]+)\/pull\/(\d+)(?:\/.*)?(?:\?.*)?(?:#.*)?$/i;

const MAX_DRILLDOWN_DIFF_CHARS = 32_000;

export interface ParsedPrUrl {
  url: string;
  owner: string;
  repo: string;
  number: number;
}

export function parseGitHubPrUrl(input: string): ParsedPrUrl | null {
  const trimmed = input.trim();
  const match = GITHUB_PR_URL_RE.exec(trimmed);
  if (!match) return null;
  const [, owner, repo, numStr] = match;
  if (!owner || !repo || !numStr) return null;
  const number = Number.parseInt(numStr, 10);
  if (!Number.isFinite(number) || number <= 0) return null;
  return {
    url: `https://github.com/${owner}/${repo}/pull/${number}`,
    owner,
    repo,
    number,
  };
}

export function parseUnifiedDiffByFile(rawDiff: string): Map<string, string> {
  const byFile = new Map<string, string>();
  if (!rawDiff.trim()) return byFile;

  const chunks = rawDiff.split(/^diff --git /m);
  for (const chunk of chunks) {
    if (!chunk.trim()) continue;
    const fullChunk = `diff --git ${chunk}`;
    const firstLineEnd = fullChunk.indexOf("\n");
    const headerLine =
      firstLineEnd === -1 ? fullChunk : fullChunk.slice(0, firstLineEnd);
    const match = /^diff --git a\/(.+?) b\/(.+)$/.exec(headerLine.trim());
    const filePath = match?.[2] ?? match?.[1];
    if (filePath) {
      byFile.set(filePath, fullChunk.trimEnd());
    }
  }
  return byFile;
}

export const defaultCommandExecutor: CommandExecutor = {
  exec(command: string, args: string[], cwd?: string): Promise<CommandResult> {
    return new Promise((resolve) => {
      const child = spawn(command, args, {
        cwd,
        shell: false,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
      });

      let stdout = "";
      let stderr = "";
      let resolved = false;

      child.stdout.setEncoding("utf8");
      child.stderr.setEncoding("utf8");
      child.stdout.on("data", (d: string) => {
        stdout += d;
      });
      child.stderr.on("data", (d: string) => {
        stderr += d;
      });

      child.on("error", (err: NodeJS.ErrnoException) => {
        if (resolved) return;
        resolved = true;
        resolve({
          stdout,
          stderr: err.message,
          exitCode: 1,
          notFound: err.code === "ENOENT",
        });
      });

      child.on("close", (code) => {
        if (resolved) return;
        resolved = true;
        resolve({
          stdout,
          stderr,
          exitCode: code ?? 1,
        });
      });
    });
  },
};

interface GhPrViewPayload {
  title?: string;
  body?: string;
  state?: string;
  author?: { login?: string };
  baseRefName?: string;
  headRefName?: string;
  additions?: number;
  deletions?: number;
  changedFiles?: number;
  labels?: Array<{ name?: string }>;
  files?: Array<{ path?: string; additions?: number; deletions?: number }>;
  commits?: Array<{ messageHeadline?: string }>;
  comments?: Array<{ author?: { login?: string }; body?: string }>;
  reviews?: Array<{ author?: { login?: string }; state?: string; body?: string }>;
}

function formatGhError(parsed: ParsedPrUrl, res: CommandResult): Error {
  if (res.notFound) {
    return new Error(
      "GitHub CLI (`gh`) is not installed or not on PATH. Install `gh` and run `gh auth login` to inspect GitHub pull requests.",
    );
  }
  const detail = res.stderr.trim() || res.stdout.trim() || `exit code ${res.exitCode}`;
  return new Error(
    `Failed to load PR ${parsed.owner}/${parsed.repo}#${parsed.number} via \`gh\`. Run \`gh auth login\` and verify repository access. Details: ${detail}`,
  );
}

function buildStage1PrContext(parsed: ParsedPrUrl, view: GhPrViewPayload, files: PrFileStat[], extraPrompt?: string): string {
  const lines: string[] = [
    `# GitHub Pull Request: ${parsed.owner}/${parsed.repo}#${parsed.number}`,
    `URL: ${parsed.url}`,
    `Title: ${view.title ?? "(untitled)"}`,
    `Author: ${view.author?.login ?? "unknown"} | State: ${view.state ?? "unknown"}`,
    `Branches: ${view.headRefName ?? "?"} -> ${view.baseRefName ?? "?"}`,
    `Stats: ${view.changedFiles ?? files.length} files (+${view.additions ?? 0} / -${view.deletions ?? 0})`,
  ];

  const labels = (view.labels ?? []).map((l) => l.name).filter(Boolean);
  if (labels.length > 0) {
    lines.push(`Labels: ${labels.join(", ")}`);
  }

  if (extraPrompt?.trim()) {
    lines.push("", "## User Focus", extraPrompt.trim());
  }

  if (view.body?.trim()) {
    const truncatedBody = view.body.trim().slice(0, 6000);
    lines.push("", "## PR Description", truncatedBody);
  }

  if (files.length > 0) {
    lines.push("", "## Changed Files");
    for (const f of files.slice(0, 120)) {
      lines.push(`- ${f.path} (+${f.additions} / -${f.deletions})`);
    }
    if (files.length > 120) {
      lines.push(`... and ${files.length - 120} more files`);
    }
  }

  const commits = (view.commits ?? []).map((c) => c.messageHeadline).filter(Boolean);
  if (commits.length > 0) {
    lines.push("", "## Commits");
    for (const c of commits.slice(0, 30)) {
      lines.push(`- ${c}`);
    }
  }

  const reviews = (view.reviews ?? [])
    .filter((r) => r.body?.trim() || r.state)
    .slice(0, 15);
  if (reviews.length > 0) {
    lines.push("", "## Reviews");
    for (const r of reviews) {
      const body = (r.body ?? "").trim().slice(0, 400);
      lines.push(`- ${r.author?.login ?? "reviewer"} (${r.state ?? "COMMENTED"})${body ? `: ${body}` : ""}`);
    }
  }

  const comments = (view.comments ?? [])
    .filter((c) => c.body?.trim())
    .slice(0, 15);
  if (comments.length > 0) {
    lines.push("", "## PR Discussion Comments");
    for (const c of comments) {
      lines.push(`- ${c.author?.login ?? "user"}: ${(c.body ?? "").trim().slice(0, 400)}`);
    }
  }

  return lines.join("\n");
}

function selectRelevantDiffs(
  diffMap: Map<string, string>,
  req: DrilldownContextRequest,
): string {
  if (diffMap.size === 0) {
    return "No diff hunks were available in cache.";
  }

  const selectedPaths = new Set<string>();
  const allPaths = Array.from(diffMap.keys());

  // 1. Exact or suffix matches for explicitly requested filePaths
  for (const requested of req.filePaths ?? []) {
    const norm = requested.replace(/\\/g, "/").replace(/^\.\//, "");
    for (const p of allPaths) {
      if (p === norm || p.endsWith(`/${norm}`) || p.includes(norm)) {
        selectedPaths.add(p);
      }
    }
  }

  // 2. Keyword score fallback based on title & focusHint
  if (selectedPaths.size === 0) {
    const tokens = `${req.title} ${req.focusHint ?? ""}`
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3);

    const scored = allPaths
      .map((p) => {
        const lower = p.toLowerCase();
        const score = tokens.reduce((acc, tok) => acc + (lower.includes(tok) ? 1 : 0), 0);
        return { p, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score);

    for (const item of scored.slice(0, 8)) {
      selectedPaths.add(item.p);
    }
  }

  // 3. Final fallback: first few changed files
  if (selectedPaths.size === 0) {
    for (const p of allPaths.slice(0, 5)) {
      selectedPaths.add(p);
    }
  }

  const parts: string[] = [];
  let usedChars = 0;
  for (const p of selectedPaths) {
    const chunk = diffMap.get(p);
    if (!chunk) continue;
    const remaining = MAX_DRILLDOWN_DIFF_CHARS - usedChars;
    if (remaining <= 200) break;
    const slice = chunk.length > remaining ? `${chunk.slice(0, remaining)}\n... (truncated)` : chunk;
    parts.push(slice);
    usedChars += slice.length;
  }

  const omitted = allPaths.filter((p) => !selectedPaths.has(p));
  if (omitted.length > 0) {
    parts.push(`\nOther PR files (not expanded here): ${omitted.slice(0, 30).join(", ")}`);
  }

  return parts.join("\n\n");
}

export async function loadGitHubPrSource(
  prUrl: string,
  options?: {
    prompt?: string;
    executor?: CommandExecutor;
    onStage2Change?: (status: "loading" | "ready" | "error", error?: string) => void;
  },
): Promise<LoadedSourceContext> {
  const parsed = parseGitHubPrUrl(prUrl);
  if (!parsed) {
    throw new Error(`Invalid GitHub pull request URL: ${prUrl}`);
  }

  const executor = options?.executor ?? defaultCommandExecutor;

  // Stage 1: fast metadata + file stats
  const viewFields = [
    "title",
    "body",
    "author",
    "state",
    "baseRefName",
    "headRefName",
    "additions",
    "deletions",
    "changedFiles",
    "labels",
    "files",
    "commits",
    "comments",
    "reviews",
  ].join(",");

  const viewRes = await executor.exec("gh", ["pr", "view", parsed.url, "--json", viewFields]);
  if (viewRes.exitCode !== 0) {
    throw formatGhError(parsed, viewRes);
  }

  let viewData: GhPrViewPayload;
  try {
    viewData = JSON.parse(viewRes.stdout) as GhPrViewPayload;
  } catch (err) {
    throw new Error(
      `Failed to parse JSON output from \`gh pr view\`: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  const files: PrFileStat[] = (viewData.files ?? [])
    .filter((f): f is { path: string; additions?: number; deletions?: number } => Boolean(f.path))
    .map((f) => ({
      path: f.path,
      additions: f.additions ?? 0,
      deletions: f.deletions ?? 0,
    }));

  const metadata: GitHubPrSource = {
    kind: "github-pr",
    url: parsed.url,
    owner: parsed.owner,
    repo: parsed.repo,
    number: parsed.number,
    title: viewData.title,
    author: viewData.author?.login,
    state: viewData.state,
    baseBranch: viewData.baseRefName,
    headBranch: viewData.headRefName,
    additions: viewData.additions,
    deletions: viewData.deletions,
    changedFiles: viewData.changedFiles ?? files.length,
    files,
    labels: (viewData.labels ?? []).map((l) => l.name).filter((x): x is string => Boolean(x)),
  };

  // Stage 2: background full diff preload
  let diffMap = new Map<string, string>();
  let stage2Error: string | undefined;
  options?.onStage2Change?.("loading");

  const stage2Promise = executor
    .exec("gh", ["pr", "diff", parsed.url])
    .then((diffRes) => {
      if (diffRes.exitCode !== 0) {
        stage2Error = formatGhError(parsed, diffRes).message;
        options?.onStage2Change?.("error", stage2Error);
        return;
      }
      diffMap = parseUnifiedDiffByFile(diffRes.stdout);
      options?.onStage2Change?.("ready");
    })
    .catch((err: unknown) => {
      stage2Error = err instanceof Error ? err.message : String(err);
      options?.onStage2Change?.("error", stage2Error);
    });

  const stage1PromptContext = buildStage1PrContext(parsed, viewData, files, options?.prompt);
  const title = viewData.title
    ? `PR #${parsed.number}: ${viewData.title}`
    : `${parsed.owner}/${parsed.repo}#${parsed.number}`;

  return {
    title,
    metadata,
    stage1PromptContext,
    stage2Promise,
    async getDrilldownContext(req: DrilldownContextRequest): Promise<string> {
      await stage2Promise;
      if (stage2Error) {
        return `Note: Full PR diff could not be preloaded (${stage2Error}). Rely on Stage 1 metadata and read-only inspection.`;
      }
      return selectRelevantDiffs(diffMap, req);
    },
  };
}
