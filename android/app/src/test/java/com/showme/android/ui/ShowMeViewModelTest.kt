package com.showme.android.ui

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.emptyPreferences
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import com.showme.android.data.local.CachedSessionDao
import com.showme.android.data.local.CachedSessionEntity
import com.showme.android.data.local.RoomSessionCacheStore
import com.showme.android.data.local.ServerProfileStore
import com.showme.android.data.model.AgentDriverId
import com.showme.android.data.model.BlockReference
import com.showme.android.data.model.ExplorationNode
import com.showme.android.data.model.NodeSnapshot
import com.showme.android.data.model.NodeStatus
import com.showme.android.data.model.SessionState
import com.showme.android.data.model.ShowMeJson
import com.showme.android.data.model.SourceMetadata
import com.showme.android.data.remote.ShowMeApiClient
import com.showme.android.data.remote.ShowMeSseClient
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.coroutines.withTimeout
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.util.concurrent.TimeUnit

private class TestPreferencesDataStore : DataStore<Preferences> {
    private val state = MutableStateFlow(emptyPreferences())
    override val data: Flow<Preferences> = state
    override suspend fun updateData(transform: suspend (t: Preferences) -> Preferences): Preferences {
        val next = transform(state.value)
        state.value = next
        return next
    }
}

private class TestCachedSessionDao : CachedSessionDao {
    private val map = linkedMapOf<Pair<String, String>, CachedSessionEntity>()
    override suspend fun listForServer(serverId: String): List<CachedSessionEntity> =
        map.values.filter { it.serverId == serverId }.sortedByDescending { it.updatedAt }

    override suspend fun get(serverId: String, sessionId: String): CachedSessionEntity? =
        map[serverId to sessionId]

    override suspend fun upsert(entity: CachedSessionEntity) {
        map[entity.serverId to entity.sessionId] = entity
    }

    override suspend fun upsertAll(entities: List<CachedSessionEntity>) {
        entities.forEach { upsert(it) }
    }

    override suspend fun delete(serverId: String, sessionId: String) {
        map.remove(serverId to sessionId)
    }

    override suspend fun deleteAllForServer(serverId: String) {
        map.keys.filter { it.first == serverId }.forEach { map.remove(it) }
    }
}

@OptIn(ExperimentalCoroutinesApi::class)
class ShowMeViewModelTest {
    private val mainDispatcher = UnconfinedTestDispatcher()
    private lateinit var server: MockWebServer
    private lateinit var viewModelStore: ViewModelStore

    @Before
    fun setUp() {
        Dispatchers.setMain(mainDispatcher)
        server = MockWebServer()
        server.start()
        viewModelStore = ViewModelStore()
    }

    @After
    fun tearDown() {
        viewModelStore.clear()
        server.shutdown()
        Dispatchers.resetMain()
    }

