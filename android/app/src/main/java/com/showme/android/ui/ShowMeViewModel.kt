package com.showme.android.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.showme.android.data.local.AppPreferences
import com.showme.android.data.local.ServerProfile
import com.showme.android.data.local.ServerProfileStore
import com.showme.android.data.local.SessionCacheStore
import com.showme.android.data.model.AddRootRequest
import com.showme.android.data.model.AgentDriverId
import com.showme.android.data.model.ApprovalDecision
import com.showme.android.data.model.ApprovalRequest
import com.showme.android.data.model.BlockReference
import com.showme.android.data.model.ChatMessageStatus
import com.showme.android.data.model.ChatRequest
import com.showme.android.data.model.CreateSessionRequest
import com.showme.android.data.model.DrilldownRequest
import com.showme.android.data.model.ExplorationNode
import com.showme.android.data.model.HealthResponse
import com.showme.android.data.model.NodeStatus
import com.showme.android.data.model.PromoteChatRequest
import com.showme.android.data.model.ServerEvent
import com.showme.android.data.model.SessionState
import com.showme.android.data.model.SessionSummary
import com.showme.android.data.model.SourceMetadata
import com.showme.android.data.model.applyServerEvent
import com.showme.android.data.remote.ShowMeApiClient
import com.showme.android.data.remote.ShowMeSseClient
import com.showme.android.data.remote.SseStreamSignal
import com.showme.android.system.BackgroundNotificationTracker
import com.showme.android.system.IncomingTarget
import com.showme.android.system.NotificationDirective
import com.showme.android.system.parseSharedText
import com.showme.android.system.parseShowMeDeepLink
import com.showme.android.ui.theme.ThemePreference
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

enum class MobileTab { TREE, VIEW, CHAT }

enum class ConnectionStatus { IDLE, CONNECTING, CONNECTED, OFFLINE, ERROR }

data class PendingConfirmUrl(
    val url: String,
    val hostname: String,
)

data class ShowMeUiState(
    val preferences: AppPreferences = AppPreferences(),
    val preferencesLoaded: Boolean = false,
    val serverHealth: HealthResponse? = null,
    val sessions: List<SessionSummary> = emptyList(),
    val session: SessionState? = null,
    val activeNodeId: String = "root",
    val activeTab: MobileTab = MobileTab.VIEW,
    val connectionStatus: ConnectionStatus = ConnectionStatus.IDLE,
    val connectionError: String? = null,
    val isOfflineStale: Boolean = false,
    val draftReferences: List<BlockReference> = emptyList(),
    val pendingApprovals: List<ApprovalRequest> = emptyList(),
    val highlightedBlockId: String? = null,
    val pendingConfirmUrl: PendingConfirmUrl? = null,
    val bannerMessage: String? = null,
) {
    val activeServer: ServerProfile? get() = preferences.activeProfile
    val activeNode: ExplorationNode? get() = session?.nodes?.get(activeNodeId)
    val offlineReadOnly: Boolean
        get() = isOfflineStale || connectionStatus == ConnectionStatus.OFFLINE
}

