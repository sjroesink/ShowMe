import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  SessionStateSchema,
  type ExplorationNode,
  type SessionState,
  type SessionSummary,
} from "@showme/shared";
import { parseGitHubPrUrl } from "../sources/github-pr.js";
import { parsePublicWebUrl } from "../sources/web-url.js";

export class SessionNameConflictError extends Error {
  readonly code = "SESSION_NAME_CONFLICT";
  constructor(name: string) {
    super(`A session named '${name}' already exists. Choose a different name.`);
    this.name = "SessionNameConflictError";
  }
}

export function resolveSessionsDir(dataDirOverride?: string): string {
  const base =
    dataDirOverride ??
    process.env.SHOWME_DATA_DIR?.trim() ??
    path.join(os.homedir(), ".showme");
  return path.join(base, "sessions");
}

export function toSessionSummary(state: SessionState): SessionSummary {
  return {
    id: state.id,
    name: state.name,
    title: state.title,
    driver: state.driver,
    source: structuredClone(state.source),
    nodeCount: Object.keys(state.nodes).length,
    messageCount: state.messages.length,
    createdAt: state.createdAt,
    updatedAt: state.updatedAt ?? state.createdAt,
  };
}

export function normalizeRestoredSession(raw: SessionState): SessionState {
  const state = structuredClone(raw);
  state.updatedAt = state.updatedAt ?? state.createdAt;
  state.rootNodeIds =
    state.rootNodeIds && state.rootNodeIds.length > 0
      ? state.rootNodeIds
      : [state.rootNodeId];

  if (state.stage2Status === "loading") {
    state.stage2Status = "idle";
  }

  for (const node of Object.values(state.nodes)) {
    if (node.status === "streaming" || node.status === "pending") {
      if (node.openUiSource.trim().length > 0) {
        node.status = "ready";
      } else {
        node.status = "error";
        node.error = node.error ?? "Generation was interrupted before completion.";
      }
    }
    if (node.stage2Status === "loading") {
      node.stage2Status = "idle";
    }
  }

  for (const msg of state.messages) {
    if (msg.status === "streaming") {
      if (msg.content.trim().length > 0) {
        msg.status = "ready";
      } else {
        msg.status = "error";
        msg.error = msg.error ?? "Reply was interrupted before completion.";
      }
    }
  }

  return state;
}

function normalizePathForCompare(p: string): string {
  const resolved = path.resolve(p);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

function safeFileId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, "_");
}

function getAllRootSources(state: SessionState): Array<ExplorationNode["source"]> {
  const roots = state.rootNodeIds && state.rootNodeIds.length > 0
    ? state.rootNodeIds
    : [state.rootNodeId];
  const sources: Array<ExplorationNode["source"]> = [state.source];
  for (const rid of roots) {
    const node = state.nodes[rid];
    if (node?.source) sources.push(node.source);
  }
  return sources;
}

export class SessionRepository {
  readonly sessionsDir: string;
  private readonly writeQueues = new Map<string, Promise<void>>();

  constructor(dataDirOverride?: string) {
    this.sessionsDir = resolveSessionsDir(dataDirOverride);
  }

  private getSessionPath(id: string): string {
    return path.join(this.sessionsDir, `${safeFileId(id)}.json`);
  }

