import { z } from "zod/v4";

export const AgentDriverIdSchema = z.enum(["claude", "codex"]);
export type AgentDriverId = z.infer<typeof AgentDriverIdSchema>;

export const NodeStatusSchema = z.enum(["pending", "streaming", "ready", "error"]);
export type NodeStatus = z.infer<typeof NodeStatusSchema>;

export const Stage2StatusSchema = z.enum(["idle", "loading", "ready", "error"]);
export type Stage2Status = z.infer<typeof Stage2StatusSchema>;

export const NodeLayoutSchema = z.object({
  x: z.number(),
  y: z.number(),
});
export type NodeLayout = z.infer<typeof NodeLayoutSchema>;

export const PrFileStatSchema = z.object({
  path: z.string(),
  additions: z.number().int().nonnegative(),
  deletions: z.number().int().nonnegative(),
});
export type PrFileStat = z.infer<typeof PrFileStatSchema>;

export const GitHubPrSourceSchema = z.object({
  kind: z.literal("github-pr"),
  url: z.string().url(),
  owner: z.string().min(1),
  repo: z.string().min(1),
  number: z.number().int().positive(),
  title: z.string().optional(),
  author: z.string().optional(),
  state: z.string().optional(),
  baseBranch: z.string().optional(),
  headBranch: z.string().optional(),
  additions: z.number().int().nonnegative().optional(),
  deletions: z.number().int().nonnegative().optional(),
  changedFiles: z.number().int().nonnegative().optional(),
  files: z.array(PrFileStatSchema).optional(),
  labels: z.array(z.string()).optional(),
});
export type GitHubPrSource = z.infer<typeof GitHubPrSourceSchema>;

export const LocalPathSourceSchema = z.object({
  kind: z.literal("local-path"),
  resolvedPath: z.string().min(1),
  displayPath: z.string().min(1),
  isDirectory: z.boolean(),
  fileCount: z.number().int().nonnegative(),
  prompt: z.string().optional(),
});
export type LocalPathSource = z.infer<typeof LocalPathSourceSchema>;

export const FreeformPromptSourceSchema = z.object({
  kind: z.literal("prompt"),
  prompt: z.string().min(1),
  workingDirectory: z.string().optional(),
});
export type FreeformPromptSource = z.infer<typeof FreeformPromptSourceSchema>;

export const WebUrlSourceSchema = z.object({
  kind: z.literal("web-url"),
  url: z.string().url(),
  hostname: z.string().min(1),
  title: z.string().optional(),
  contentType: z.string().optional(),
  prompt: z.string().optional(),
});
export type WebUrlSource = z.infer<typeof WebUrlSourceSchema>;

export const SourceMetadataSchema = z.discriminatedUnion("kind", [
  GitHubPrSourceSchema,
  LocalPathSourceSchema,
  FreeformPromptSourceSchema,
  WebUrlSourceSchema,
]);
export type SourceMetadata = z.infer<typeof SourceMetadataSchema>;

export const NodeSnapshotSchema = z.object({
  id: z.string().min(1),
  openUiSource: z.string(),
  label: z.string().min(1),
  createdAt: z.string(),
});
export type NodeSnapshot = z.infer<typeof NodeSnapshotSchema>;

export const ExplorationNodeSchema = z.object({
  id: z.string().min(1),
  parentId: z.string().min(1).nullable(),
  childIds: z.array(z.string().min(1)),
  triggerKey: z.string().min(1).optional(),
  title: z.string().min(1),
  prompt: z.string(),
  openUiSource: z.string(),
  snapshots: z.array(NodeSnapshotSchema).optional(),
  activeSnapshotId: z.string().min(1).optional(),
  status: NodeStatusSchema,
  error: z.string().optional(),
  source: SourceMetadataSchema.optional(),
  sourceError: z.string().optional(),
  stage2Status: Stage2StatusSchema.optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  layout: NodeLayoutSchema.optional(),
});
export type ExplorationNode = z.infer<typeof ExplorationNodeSchema>;

