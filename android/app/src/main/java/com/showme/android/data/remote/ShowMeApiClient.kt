package com.showme.android.data.remote

import com.showme.android.data.model.AddRootRequest
import com.showme.android.data.model.ApprovalDecision
import com.showme.android.data.model.ApprovalEnvelope
import com.showme.android.data.model.ApprovalRequest
import com.showme.android.data.model.CancelRequest
import com.showme.android.data.model.ChatRequest
import com.showme.android.data.model.ChatResponseEnvelope
import com.showme.android.data.model.CreateSessionRequest
import com.showme.android.data.model.DeleteSessionResponse
import com.showme.android.data.model.DrilldownRequest
import com.showme.android.data.model.ErrorResponse
import com.showme.android.data.model.HealthResponse
import com.showme.android.data.model.NodeEnvelope
import com.showme.android.data.model.PromoteChatRequest
import com.showme.android.data.model.RenameSessionRequest
import com.showme.android.data.model.ResolveApprovalRequest
import com.showme.android.data.model.RestoreSnapshotRequest
import com.showme.android.data.model.RetryChatRequest
import com.showme.android.data.model.RetryNodeRequest
import com.showme.android.data.model.SessionEnvelope
import com.showme.android.data.model.SessionListResponse
import com.showme.android.data.model.SessionState
import com.showme.android.data.model.ShowMeJson
import java.io.IOException
import java.net.URLEncoder
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.KSerializer
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody

class ShowMeApiException(
    val statusCode: Int,
    override val message: String,
) : IOException(message)

