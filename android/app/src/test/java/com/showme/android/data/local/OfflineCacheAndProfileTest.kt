package com.showme.android.data.local

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.emptyPreferences
import com.showme.android.data.model.AgentDriverId
import com.showme.android.data.model.ApprovalKind
import com.showme.android.data.model.ApprovalRequest
import com.showme.android.data.model.ApprovalStatus
import com.showme.android.data.model.ExplorationNode
import com.showme.android.data.model.NodeStatus
import com.showme.android.data.model.SessionState
import com.showme.android.data.model.SourceMetadata
import com.showme.android.ui.theme.ThemePreference
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

private class InMemoryPreferencesDataStore : DataStore<Preferences> {
    private val state = MutableStateFlow(emptyPreferences())
    override val data: Flow<Preferences> = state

    override suspend fun updateData(transform: suspend (t: Preferences) -> Preferences): Preferences {
        val next = transform(state.value)
        state.value = next
        return next
    }
}

private class FakeCachedSessionDao : CachedSessionDao {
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

class OfflineCacheAndProfileTest {
    @Test
    fun profileStorePersistsProfilesActiveServerAndTheme() = runBlocking {
        val store = ServerProfileStore(InMemoryPreferencesDataStore())

        val p1 = store.upsertProfile("Home", "showme.example.net/")
        val p2 = store.upsertProfile("Local", "http://127.0.0.1:4173", setActive = false)
        store.setTheme(ThemePreference.DARK)
        store.updateLastSessionId(p1.id, "sess_99")

        val prefs = store.preferences.first()
        assertEquals(2, prefs.profiles.size)
        assertEquals("https://showme.example.net", prefs.activeProfile?.baseUrl)
        assertEquals("sess_99", prefs.activeProfile?.lastSessionId)
        assertEquals(ThemePreference.DARK, prefs.theme)

        store.deleteProfile(p1.id)
        val afterDelete = store.preferences.first()
        assertEquals(p2.id, afterDelete.activeProfile?.id)
    }

    @Test
    fun cacheStoreStripsPendingApprovalsAndReconcilesStaleSummaries() = runBlocking {
        val dao = FakeCachedSessionDao()
        val cache = RoomSessionCacheStore(dao)

        val session = SessionState(
            id = "sess_cached",
            driver = AgentDriverId.CLAUDE,
            title = "Cached PR",
            source = SourceMetadata.Prompt("Explain caching"),
            rootNodeId = "root",
            nodes = mapOf(
                "root" to ExplorationNode(
                    id = "root",
                    title = "Cached PR",
                    openUiSource = "root = Page(\"Cached PR\", \"\", [], [])",
                    status = NodeStatus.READY,
                    createdAt = "2026-12-07T10:00:00.000Z",
                    updatedAt = "2026-12-07T10:00:00.000Z",
                ),
            ),
            pendingApprovals = listOf(
                ApprovalRequest(
                    id = "appr_tmp",
                    toolName = "Edit",
                    kind = ApprovalKind.WRITE,
                    title = "Edit file",
                    detail = "app.kt",
                    isMutation = true,
                    status = ApprovalStatus.PENDING,
                    createdAt = "2026-12-07T10:01:00.000Z",
                ),
            ),
            createdAt = "2026-12-07T10:00:00.000Z",
            updatedAt = "2026-12-07T10:01:00.000Z",
        )

        cache.saveSession("srv_1", session)
        val hydrated = cache.getSession("srv_1", "sess_cached")!!
        assertEquals("Cached PR", hydrated.title)
        assertNull(hydrated.pendingApprovals)

        val freshSummary = session.copy(title = "Cached PR Updated").toSummary()
        cache.syncSummaries("srv_1", listOf(freshSummary))
        assertEquals("Cached PR Updated", cache.listSummaries("srv_1").single().title)
        assertEquals(
            "root = Page(\"Cached PR\", \"\", [], [])",
            cache.getSession("srv_1", "sess_cached")?.nodes?.get("root")?.openUiSource,
        )

        cache.syncSummaries("srv_1", emptyList())
        assertEquals(0, cache.listSummaries("srv_1").size)
    }
}
