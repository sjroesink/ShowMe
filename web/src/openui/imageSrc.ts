export type ResolvedImageSrc =
  | { ok: true; url: string; isExternal: boolean; displayPath: string }
  | { ok: false; reason: string };

const SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

export function resolveImageSrc(rawSrc?: string | null, sessionId?: string | null): ResolvedImageSrc {
  const trimmed = (rawSrc ?? "").trim();
  if (!trimmed) {
    return { ok: false, reason: "Missing image source." };
  }

  if (trimmed.startsWith("//")) {
    return { ok: false, reason: "Protocol-relative image URLs are not allowed." };
  }

  if (SCHEME_RE.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "https:") {
        return {
          ok: false,
          reason: `Unsupported image protocol '${parsed.protocol}'. Only https:// URLs or relative repository paths are allowed.`,
        };
      }
      return { ok: true, url: parsed.toString(), isExternal: true, displayPath: parsed.toString() };
    } catch {
      return { ok: false, reason: "Invalid image URL." };
    }
  }

  // Relative repository image path
  if (trimmed.includes("\0")) {
    return { ok: false, reason: "Invalid local image path." };
  }
  const normalized = trimmed.replace(/\\/g, "/").replace(/^\.\//, "");
  if (!normalized || normalized.startsWith("/")) {
    return { ok: false, reason: "Absolute local filesystem paths are not allowed." };
  }
  const segments = normalized.split("/");
  if (segments.some((seg) => seg === ".." || seg === "")) {
    return { ok: false, reason: "Path traversal segments are not allowed." };
  }
  if (!sessionId) {
    return { ok: false, reason: "No active session available to resolve local image." };
  }

  return {
    ok: true,
    url: `/api/sessions/${encodeURIComponent(sessionId)}/asset?path=${encodeURIComponent(normalized)}`,
    isExternal: false,
    displayPath: normalized,
  };
}