class ShowMeApiClient(
    private val httpClient: OkHttpClient = defaultHttpClient(),
) {
    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    suspend fun checkHealth(baseUrl: String): HealthResponse =
        executeJson(
            Request.Builder().url("${normalizeBaseUrl(baseUrl)}/api/health").get().build(),
            HealthResponse.serializer(),
        )

    suspend fun listSessions(baseUrl: String): SessionListResponse =
        executeJson(
            Request.Builder().url("${normalizeBaseUrl(baseUrl)}/api/sessions").get().build(),
            SessionListResponse.serializer(),
        )

    suspend fun getSession(baseUrl: String, sessionId: String): SessionState =
        executeJson(
            Request.Builder()
                .url("${normalizeBaseUrl(baseUrl)}/api/sessions/${encodeSegment(sessionId)}")
                .get()
                .build(),
            SessionState.serializer(),
        )

    suspend fun createSession(baseUrl: String, request: CreateSessionRequest): SessionState =
        executeJson(
            postRequest(
                "${normalizeBaseUrl(baseUrl)}/api/sessions",
                ShowMeJson.encodeToString(CreateSessionRequest.serializer(), request),
            ),
            SessionEnvelope.serializer(),
        ).session

    suspend fun renameSession(baseUrl: String, sessionId: String, name: String?): SessionState =
        executeJson(
            Request.Builder()
                .url("${normalizeBaseUrl(baseUrl)}/api/sessions/${encodeSegment(sessionId)}")
                .patch(
                    ShowMeJson.encodeToString(
                        RenameSessionRequest.serializer(),
                        RenameSessionRequest(name),
                    ).toRequestBody(jsonMediaType),
                )
                .build(),
            SessionEnvelope.serializer(),
        ).session

    suspend fun deleteSession(baseUrl: String, sessionId: String): DeleteSessionResponse =
        executeJson(
            Request.Builder()
                .url("${normalizeBaseUrl(baseUrl)}/api/sessions/${encodeSegment(sessionId)}")
                .delete()
                .build(),
            DeleteSessionResponse.serializer(),
        )

    suspend fun addRoot(baseUrl: String, sessionId: String, request: AddRootRequest): NodeEnvelope =
        executeJson(
            postRequest(
                "${normalizeBaseUrl(baseUrl)}/api/sessions/${encodeSegment(sessionId)}/roots",
                ShowMeJson.encodeToString(AddRootRequest.serializer(), request),
            ),
            NodeEnvelope.serializer(),
        )

    suspend fun triggerDrilldown(
        baseUrl: String,
        sessionId: String,
        request: DrilldownRequest,
    ): NodeEnvelope =
        executeJson(
            postRequest(
                "${normalizeBaseUrl(baseUrl)}/api/sessions/${encodeSegment(sessionId)}/drilldown",
                ShowMeJson.encodeToString(DrilldownRequest.serializer(), request),
            ),
            NodeEnvelope.serializer(),
        )

    suspend fun sendChat(
        baseUrl: String,
        sessionId: String,
        request: ChatRequest,
    ): ChatResponseEnvelope =
        executeJson(
            postRequest(
                "${normalizeBaseUrl(baseUrl)}/api/sessions/${encodeSegment(sessionId)}/chat",
                ShowMeJson.encodeToString(ChatRequest.serializer(), request),
            ),
            ChatResponseEnvelope.serializer(),
        )

    suspend fun promoteChat(
        baseUrl: String,
        sessionId: String,
        request: PromoteChatRequest,
    ): NodeEnvelope =
        executeJson(
            postRequest(
                "${normalizeBaseUrl(baseUrl)}/api/sessions/${encodeSegment(sessionId)}/promote",
                ShowMeJson.encodeToString(PromoteChatRequest.serializer(), request),
            ),
            NodeEnvelope.serializer(),
        )

    suspend fun retryNode(baseUrl: String, sessionId: String, nodeId: String): NodeEnvelope =
        executeJson(
            postRequest(
                "${normalizeBaseUrl(baseUrl)}/api/sessions/${encodeSegment(sessionId)}/retry-node",
                ShowMeJson.encodeToString(RetryNodeRequest.serializer(), RetryNodeRequest(nodeId)),
            ),
            NodeEnvelope.serializer(),
        )

    suspend fun retryChat(
        baseUrl: String,
        sessionId: String,
        messageId: String,
        activeNodeId: String?,
    ): ChatResponseEnvelope =
        executeJson(
            postRequest(
                "${normalizeBaseUrl(baseUrl)}/api/sessions/${encodeSegment(sessionId)}/retry-chat",
                ShowMeJson.encodeToString(
                    RetryChatRequest.serializer(),
                    RetryChatRequest(messageId, activeNodeId),
                ),
            ),
            ChatResponseEnvelope.serializer(),
        )

    suspend fun restoreSnapshot(
        baseUrl: String,
        sessionId: String,
        nodeId: String,
        snapshotId: String,
    ): NodeEnvelope =
        executeJson(
            postRequest(
                "${normalizeBaseUrl(baseUrl)}/api/sessions/${encodeSegment(sessionId)}/restore-snapshot",
                ShowMeJson.encodeToString(
                    RestoreSnapshotRequest.serializer(),
                    RestoreSnapshotRequest(nodeId, snapshotId),
                ),
            ),
            NodeEnvelope.serializer(),
        )

    suspend fun resolveApproval(
        baseUrl: String,
        sessionId: String,
        approvalId: String,
        decision: ApprovalDecision,
    ): ApprovalRequest =
        executeJson(
            postRequest(
                "${normalizeBaseUrl(baseUrl)}/api/sessions/${encodeSegment(sessionId)}/approvals/${encodeSegment(approvalId)}",
                ShowMeJson.encodeToString(
                    ResolveApprovalRequest.serializer(),
                    ResolveApprovalRequest(decision),
                ),
            ),
            ApprovalEnvelope.serializer(),
        ).approval

    suspend fun cancelRequest(baseUrl: String, sessionId: String, requestId: String) {
        withContext(Dispatchers.IO) {
            val req = postRequest(
                "${normalizeBaseUrl(baseUrl)}/api/sessions/${encodeSegment(sessionId)}/cancel",
                ShowMeJson.encodeToString(CancelRequest.serializer(), CancelRequest(requestId)),
            )
            httpClient.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) {
                    throw parseApiError(resp.code, resp.body.string())
                }
            }
        }
    }

    private fun postRequest(url: String, jsonBody: String): Request =
        Request.Builder()
            .url(url)
            .post(jsonBody.toRequestBody(jsonMediaType))
            .build()

    private suspend fun <T> executeJson(request: Request, serializer: KSerializer<T>): T =
        withContext(Dispatchers.IO) {
            httpClient.newCall(request).execute().use { response ->
                val raw = response.body.string()
                if (!response.isSuccessful) {
                    throw parseApiError(response.code, raw)
                }
                ShowMeJson.decodeFromString(serializer, raw)
            }
        }

    private fun parseApiError(statusCode: Int, rawBody: String): ShowMeApiException {
        val parsed = runCatching {
            ShowMeJson.decodeFromString(ErrorResponse.serializer(), rawBody).error
        }.getOrNull()
        val message = parsed?.takeIf { it.isNotBlank() } ?: "Server returned HTTP $statusCode"
        return ShowMeApiException(statusCode, message)
    }

    companion object {
        fun normalizeBaseUrl(raw: String): String {
            val trimmed = raw.trim().trimEnd('/')
            return if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
                trimmed
            } else {
                "https://$trimmed"
            }
        }

        fun encodeSegment(segment: String): String =
            URLEncoder.encode(segment, "UTF-8").replace("+", "%20")

        fun defaultHttpClient(): OkHttpClient = OkHttpClient.Builder()
            .connectTimeout(12, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .build()
    }
}
