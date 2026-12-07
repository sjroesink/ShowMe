package com.showme.android.data.remote

import com.showme.android.data.model.ServerEvent
import com.showme.android.data.model.ShowMeJson
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.sse.EventSource
import okhttp3.sse.EventSourceListener
import okhttp3.sse.EventSources

sealed class SseStreamSignal {
    data object Connecting : SseStreamSignal()
    data object Connected : SseStreamSignal()
    data class Event(val event: ServerEvent) : SseStreamSignal()
    data class Disconnected(val message: String?) : SseStreamSignal()
}

class ShowMeSseClient(
    private val httpClient: OkHttpClient = defaultSseClient(),
    private val initialBackoffMs: Long = 1_000L,
    private val maxBackoffMs: Long = 15_000L,
) {
    fun observeSession(baseUrl: String, sessionId: String): Flow<SseStreamSignal> = callbackFlow {
        val normalized = ShowMeApiClient.normalizeBaseUrl(baseUrl)
        val url = "$normalized/api/sessions/${ShowMeApiClient.encodeSegment(sessionId)}/events"
        val factory = EventSources.createFactory(httpClient)

        var currentSource: EventSource? = null
        var attempt = 0

        fun connect() {
            if (!isActive) return
            trySend(SseStreamSignal.Connecting)
            val request = Request.Builder()
                .url(url)
                .header("Accept", "text/event-stream")
                .header("Cache-Control", "no-cache")
                .get()
                .build()

            currentSource = factory.newEventSource(
                request,
                object : EventSourceListener() {
                    override fun onOpen(eventSource: EventSource, response: Response) {
                        attempt = 0
                        trySend(SseStreamSignal.Connected)
                    }

                    override fun onEvent(
                        eventSource: EventSource,
                        id: String?,
                        type: String?,
                        data: String,
                    ) {
                        if (type == "ping" || data.isBlank()) return
                        val parsed = runCatching {
                            ShowMeJson.decodeFromString(ServerEvent.serializer(), data)
                        }.getOrNull()
                        if (parsed != null) {
                            trySend(SseStreamSignal.Event(parsed))
                        }
                    }

                    override fun onClosed(eventSource: EventSource) {
                        scheduleReconnect("Connection closed")
                    }

                    override fun onFailure(
                        eventSource: EventSource,
                        t: Throwable?,
                        response: Response?,
                    ) {
                        if (t is CancellationException) return
                        val status = response?.code
                        if (status == 404) {
                            trySend(SseStreamSignal.Disconnected("Session not found (HTTP 404)."))
                            return
                        }
                        val msg = t?.message ?: status?.let { "HTTP $it" } ?: "Unable to reach ShowMe server."
                        scheduleReconnect(msg)
                    }

                    private fun scheduleReconnect(reason: String) {
                        trySend(SseStreamSignal.Disconnected(reason))
                        if (!isActive) return
                        val backoff = (initialBackoffMs * (1L shl attempt.coerceAtMost(4)))
                            .coerceAtMost(maxBackoffMs)
                        attempt += 1
                        launch {
                            delay(backoff)
                            if (isActive) {
                                connect()
                            }
                        }
                    }
                },
            )
        }

        connect()

        awaitClose {
            currentSource?.cancel()
            currentSource = null
        }
    }

    companion object {
        fun defaultSseClient(): OkHttpClient = OkHttpClient.Builder()
            .connectTimeout(12, TimeUnit.SECONDS)
            .readTimeout(0, TimeUnit.MILLISECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .retryOnConnectionFailure(true)
            .build()
    }
}