class ShowMeViewModel(
    private val profileStore: ServerProfileStore,
    private val cacheStore: SessionCacheStore,
    private val api: ShowMeApiClient = ShowMeApiClient(),
    private val sse: ShowMeSseClient = ShowMeSseClient(),
    private val onNotificationDirectives: (List<NotificationDirective>) -> Unit = {},
) : ViewModel() {
    private val _uiState = MutableStateFlow(ShowMeUiState())
    val uiState: StateFlow<ShowMeUiState> = _uiState.asStateFlow()

    private val notificationTracker = BackgroundNotificationTracker()
    private var sseJob: Job? = null
    private var highlightJob: Job? = null
    private var activeServerIdConnected: String? = null
    private var pendingIncomingTarget: IncomingTarget? = null

    init {
        viewModelScope.launch {
            profileStore.preferences.collect { prefs ->
                val prevServerId = _uiState.value.activeServer?.id
                _uiState.update { it.copy(preferences = prefs, preferencesLoaded = true) }
                val nextServer = prefs.activeProfile
                if (nextServer == null) {
                    disconnectSse()
                    activeServerIdConnected = null
                    _uiState.update {
                        it.copy(
                            sessions = emptyList(),
                            session = null,
                            pendingApprovals = emptyList(),
                            connectionStatus = ConnectionStatus.IDLE,
                        )
                    }
                } else if (nextServer.id != prevServerId || activeServerIdConnected != nextServer.id) {
                    activeServerIdConnected = nextServer.id
                    bootstrapServer(nextServer)
                }
            }
        }
    }

    fun onAppForegroundChanged(inForeground: Boolean) {
        val st = _uiState.value
        val directives = notificationTracker.onAppForegroundChanged(
            inForeground = inForeground,
            session = st.session,
            pendingApprovals = st.pendingApprovals,
        )
        if (directives.isNotEmpty()) {
            onNotificationDirectives(directives)
        }
    }

    fun selectTab(tab: MobileTab) {
        _uiState.update { it.copy(activeTab = tab) }
    }

    fun dismissBanner() {
        _uiState.update { it.copy(bannerMessage = null) }
    }

    suspend fun saveServerProfile(
        name: String,
        rawUrl: String,
        existingId: String? = null,
    ): Result<ServerProfile> = runCatching {
        val normalized = ShowMeApiClient.normalizeBaseUrl(rawUrl)
        val health = api.checkHealth(normalized)
        if (!health.ok) {
            error("Server health check returned ok=false.")
        }
        val saved = profileStore.upsertProfile(
            name = name,
            rawBaseUrl = normalized,
            existingId = existingId,
            setActive = true,
        )
        _uiState.update { it.copy(serverHealth = health) }
        saved
    }

    fun switchServerProfile(profileId: String) {
        viewModelScope.launch {
            profileStore.setActiveProfile(profileId)
        }
    }

    fun deleteServerProfile(profileId: String) {
        viewModelScope.launch {
            cacheStore.clearServer(profileId)
            profileStore.deleteProfile(profileId)
        }
    }

    fun setTheme(preference: ThemePreference) {
        viewModelScope.launch {
            profileStore.setTheme(preference)
        }
    }

    fun refreshSessions() {
        val server = _uiState.value.activeServer ?: return
        viewModelScope.launch { bootstrapServer(server) }
    }

    private suspend fun bootstrapServer(server: ServerProfile) {
        disconnectSse()

        // 1. Stale-while-revalidate: hydrate cached summaries immediately
        val cachedSummaries = runCatching { cacheStore.listSummaries(server.id) }.getOrDefault(emptyList())
        if (cachedSummaries.isNotEmpty()) {
            _uiState.update { it.copy(sessions = cachedSummaries) }
        }

        // 2. Probe health & fetch live session list
        val health = runCatching { api.checkHealth(server.baseUrl) }.getOrNull()
        if (health != null) {
            _uiState.update { it.copy(serverHealth = health) }
        }

        val listResult = runCatching { api.listSessions(server.baseUrl) }
        if (listResult.isSuccess) {
            val response = listResult.getOrThrow()
            cacheStore.syncSummaries(server.id, response.sessions)
            _uiState.update {
                it.copy(
                    sessions = response.sessions,
                    connectionError = null,
                )
            }

            val pendingTarget = pendingIncomingTarget
            if (pendingTarget != null) {
                pendingIncomingTarget = null
                dispatchIncomingTarget(pendingTarget)
                return
            }

            val targetSessionId = server.lastSessionId
                ?.takeIf { lastId -> response.sessions.any { it.id == lastId } }
                ?: response.defaultSessionId
                ?: response.sessions.firstOrNull()?.id

            if (targetSessionId != null) {
                selectSession(targetSessionId)
            } else {
                _uiState.update {
                    it.copy(
                        session = null,
                        pendingApprovals = emptyList(),
                        connectionStatus = ConnectionStatus.CONNECTED,
                        isOfflineStale = false,
                    )
                }
            }
        } else {
            // Offline fallback: open cached session if available
            val offlineTarget = server.lastSessionId ?: cachedSummaries.firstOrNull()?.id
            val cachedSession = offlineTarget?.let { cacheStore.getSession(server.id, it) }
            _uiState.update {
                it.copy(
                    session = cachedSession,
                    activeNodeId = cachedSession?.rootNodeId ?: "root",
                    pendingApprovals = emptyList(),
                    connectionStatus = ConnectionStatus.OFFLINE,
                    connectionError = listResult.exceptionOrNull()?.message ?: "Offline — showing cached data.",
                    isOfflineStale = true,
                )
            }
        }
    }

    fun selectSession(sessionId: String, targetNodeId: String? = null) {
        val server = _uiState.value.activeServer ?: return
        disconnectSse()

        viewModelScope.launch {
            profileStore.updateLastSessionId(server.id, sessionId)
            val cached = runCatching { cacheStore.getSession(server.id, sessionId) }.getOrNull()
            _uiState.update { st ->
                val resolvedNode = targetNodeId
                    ?.takeIf { cached?.nodes?.containsKey(it) == true }
                    ?: cached?.rootNodeId
                    ?: "root"
                st.copy(
                    session = cached,
                    activeNodeId = resolvedNode,
                    draftReferences = emptyList(),
                    pendingApprovals = emptyList(),
                    highlightedBlockId = null,
                    connectionStatus = ConnectionStatus.CONNECTING,
                    connectionError = null,
                    isOfflineStale = cached != null,
                )
            }

            sseJob = viewModelScope.launch {
                sse.observeSession(server.baseUrl, sessionId).collect { signal ->
                    when (signal) {
                        SseStreamSignal.Connecting -> _uiState.update {
                            it.copy(connectionStatus = ConnectionStatus.CONNECTING)
                        }
                        SseStreamSignal.Connected -> _uiState.update {
                            it.copy(
                                connectionStatus = ConnectionStatus.CONNECTED,
                                connectionError = null,
                                isOfflineStale = false,
                            )
                        }
                        is SseStreamSignal.Disconnected -> _uiState.update { st ->
                            st.copy(
                                connectionStatus = if (st.session != null) ConnectionStatus.OFFLINE else ConnectionStatus.ERROR,
                                connectionError = signal.message,
                                isOfflineStale = st.session != null,
                            )
                        }
                        is SseStreamSignal.Event -> handleServerEvent(server, signal.event, targetNodeId)
                    }
                }
            }
        }
    }

    private suspend fun handleServerEvent(
        server: ServerProfile,
        event: ServerEvent,
        preferredNodeId: String?,
    ) {
        val prevState = _uiState.value
        val reduced = applyServerEvent(prevState.session, prevState.pendingApprovals, event) ?: return

        val nextActiveNodeId = if (event is ServerEvent.SessionSnapshot) {
            when {
                preferredNodeId != null && reduced.session.nodes.containsKey(preferredNodeId) -> preferredNodeId
                reduced.session.nodes.containsKey(prevState.activeNodeId) -> prevState.activeNodeId
                else -> reduced.session.rootNodeId
            }
        } else {
            prevState.activeNodeId
        }

        val updatedSummary = reduced.session.toSummary()
        val updatedSummaries = upsertSummary(prevState.sessions, updatedSummary)

        _uiState.update {
            it.copy(
                session = reduced.session,
                sessions = updatedSummaries,
                activeNodeId = nextActiveNodeId,
                pendingApprovals = reduced.pendingApprovals,
                connectionStatus = ConnectionStatus.CONNECTED,
                connectionError = null,
                isOfflineStale = false,
            )
        }

        val shouldPersist = when (event) {
            is ServerEvent.SessionSnapshot,
            is ServerEvent.SessionUpdated,
            is ServerEvent.NodeCreated,
            is ServerEvent.ChatPromoted -> true
            is ServerEvent.NodeStatusChanged -> event.status == NodeStatus.READY || event.status == NodeStatus.ERROR
            is ServerEvent.ChatStatusChanged -> event.status == ChatMessageStatus.READY || event.status == ChatMessageStatus.ERROR
            else -> false
        }
        if (shouldPersist) {
            runCatching { cacheStore.saveSession(server.id, reduced.session) }
        }

        val directives = notificationTracker.onServerEvent(
            event = event,
            baseUrl = server.baseUrl,
            previousSession = prevState.session,
            nextSession = reduced.session,
            nextPendingApprovals = reduced.pendingApprovals,
        )
        if (directives.isNotEmpty()) {
            onNotificationDirectives(directives)
        }
    }

    suspend fun createSession(
        target: String,
        prompt: String? = null,
        name: String? = null,
        agent: AgentDriverId? = null,
    ): Result<SessionState> = runCatching {
        val server = _uiState.value.activeServer ?: error("No server configured.")
        val created = api.createSession(
            server.baseUrl,
            CreateSessionRequest(
                target = target.trim(),
                prompt = prompt?.trim()?.takeIf { it.isNotEmpty() },
                name = name?.trim()?.takeIf { it.isNotEmpty() },
                agent = agent,
            ),
        )
        cacheStore.saveSession(server.id, created)
        _uiState.update { st ->
            st.copy(
                sessions = upsertSummary(st.sessions, created.toSummary()),
                activeTab = MobileTab.VIEW,
            )
        }
        selectSession(created.id)
        created
    }

    suspend fun renameSession(sessionId: String, name: String?): Result<SessionState> = runCatching {
        val server = _uiState.value.activeServer ?: error("No server configured.")
        val updated = api.renameSession(server.baseUrl, sessionId, name?.trim()?.takeIf { it.isNotEmpty() })
        cacheStore.saveSession(server.id, updated)
        _uiState.update { st ->
            st.copy(
                session = if (st.session?.id == updated.id) {
                    st.session.copy(name = updated.name, updatedAt = updated.updatedAt)
                } else {
                    st.session
                },
                sessions = upsertSummary(st.sessions, updated.toSummary()),
            )
        }
        updated
    }

    suspend fun deleteSession(sessionId: String): Result<Unit> = runCatching {
        val server = _uiState.value.activeServer ?: error("No server configured.")
        val res = api.deleteSession(server.baseUrl, sessionId)
        cacheStore.deleteSession(server.id, sessionId)
        val wasActive = _uiState.value.session?.id == sessionId
        val remaining = _uiState.value.sessions.filterNot { it.id == sessionId }
        _uiState.update { it.copy(sessions = remaining) }
        if (wasActive) {
            val nextId = res.defaultSessionId ?: remaining.firstOrNull()?.id
            if (nextId != null) {
                selectSession(nextId)
            } else {
                disconnectSse()
                profileStore.updateLastSessionId(server.id, null)
                _uiState.update {
                    it.copy(session = null, pendingApprovals = emptyList(), draftReferences = emptyList())
                }
            }
        }
    }

    fun selectNode(nodeId: String) {
        val current = _uiState.value.session ?: return
        if (!current.nodes.containsKey(nodeId)) return
        _uiState.update { it.copy(activeNodeId = nodeId, activeTab = MobileTab.VIEW) }
    }

    fun addRoot(target: String, prompt: String?) {
        val server = _uiState.value.activeServer ?: return
        val sessionId = _uiState.value.session?.id ?: return
        val cleanTarget = target.trim()
        if (cleanTarget.isEmpty()) return

        viewModelScope.launch {
            runCatching {
                api.addRoot(
                    server.baseUrl,
                    sessionId,
                    AddRootRequest(cleanTarget, prompt?.trim()?.takeIf { it.isNotEmpty() }),
                )
            }.onSuccess { env ->
                handleServerEvent(server, ServerEvent.NodeCreated(env.node), null)
                _uiState.update { it.copy(activeNodeId = env.node.id, activeTab = MobileTab.VIEW) }
            }.onFailure { err ->
                _uiState.update { it.copy(bannerMessage = err.message ?: "Failed to add root.") }
            }
        }
    }

    fun triggerDrilldown(
        triggerKey: String,
        title: String,
        focusHint: String?,
        filePaths: List<String>?,
    ) {
        val state = _uiState.value
        val session = state.session ?: return

        // If already cached locally, switch instantly (works offline too!)
        val activeNode = session.nodes[state.activeNodeId]
        val cachedChild = activeNode?.childIds
            ?.mapNotNull { session.nodes[it] }
            ?.firstOrNull { it.triggerKey == triggerKey }
        if (cachedChild != null) {
            selectNode(cachedChild.id)
            return
        }

        val server = state.activeServer ?: return
        if (state.offlineReadOnly) return

        viewModelScope.launch {
            runCatching {
                api.triggerDrilldown(
                    server.baseUrl,
                    session.id,
                    DrilldownRequest(
                        parentNodeId = state.activeNodeId,
                        triggerKey = triggerKey,
                        title = title,
                        focusHint = focusHint,
                        filePaths = filePaths,
                    ),
                )
            }.onSuccess { env ->
                handleServerEvent(server, ServerEvent.NodeCreated(env.node), null)
                _uiState.update { it.copy(activeNodeId = env.node.id, activeTab = MobileTab.VIEW) }
            }.onFailure { err ->
                _uiState.update { it.copy(bannerMessage = err.message ?: "Drill-down failed.") }
            }
        }
    }

    fun attachDraftReference(ref: BlockReference) {
        _uiState.update { st ->
            val exists = st.draftReferences.any { it.blockId == ref.blockId }
            st.copy(
                draftReferences = if (exists) st.draftReferences else st.draftReferences + ref,
                activeTab = MobileTab.CHAT,
            )
        }
    }

    fun removeDraftReference(blockId: String) {
        _uiState.update { st ->
            st.copy(draftReferences = st.draftReferences.filterNot { it.blockId == blockId })
        }
    }

    fun jumpToReference(ref: BlockReference) {
        highlightJob?.cancel()
        _uiState.update {
            it.copy(
                activeNodeId = ref.nodeId,
                highlightedBlockId = ref.blockId,
                activeTab = MobileTab.VIEW,
            )
        }
        highlightJob = viewModelScope.launch {
            delay(2_400L)
            _uiState.update { st ->
                if (st.highlightedBlockId == ref.blockId) st.copy(highlightedBlockId = null) else st
            }
        }
    }

    fun sendChat(message: String) {
        val st = _uiState.value
        val server = st.activeServer ?: return
        val sessionId = st.session?.id ?: return
        val trimmed = message.trim()
        if (trimmed.isEmpty() || st.offlineReadOnly) return

        val refs = st.draftReferences
        _uiState.update { it.copy(draftReferences = emptyList()) }

        viewModelScope.launch {
            runCatching {
                api.sendChat(
                    server.baseUrl,
                    sessionId,
                    ChatRequest(activeNodeId = st.activeNodeId, message = trimmed, references = refs),
                )
            }.onSuccess { env ->
                env.userMessage?.let { handleServerEvent(server, ServerEvent.ChatCreated(it), null) }
                env.assistantMessage?.let { handleServerEvent(server, ServerEvent.ChatCreated(it), null) }
            }.onFailure { err ->
                _uiState.update { it.copy(bannerMessage = err.message ?: "Failed to send message.") }
            }
        }
    }

    fun promoteChat(messageId: String) {
        val st = _uiState.value
        val server = st.activeServer ?: return
        val sessionId = st.session?.id ?: return
        if (st.offlineReadOnly) return

        viewModelScope.launch {
            runCatching {
                api.promoteChat(server.baseUrl, sessionId, PromoteChatRequest(messageId = messageId))
            }.onSuccess { env ->
                handleServerEvent(server, ServerEvent.NodeCreated(env.node), null)
                handleServerEvent(server, ServerEvent.ChatPromoted(messageId, env.node.id), null)
                _uiState.update { it.copy(activeNodeId = env.node.id, activeTab = MobileTab.VIEW) }
            }.onFailure { err ->
                _uiState.update { it.copy(bannerMessage = err.message ?: "Failed to promote branch.") }
            }
        }
    }

    fun retryNode(nodeId: String) {
        val st = _uiState.value
        val server = st.activeServer ?: return
        val sessionId = st.session?.id ?: return
        if (st.offlineReadOnly) return

        viewModelScope.launch {
            runCatching { api.retryNode(server.baseUrl, sessionId, nodeId) }
                .onFailure { err ->
                    _uiState.update { it.copy(bannerMessage = err.message ?: "Retry failed.") }
                }
        }
    }

    fun retryChat(messageId: String) {
        val st = _uiState.value
        val server = st.activeServer ?: return
        val sessionId = st.session?.id ?: return
        if (st.offlineReadOnly) return

        viewModelScope.launch {
            runCatching { api.retryChat(server.baseUrl, sessionId, messageId, st.activeNodeId) }
                .onFailure { err ->
                    _uiState.update { it.copy(bannerMessage = err.message ?: "Retry chat failed.") }
                }
        }
    }

    fun restoreSnapshot(nodeId: String, snapshotId: String) {
        val st = _uiState.value
        val server = st.activeServer ?: return
        val session = st.session ?: return
        val node = session.nodes[nodeId] ?: return
        val snap = node.snapshots?.firstOrNull { it.id == snapshotId } ?: return
        if (st.offlineReadOnly || node.status == NodeStatus.STREAMING) return

        viewModelScope.launch {
            // Optimistic update
            handleServerEvent(
                server,
                ServerEvent.NodeStatusChanged(
                    nodeId = nodeId,
                    status = NodeStatus.READY,
                    openUiSource = snap.openUiSource,
                    snapshots = node.snapshots,
                    activeSnapshotId = snap.id,
                ),
                null,
            )
            runCatching { api.restoreSnapshot(server.baseUrl, session.id, nodeId, snapshotId) }
                .onFailure { err ->
                    _uiState.update { it.copy(bannerMessage = err.message ?: "Failed to restore snapshot.") }
                }
        }
    }

    fun resolveApproval(approvalId: String, decision: ApprovalDecision) {
        val st = _uiState.value
        val server = st.activeServer ?: return
        val sessionId = st.session?.id ?: return
        if (st.offlineReadOnly) return

        _uiState.update { cur ->
            cur.copy(pendingApprovals = cur.pendingApprovals.filterNot { it.id == approvalId })
        }
        viewModelScope.launch {
            runCatching { api.resolveApproval(server.baseUrl, sessionId, approvalId, decision) }
                .onFailure { err ->
                    _uiState.update { it.copy(bannerMessage = err.message ?: "Approval failed.") }
                }
        }
    }

    fun handleSharedText(rawText: String?) {
        val parsed = parseSharedText(rawText) ?: return
        dispatchOrQueueTarget(parsed)
    }

    fun handleDeepLink(rawUri: String?) {
        val parsed = parseShowMeDeepLink(rawUri) ?: return
        dispatchOrQueueTarget(parsed)
    }

    fun openNotificationTarget(sessionId: String, nodeId: String?) {
        dispatchOrQueueTarget(IncomingTarget.OpenSession(sessionId, nodeId))
    }

    fun confirmPendingWebUrl(prompt: String?, agent: AgentDriverId?) {
        val pending = _uiState.value.pendingConfirmUrl ?: return
        _uiState.update { it.copy(pendingConfirmUrl = null) }
        viewModelScope.launch {
            createSession(target = pending.url, prompt = prompt, agent = agent)
                .onFailure { err ->
                    _uiState.update { it.copy(bannerMessage = err.message ?: "Failed to open URL.") }
                }
        }
    }

    fun dismissPendingWebUrl() {
        _uiState.update { it.copy(pendingConfirmUrl = null) }
    }

    private fun dispatchOrQueueTarget(target: IncomingTarget) {
        if (_uiState.value.activeServer == null) {
            pendingIncomingTarget = target
            return
        }
        viewModelScope.launch { dispatchIncomingTarget(target) }
    }

    private suspend fun dispatchIncomingTarget(target: IncomingTarget) {
        when (target) {
            is IncomingTarget.OpenSession -> {
                selectSession(target.sessionId, target.nodeId)
                _uiState.update { it.copy(activeTab = MobileTab.VIEW) }
            }
            is IncomingTarget.GitHubPr -> {
                val matching = _uiState.value.sessions.firstOrNull { summary ->
                    val src = summary.source
                    src is SourceMetadata.GitHubPr &&
                        src.owner.equals(target.owner, ignoreCase = true) &&
                        src.repo.equals(target.repo, ignoreCase = true) &&
                        src.number == target.number
                }
                if (matching != null) {
                    selectSession(matching.id)
                    _uiState.update { it.copy(activeTab = MobileTab.VIEW) }
                } else {
                    createSession(target = target.url)
                        .onFailure { err ->
                            _uiState.update { it.copy(bannerMessage = err.message ?: "Unable to open PR.") }
                        }
                }
            }
            is IncomingTarget.PublicWebUrl -> {
                val matching = _uiState.value.sessions.firstOrNull { summary ->
                    val src = summary.source
                    src is SourceMetadata.WebUrl && src.url == target.url
                }
                if (matching != null) {
                    selectSession(matching.id)
                    _uiState.update { it.copy(activeTab = MobileTab.VIEW) }
                } else {
                    _uiState.update {
                        it.copy(pendingConfirmUrl = PendingConfirmUrl(target.url, target.hostname))
                    }
                }
            }
            is IncomingTarget.FreeformPrompt -> {
                createSession(target = target.text)
                    .onFailure { err ->
                        _uiState.update { it.copy(bannerMessage = err.message ?: "Unable to start session.") }
                    }
            }
        }
    }

    private fun disconnectSse() {
        sseJob?.cancel()
        sseJob = null
    }

    override fun onCleared() {
        disconnectSse()
        highlightJob?.cancel()
        super.onCleared()
    }

    private fun upsertSummary(
        list: List<SessionSummary>,
        summary: SessionSummary,
    ): List<SessionSummary> {
        val others = list.filterNot { it.id == summary.id }
        return listOf(summary) + others
    }
}
