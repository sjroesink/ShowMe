import type { AgentDriverId } from "@showme/shared";
import { ClaudeCliDriver, type ClaudeDriverOptions } from "./claude-driver.js";
import { CodexAppServerDriver, type CodexDriverOptions } from "./codex-driver.js";
import type { AgentAvailability, AgentDriver } from "./types.js";

export * from "./types.js";
export * from "./openui-sanitizer.js";
export * from "./chat-router.js";
export * from "./claude-driver.js";
export * from "./codex-driver.js";

export interface DriverFactoryOptions {
  claude?: ClaudeDriverOptions;
  codex?: CodexDriverOptions;
}

export function createAgentDriver(
  id: AgentDriverId,
  options: DriverFactoryOptions = {},
): AgentDriver {
  switch (id) {
    case "claude":
      return new ClaudeCliDriver(options.claude);
    case "codex":
      return new CodexAppServerDriver(options.codex);
  }
}

export interface DriverResolution {
  driver: AgentDriver;
  availability: AgentAvailability;
}

export async function resolveAgentDriver(
  preferred?: AgentDriverId,
  options: DriverFactoryOptions = {},
): Promise<DriverResolution> {
  if (preferred) {
    const driver = createAgentDriver(preferred, options);
    const availability = await driver.checkAvailability();
    if (!availability.ok) {
      const other: AgentDriverId = preferred === "claude" ? "codex" : "claude";
      throw new Error(
        `Selected agent CLI '${preferred}' is not available (${availability.reason ?? "not found"}). ` +
          `Install '${preferred}' or run with --agent ${other}.`,
      );
    }
    return { driver, availability };
  }

  // Auto-detect: prefer claude first, fall back to codex
  const order: AgentDriverId[] = ["claude", "codex"];
  const reasons: string[] = [];
  for (const id of order) {
    const driver = createAgentDriver(id, options);
    const availability = await driver.checkAvailability();
    if (availability.ok) {
      return { driver, availability };
    }
    reasons.push(`${id}: ${availability.reason ?? "unavailable"}`);
  }

  throw new Error(
    `No supported CLI agent found on PATH. Install either Claude Code ('claude') or Codex CLI ('codex'). Checked: ${reasons.join("; ")}`,
  );
}
