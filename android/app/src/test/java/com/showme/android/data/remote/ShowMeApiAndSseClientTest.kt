package com.showme.android.data.remote

import com.showme.android.data.model.ApprovalDecision
import com.showme.android.data.model.CreateSessionRequest
import com.showme.android.data.model.ServerEvent
import kotlinx.coroutines.flow.take
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.test.runTest
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test

class ShowMeApiAndSseClientTest {
    private lateinit var server: MockWebServer
    private lateinit var api: ShowMeApiClient

    @Before
    fun setUp() {
        server = MockWebServer()
        server.start()
        api = ShowMeApiClient()
    }

    @After
    fun tearDown() {
        server.shutdown()
    }

    @Test
    fun healthCreateRenameConflictAndRestoreSnapshotWorkOverHttp() = runTest {
        val baseUrl = server.url("/").toString()

        server.enqueue(
            MockResponse()
                .setResponseCode(200)
                .setBody("""{"ok":true,"app":"showme","version":"0.1.0","allowLocalPaths":false}"""),
        )
        val health = api.checkHealth(baseUrl)
        assertTrue(health.ok)
        assertEquals(false, health.allowLocalPaths)

        server.enqueue(
            MockResponse()
                .setResponseCode(201)
                .setBody(
                    """
                    {
                      "session": {
                        "id": "sess_1",
                        "driver": "claude",
                        "title": "Explain ESO",
                        "source": {"kind":"prompt","prompt":"Explain ESO"},
                        "stage2Status": "ready",
                        "rootNodeId": "root",
                        "nodes": {},
                        "messages": [],
                        "createdAt": "2026-12-07T10:00:00.000Z"
                      }
                    }
                    """.trimIndent(),
                ),
        )
        val created = api.createSession(baseUrl, CreateSessionRequest(target = "Explain ESO"))
        assertEquals("sess_1", created.id)

        // HTTP 409 rename conflict surfaces clean ShowMeApiException
        server.enqueue(
            MockResponse()
                .setResponseCode(409)
                .setBody("""{"error":"Session name already exists."}"""),
        )
        try {
            api.renameSession(baseUrl, "sess_1", "dup")
            fail("Expected ShowMeApiException")
        } catch (ex: ShowMeApiException) {
            assertEquals(409, ex.statusCode)
            assertEquals("Session name already exists.", ex.message)
        }

        // Resolve approval posts decision JSON
        server.enqueue(
            MockResponse()
                .setResponseCode(200)
                .setBody(
                    """
                    {
                      "approval": {
                        "id": "appr_9",
                        "toolName": "Read",
                        "kind": "read",
                        "title": "Read file",
                        "detail": "/srv/config.yaml",
                        "isMutation": false,
                        "status": "allowed",
                        "decision": "allow_session",
                        "createdAt": "2026-12-07T10:00:00.000Z"
                      }
                    }
                    """.trimIndent(),
                ),
        )
        val approval = api.resolveApproval(baseUrl, "sess_1", "appr_9", ApprovalDecision.ALLOW_SESSION)
        assertEquals(ApprovalDecision.ALLOW_SESSION, approval.decision)
        val recorded = server.takeRequest() // health
        server.takeRequest() // create
        server.takeRequest() // rename
        val apprReq = server.takeRequest()
        assertEquals("/api/sessions/sess_1/approvals/appr_9", apprReq.path)
        assertTrue(apprReq.body.readUtf8().contains("allow_session"))
        assertEquals("/api/health", recorded.path)
    }

    @Test
    fun sseClientParsesServerEventsAndIgnoresPingFrames() = runTest {
        val baseUrl = server.url("/").toString()
        val ssePayload = buildString {
            append("event: ping\ndata: ok\n\n")
            append(
                "event: message\ndata: {\"type\":\"node.delta\",\"nodeId\":\"root\",\"delta\":\"root = Page(\\\"Hi\\\", \\\"\\\", [], [])\"}\n\n",
            )
        }
        server.enqueue(
            MockResponse()
                .setResponseCode(200)
                .setHeader("Content-Type", "text/event-stream")
                .setBody(ssePayload),
        )

        val sse = ShowMeSseClient(initialBackoffMs = 50L, maxBackoffMs = 100L)
        val signals = sse.observeSession(baseUrl, "sess_1").take(3).toList()

        assertTrue(signals[0] is SseStreamSignal.Connecting)
        assertTrue(signals[1] is SseStreamSignal.Connected)
        val eventSignal = signals[2] as SseStreamSignal.Event
        assertTrue(eventSignal.event is ServerEvent.NodeDelta)
        assertEquals("root", (eventSignal.event as ServerEvent.NodeDelta).nodeId)
    }
}
