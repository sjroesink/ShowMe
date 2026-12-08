import fs from "node:fs/promises";
import path from "node:path";
import type { FreeformPromptSource, LocalPathSource } from "@showme/shared";
import type { DrilldownContextRequest, LoadedSourceContext } from "./types.js";

const IGNORED_DIRS = new Set([
  ".git",
  "node_modules",
  "dist",
  "build",
  ".next",
  ".nuxt",
  ".turbo",
  "coverage",
  "target",
  "bin",
  "obj",
  ".venv",
  "venv",
  "__pycache__",
]);

const IGNORED_FILES = new Set([
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "bun.lock",
  "bun.lockb",
]);

const IMAGE_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".avif",
  ".svg",
]);

const BINARY_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".avif",
  ".ico",
  ".pdf",
  ".zip",
  ".tar",
  ".gz",
  ".exe",
  ".dll",
  ".so",
  ".dylib",
  ".woff",
  ".woff2",
  ".ttf",
  ".mp4",
  ".mp3",
  ".wasm",
]);

const MAX_FILES_WALK = 250;
const MAX_IMAGES_WALK = 40;
const MAX_SINGLE_FILE_CHARS = 48_000;
const MAX_DRILLDOWN_CHARS = 32_000;

interface WalkResult {
  files: string[];
  images: string[];
  truncated: boolean;
}

async function walkDirectory(rootDir: string): Promise<WalkResult> {
  const files: string[] = [];
  const images: string[] = [];
  let truncated = false;

  async function visit(dir: string, relBase: string, depth: number): Promise<void> {
    if (depth > 8 || files.length >= MAX_FILES_WALK) {
      truncated = true;
      return;
    }
    const entries = await fs.readdir(dir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      if (files.length >= MAX_FILES_WALK) {
        truncated = true;
        return;
      }
      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name)) continue;
        await visit(
          path.join(dir, entry.name),
          relBase ? `${relBase}/${entry.name}` : entry.name,
          depth + 1,
        );
      } else if (entry.isFile()) {
        if (IGNORED_FILES.has(entry.name)) continue;
        const relPath = relBase ? `${relBase}/${entry.name}` : entry.name;
        const ext = path.extname(entry.name).toLowerCase();
        if (IMAGE_EXTENSIONS.has(ext) && images.length < MAX_IMAGES_WALK) {
          images.push(relPath);
        }
        if (BINARY_EXTENSIONS.has(ext)) continue;
        files.push(relPath);
      }
    }
  }

  await visit(rootDir, "", 0);
  return { files, images, truncated };
}

async function safeReadTextFile(filePath: string, maxChars: number): Promise<string> {
  const raw = await fs.readFile(filePath, "utf8");
  if (raw.length <= maxChars) return raw;
  return `${raw.slice(0, maxChars)}\n... (truncated at ${maxChars} chars)`;
}