export const BlockReferenceSchema = z.object({
  nodeId: z.string().min(1),
  nodeTitle: z.string().min(1),
  blockId: z.string().min(1),
  blockType: z.string().min(1),
  label: z.string().min(1),
  excerpt: z.string(),
});
export type BlockReference = z.infer<typeof BlockReferenceSchema>;

export const ChatMessageStatusSchema = z.enum(["streaming", "ready", "error"]);
export type ChatMessageStatus = z.infer<typeof ChatMessageStatusSchema>;

export const ApprovalKindSchema = z.enum(["read", "command", "write", "network", "permission"]);
export type ApprovalKind = z.infer<typeof ApprovalKindSchema>;

export const ApprovalDecisionSchema = z.enum(["allow_once", "allow_session", "deny"]);
export type ApprovalDecision = z.infer<typeof ApprovalDecisionSchema>;

export const ApprovalStatusSchema = z.enum(["pending", "allowed", "denied"]);
export type ApprovalStatus = z.infer<typeof ApprovalStatusSchema>;

export const ApprovalRequestSchema = z.object({
  id: z.string().min(1),
  toolName: z.string().min(1),
  kind: ApprovalKindSchema,
  title: z.string().min(1),
  detail: z.string(),
  isMutation: z.boolean(),
  status: ApprovalStatusSchema,
  decision: ApprovalDecisionSchema.optional(),
  createdAt: z.string(),
});
export type ApprovalRequest = z.infer<typeof ApprovalRequestSchema>;

export const SuggestedBranchSchema = z.object({
  title: z.string().min(1),
  focusHint: z.string().min(1),
});
export type SuggestedBranch = z.infer<typeof SuggestedBranchSchema>;

export const ChatMessageSchema = z.object({
  id: z.string().min(1),
  role: z.enum(["user", "assistant"]),
  content: z.string(),
  openUiSource: z.string().optional(),
  references: z.array(BlockReferenceSchema),
  status: ChatMessageStatusSchema,
  error: z.string().optional(),
  createdAt: z.string(),
  promotedNodeId: z.string().optional(),
  suggestedBranch: SuggestedBranchSchema.optional(),
});
export type ChatMessage = z.infer<typeof ChatMessageSchema>;

export const SessionStateSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).optional(),
  driver: AgentDriverIdSchema,
  title: z.string().min(1),
  source: SourceMetadataSchema,
  sourceError: z.string().optional(),
  stage2Status: Stage2StatusSchema,
  rootNodeId: z.string().min(1),
  rootNodeIds: z.array(z.string().min(1)).optional(),
  nodes: z.record(z.string(), ExplorationNodeSchema),
  messages: z.array(ChatMessageSchema),
  pendingApprovals: z.array(ApprovalRequestSchema).optional(),
  createdAt: z.string(),
  updatedAt: z.string().optional(),
});
export type SessionState = z.infer<typeof SessionStateSchema>;

