import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { SessionState } from "@showme/shared";
import {
  SessionNameConflictError,
  SessionRepository,
  resolveSessionsDir,
} from "./session-repository.js";

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    await fs.rm(tempDirs.pop()!, { recursive: true, force: true });
  }
});

async function makeTempDataDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "showme-store-"));
  tempDirs.push(dir);
  return dir;
}

function makeSession(overrides: Partial<SessionState> = {}): SessionState {
  const now = overrides.createdAt ?? "2026-11-26T10:00:00.000Z";
  return {
    id: overrides.id ?? "sess_1",
    name: overrides.name,
    driver: overrides.driver ?? "claude",
    title: overrides.title ?? "PR #6443: Auth Refactor",
    source: overrides.source ?? {
      kind: "github-pr",
      url: "https://github.com/acme-dev/demo-app/pull/6443",
      owner: "acme-dev",
      repo: "demo-app",
      number: 6443,
    },
    stage2Status: overrides.stage2Status ?? "ready",
    rootNodeId: "root",
    rootNodeIds: ["root"],
    nodes: overrides.nodes ?? {
      root: {
        id: "root",
        parentId: null,
        childIds: [],
        title: "Overview",
        prompt: "",
        openUiSource: 'root = Page("Overview", "", [], [])',
        status: "ready",
        createdAt: now,
        updatedAt: now,
      },
    },
    messages: overrides.messages ?? [],
    createdAt: now,
    updatedAt: overrides.updatedAt ?? now,
  };
}

describe("SessionRepository", () => {
  it("saves atomically, lists sorted by updatedAt descending, and skips corrupt files", async () => {
    const dir = await makeTempDataDir();
    const repo = new SessionRepository(dir);

    expect(resolveSessionsDir(dir)).toBe(path.join(dir, "sessions"));

    await repo.save(
      makeSession({ id: "sess_old", updatedAt: "2026-11-26T09:00:00.000Z", title: "Older" }),
    );
    await repo.save(
      makeSession({
        id: "sess_new",
        name: "latest-review",
        updatedAt: "2026-11-26T12:00:00.000Z",
        title: "Newer",
      }),
    );

    // Drop a corrupt JSON file into sessions directory
    await fs.writeFile(path.join(repo.sessionsDir, "corrupt.json"), "{ not valid json", "utf8");

    const list = await repo.list();
    expect(list.map((s) => s.id)).toEqual(["sess_new", "sess_old"]);
    expect(list[0]?.name).toBe("latest-review");
  });

  it("normalizes interrupted streaming/pending nodes, messages, and stage2Status on load", async () => {
    const dir = await makeTempDataDir();
    const repo = new SessionRepository(dir);

    const interrupted = makeSession({
      id: "sess_interrupted",
      stage2Status: "loading",
      nodes: {
        root: {
          id: "root",
          parentId: null,
          childIds: ["empty_child"],
          title: "Partial Root",
          prompt: "",
          openUiSource: 'root = Page("Partial", "", [], [])',
          status: "streaming",
          stage2Status: "loading",
          createdAt: "2026-11-26T10:00:00.000Z",
          updatedAt: "2026-11-26T10:00:00.000Z",
        },
        empty_child: {
          id: "empty_child",
          parentId: "root",
          childIds: [],
          title: "Interrupted Child",
          prompt: "Deep dive",
          openUiSource: "",
          status: "streaming",
          createdAt: "2026-11-26T10:00:01.000Z",
          updatedAt: "2026-11-26T10:00:01.000Z",
        },
      },
      messages: [
        {
          id: "m1",
          role: "assistant",
          content: "Partial reply",
          references: [],
          status: "streaming",
          createdAt: "2026-11-26T10:00:02.000Z",
        },
        {
          id: "m2",
          role: "assistant",
          content: "",
          references: [],
          status: "streaming",
          createdAt: "2026-11-26T10:00:03.000Z",
        },
      ],
    });

    await repo.save(interrupted);
    const loaded = await repo.load("sess_interrupted");

    expect(loaded).not.toBeNull();
    expect(loaded!.stage2Status).toBe("idle");
    expect(loaded!.nodes.root?.status).toBe("ready");
    expect(loaded!.nodes.root?.stage2Status).toBe("idle");
    expect(loaded!.nodes.empty_child?.status).toBe("error");
    expect(loaded!.nodes.empty_child?.error).toMatch(/interrupted/i);
    expect(loaded!.messages[0]?.status).toBe("ready");
    expect(loaded!.messages[1]?.status).toBe("error");
  });

  it("supports lookup by ID or case-insensitive name, unique rename, clear name, and deletion", async () => {
    const dir = await makeTempDataDir();
    const repo = new SessionRepository(dir);

    await repo.save(makeSession({ id: "sess_a", name: "alpha-review" }));
    await repo.save(makeSession({ id: "sess_b" }));

    expect((await repo.findByIdOrName("ALPHA-REVIEW"))?.id).toBe("sess_a");
    expect((await repo.findByIdOrName("sess_b"))?.id).toBe("sess_b");

    // Duplicate name rejected
    await expect(repo.rename("sess_b", "Alpha-Review")).rejects.toBeInstanceOf(
      SessionNameConflictError,
    );

    // Valid rename + clear back to generated ID
    const renamed = await repo.rename("sess_b", "beta-review");
    expect(renamed?.name).toBe("beta-review");
    expect((await repo.findByIdOrName("beta-review"))?.id).toBe("sess_b");

    const cleared = await repo.rename("beta-review", null);
    expect(cleared?.name).toBeUndefined();

    expect(await repo.delete("sess_a")).toBe(true);
    expect(await repo.load("sess_a")).toBeNull();
    expect(await repo.delete("sess_a")).toBe(false);
  });

  it("matches canonical GitHub PR URLs and exact local paths, but not freeform prompts", async () => {
    const dir = await makeTempDataDir();
    const repo = new SessionRepository(dir);

    const localTarget = path.join(dir, "project");
    await repo.save(
      makeSession({
        id: "sess_pr_old",
        updatedAt: "2026-11-26T08:00:00.000Z",
      }),
    );
    await repo.save(
      makeSession({
        id: "sess_pr_new",
        updatedAt: "2026-11-26T11:00:00.000Z",
      }),
    );
    await repo.save(
      makeSession({
        id: "sess_local",
        source: {
          kind: "local-path",
          resolvedPath: localTarget,
          displayPath: "project",
          isDirectory: true,
          fileCount: 4,
        },
        updatedAt: "2026-11-26T10:00:00.000Z",
      }),
    );
    await repo.save(
      makeSession({
        id: "sess_prompt",
        source: { kind: "prompt", prompt: "Explain OAuth" },
      }),
    );

    const prMatch = await repo.findMatchingTarget(
      "https://github.com/acme-dev/demo-app/pull/6443/files",
    );
    expect(prMatch?.id).toBe("sess_pr_new");

    const localMatch = await repo.findMatchingTarget(localTarget);
    expect(localMatch?.id).toBe("sess_local");

    // Different focus prompt should not match the promptless local session
    expect(await repo.findMatchingTarget(localTarget, "Different focus")).toBeNull();

    // Freeform prompt never auto-resumes
    expect(await repo.findMatchingTarget("Explain OAuth")).toBeNull();
  });
});