    private fun createViewModel(
        profileStore: ServerProfileStore,
        cacheStore: RoomSessionCacheStore,
        client: OkHttpClient = OkHttpClient.Builder()
            .connectTimeout(2, TimeUnit.SECONDS)
            .readTimeout(2, TimeUnit.SECONDS)
            .build(),
    ): ShowMeViewModel {
        val factory = object : ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <T : ViewModel> create(modelClass: Class<T>): T = ShowMeViewModel(
                profileStore = profileStore,
                cacheStore = cacheStore,
                api = ShowMeApiClient(client),
                sse = ShowMeSseClient(client),
            ) as T
        }
        return ViewModelProvider(viewModelStore, factory)[ShowMeViewModel::class.java]
    }

    private fun sampleSession(id: String = "sess_1"): SessionState = SessionState(
        id = id,
        driver = AgentDriverId.CLAUDE,
        title = "PR #42: Add cache",
        source = SourceMetadata.GitHubPr(
            url = "https://github.com/acme/demo/pull/42",
            owner = "acme",
            repo = "demo",
            number = 42,
        ),
        rootNodeId = "root",
        nodes = mapOf(
            "root" to ExplorationNode(
                id = "root",
                title = "PR #42: Add cache",
                openUiSource = "root = Page(\"PR #42\", \"v2\", [], [])",
                snapshots = listOf(
                    NodeSnapshot("snap_1", "root = Page(\"PR #42\", \"v1\", [], [])", "Initial", "2026-12-07T10:00:00Z"),
                    NodeSnapshot("snap_2", "root = Page(\"PR #42\", \"v2\", [], [])", "Updated", "2026-12-07T10:05:00Z"),
                ),
                activeSnapshotId = "snap_2",
                status = NodeStatus.READY,
                createdAt = "2026-12-07T10:00:00Z",
                updatedAt = "2026-12-07T10:05:00Z",
            ),
        ),
        createdAt = "2026-12-07T10:00:00Z",
        updatedAt = "2026-12-07T10:05:00Z",
    )

    @Test
    fun saveServerProfileValidatesHealthAndBootstrapsSessions() = runBlocking {
        val session = sampleSession()
        val listJson = """{"defaultSessionId":"${session.id}","sessions":[${ShowMeJson.encodeToString(session.toSummary())}]}"""

        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse = when (request.path) {
                "/api/health" -> MockResponse().setBody("""{"ok":true,"app":"showme","version":"0.1.0","allowLocalPaths":false}""")
                "/api/sessions" -> MockResponse().setBody(listJson)
                else -> MockResponse().setResponseCode(404)
            }
        }

        val profileStore = ServerProfileStore(TestPreferencesDataStore())
        val cacheStore = RoomSessionCacheStore(TestCachedSessionDao())
        val vm = createViewModel(profileStore, cacheStore)

        val result = vm.saveServerProfile("Dev", server.url("/").toString())
        assertTrue(result.isSuccess)

        val hydrated = withTimeout(5_000L) {
            vm.uiState.first { it.sessions.isNotEmpty() }
        }
        assertEquals("Dev", hydrated.activeServer?.name)
        assertEquals(true, hydrated.serverHealth?.ok)
        assertEquals(1, hydrated.sessions.size)
        assertEquals("sess_1", hydrated.sessions.single().id)
    }

    @Test
    fun offlineFallbackHydratesCachedSessionInReadOnlyMode() = runBlocking {
        val profileStore = ServerProfileStore(TestPreferencesDataStore())
        val cacheStore = RoomSessionCacheStore(TestCachedSessionDao())
        val saved = profileStore.upsertProfile("Offline Box", "http://127.0.0.1:1")
        val cached = sampleSession("sess_offline")
        cacheStore.saveSession(saved.id, cached)

        val vm = createViewModel(profileStore, cacheStore)

        val state = withTimeout(5_000L) {
            vm.uiState.first { it.connectionStatus == ConnectionStatus.OFFLINE }
        }
        assertTrue(state.offlineReadOnly)
        assertEquals("sess_offline", state.session?.id)
        assertEquals("root = Page(\"PR #42\", \"v2\", [], [])", state.activeNode?.openUiSource)
    }

    @Test
    fun sharedPublicWebUrlShowsConfirmationDialogAndRestoreSnapshotUpdatesOptimistically() = runBlocking {
        val session = sampleSession("sess_snap")
        val snapshotEventJson = """{"type":"session.snapshot","session":${ShowMeJson.encodeToString(session)}}"""
        val listJson = """{"defaultSessionId":"${session.id}","sessions":[${ShowMeJson.encodeToString(session.toSummary())}]}"""

        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse = when (request.path) {
                "/api/health" -> MockResponse().setBody("""{"ok":true}""")
                "/api/sessions" -> MockResponse().setBody(listJson)
                "/api/sessions/${session.id}/events" -> {
                    val payload = "data: $snapshotEventJson\n\n"
                    MockResponse()
                        .setHeader("Content-Type", "text/event-stream")
                        .setBody(payload + ": keepalive\n\n")
                        .throttleBody(payload.toByteArray().size.toLong(), 10, TimeUnit.SECONDS)
                }
                "/api/sessions/${session.id}/restore-snapshot" -> MockResponse()
                    .setBody("""{"node":${ShowMeJson.encodeToString(session.nodes["root"]!!.copy(activeSnapshotId = "snap_1", openUiSource = "root = Page(\"PR #42\", \"v1\", [], [])"))}}""")
                else -> MockResponse().setResponseCode(404)
            }
        }

        val profileStore = ServerProfileStore(TestPreferencesDataStore())
        val cacheStore = RoomSessionCacheStore(TestCachedSessionDao())
        val vm = createViewModel(profileStore, cacheStore)

        vm.saveServerProfile("Local", server.url("/").toString())
        withTimeout(5_000L) {
            vm.uiState.first { it.session?.id == "sess_snap" && !it.offlineReadOnly }
        }

        // Sharing a general https:// URL must open the explicit confirmation dialog instead of auto-creating
        vm.handleSharedText("Check https://docs.kotlinlang.org/docs/coroutines-overview.html")
        val pendingState = withTimeout(5_000L) {
            vm.uiState.first { it.pendingConfirmUrl != null }
        }
        assertNotNull(pendingState.pendingConfirmUrl)
        assertEquals("https://docs.kotlinlang.org/docs/coroutines-overview.html", pendingState.pendingConfirmUrl?.url)
        assertEquals("docs.kotlinlang.org", pendingState.pendingConfirmUrl?.hostname)

        vm.dismissPendingWebUrl()
        assertNull(vm.uiState.value.pendingConfirmUrl)

        // Restoring snapshot updates activeSnapshotId & openUiSource immediately
        vm.restoreSnapshot("root", "snap_1")
        val restored = withTimeout(5_000L) {
            vm.uiState.first { it.activeNode?.activeSnapshotId == "snap_1" }
        }
        assertEquals("root = Page(\"PR #42\", \"v1\", [], [])", restored.activeNode?.openUiSource)

        // Attaching a block reference deduplicates and switches to Chat tab
        val ref = BlockReference(
            nodeId = "root",
            nodeTitle = "Overview",
            blockId = "sec_1",
            blockType = "Section",
            label = "Overview",
            excerpt = "Details",
        )
        vm.attachDraftReference(ref)
        vm.attachDraftReference(ref)
        assertEquals(1, vm.uiState.value.draftReferences.size)
        assertEquals(MobileTab.CHAT, vm.uiState.value.activeTab)

        // Jumping to a reference switches back to View and sets highlight
        vm.jumpToReference(ref)
        assertEquals(MobileTab.VIEW, vm.uiState.value.activeTab)
        assertEquals("sec_1", vm.uiState.value.highlightedBlockId)
        assertFalse(vm.uiState.value.offlineReadOnly)
    }
}
