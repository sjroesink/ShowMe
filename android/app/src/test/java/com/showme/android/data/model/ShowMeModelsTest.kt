package com.showme.android.data.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ShowMeModelsTest {
    @Test
    fun decodesRealSessionSnapshotAndAllServerEvents() {
        val snapshotJson = """
            {
              "type": "session.snapshot",
              "session": {
                "id": "sess_abc123",
                "name": "auth-review",
                "driver": "codex",
                "title": "PR #42: Auth Refactor",
                "source": {
                  "kind": "github-pr",
                  "url": "https://github.com/acme-dev/demo-app/pull/42",
                  "owner": "acme-dev",
                  "repo": "demo-app",
                  "number": 42,
                  "changedFiles": 5,
                  "additions": 120,
                  "deletions": 30
                },
                "stage2Status": "ready",
                "rootNodeId": "root",
                "rootNodeIds": ["root"],
                "nodes": {
                  "root": {
                    "id": "root",
                    "parentId": null,
                    "childIds": [],
                    "title": "Overview",
                    "prompt": "",
                    "openUiSource": "root = Page(\"Overview\", \"\", [], [])",
                    "snapshots": [
                      {
                        "id": "snap_1",
                        "openUiSource": "root = Page(\"Overview\", \"\", [], [])",
                        "label": "Initial view",
                        "createdAt": "2026-12-07T10:00:00.000Z"
                      }
                    ],
                    "activeSnapshotId": "snap_1",
                    "status": "ready",
                    "createdAt": "2026-12-07T10:00:00.000Z",
                    "updatedAt": "2026-12-07T10:00:00.000Z"
                  }
                },
                "messages": [],
                "pendingApprovals": [
                  {
                    "id": "appr_1",
                    "toolName": "Edit",
                    "kind": "write",
                    "title": "Edit file",
                    "detail": "src/auth.ts",
                    "isMutation": true,
                    "status": "pending",
                    "createdAt": "2026-12-07T10:01:00.000Z"
                  }
                ],
                "createdAt": "2026-12-07T10:00:00.000Z"
              }
            }
        """.trimIndent()

        val event = ShowMeJson.decodeFromString(ServerEvent.serializer(), snapshotJson)
        assertTrue(event is ServerEvent.SessionSnapshot)
        val reduced = applyServerEvent(null, emptyList(), event)!!
        assertEquals("sess_abc123", reduced.session.id)
        assertEquals(AgentDriverId.CODEX, reduced.session.driver)
        assertEquals(1, reduced.session.nodes["root"]?.snapshots?.size)
        assertEquals(1, reduced.pendingApprovals.size)
        assertTrue(reduced.pendingApprovals[0].isMutation)

        // Apply chat.created + chat.openui.delta + approval.resolved
        val chatCreated = ShowMeJson.decodeFromString(
            ServerEvent.serializer(),
            """{"type":"chat.created","message":{"id":"m1","role":"assistant","content":"","references":[],"status":"streaming","createdAt":"2026-12-07T10:02:00.000Z"}}""",
        )
        val chatUiDelta = ShowMeJson.decodeFromString(
            ServerEvent.serializer(),
            """{"type":"chat.openui.delta","messageId":"m1","delta":"root = Page(\"Tip\", \"\", [], [])"}""",
        )
        val apprResolved = ShowMeJson.decodeFromString(
            ServerEvent.serializer(),
            """{"type":"approval.resolved","approvalId":"appr_1","status":"allowed","decision":"allow_once"}""",
        )

        var state = applyServerEvent(reduced.session, reduced.pendingApprovals, chatCreated)!!
        state = applyServerEvent(state.session, state.pendingApprovals, chatUiDelta)!!
        state = applyServerEvent(state.session, state.pendingApprovals, apprResolved)!!

        assertEquals(0, state.pendingApprovals.size)
        assertEquals("root = Page(\"Tip\", \"\", [], [])", state.session.messages[0].openUiSource)
        assertTrue(hasActiveBackgroundWork(state.session, state.pendingApprovals))

        // Prompt & web-url sources round-trip
        val promptSrc = ShowMeJson.decodeFromString(
            SourceMetadata.serializer(),
            """{"kind":"prompt","prompt":"Explain Kubernetes ESO"}""",
        )
        assertTrue(promptSrc is SourceMetadata.Prompt)
        val webSrc = ShowMeJson.decodeFromString(
            SourceMetadata.serializer(),
            """{"kind":"web-url","url":"https://example.com/blog","hostname":"example.com"}""",
        )
        assertTrue(webSrc is SourceMetadata.WebUrl)
        assertNull((webSrc as SourceMetadata.WebUrl).title)
    }
}
