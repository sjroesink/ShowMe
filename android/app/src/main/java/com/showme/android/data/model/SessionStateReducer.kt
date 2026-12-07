package com.showme.android.data.model

data class ReducedSession(
    val session: SessionState,
    val pendingApprovals: List<ApprovalRequest>,
)

fun applyServerEvent(
    currentSession: SessionState?,
    currentApprovals: List<ApprovalRequest>,
    event: ServerEvent,
): ReducedSession? {
    if (event is ServerEvent.SessionSnapshot) {
        return ReducedSession(
            session = event.session,
            pendingApprovals = event.session.pendingApprovals.orEmpty(),
        )
    }

    val session = currentSession ?: return null

    return when (event) {
        is ServerEvent.SessionUpdated -> ReducedSession(
            session = session.copy(
                name = event.name,
                updatedAt = event.updatedAt,
            ),
            pendingApprovals = currentApprovals,
        )

        is ServerEvent.SourceReady -> {
            val targetId = event.nodeId ?: session.rootNodeId
            val target = session.nodes[targetId]
            val updatedNodes = if (target != null) {
                session.nodes + (target.id to target.copy(
                    title = event.title,
                    source = event.source,
                    sourceError = null,
                ))
            } else {
                session.nodes
            }
            val isPrimary = targetId == session.rootNodeId
            ReducedSession(
                session = session.copy(
                    title = if (isPrimary) event.title else session.title,
                    source = if (isPrimary) event.source else session.source,
                    sourceError = if (isPrimary) null else session.sourceError,
                    nodes = updatedNodes,
                ),
                pendingApprovals = currentApprovals,
            )
        }

        is ServerEvent.SourceStage2 -> {
            val targetId = event.nodeId ?: session.rootNodeId
            val target = session.nodes[targetId]
            val updatedNodes = if (target != null) {
                session.nodes + (target.id to target.copy(stage2Status = event.status))
            } else {
                session.nodes
            }
            ReducedSession(
                session = session.copy(
                    stage2Status = if (targetId == session.rootNodeId) event.status else session.stage2Status,
                    nodes = updatedNodes,
                ),
                pendingApprovals = currentApprovals,
            )
        }

        is ServerEvent.SourceError -> {
            val targetId = event.nodeId ?: session.rootNodeId
            val target = session.nodes[targetId]
            val updatedNodes = if (target != null) {
                session.nodes + (target.id to target.copy(sourceError = event.error))
            } else {
                session.nodes
            }
            ReducedSession(
                session = session.copy(
                    sourceError = if (targetId == session.rootNodeId) event.error else session.sourceError,
                    nodes = updatedNodes,
                ),
                pendingApprovals = currentApprovals,
            )
        }

        is ServerEvent.NodeCreated -> {
            val parent = event.node.parentId?.let { session.nodes[it] }
            val nextNodes = session.nodes.toMutableMap()
            nextNodes[event.node.id] = event.node
            if (parent != null && event.node.id !in parent.childIds) {
                nextNodes[parent.id] = parent.copy(childIds = parent.childIds + event.node.id)
            }
            val existingRoots = session.effectiveRootNodeIds()
            val nextRoots = if (event.node.parentId == null && event.node.id !in existingRoots) {
                existingRoots + event.node.id
            } else {
                existingRoots
            }
            ReducedSession(
                session = session.copy(rootNodeIds = nextRoots, nodes = nextNodes),
                pendingApprovals = currentApprovals,
            )
        }

        is ServerEvent.NodeDelta -> {
            val target = session.nodes[event.nodeId] ?: return ReducedSession(session, currentApprovals)
            val nextStatus = if (target.status == NodeStatus.PENDING) NodeStatus.STREAMING else target.status
            ReducedSession(
                session = session.copy(
                    nodes = session.nodes + (target.id to target.copy(
                        status = nextStatus,
                        openUiSource = target.openUiSource + event.delta,
                    )),
                ),
                pendingApprovals = currentApprovals,
            )
        }

        is ServerEvent.NodeStatusChanged -> {
            val target = session.nodes[event.nodeId] ?: return ReducedSession(session, currentApprovals)
            val clearingErrors = event.status == NodeStatus.PENDING || event.status == NodeStatus.STREAMING
            ReducedSession(
                session = session.copy(
                    sourceError = if (clearingErrors && event.nodeId == session.rootNodeId) null else session.sourceError,
                    nodes = session.nodes + (target.id to target.copy(
                        status = event.status,
                        error = event.error,
                        sourceError = if (clearingErrors) null else target.sourceError,
                        openUiSource = event.openUiSource ?: target.openUiSource,
                        snapshots = event.snapshots ?: target.snapshots,
                        activeSnapshotId = event.activeSnapshotId ?: target.activeSnapshotId,
                    )),
                ),
                pendingApprovals = currentApprovals,
            )
        }

        is ServerEvent.ChatCreated -> {
            if (session.messages.any { it.id == event.message.id }) {
                ReducedSession(session, currentApprovals)
            } else {
                ReducedSession(
                    session = session.copy(messages = session.messages + event.message),
                    pendingApprovals = currentApprovals,
                )
            }
        }

        is ServerEvent.ChatDelta -> ReducedSession(
            session = session.copy(
                messages = session.messages.map { m ->
                    if (m.id == event.messageId) m.copy(content = m.content + event.delta) else m
                },
            ),
            pendingApprovals = currentApprovals,
        )

        is ServerEvent.ChatOpenUiDelta -> ReducedSession(
            session = session.copy(
                messages = session.messages.map { m ->
                    if (m.id == event.messageId) {
                        m.copy(openUiSource = (m.openUiSource ?: "") + event.delta)
                    } else {
                        m
                    }
                },
            ),
            pendingApprovals = currentApprovals,
        )

        is ServerEvent.ChatStatusChanged -> ReducedSession(
            session = session.copy(
                messages = session.messages.map { m ->
                    if (m.id == event.messageId) {
                        m.copy(
                            status = event.status,
                            content = event.content ?: m.content,
                            openUiSource = when {
                                event.openUiSource == null -> m.openUiSource
                                event.openUiSource.isEmpty() -> null
                                else -> event.openUiSource
                            },
                            error = event.error,
                            suggestedBranch = event.suggestedBranch ?: m.suggestedBranch,
                        )
                    } else {
                        m
                    }
                },
            ),
            pendingApprovals = currentApprovals,
        )

        is ServerEvent.ChatPromoted -> ReducedSession(
            session = session.copy(
                messages = session.messages.map { m ->
                    if (m.id == event.messageId) m.copy(promotedNodeId = event.nodeId) else m
                },
            ),
            pendingApprovals = currentApprovals,
        )

        is ServerEvent.ApprovalRequested -> {
            val next = if (currentApprovals.any { it.id == event.approval.id }) {
                currentApprovals
            } else {
                currentApprovals + event.approval
            }
            ReducedSession(session = session, pendingApprovals = next)
        }

        is ServerEvent.ApprovalResolved -> ReducedSession(
            session = session,
            pendingApprovals = currentApprovals.filterNot { it.id == event.approvalId },
        )

        is ServerEvent.SessionSnapshot -> ReducedSession(session, currentApprovals)
    }
}

fun hasActiveBackgroundWork(
    session: SessionState?,
    pendingApprovals: List<ApprovalRequest>,
): Boolean {
    if (pendingApprovals.isNotEmpty()) return true
    if (session == null) return false
    if (session.nodes.values.any { it.status == NodeStatus.PENDING || it.status == NodeStatus.STREAMING }) {
        return true
    }
    return session.messages.any { it.status == ChatMessageStatus.STREAMING }
}