  async save(state: SessionState): Promise<void> {
    const validated = SessionStateSchema.parse({
      ...state,
      updatedAt: state.updatedAt ?? new Date().toISOString(),
    });
    const filePath = this.getSessionPath(validated.id);
    const json = JSON.stringify(validated, null, 2);

    const prev = this.writeQueues.get(validated.id) ?? Promise.resolve();
    const next = prev
      .catch(() => {})
      .then(async () => {
        await fs.mkdir(this.sessionsDir, { recursive: true });
        const tmpPath = `${filePath}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
        await fs.writeFile(tmpPath, json, "utf8");
        try {
          await fs.rename(tmpPath, filePath);
        } catch (err: any) {
          // Windows transient file-lock fallback
          if (err?.code === "EPERM" || err?.code === "EBUSY" || err?.code === "EACCES") {
            await fs.writeFile(filePath, json, "utf8");
            await fs.unlink(tmpPath).catch(() => {});
          } else {
            await fs.unlink(tmpPath).catch(() => {});
            throw err;
          }
        }
      });

    this.writeQueues.set(validated.id, next);
    await next;
  }

  async load(id: string): Promise<SessionState | null> {
    const filePath = this.getSessionPath(id);
    let rawText: string;
    try {
      rawText = await fs.readFile(filePath, "utf8");
    } catch (err: any) {
      if (err?.code === "ENOENT") return null;
      throw err;
    }

    const parsed = SessionStateSchema.safeParse(JSON.parse(rawText));
    if (!parsed.success) return null;
    return normalizeRestoredSession(parsed.data);
  }

  async loadAll(): Promise<SessionState[]> {
    let entries: string[];
    try {
      entries = await fs.readdir(this.sessionsDir);
    } catch (err: any) {
      if (err?.code === "ENOENT") return [];
      throw err;
    }

    const results: SessionState[] = [];
    for (const entry of entries) {
      if (!entry.endsWith(".json")) continue;
      const fullPath = path.join(this.sessionsDir, entry);
      try {
        const text = await fs.readFile(fullPath, "utf8");
        const parsed = SessionStateSchema.safeParse(JSON.parse(text));
        if (parsed.success) {
          results.push(normalizeRestoredSession(parsed.data));
        }
      } catch {
        // Skip unreadable or corrupt session files gracefully
      }
    }

    results.sort((a, b) => {
      const aTime = a.updatedAt ?? a.createdAt;
      const bTime = b.updatedAt ?? b.createdAt;
      return bTime.localeCompare(aTime) || b.createdAt.localeCompare(a.createdAt);
    });
    return results;
  }

  async list(): Promise<SessionSummary[]> {
    const all = await this.loadAll();
    return all.map(toSessionSummary);
  }

  async findByIdOrName(idOrName: string): Promise<SessionState | null> {
    const needle = idOrName.trim();
    if (!needle) return null;

    const exactById = await this.load(needle);
    if (exactById) return exactById;

    const lower = needle.toLowerCase();
    const all = await this.loadAll();
    return (
      all.find((s) => s.id.toLowerCase() === lower) ??
      all.find((s) => s.name?.toLowerCase() === lower) ??
      null
    );
  }

  async assertNameAvailable(name: string, excludeSessionId?: string): Promise<void> {
    const lower = name.trim().toLowerCase();
    if (!lower) return;
    const all = await this.loadAll();
    const conflict = all.find(
      (s) =>
        s.id !== excludeSessionId &&
        (s.name?.toLowerCase() === lower || s.id.toLowerCase() === lower),
    );
    if (conflict) {
      throw new SessionNameConflictError(name.trim());
    }
  }

  async rename(idOrName: string, rawName: string | null): Promise<SessionState | null> {
    const session = await this.findByIdOrName(idOrName);
    if (!session) return null;

    const cleaned = rawName?.trim() || null;
    if (cleaned) {
      await this.assertNameAvailable(cleaned, session.id);
      session.name = cleaned;
    } else {
      delete session.name;
    }

    session.updatedAt = new Date().toISOString();
    await this.save(session);
    return session;
  }

  async delete(id: string): Promise<boolean> {
    const filePath = this.getSessionPath(id);
    try {
      await fs.unlink(filePath);
      this.writeQueues.delete(id);
      return true;
    } catch (err: any) {
      if (err?.code === "ENOENT") return false;
      throw err;
    }
  }

  async findMatchingTarget(
    target: string,
    prompt?: string,
    cwd: string = process.cwd(),
  ): Promise<SessionState | null> {
    const trimmedTarget = target.trim();
    if (!trimmedTarget) return null;

    const all = await this.loadAll();
    if (all.length === 0) return null;

    // 1. Canonical GitHub PR URL matching across any root
    const pr = parseGitHubPrUrl(trimmedTarget);
    if (pr) {
      for (const s of all) {
        const sources = getAllRootSources(s);
        if (sources.some((src) => src?.kind === "github-pr" && src.url === pr.url)) {
          return s;
        }
      }
      return null;
    }

    // 2. Canonical public web URL matching (when focus prompt matches)
    const webUrl = parsePublicWebUrl(trimmedTarget);
    if (webUrl) {
      const normalizedPrompt = (prompt ?? "").trim();
      for (const s of all) {
        const primary = s.nodes[s.rootNodeId]?.source ?? s.source;
        if (
          primary.kind === "web-url" &&
          primary.url === webUrl.url &&
          (primary.prompt ?? "").trim() === normalizedPrompt
        ) {
          return s;
        }
      }
      return null;
    }

    // 2. Exact resolved local path matching (when focus prompt matches)
    const candidatePath = normalizePathForCompare(path.resolve(cwd, trimmedTarget));
    const normalizedPrompt = (prompt ?? "").trim();
    for (const s of all) {
      const primary = s.nodes[s.rootNodeId]?.source ?? s.source;
      if (
        primary.kind === "local-path" &&
        normalizePathForCompare(primary.resolvedPath) === candidatePath &&
        (primary.prompt ?? "").trim() === normalizedPrompt
      ) {
        return s;
      }
    }

    // Freeform prompts always start a new session
    return null;
  }
}
