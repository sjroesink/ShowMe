package com.showme.android.data.local

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import com.showme.android.data.model.AgentDriverId
import com.showme.android.data.model.SessionState
import com.showme.android.data.model.SessionSummary
import com.showme.android.data.model.ShowMeJson
import com.showme.android.data.model.SourceMetadata

@Entity(
    tableName = "cached_sessions",
    primaryKeys = ["serverId", "sessionId"],
)
data class CachedSessionEntity(
    val serverId: String,
    val sessionId: String,
    val name: String?,
    val title: String,
    val driver: String,
    val sourceJson: String,
    val nodeCount: Int,
    val messageCount: Int,
    val createdAt: String,
    val updatedAt: String,
    val cachedAt: Long,
    val sessionStateJson: String?,
) {
    fun toSummary(): SessionSummary? {
        val parsedSource = runCatching {
            ShowMeJson.decodeFromString(SourceMetadata.serializer(), sourceJson)
        }.getOrNull() ?: return null
        val parsedDriver = when (driver.lowercase()) {
            "codex" -> AgentDriverId.CODEX
            else -> AgentDriverId.CLAUDE
        }
        return SessionSummary(
            id = sessionId,
            name = name,
            title = title,
            driver = parsedDriver,
            source = parsedSource,
            nodeCount = nodeCount,
            messageCount = messageCount,
            createdAt = createdAt,
            updatedAt = updatedAt,
        )
    }

    fun toSessionState(): SessionState? =
        sessionStateJson?.let { raw ->
            runCatching { ShowMeJson.decodeFromString(SessionState.serializer(), raw) }.getOrNull()
        }

    companion object {
        fun fromSessionState(
            serverId: String,
            state: SessionState,
            nowMs: Long = System.currentTimeMillis(),
        ): CachedSessionEntity {
            // Strip transient pendingApprovals before persisting to offline cache.
            val sanitized = state.copy(pendingApprovals = null)
            return CachedSessionEntity(
                serverId = serverId,
                sessionId = sanitized.id,
                name = sanitized.name,
                title = sanitized.title,
                driver = sanitized.driver.name.lowercase(),
                sourceJson = ShowMeJson.encodeToString(SourceMetadata.serializer(), sanitized.source),
                nodeCount = sanitized.nodes.size,
                messageCount = sanitized.messages.size,
                createdAt = sanitized.createdAt,
                updatedAt = sanitized.updatedAt ?: sanitized.createdAt,
                cachedAt = nowMs,
                sessionStateJson = ShowMeJson.encodeToString(SessionState.serializer(), sanitized),
            )
        }

        fun fromSummary(
            serverId: String,
            summary: SessionSummary,
            existingStateJson: String? = null,
            nowMs: Long = System.currentTimeMillis(),
        ): CachedSessionEntity = CachedSessionEntity(
            serverId = serverId,
            sessionId = summary.id,
            name = summary.name,
            title = summary.title,
            driver = summary.driver.name.lowercase(),
            sourceJson = ShowMeJson.encodeToString(SourceMetadata.serializer(), summary.source),
            nodeCount = summary.nodeCount,
            messageCount = summary.messageCount,
            createdAt = summary.createdAt,
            updatedAt = summary.updatedAt,
            cachedAt = nowMs,
            sessionStateJson = existingStateJson,
        )
    }
}

@Dao
interface CachedSessionDao {
    @Query("SELECT * FROM cached_sessions WHERE serverId = :serverId ORDER BY updatedAt DESC")
    suspend fun listForServer(serverId: String): List<CachedSessionEntity>

    @Query("SELECT * FROM cached_sessions WHERE serverId = :serverId AND sessionId = :sessionId LIMIT 1")
    suspend fun get(serverId: String, sessionId: String): CachedSessionEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(entity: CachedSessionEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(entities: List<CachedSessionEntity>)

    @Query("DELETE FROM cached_sessions WHERE serverId = :serverId AND sessionId = :sessionId")
    suspend fun delete(serverId: String, sessionId: String)

    @Query("DELETE FROM cached_sessions WHERE serverId = :serverId")
    suspend fun deleteAllForServer(serverId: String)
}

@Database(
    entities = [CachedSessionEntity::class],
    version = 1,
    exportSchema = false,
)
abstract class ShowMeDatabase : RoomDatabase() {
    abstract fun cachedSessionDao(): CachedSessionDao

    companion object {
        @Volatile
        private var INSTANCE: ShowMeDatabase? = null

        fun getInstance(context: Context): ShowMeDatabase =
            INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    ShowMeDatabase::class.java,
                    "showme_cache.db",
                ).fallbackToDestructiveMigration(dropAllTables = true)
                    .build()
                    .also { INSTANCE = it }
            }
    }
}