function isInsideRoot(rootDir: string, candidatePath: string): boolean {
  const rel = path.relative(rootDir, candidatePath);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

export async function loadLocalPathSource(
  targetPath: string,
  options?: { prompt?: string; cwd?: string },
): Promise<LoadedSourceContext> {
  const baseCwd = options?.cwd ?? process.cwd();
  const resolvedPath = path.resolve(baseCwd, targetPath);

  let stat;
  try {
    stat = await fs.stat(resolvedPath);
  } catch {
    throw new Error(`Local path not found: ${targetPath} (resolved: ${resolvedPath})`);
  }

  const displayPath = path.relative(baseCwd, resolvedPath) || path.basename(resolvedPath);

  if (stat.isFile()) {
    const content = await safeReadTextFile(resolvedPath, MAX_SINGLE_FILE_CHARS);
    const metadata: LocalPathSource = {
      kind: "local-path",
      resolvedPath,
      displayPath,
      isDirectory: false,
      fileCount: 1,
      prompt: options?.prompt,
    };

    const lines = [
      `# Local File: ${displayPath}`,
      `Resolved Path: ${resolvedPath}`,
      options?.prompt?.trim() ? `\n## User Focus\n${options.prompt.trim()}` : "",
      "\n## File Contents",
      content,
    ].filter(Boolean);

    return {
      title: options?.prompt?.trim()
        ? `${path.basename(resolvedPath)} — ${options.prompt.trim().slice(0, 60)}`
        : displayPath,
      metadata,
      stage1PromptContext: lines.join("\n"),
      stage2Promise: Promise.resolve(),
      workingDirectory: path.dirname(resolvedPath),
      async getDrilldownContext(): Promise<string> {
        return `File: ${displayPath}\n\n${content}`;
      },
    };
  }

  if (!stat.isDirectory()) {
    throw new Error(`Unsupported local path type (expected file or directory): ${targetPath}`);
  }

  const walk = await walkDirectory(resolvedPath);
  const metadata: LocalPathSource = {
    kind: "local-path",
    resolvedPath,
    displayPath,
    isDirectory: true,
    fileCount: walk.files.length,
    prompt: options?.prompt,
  };

  // Preload up to 3 small key overview files (README/package.json/index) for fast Stage 1
  const priorityNames = ["README.md", "package.json", "index.ts", "index.tsx", "main.ts"];
  const keySnippets: string[] = [];
  for (const name of priorityNames) {
    const match = walk.files.find((f) => f === name || f.endsWith(`/${name}`));
    if (!match) continue;
    try {
      const content = await safeReadTextFile(path.join(resolvedPath, match), 4000);
      keySnippets.push(`### ${match}\n${content}`);
    } catch {
      // Ignore unreadable individual files
    }
    if (keySnippets.length >= 3) break;
  }

  const stage1Lines = [
    `# Local Directory: ${displayPath}`,
    `Resolved Path: ${resolvedPath}`,
    `Files indexed: ${walk.files.length}${walk.truncated ? " (truncated)" : ""}`,
    options?.prompt?.trim() ? `\n## User Focus\n${options.prompt.trim()}` : "",
    "\n## File Tree",
    ...walk.files.map((f) => `- ${f}`),
    ...(walk.images.length > 0
      ? [
          "\n## Repository Images (usable in Image / CompareImages)",
          ...walk.images.map((img) => `- ${img}`),
        ]
      : []),
    ...(keySnippets.length > 0 ? ["\n## Key Entry Files", ...keySnippets] : []),
  ].filter(Boolean);

  return {
    title: options?.prompt?.trim()
      ? `${path.basename(resolvedPath)} — ${options.prompt.trim().slice(0, 60)}`
      : displayPath,
    metadata,
    stage1PromptContext: stage1Lines.join("\n"),
    stage2Promise: Promise.resolve(),
    workingDirectory: resolvedPath,
    async getDrilldownContext(req: DrilldownContextRequest): Promise<string> {
      const chosen = new Set<string>();
      for (const fp of req.filePaths ?? []) {
        const norm = fp.replace(/\\/g, "/").replace(/^\.\//, "");
        for (const f of walk.files) {
          if (f === norm || f.endsWith(`/${norm}`) || f.includes(norm)) {
            chosen.add(f);
          }
        }
      }

      if (chosen.size === 0) {
        const tokens = `${req.title} ${req.focusHint ?? ""}`
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .filter((t) => t.length >= 3);
        const scored = walk.files
          .map((f) => ({
            f,
            score: tokens.reduce((acc, tok) => acc + (f.toLowerCase().includes(tok) ? 1 : 0), 0),
          }))
          .filter((x) => x.score > 0)
          .sort((a, b) => b.score - a.score);
        for (const s of scored.slice(0, 6)) {
          chosen.add(s.f);
        }
      }

      const chunks: string[] = [];
      let used = 0;
      for (const rel of chosen) {
        const abs = path.resolve(resolvedPath, rel);
        if (!isInsideRoot(resolvedPath, abs)) continue;
        const remaining = MAX_DRILLDOWN_CHARS - used;
        if (remaining <= 200) break;
        try {
          const text = await safeReadTextFile(abs, Math.min(remaining, 10_000));
          chunks.push(`### ${rel}\n${text}`);
          used += text.length;
        } catch {
          // Skip unreadable files
        }
      }

      return chunks.length > 0
        ? chunks.join("\n\n")
        : `Directory files available under ${displayPath}:\n${walk.files.slice(0, 50).join("\n")}`;
    },
  };
}

export function loadFreeformPromptSource(
  prompt: string,
  options?: { cwd?: string },
): LoadedSourceContext {
  const trimmed = prompt.trim();
  if (!trimmed) {
    throw new Error("A target URL, local path, or prompt is required.");
  }

  const cwd = options?.cwd ?? process.cwd();
  const metadata: FreeformPromptSource = {
    kind: "prompt",
    prompt: trimmed,
    workingDirectory: cwd,
  };

  return {
    title: trimmed.length > 72 ? `${trimmed.slice(0, 69)}...` : trimmed,
    metadata,
    stage1PromptContext: [
      "# User Topic / Question",
      trimmed,
      `\nWorking Directory (read-only context if relevant): ${cwd}`,
    ].join("\n"),
    stage2Promise: Promise.resolve(),
    workingDirectory: cwd,
    async getDrilldownContext(req: DrilldownContextRequest): Promise<string> {
      return `Original topic: ${trimmed}\nDrill-down focus: ${req.title}${req.focusHint ? ` — ${req.focusHint}` : ""}`;
    },
  };
}
