package com.showme.android.system

import com.showme.android.data.model.ApprovalRequest
import com.showme.android.data.model.ChatMessageStatus
import com.showme.android.data.model.NodeStatus
import com.showme.android.data.model.ServerEvent
import com.showme.android.data.model.SessionState
import com.showme.android.data.model.hasActiveBackgroundWork

sealed class NotificationDirective {
    data class StartOrKeepForeground(val sessionTitle: String) : NotificationDirective()
    data object StopForeground : NotificationDirective()
    data class ShowApprovalAlert(
        val sessionId: String,
        val baseUrl: String,
        val approval: ApprovalRequest,
    ) : NotificationDirective()
    data class CancelApprovalAlert(val approvalId: String) : NotificationDirective()
    data class ShowCompletionAlert(
        val sessionId: String,
        val nodeId: String?,
        val title: String,
        val body: String,
        val isError: Boolean,
    ) : NotificationDirective()
}

class BackgroundNotificationTracker {
    private var isForeground: Boolean = true
    private var serviceRunning: Boolean = false

    fun onAppForegroundChanged(
        inForeground: Boolean,
        session: SessionState?,
        pendingApprovals: List<ApprovalRequest>,
    ): List<NotificationDirective> {
        isForeground = inForeground
        val directives = mutableListOf<NotificationDirective>()
        val activeWork = hasActiveBackgroundWork(session, pendingApprovals)

        if (!inForeground && activeWork && !serviceRunning) {
            serviceRunning = true
            directives += NotificationDirective.StartOrKeepForeground(
                sessionTitle = session?.title ?: "ShowMe",
            )
        } else if ((inForeground || !activeWork) && serviceRunning) {
            serviceRunning = false
            directives += NotificationDirective.StopForeground
        }
        return directives
    }

    fun onServerEvent(
        event: ServerEvent,
        baseUrl: String,
        previousSession: SessionState?,
        nextSession: SessionState?,
        nextPendingApprovals: List<ApprovalRequest>,
    ): List<NotificationDirective> {
        val directives = mutableListOf<NotificationDirective>()

        if (event is ServerEvent.ApprovalResolved) {
            directives += NotificationDirective.CancelApprovalAlert(event.approvalId)
        }

        if (!isForeground && nextSession != null) {
            when (event) {
                is ServerEvent.ApprovalRequested -> {
                    directives += NotificationDirective.ShowApprovalAlert(
                        sessionId = nextSession.id,
                        baseUrl = baseUrl,
                        approval = event.approval,
                    )
                }

                is ServerEvent.NodeStatusChanged -> {
                    val prevStatus = previousSession?.nodes?.get(event.nodeId)?.status
                    val wasActive = prevStatus == NodeStatus.PENDING || prevStatus == NodeStatus.STREAMING
                    if (wasActive && (event.status == NodeStatus.READY || event.status == NodeStatus.ERROR)) {
                        val nodeTitle = nextSession.nodes[event.nodeId]?.title ?: nextSession.title
                        directives += NotificationDirective.ShowCompletionAlert(
                            sessionId = nextSession.id,
                            nodeId = event.nodeId,
                            title = if (event.status == NodeStatus.ERROR) "ShowMe generation failed" else "ShowMe view ready",
                            body = if (event.status == NodeStatus.ERROR) {
                                event.error ?: nodeTitle
                            } else {
                                nodeTitle
                            },
                            isError = event.status == NodeStatus.ERROR,
                        )
                    }
                }

                is ServerEvent.ChatStatusChanged -> {
                    val prevStatus = previousSession?.messages?.firstOrNull { it.id == event.messageId }?.status
                    if (prevStatus == ChatMessageStatus.STREAMING &&
                        (event.status == ChatMessageStatus.READY || event.status == ChatMessageStatus.ERROR)
                    ) {
                        val msg = nextSession.messages.firstOrNull { it.id == event.messageId }
                        val preview = msg?.content?.trim()?.take(120)?.ifEmpty { "Interactive response ready." }
                            ?: "Reply ready."
                        directives += NotificationDirective.ShowCompletionAlert(
                            sessionId = nextSession.id,
                            nodeId = null,
                            title = if (event.status == ChatMessageStatus.ERROR) "ShowMe chat failed" else "ShowMe reply ready",
                            body = if (event.status == ChatMessageStatus.ERROR) {
                                event.error ?: "Unable to complete reply."
                            } else {
                                preview
                            },
                            isError = event.status == ChatMessageStatus.ERROR,
                        )
                    }
                }

                else -> Unit
            }

            val stillActive = hasActiveBackgroundWork(nextSession, nextPendingApprovals)
            if (stillActive && !serviceRunning) {
                serviceRunning = true
                directives += NotificationDirective.StartOrKeepForeground(nextSession.title)
            } else if (!stillActive && serviceRunning) {
                serviceRunning = false
                directives += NotificationDirective.StopForeground
            }
        }

        return directives
    }
}
