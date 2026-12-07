package com.showme.android.system

import com.showme.android.data.model.AgentDriverId
import com.showme.android.data.model.ApprovalDecision
import com.showme.android.data.model.ApprovalKind
import com.showme.android.data.model.ApprovalRequest
import com.showme.android.data.model.ApprovalStatus
import com.showme.android.data.model.ChatMessage
import com.showme.android.data.model.ChatMessageStatus
import com.showme.android.data.model.ExplorationNode
import com.showme.android.data.model.NodeStatus
import com.showme.android.data.model.ServerEvent
import com.showme.android.data.model.SessionState
import com.showme.android.data.model.SourceMetadata
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class BackgroundNotificationTrackerTest {
    private fun baseSession(
        nodeStatus: NodeStatus = NodeStatus.READY,
        chatStatus: ChatMessageStatus? = null,
    ): SessionState {
        val node = ExplorationNode(
            id = "root",
            title = "Auth Review",
            status = nodeStatus,
            createdAt = "2026-12-07T10:00:00.000Z",
            updatedAt = "2026-12-07T10:00:00.000Z",
        )
        val messages = if (chatStatus != null) {
            listOf(
                ChatMessage(
                    id = "msg_1",
                    role = "assistant",
                    content = "Here is the summary",
                    status = chatStatus,
                    createdAt = "2026-12-07T10:01:00.000Z",
                ),
            )
        } else {
            emptyList()
        }
        return SessionState(
            id = "sess_bg",
            driver = AgentDriverId.CLAUDE,
            title = "Auth Review",
            source = SourceMetadata.Prompt("Review auth"),
            rootNodeId = "root",
            nodes = mapOf("root" to node),
            messages = messages,
            createdAt = "2026-12-07T10:00:00.000Z",
            updatedAt = "2026-12-07T10:01:00.000Z",
        )
    }

    private fun sampleApproval() = ApprovalRequest(
        id = "appr_1",
        toolName = "Bash",
        kind = ApprovalKind.COMMAND,
        title = "Run git diff",
        detail = "git diff HEAD~1",
        isMutation = false,
        status = ApprovalStatus.PENDING,
        createdAt = "2026-12-07T10:02:00.000Z",
    )

    @Test
    fun startsForegroundOnlyWhenBackgroundedWithActiveWorkAndStopsOnReturn() {
        val tracker = BackgroundNotificationTracker()
        val idleSession = baseSession(nodeStatus = NodeStatus.READY)

        // Idle session entering background should NOT start foreground service
        assertTrue(tracker.onAppForegroundChanged(false, idleSession, emptyList()).isEmpty())

        // Streaming session entering background SHOULD start foreground service
        val streamingSession = baseSession(nodeStatus = NodeStatus.STREAMING)
        val startDirectives = tracker.onAppForegroundChanged(false, streamingSession, emptyList())
        assertEquals(
            listOf(NotificationDirective.StartOrKeepForeground("Auth Review")),
            startDirectives,
        )

        // Returning to foreground stops the foreground service
        val stopDirectives = tracker.onAppForegroundChanged(true, streamingSession, emptyList())
        assertEquals(listOf(NotificationDirective.StopForeground), stopDirectives)
    }

    @Test
    fun emitsApprovalAlertAndCompletionAlertAndAutoStopsServiceWhenDone() {
        val tracker = BackgroundNotificationTracker()
        val streaming = baseSession(nodeStatus = NodeStatus.STREAMING)
        val approval = sampleApproval()

        // Move to background while streaming
        val onBg = tracker.onAppForegroundChanged(false, streaming, emptyList())
        assertEquals(listOf(NotificationDirective.StartOrKeepForeground("Auth Review")), onBg)

        // Approval requested while backgrounded
        val onApproval = tracker.onServerEvent(
            event = ServerEvent.ApprovalRequested(approval),
            baseUrl = "https://showme.local",
            previousSession = streaming,
            nextSession = streaming,
            nextPendingApprovals = listOf(approval),
        )
        assertTrue(
            onApproval.any {
                it is NotificationDirective.ShowApprovalAlert && it.approval.id == "appr_1"
            },
        )

        // Approval resolved cancels approval alert (still streaming so service stays alive)
        val onResolved = tracker.onServerEvent(
            event = ServerEvent.ApprovalResolved(
                approvalId = "appr_1",
                status = ApprovalStatus.ALLOWED,
                decision = ApprovalDecision.ALLOW_ONCE,
            ),
            baseUrl = "https://showme.local",
            previousSession = streaming,
            nextSession = streaming,
            nextPendingApprovals = emptyList(),
        )
        assertEquals(listOf(NotificationDirective.CancelApprovalAlert("appr_1")), onResolved)

        // Node transitions STREAMING -> READY: emits completion alert AND stops foreground service
        val ready = baseSession(nodeStatus = NodeStatus.READY)
        val onDone = tracker.onServerEvent(
            event = ServerEvent.NodeStatusChanged(nodeId = "root", status = NodeStatus.READY),
            baseUrl = "https://showme.local",
            previousSession = streaming,
            nextSession = ready,
            nextPendingApprovals = emptyList(),
        )
        assertEquals(2, onDone.size)
        val alert = onDone[0] as NotificationDirective.ShowCompletionAlert
        assertEquals("sess_bg", alert.sessionId)
        assertEquals("root", alert.nodeId)
        assertFalse(alert.isError)
        assertEquals(NotificationDirective.StopForeground, onDone[1])
    }

    @Test
    fun emitsChatErrorAlertWhenStreamingChatFailsInBackground() {
        val tracker = BackgroundNotificationTracker()
        val chatStreaming = baseSession(nodeStatus = NodeStatus.READY, chatStatus = ChatMessageStatus.STREAMING)
        tracker.onAppForegroundChanged(false, chatStreaming, emptyList())

        val chatErrored = baseSession(nodeStatus = NodeStatus.READY, chatStatus = ChatMessageStatus.ERROR)
        val directives = tracker.onServerEvent(
            event = ServerEvent.ChatStatusChanged(
                messageId = "msg_1",
                status = ChatMessageStatus.ERROR,
                error = "Agent timed out",
            ),
            baseUrl = "https://showme.local",
            previousSession = chatStreaming,
            nextSession = chatErrored,
            nextPendingApprovals = emptyList(),
        )

        val alert = directives.filterIsInstance<NotificationDirective.ShowCompletionAlert>().single()
        assertTrue(alert.isError)
        assertEquals("Agent timed out", alert.body)
        assertTrue(directives.contains(NotificationDirective.StopForeground))
    }
}