export const SessionSummarySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).optional(),
  title: z.string().min(1),
  driver: AgentDriverIdSchema,
  source: SourceMetadataSchema,
  nodeCount: z.number().int().nonnegative(),
  messageCount: z.number().int().nonnegative(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type SessionSummary = z.infer<typeof SessionSummarySchema>;

export const CreateSessionRequestSchema = z.object({
  target: z.string().trim().min(1),
  prompt: z.string().trim().optional(),
  name: z.string().trim().min(1).optional(),
  agent: AgentDriverIdSchema.optional(),
});
export type CreateSessionRequest = z.infer<typeof CreateSessionRequestSchema>;

export const RenameSessionRequestSchema = z.object({
  name: z.string().trim().nullable(),
});
export type RenameSessionRequest = z.infer<typeof RenameSessionRequestSchema>;

export const AddRootRequestSchema = z.object({
  target: z.string().trim().min(1),
  prompt: z.string().trim().optional(),
});
export type AddRootRequest = z.infer<typeof AddRootRequestSchema>;

export const DrilldownRequestSchema = z.object({
  parentNodeId: z.string().min(1),
  triggerKey: z.string().min(1),
  title: z.string().min(1),
  focusHint: z.string().optional(),
  filePaths: z.array(z.string()).optional(),
});
export type DrilldownRequest = z.infer<typeof DrilldownRequestSchema>;

export const ChatRequestSchema = z.object({
  activeNodeId: z.string().min(1),
  message: z.string().trim().min(1),
  references: z.array(BlockReferenceSchema).default([]),
});
export type ChatRequest = z.infer<typeof ChatRequestSchema>;

export const PromoteChatRequestSchema = z.object({
  messageId: z.string().min(1),
  parentNodeId: z.string().min(1).optional(),
  title: z.string().min(1).optional(),
});
export type PromoteChatRequest = z.infer<typeof PromoteChatRequestSchema>;

export const CancelRequestSchema = z.object({
  requestId: z.string().min(1),
});
export type CancelRequest = z.infer<typeof CancelRequestSchema>;

export const RetryNodeRequestSchema = z.object({
  nodeId: z.string().min(1),
});
export type RetryNodeRequest = z.infer<typeof RetryNodeRequestSchema>;

export const RetryChatRequestSchema = z.object({
  messageId: z.string().min(1),
  activeNodeId: z.string().min(1).optional(),
});
export type RetryChatRequest = z.infer<typeof RetryChatRequestSchema>;

export const ResolveApprovalRequestSchema = z.object({
  decision: ApprovalDecisionSchema,
});
export type ResolveApprovalRequest = z.infer<typeof ResolveApprovalRequestSchema>;

export const RestoreSnapshotRequestSchema = z.object({
  nodeId: z.string().min(1),
  snapshotId: z.string().min(1),
});
export type RestoreSnapshotRequest = z.infer<typeof RestoreSnapshotRequestSchema>;

export const ServerEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("session.snapshot"),
    session: SessionStateSchema,
  }),
  z.object({
    type: z.literal("session.updated"),
    sessionId: z.string().min(1),
    name: z.string().min(1).nullable(),
    updatedAt: z.string(),
  }),
  z.object({
    type: z.literal("source.ready"),
    nodeId: z.string().min(1).optional(),
    title: z.string().min(1),
    source: SourceMetadataSchema,
  }),
  z.object({
    type: z.literal("source.stage2"),
    nodeId: z.string().min(1).optional(),
    status: Stage2StatusSchema,
    error: z.string().optional(),
  }),
  z.object({
    type: z.literal("source.error"),
    nodeId: z.string().min(1).optional(),
    error: z.string().min(1),
  }),
  z.object({
    type: z.literal("node.created"),
    node: ExplorationNodeSchema,
  }),
  z.object({
    type: z.literal("node.delta"),
    nodeId: z.string().min(1),
    delta: z.string(),
  }),
  z.object({
    type: z.literal("node.status"),
    nodeId: z.string().min(1),
    status: NodeStatusSchema,
    error: z.string().optional(),
    openUiSource: z.string().optional(),
    snapshots: z.array(NodeSnapshotSchema).optional(),
    activeSnapshotId: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal("chat.created"),
    message: ChatMessageSchema,
  }),
  z.object({
    type: z.literal("chat.delta"),
    messageId: z.string().min(1),
    delta: z.string(),
  }),
  z.object({
    type: z.literal("chat.openui.delta"),
    messageId: z.string().min(1),
    delta: z.string(),
  }),
  z.object({
    type: z.literal("chat.status"),
    messageId: z.string().min(1),
    status: ChatMessageStatusSchema,
    content: z.string().optional(),
    openUiSource: z.string().optional(),
    error: z.string().optional(),
    suggestedBranch: SuggestedBranchSchema.optional(),
  }),
  z.object({
    type: z.literal("chat.promoted"),
    messageId: z.string().min(1),
    nodeId: z.string().min(1),
  }),
  z.object({
    type: z.literal("approval.requested"),
    approval: ApprovalRequestSchema,
  }),
  z.object({
    type: z.literal("approval.resolved"),
    approvalId: z.string().min(1),
    status: ApprovalStatusSchema,
    decision: ApprovalDecisionSchema,
  }),
]);
export type ServerEvent = z.infer<typeof ServerEventSchema>;
