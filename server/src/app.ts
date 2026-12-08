import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import {
  AddRootRequestSchema,
  AgentDriverIdSchema,
  CancelRequestSchema,
  ChatRequestSchema,
  CreateSessionRequestSchema,
  DrilldownRequestSchema,
  PromoteChatRequestSchema,
  RenameSessionRequestSchema,
  ResolveApprovalRequestSchema,
  RestoreSnapshotRequestSchema,
  RetryChatRequestSchema,
  RetryNodeRequestSchema,
  SHOWME_VERSION,
} from "@showme/shared";
import type { SessionManager } from "./session-store.js";
import { parseGitHubPrUrl, parsePublicWebUrl } from "./sources/index.js";
import { SessionNameConflictError } from "./storage/index.js";

const HEALTH_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Private-Network": "true",
};

const DEFAULT_USERSCRIPT_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../userscript/showme-github.user.js",
);

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
};

const ASSET_IMAGE_MIME_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".svg": "image/svg+xml",
};

const MAX_SESSION_ASSET_BYTES = 10 * 1024 * 1024;

function isRealPathInsideRoot(rootReal: string, targetReal: string): boolean {
  const rel = path.relative(rootReal, targetReal);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

export interface CreateAppOptions {
  staticDir?: string;
  userscriptPath?: string;
  publicUrl?: string;
}

function resolvePublicOrigin(
  reqUrl: string,
  headers: { get(name: string): string | undefined },
  explicitPublicUrl?: string,
): string {
  const configured = explicitPublicUrl?.trim() || process.env.SHOWME_PUBLIC_URL?.trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.origin;
      }
    } catch {
      // Fall through to request headers
    }
  }

  const forwardedHost = headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const hostHeader = forwardedHost || headers.get("host")?.trim();
  if (hostHeader) {
    const forwardedProto = headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
    let proto: "http" | "https" = "http";
    if (forwardedProto === "https" || forwardedProto === "http") {
      proto = forwardedProto;
    } else {
      try {
        proto = new URL(reqUrl).protocol === "https:" ? "https" : "http";
      } catch {
        proto = "http";
      }
    }
    try {
      const parsed = new URL(`${proto}://${hostHeader}`);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.origin;
      }
    } catch {
      // Fall through to default
    }
  }

  return "http://127.0.0.1:4173";
}

export function renderUserscriptForOrigin(template: string, origin: string): string {
  let rendered = template.replace(
    /const DEFAULT_SERVER_URL = "[^"]+";/,
    `const DEFAULT_SERVER_URL = ${JSON.stringify(origin)};`,
  );

  try {
    const hostname = new URL(origin).hostname.toLowerCase();
    if (
      hostname &&
      hostname !== "127.0.0.1" &&
      hostname !== "localhost" &&
      !rendered.includes(`// @connect      ${hostname}`)
    ) {
      rendered = rendered.replace(
        "// @connect      localhost",
        `// @connect      localhost\n// @connect      ${hostname}`,
      );
    }
  } catch {
    // Ignore malformed origin
  }

  return rendered;
}

