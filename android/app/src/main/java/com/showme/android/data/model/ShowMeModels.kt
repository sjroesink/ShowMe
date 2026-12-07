package com.showme.android.data.model

import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonClassDiscriminator

val ShowMeJson = Json {
    ignoreUnknownKeys = true
    encodeDefaults = true
    explicitNulls = false
}

@Serializable
enum class AgentDriverId {
    @SerialName("claude")
    CLAUDE,

    @SerialName("codex")
    CODEX,
}

@Serializable
enum class NodeStatus {
    @SerialName("pending")
    PENDING,

    @SerialName("streaming")
    STREAMING,

    @SerialName("ready")
    READY,

    @SerialName("error")
    ERROR,
}

@Serializable
enum class Stage2Status {
    @SerialName("idle")
    IDLE,

    @SerialName("loading")
    LOADING,

    @SerialName("ready")
    READY,

    @SerialName("error")
    ERROR,
}

@Serializable
data class NodeLayout(val x: Double, val y: Double)

@Serializable
data class PrFileStat(
    val path: String,
    val additions: Int,
    val deletions: Int,
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
@JsonClassDiscriminator("kind")
sealed class SourceMetadata {
    @Serializable
    @SerialName("github-pr")
    data class GitHubPr(
        val url: String,
        val owner: String,
        val repo: String,
        val number: Int,
        val title: String? = null,
        val author: String? = null,
        val state: String? = null,
        val baseBranch: String? = null,
        val headBranch: String? = null,
        val additions: Int? = null,
        val deletions: Int? = null,
        val changedFiles: Int? = null,
        val files: List<PrFileStat>? = null,
        val labels: List<String>? = null,
    ) : SourceMetadata()

    @Serializable
    @SerialName("local-path")
    data class LocalPath(
        val resolvedPath: String,
        val displayPath: String,
        val isDirectory: Boolean,
        val fileCount: Int,
        val prompt: String? = null,
    ) : SourceMetadata()

    @Serializable
    @SerialName("prompt")
    data class Prompt(
        val prompt: String,
        val workingDirectory: String? = null,
    ) : SourceMetadata()

    @Serializable
    @SerialName("web-url")
    data class WebUrl(
        val url: String,
        val hostname: String,
        val title: String? = null,
        val contentType: String? = null,
        val prompt: String? = null,
    ) : SourceMetadata()
}

@Serializable
data class NodeSnapshot(
    val id: String,
    val openUiSource: String,
    val label: String,
    val createdAt: String,
)

@Serializable
data class ExplorationNode(
    val id: String,
    val parentId: String? = null,
    val childIds: List<String> = emptyList(),
    val triggerKey: String? = null,
    val title: String,
    val prompt: String = "",
    val openUiSource: String = "",
    val snapshots: List<NodeSnapshot>? = null,
    val activeSnapshotId: String? = null,
    val status: NodeStatus = NodeStatus.PENDING,
    val error: String? = null,
    val source: SourceMetadata? = null,
    val sourceError: String? = null,
    val stage2Status: Stage2Status? = null,
    val createdAt: String,
    val updatedAt: String,
    val layout: NodeLayout? = null,
)

@Serializable
data class BlockReference(
    val nodeId: String,
    val nodeTitle: String,
    val blockId: String,
    val blockType: String,
    val label: String,
    val excerpt: String = "",
)

@Serializable
enum class ChatMessageStatus {
    @SerialName("streaming")
    STREAMING,

    @SerialName("ready")
    READY,

    @SerialName("error")
    ERROR,
}

@Serializable
enum class ApprovalKind {
    @SerialName("read")
    READ,

    @SerialName("command")
    COMMAND,

    @SerialName("write")
    WRITE,

    @SerialName("network")
    NETWORK,

    @SerialName("permission")
    PERMISSION,
}

@Serializable
enum class ApprovalDecision(val wire: String) {
    @SerialName("allow_once")
    ALLOW_ONCE("allow_once"),

    @SerialName("allow_session")
    ALLOW_SESSION("allow_session"),

    @SerialName("deny")
    DENY("deny"),
}

@Serializable
enum class ApprovalStatus {
    @SerialName("pending")
    PENDING,

    @SerialName("allowed")
    ALLOWED,

    @SerialName("denied")
    DENIED,
}

@Serializable
data class ApprovalRequest(
    val id: String,
    val toolName: String,
    val kind: ApprovalKind,
    val title: String,
    val detail: String,
    val isMutation: Boolean,
    val status: ApprovalStatus,
    val decision: ApprovalDecision? = null,
    val createdAt: String,
)

@Serializable
data class SuggestedBranch(
    val title: String,
    val focusHint: String,
)

@Serializable
data class ChatMessage(
    val id: String,
    val role: String,
    val content: String = "",
    val openUiSource: String? = null,
    val references: List<BlockReference> = emptyList(),
    val status: ChatMessageStatus = ChatMessageStatus.READY,
    val error: String? = null,
    val createdAt: String,
    val promotedNodeId: String? = null,
    val suggestedBranch: SuggestedBranch? = null,
)

@Serializable
data class SessionState(
    val id: String,
    val name: String? = null,
    val driver: AgentDriverId = AgentDriverId.CLAUDE,
    val title: String,
    val source: SourceMetadata,
    val sourceError: String? = null,
    val stage2Status: Stage2Status = Stage2Status.IDLE,
    val rootNodeId: String,
    val rootNodeIds: List<String>? = null,
    val nodes: Map<String, ExplorationNode> = emptyMap(),
    val messages: List<ChatMessage> = emptyList(),
    val pendingApprovals: List<ApprovalRequest>? = null,
    val createdAt: String,
    val updatedAt: String? = null,
) {
    fun effectiveRootNodeIds(): List<String> =
        if (!rootNodeIds.isNullOrEmpty()) rootNodeIds else listOf(rootNodeId)

    fun toSummary(): SessionSummary = SessionSummary(
        id = id,
        name = name,
        title = title,
        driver = driver,
        source = source,
        nodeCount = nodes.size,
        messageCount = messages.size,
        createdAt = createdAt,
        updatedAt = updatedAt ?: createdAt,
    )
}

@Serializable
data class SessionSummary(
    val id: String,
    val name: String? = null,
    val title: String,
    val driver: AgentDriverId = AgentDriverId.CLAUDE,
    val source: SourceMetadata,
    val nodeCount: Int = 0,
    val messageCount: Int = 0,
    val createdAt: String,
    val updatedAt: String,
)

@Serializable
data class HealthResponse(
    val ok: Boolean,
    val app: String? = null,
    val version: String? = null,
    val allowLocalPaths: Boolean? = null,
)

@Serializable
data class SessionListResponse(
    val defaultSessionId: String? = null,
    val sessions: List<SessionSummary> = emptyList(),
)

@Serializable
data class SessionEnvelope(val session: SessionState)

@Serializable
data class NodeEnvelope(val node: ExplorationNode, val created: Boolean? = null)

@Serializable
data class ChatResponseEnvelope(
    val userMessage: ChatMessage? = null,
    val assistantMessage: ChatMessage? = null,
)

@Serializable
data class DeleteSessionResponse(
    val ok: Boolean = true,
    val defaultSessionId: String? = null,
)

@Serializable
data class ApprovalEnvelope(val approval: ApprovalRequest)

@Serializable
data class ErrorResponse(val error: String? = null)

@Serializable
data class CreateSessionRequest(
    val target: String,
    val prompt: String? = null,
    val name: String? = null,
    val agent: AgentDriverId? = null,
)

@Serializable
data class RenameSessionRequest(val name: String?)

@Serializable
data class AddRootRequest(
    val target: String,
    val prompt: String? = null,
)

@Serializable
data class DrilldownRequest(
    val parentNodeId: String,
    val triggerKey: String,
    val title: String,
    val focusHint: String? = null,
    val filePaths: List<String>? = null,
)

@Serializable
data class ChatRequest(
    val activeNodeId: String,
    val message: String,
    val references: List<BlockReference> = emptyList(),
)

@Serializable
data class PromoteChatRequest(
    val messageId: String,
    val parentNodeId: String? = null,
    val title: String? = null,
)

@Serializable
data class CancelRequest(val requestId: String)

@Serializable
data class RetryNodeRequest(val nodeId: String)

@Serializable
data class RetryChatRequest(
    val messageId: String,
    val activeNodeId: String? = null,
)

@Serializable
data class RestoreSnapshotRequest(
    val nodeId: String,
    val snapshotId: String,
)

@Serializable
data class ResolveApprovalRequest(val decision: ApprovalDecision)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
@JsonClassDiscriminator("type")
sealed class ServerEvent {
    @Serializable
    @SerialName("session.snapshot")
    data class SessionSnapshot(val session: SessionState) : ServerEvent()

    @Serializable
    @SerialName("session.updated")
    data class SessionUpdated(
        val sessionId: String,
        val name: String? = null,
        val updatedAt: String,
    ) : ServerEvent()

    @Serializable
    @SerialName("source.ready")
    data class SourceReady(
        val nodeId: String? = null,
        val title: String,
        val source: SourceMetadata,
    ) : ServerEvent()

    @Serializable
    @SerialName("source.stage2")
    data class SourceStage2(
        val nodeId: String? = null,
        val status: Stage2Status,
        val error: String? = null,
    ) : ServerEvent()

    @Serializable
    @SerialName("source.error")
    data class SourceError(
        val nodeId: String? = null,
        val error: String,
    ) : ServerEvent()

    @Serializable
    @SerialName("node.created")
    data class NodeCreated(val node: ExplorationNode) : ServerEvent()

    @Serializable
    @SerialName("node.delta")
    data class NodeDelta(val nodeId: String, val delta: String) : ServerEvent()

    @Serializable
    @SerialName("node.status")
    data class NodeStatusChanged(
        val nodeId: String,
        val status: NodeStatus,
        val error: String? = null,
        val openUiSource: String? = null,
        val snapshots: List<NodeSnapshot>? = null,
        val activeSnapshotId: String? = null,
    ) : ServerEvent()

    @Serializable
    @SerialName("chat.created")
    data class ChatCreated(val message: ChatMessage) : ServerEvent()

    @Serializable
    @SerialName("chat.delta")
    data class ChatDelta(val messageId: String, val delta: String) : ServerEvent()

    @Serializable
    @SerialName("chat.openui.delta")
    data class ChatOpenUiDelta(val messageId: String, val delta: String) : ServerEvent()

    @Serializable
    @SerialName("chat.status")
    data class ChatStatusChanged(
        val messageId: String,
        val status: ChatMessageStatus,
        val content: String? = null,
        val openUiSource: String? = null,
        val error: String? = null,
        val suggestedBranch: SuggestedBranch? = null,
    ) : ServerEvent()

    @Serializable
    @SerialName("chat.promoted")
    data class ChatPromoted(val messageId: String, val nodeId: String) : ServerEvent()

    @Serializable
    @SerialName("approval.requested")
    data class ApprovalRequested(val approval: ApprovalRequest) : ServerEvent()

    @Serializable
    @SerialName("approval.resolved")
    data class ApprovalResolved(
        val approvalId: String,
        val status: ApprovalStatus,
        val decision: ApprovalDecision,
    ) : ServerEvent()
}
