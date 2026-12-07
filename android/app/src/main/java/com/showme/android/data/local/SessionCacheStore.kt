package com.showme.android.data.local

import com.showme.android.data.model.SessionState
import com.showme.android.data.model.SessionSummary

interface SessionCacheStore {
    suspend fun listSummaries(serverId: String): List<SessionSummary>
    suspend fun getSession(serverId: String, sessionId: String): SessionState?
    suspend fun saveSession(serverId: String, state: SessionState)
    suspend fun syncSummaries(serverId: String, summaries: List<SessionSummary>)
    suspend fun deleteSession(serverId: String, sessionId: String)
    suspend fun clearServer(serverId: String)
}

class RoomSessionCacheStore(
    private val dao: CachedSessionDao,
) : SessionCacheStore {
    override suspend fun listSummaries(serverId: String): List<SessionSummary> =
        dao.listForServer(serverId).mapNotNull { it.toSummary() }

    override suspend fun getSession(serverId: String, sessionId: String): SessionState? =
        dao.get(serverId, sessionId)?.toSessionState()

    override suspend fun saveSession(serverId: String, state: SessionState) {
        dao.upsert(CachedSessionEntity.fromSessionState(serverId, state))
    }

    override suspend fun syncSummaries(serverId: String, summaries: List<SessionSummary>) {
        val existingById = dao.listForServer(serverId).associateBy { it.sessionId }
        val freshIds = summaries.map { it.id }.toSet()
        for (oldId in existingById.keys) {
            if (oldId !in freshIds) {
                dao.delete(serverId, oldId)
            }
        }
        val entities = summaries.map { summary ->
            CachedSessionEntity.fromSummary(
                serverId = serverId,
                summary = summary,
                existingStateJson = existingById[summary.id]?.sessionStateJson,
            )
        }
        dao.upsertAll(entities)
    }

    override suspend fun deleteSession(serverId: String, sessionId: String) {
        dao.delete(serverId, sessionId)
    }

    override suspend fun clearServer(serverId: String) {
        dao.deleteAllForServer(serverId)
    }
}
