import type { EventEmitter } from "node:events";
import type { Readable, Writable } from "node:stream";
import type {
  AgentDriverId,
  ApprovalDecision,
  ApprovalKind,
  BlockReference,
} from "@showme/shared";

export interface AgentAvailability {
  driver: AgentDriverId;
  ok: boolean;
  version?: string;
  reason?: string;
}

export interface ToolApprovalPrompt {
  toolName: string;
  kind: ApprovalKind;
  title: string;
  detail: string;
  isMutation: boolean;
  sessionScopeKey?: string;
}

export type ApprovalHandler = (prompt: ToolApprovalPrompt) => Promise<ApprovalDecision>;

export interface SessionInitContext {
  sessionId: string;
  title: string;
  sourceContext: string;
  workingDirectory?: string;
  allowApprovals?: boolean;
  onApprovalRequest?: ApprovalHandler;
}

export interface NodeStreamRequest {
  requestId: string;
  nodeId: string;
  isRoot: boolean;
  title: string;
  prompt: string;
  context: string;
  parentSummary?: string;
}

export interface NodeStreamResult {
  openUiSource: string;
}

export interface ChatStreamRequest {
  requestId: string;
  messageId: string;
  activeNodeTitle: string;
  activeNodeSource: string;
  userMessage: string;
  references: BlockReference[];
  history: Array<{ role: "user" | "assistant"; content: string }>;
}

export interface ChatStreamResult {
  content: string;
}

export interface AgentDriver {
  readonly id: AgentDriverId;
  checkAvailability(): Promise<AgentAvailability>;
  startSession(ctx: SessionInitContext): Promise<void>;
  streamNode(
    req: NodeStreamRequest,
    onDelta: (chunk: string) => void,
  ): Promise<NodeStreamResult>;
  streamChat(
    req: ChatStreamRequest,
    onDelta: (chunk: string) => void,
  ): Promise<ChatStreamResult>;
  cancel(requestId: string): Promise<void>;
  dispose(): Promise<void>;
}

export interface SpawnedProcess extends EventEmitter {
  pid?: number;
  stdin: Writable | null;
  stdout: Readable | null;
  stderr: Readable | null;
  killed: boolean;
  kill(signal?: NodeJS.Signals | number): boolean;
}

export type ProcessSpawner = (
  command: string,
  args: string[],
  options: { cwd?: string; env?: NodeJS.ProcessEnv },
) => SpawnedProcess;

export function buildChatSystemPrompt(allowApprovals = false): string {
  return [
    "You are ShowMe, an interactive visual code and pull-request review assistant.",
    "You are answering in the persistent right-hand Chat & Comments sidebar next to an OpenUI explanation view.",
    "Keep answers concise, direct, technically accurate, and formatted in clean Markdown (wrap code identifiers in backticks).",
    "When the user attaches block references, ground your answer specifically in those referenced blocks and explain concrete edge cases or code paths.",
    "IMPORTANT — Two response modes:",
    "1. Questions / discussion: reply ONLY in concise Markdown. NEVER output raw OpenUI Lang in normal Q&A.",
    "2. Requests to modify, translate, simplify, expand, or adjust the active view, diagram, or any block on the current page:",
    "   - First write a brief 1-sentence confirmation in the user's language.",
    "   - Then emit the COMPLETE updated OpenUI Lang program for the active page wrapped strictly between <<<OPENUI_UPDATE>>> and <<<END_OPENUI_UPDATE>>> markers (no markdown code fences inside).",
    "   - Preserve all unchanged sections, diagrams, and ExploreGroup/ExploreButton items from the current view unless the user asked to remove them.",
    "   - Keep using the exact OpenUI Lang component signatures present in the current view (Page, Section, Card, Text, MetricRow, Metric, KeyValueList, KeyValueItem, BulletList, RiskBadge, Callout, CodeBlock, CodeDiff, Diagram, ExploreGroup, ExploreButton).",
    allowApprovals
      ? "Interactive tool approvals are enabled: when the user asks you to inspect files/folders outside the workspace, run shell/gh/git commands, or edit files, invoke the appropriate tool so ShowMe can prompt the user for explicit approval before execution."
      : "Never claim to modify repository files or post comments to GitHub; you operate strictly in read-only mode.",
  ].join("\n");
}

export const CHAT_SYSTEM_PROMPT = buildChatSystemPrompt(false);

export function buildNodeUserPrompt(req: NodeStreamRequest): string {
  const parts: string[] = [];
  if (req.isRoot) {
    parts.push(
      `Create the top-level OpenUI Lang overview page for: ${req.title}`,
      "Focus on a fast, scannable summary, key metrics/risks, a helpful diagram if applicable, and 3-6 ExploreButton drill-down items.",
    );
  } else {
    parts.push(
      `Create a focused OpenUI Lang drill-down page for subtopic: ${req.title}`,
      req.prompt ? `Specific focus: ${req.prompt}` : "",
      req.parentSummary ? `Parent context summary:\n${req.parentSummary}` : "",
      "Include concrete CodeDiff/CodeBlock snippets or a Diagram where helpful, call out edge cases/risks, and include 2-4 deeper ExploreButton items.",
    );
  }

  parts.push(
    "",
    "--- SOURCE CONTEXT ---",
    req.context,
    "--- END SOURCE CONTEXT ---",
    "",
    "Output ONLY raw OpenUI Lang statements starting with `root = Page(...)`. No markdown fences, no commentary.",
  );

  return parts.filter((x) => x !== undefined).join("\n");
}

export function buildChatUserPrompt(req: ChatStreamRequest, sessionContext?: string): string {
  const lines: string[] = [];

  if (sessionContext) {
    lines.push("## Session Context", sessionContext.slice(0, 12_000), "");
  }

  lines.push(`## Active View: ${req.activeNodeTitle}`);
  if (req.activeNodeSource.trim()) {
    lines.push("Current OpenUI Lang source of the active view:", req.activeNodeSource.slice(0, 16_000), "");
  }

  if (req.references.length > 0) {
    lines.push("## Referenced Blocks");
    for (const ref of req.references) {
      lines.push(
        `- [${ref.nodeTitle} > ${ref.blockType}: ${ref.label}] (blockId=${ref.blockId})`,
        ref.excerpt ? `  Excerpt: ${ref.excerpt.slice(0, 800)}` : "",
      );
    }
    lines.push("");
  }

  if (req.history.length > 0) {
    lines.push("## Recent Chat History");
    for (const h of req.history.slice(-6)) {
      lines.push(`${h.role.toUpperCase()}: ${h.content.slice(0, 1000)}`);
    }
    lines.push("");
  }

  lines.push("## User Comment / Question", req.userMessage);
  return lines.join("\n");
}