export function createApp(manager: SessionManager, options: CreateAppOptions = {}): Hono {
  const app = new Hono();
  const userscriptPath = options.userscriptPath ?? DEFAULT_USERSCRIPT_PATH;

  app.options(
    "/api/health",
    () =>
      new Response(null, {
        status: 204,
        headers: HEALTH_CORS_HEADERS,
      }),
  );

  app.get("/api/health", (c) => {
    for (const [header, value] of Object.entries(HEALTH_CORS_HEADERS)) {
      c.header(header, value);
    }
    return c.json({ ok: true, version: SHOWME_VERSION, defaultSessionId: manager.getDefaultId() });
  });

  app.get("/open", async (c) => {
    let rawUrl = c.req.query("url")?.trim() ?? "";
    if (!rawUrl) {
      // Android PWA Web Share Target often passes the shared link inside `text`
      const sharedText = c.req.query("text")?.trim() ?? "";
      const extracted = sharedText.match(/https:\/\/[^\s<>"{}|\\^`[\]]+/i);
      if (extracted) {
        rawUrl = extracted[0]!.replace(/[.,;:!?)]+$/, "");
      }
    }
    const pr = parseGitHubPrUrl(rawUrl);
    const webUrl = pr ? null : parsePublicWebUrl(rawUrl);

    if (!pr && !webUrl) {
      return c.json(
        {
          error:
            "Invalid or missing 'url' parameter. Only GitHub pull request URLs and public https:// web URLs are supported (local paths and private network addresses are blocked).",
        },
        400,
      );
    }

    const rawAgent = c.req.query("agent")?.trim();
    let agent: "claude" | "codex" | undefined;
    if (rawAgent) {
      const parsedAgent = AgentDriverIdSchema.safeParse(rawAgent);
      if (!parsedAgent.success) {
        return c.json(
          { error: `Invalid 'agent' parameter '${rawAgent}'. Expected 'claude' or 'codex'.` },
          400,
        );
      }
      agent = parsedAgent.data;
    }

    const rawNew = c.req.query("new")?.trim().toLowerCase();
    const forceNew = rawNew === "1" || rawNew === "true";

    if (pr) {
      if (!forceNew) {
        const existing = await manager.findAndLoadMatchingPr(pr.url);
        if (existing) {
          return c.redirect(`/?session=${encodeURIComponent(existing.id)}`, 302);
        }
      }

      try {
        const created = await manager.createSession({
          target: pr.url,
          ...(agent ? { agent } : {}),
        });
        return c.redirect(`/?session=${encodeURIComponent(created.id)}`, 302);
      } catch (err) {
        return c.json({ error: err instanceof Error ? err.message : String(err) }, 500);
      }
    }

    // General public https:// web page:
    // 1. If a saved session already exists (and not &new=1), resume it directly (read-only).
    if (!forceNew) {
      const existing = await manager.findAndLoadMatchingWebUrl(webUrl!.url);
      if (existing) {
        return c.redirect(`/?session=${encodeURIComponent(existing.id)}`, 302);
      }
    }

    // 2. Otherwise redirect to a confirmation prompt in the UI before fetching or starting an agent
    //    (prevents drive-by CSRF from external sites triggering fetches or agent runs via GET).
    const confirmParams = new URLSearchParams({ confirmUrl: webUrl!.url });
    if (agent) confirmParams.set("agent", agent);
    if (forceNew) confirmParams.set("new", "1");
    return c.redirect(`/?${confirmParams.toString()}`, 302);
  });

  app.get("/showme-github.user.js", (c) => {
    if (!fs.existsSync(userscriptPath) || !fs.statSync(userscriptPath).isFile()) {
      return c.text("Userscript not found", 404);
    }
    const template = fs.readFileSync(userscriptPath, "utf8");
    const origin = resolvePublicOrigin(
      c.req.url,
      { get: (name) => c.req.header(name) },
      options.publicUrl,
    );
    const body = renderUserscriptForOrigin(template, origin);
    return new Response(body, {
      status: 200,
      headers: {
        "Content-Type": "application/javascript; charset=utf-8",
        "Cache-Control": "no-cache",
      },
    });
  });

  app.get("/api/sessions", async (c) => {
    const sessions = await manager.listSummaries();
    return c.json({
      defaultSessionId: manager.getDefaultId() ?? sessions[0]?.id ?? null,
      sessions,
    });
  });

  app.post("/api/sessions", async (c) => {
    const parsed = CreateSessionRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "Invalid create-session request", issues: parsed.error.issues }, 400);
    }

    try {
      const session = await manager.createSession(parsed.data);
      return c.json({ session: session.getState() }, 201);
    } catch (err) {
      if (err instanceof SessionNameConflictError) {
        return c.json({ error: err.message }, 409);
      }
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.get("/api/sessions/:id", async (c) => {
    const session = await manager.getOrLoad(c.req.param("id"));
    if (!session) {
      return c.json({ error: "Session not found" }, 404);
    }
    return c.json(session.getState());
  });

  app.get("/api/sessions/:id/asset", async (c) => {
    const session = await manager.getOrLoad(c.req.param("id"));
    if (!session) {
      return c.json({ error: "Session not found" }, 404);
    }

    if (!manager.isLocalPathsAllowed()) {
      return c.json({ error: "Local filesystem assets are disabled on this server." }, 403);
    }

    const state = session.getState();
    const candidateRoots = new Set<string>();
    const addSourceRoot = (src: typeof state.source | undefined) => {
      if (!src) return;
      if (src.kind === "local-path") {
        candidateRoots.add(src.isDirectory ? src.resolvedPath : path.dirname(src.resolvedPath));
      } else if (src.kind === "prompt" && src.workingDirectory) {
        candidateRoots.add(src.workingDirectory);
      }
    };
    addSourceRoot(state.source);
    for (const rootId of state.rootNodeIds ?? [state.rootNodeId]) {
      addSourceRoot(state.nodes[rootId]?.source);
    }

    if (candidateRoots.size === 0) {
      return c.json({ error: "Session does not have a local filesystem root." }, 403);
    }

    const rawPath = c.req.query("path")?.trim() ?? "";
    if (!rawPath || rawPath.includes("\0")) {
      return c.json({ error: "Missing or invalid 'path' query parameter." }, 400);
    }
    if (
      rawPath.startsWith("/") ||
      rawPath.startsWith("\\") ||
      /^[a-zA-Z]:/.test(rawPath) ||
      path.isAbsolute(rawPath)
    ) {
      return c.json({ error: "Absolute paths are not allowed." }, 403);
    }

    const normalized = rawPath.replace(/\\/g, "/").replace(/^\.\//, "");
    const segments = normalized.split("/");
    if (segments.some((seg) => seg === ".." || seg === "")) {
      return c.json({ error: "Path traversal segments are not allowed." }, 403);
    }

    const ext = path.extname(normalized).toLowerCase();
    const mime = ASSET_IMAGE_MIME_TYPES[ext];
    if (!mime) {
      return c.json({ error: `Unsupported image asset type '${ext || "(none)"}'.` }, 415);
    }

    let blockedByEscape = false;
    for (const rootDir of candidateRoots) {
      let rootReal: string;
      try {
        rootReal = await fs.promises.realpath(rootDir);
      } catch {
        continue;
      }

      const candidate = path.resolve(rootReal, normalized);
      if (!isRealPathInsideRoot(rootReal, candidate)) {
        blockedByEscape = true;
        continue;
      }

      let targetReal: string;
      try {
        targetReal = await fs.promises.realpath(candidate);
      } catch (err) {
        const code = (err as NodeJS.ErrnoException)?.code;
        if (code === "ENOENT" || code === "ENOTDIR") {
          continue;
        }
        return c.json({ error: "Unable to access requested asset." }, 403);
      }

      if (!isRealPathInsideRoot(rootReal, targetReal)) {
        blockedByEscape = true;
        continue;
      }

      const stat = await fs.promises.stat(targetReal).catch(() => null);
      if (!stat || !stat.isFile()) {
        continue;
      }
      if (stat.size > MAX_SESSION_ASSET_BYTES) {
        return c.json(
          { error: `Asset exceeds maximum size of ${MAX_SESSION_ASSET_BYTES} bytes.` },
          413,
        );
      }

      const bytes = await fs.promises.readFile(targetReal);
      const headers: Record<string, string> = {
        "Content-Type": mime,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=60",
      };
      if (ext === ".svg") {
        headers["Content-Security-Policy"] = "default-src 'none'; sandbox";
      }
      return new Response(bytes, { status: 200, headers });
    }

    if (blockedByEscape) {
      return c.json({ error: "Requested asset resolves outside the session root." }, 403);
    }
    return c.json({ error: "Asset not found." }, 404);
  });

  app.patch("/api/sessions/:id", async (c) => {
    const parsed = RenameSessionRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "Invalid rename request", issues: parsed.error.issues }, 400);
    }

    try {
      const updated = await manager.renameSession(c.req.param("id"), parsed.data.name);
      if (!updated) {
        return c.json({ error: "Session not found" }, 404);
      }
      return c.json({ session: updated });
    } catch (err) {
      if (err instanceof SessionNameConflictError) {
        return c.json({ error: err.message }, 409);
      }
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.delete("/api/sessions/:id", async (c) => {
    const removed = await manager.deleteSession(c.req.param("id"));
    if (!removed) {
      return c.json({ error: "Session not found" }, 404);
    }
    return c.json({ ok: true, defaultSessionId: manager.getDefaultId() });
  });

  app.get("/api/sessions/:id/events", async (c) => {
    const session = await manager.getOrLoad(c.req.param("id"));
    if (!session) {
      return c.json({ error: "Session not found" }, 404);
    }

    return streamSSE(c, async (stream) => {
      await stream.writeSSE({
        event: "message",
        data: JSON.stringify({
          type: "session.snapshot",
          session: session.getState(),
        }),
      });

      let closed = false;
      const unsubscribe = session.subscribe((event) => {
        if (closed) return;
        void stream
          .writeSSE({
            event: "message",
            data: JSON.stringify(event),
          })
          .catch(() => {
            closed = true;
          });
      });

      const heartbeat = setInterval(() => {
        if (closed) return;
        void stream.writeSSE({ event: "ping", data: "ok" }).catch(() => {
          closed = true;
        });
      }, 15_000);

      await new Promise<void>((resolve) => {
        stream.onAbort(() => {
          closed = true;
          clearInterval(heartbeat);
          unsubscribe();
          resolve();
        });
      });
    });
  });

  app.post("/api/sessions/:id/roots", async (c) => {
    const session = await manager.getOrLoad(c.req.param("id"));
    if (!session) return c.json({ error: "Session not found" }, 404);

    const parsed = AddRootRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "Invalid add-root request", issues: parsed.error.issues }, 400);
    }

    try {
      const result = await session.addRoot(parsed.data);
      return c.json(result, 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post("/api/sessions/:id/drilldown", async (c) => {
    const session = await manager.getOrLoad(c.req.param("id"));
    if (!session) return c.json({ error: "Session not found" }, 404);

    const parsed = DrilldownRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "Invalid drilldown request", issues: parsed.error.issues }, 400);
    }

    try {
      const result = await session.drilldown(parsed.data);
      return c.json(result, result.created ? 201 : 200);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 404);
    }
  });

  app.post("/api/sessions/:id/chat", async (c) => {
    const session = await manager.getOrLoad(c.req.param("id"));
    if (!session) return c.json({ error: "Session not found" }, 404);

    const parsed = ChatRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "Invalid chat request", issues: parsed.error.issues }, 400);
    }

    const result = await session.sendChat(parsed.data);
    return c.json(result, 201);
  });

  app.post("/api/sessions/:id/promote", async (c) => {
    const session = await manager.getOrLoad(c.req.param("id"));
    if (!session) return c.json({ error: "Session not found" }, 404);

    const parsed = PromoteChatRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "Invalid promote request", issues: parsed.error.issues }, 400);
    }

    try {
      const result = await session.promoteChat(parsed.data);
      return c.json(result, result.created ? 201 : 200);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 404);
    }
  });

  app.post("/api/sessions/:id/cancel", async (c) => {
    const session = await manager.getOrLoad(c.req.param("id"));
    if (!session) return c.json({ error: "Session not found" }, 404);

    const parsed = CancelRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "Invalid cancel request", issues: parsed.error.issues }, 400);
    }

    await session.cancel(parsed.data.requestId);
    return c.json({ ok: true });
  });

  app.post("/api/sessions/:id/retry-node", async (c) => {
    const session = await manager.getOrLoad(c.req.param("id"));
    if (!session) return c.json({ error: "Session not found" }, 404);

    const parsed = RetryNodeRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "Invalid retry-node request", issues: parsed.error.issues }, 400);
    }

    try {
      const result = await session.retryNode(parsed.data.nodeId);
      return c.json(result, 200);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 404);
    }
  });

  app.post("/api/sessions/:id/retry-chat", async (c) => {
    const session = await manager.getOrLoad(c.req.param("id"));
    if (!session) return c.json({ error: "Session not found" }, 404);

    const parsed = RetryChatRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "Invalid retry-chat request", issues: parsed.error.issues }, 400);
    }

    try {
      const result = await session.retryChat(parsed.data.messageId, parsed.data.activeNodeId);
      return c.json(result, 200);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 404);
    }
  });

  app.post("/api/sessions/:id/restore-snapshot", async (c) => {
    const session = await manager.getOrLoad(c.req.param("id"));
    if (!session) return c.json({ error: "Session not found" }, 404);

    const parsed = RestoreSnapshotRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "Invalid restore-snapshot request", issues: parsed.error.issues }, 400);
    }

    try {
      const result = session.restoreSnapshot(parsed.data.nodeId, parsed.data.snapshotId);
      return c.json(result, 200);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const status = /streaming/i.test(msg) ? 409 : 404;
      return c.json({ error: msg }, status);
    }
  });

  app.post("/api/sessions/:id/approvals/:approvalId", async (c) => {
    const session = await manager.getOrLoad(c.req.param("id"));
    if (!session) return c.json({ error: "Session not found" }, 404);

    const parsed = ResolveApprovalRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "Invalid approval decision", issues: parsed.error.issues }, 400);
    }

    try {
      const approval = session.resolveApproval(c.req.param("approvalId"), parsed.data.decision);
      return c.json({ approval }, 200);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 404);
    }
  });

  if (options.staticDir && fs.existsSync(options.staticDir)) {
    const resolvedStaticRoot = path.resolve(options.staticDir);

    app.get("*", (c) => {
      const reqPath = c.req.path === "/" ? "/index.html" : c.req.path;
      const safeRel = reqPath.replace(/^\/+/, "");
      const candidate = path.resolve(resolvedStaticRoot, safeRel);

      if (
        candidate.startsWith(resolvedStaticRoot) &&
        fs.existsSync(candidate) &&
        fs.statSync(candidate).isFile()
      ) {
        const ext = path.extname(candidate).toLowerCase();
        const body = fs.readFileSync(candidate);
        const headers: Record<string, string> = {
          "Content-Type": MIME_TYPES[ext] ?? "application/octet-stream",
        };
        if (safeRel === "sw.js" || safeRel === "manifest.webmanifest") {
          headers["Cache-Control"] = "no-cache";
        }
        return new Response(body, {
          status: 200,
          headers,
        });
      }

      const indexHtml = path.join(resolvedStaticRoot, "index.html");
      if (fs.existsSync(indexHtml)) {
        return new Response(fs.readFileSync(indexHtml), {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        });
      }

      return c.text("Not found", 404);
    });
  }

  return app;
}
