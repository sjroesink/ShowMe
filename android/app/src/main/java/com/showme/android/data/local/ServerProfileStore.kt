package com.showme.android.data.local

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.showme.android.data.model.ShowMeJson
import com.showme.android.data.remote.ShowMeApiClient
import com.showme.android.ui.theme.ThemePreference
import java.util.UUID
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer

private val Context.showMeDataStore: DataStore<Preferences> by preferencesDataStore(name = "showme_prefs")

@Serializable
data class ServerProfile(
    val id: String,
    val name: String,
    val baseUrl: String,
    val lastSessionId: String? = null,
)

data class AppPreferences(
    val profiles: List<ServerProfile> = emptyList(),
    val activeProfileId: String? = null,
    val theme: ThemePreference = ThemePreference.SYSTEM,
) {
    val activeProfile: ServerProfile?
        get() = profiles.firstOrNull { it.id == activeProfileId } ?: profiles.firstOrNull()
}

class ServerProfileStore(
    private val dataStore: DataStore<Preferences>,
) {
    constructor(context: Context) : this(context.applicationContext.showMeDataStore)

    val preferences: Flow<AppPreferences> = dataStore.data.map { prefs ->
        val rawProfiles = prefs[KEY_PROFILES]
        val profiles = if (!rawProfiles.isNullOrBlank()) {
            runCatching {
                ShowMeJson.decodeFromString(ListSerializer(ServerProfile.serializer()), rawProfiles)
            }.getOrDefault(emptyList())
        } else {
            emptyList()
        }
        AppPreferences(
            profiles = profiles,
            activeProfileId = prefs[KEY_ACTIVE_PROFILE_ID],
            theme = ThemePreference.fromWire(prefs[KEY_THEME]),
        )
    }

    suspend fun upsertProfile(
        name: String,
        rawBaseUrl: String,
        existingId: String? = null,
        setActive: Boolean = true,
    ): ServerProfile {
        val normalizedUrl = ShowMeApiClient.normalizeBaseUrl(rawBaseUrl)
        val cleanName = name.trim().ifEmpty { normalizedUrl.removePrefix("https://").removePrefix("http://") }
        lateinit var saved: ServerProfile
        dataStore.edit { prefs ->
            val current = decodeProfiles(prefs[KEY_PROFILES])
            val id = existingId ?: "srv_${UUID.randomUUID().toString().take(8)}"
            val existing = current.firstOrNull { it.id == id }
            saved = ServerProfile(
                id = id,
                name = cleanName,
                baseUrl = normalizedUrl,
                lastSessionId = existing?.lastSessionId,
            )
            val updated = if (existing != null) {
                current.map { if (it.id == id) saved else it }
            } else {
                current + saved
            }
            prefs[KEY_PROFILES] = ShowMeJson.encodeToString(
                ListSerializer(ServerProfile.serializer()),
                updated,
            )
            if (setActive || prefs[KEY_ACTIVE_PROFILE_ID].isNullOrBlank()) {
                prefs[KEY_ACTIVE_PROFILE_ID] = id
            }
        }
        return saved
    }

    suspend fun setActiveProfile(profileId: String) {
        dataStore.edit { prefs ->
            prefs[KEY_ACTIVE_PROFILE_ID] = profileId
        }
    }

    suspend fun updateLastSessionId(profileId: String, sessionId: String?) {
        dataStore.edit { prefs ->
            val current = decodeProfiles(prefs[KEY_PROFILES])
            val updated = current.map {
                if (it.id == profileId) it.copy(lastSessionId = sessionId) else it
            }
            prefs[KEY_PROFILES] = ShowMeJson.encodeToString(
                ListSerializer(ServerProfile.serializer()),
                updated,
            )
        }
    }

    suspend fun deleteProfile(profileId: String) {
        dataStore.edit { prefs ->
            val remaining = decodeProfiles(prefs[KEY_PROFILES]).filterNot { it.id == profileId }
            prefs[KEY_PROFILES] = ShowMeJson.encodeToString(
                ListSerializer(ServerProfile.serializer()),
                remaining,
            )
            if (prefs[KEY_ACTIVE_PROFILE_ID] == profileId) {
                val nextId = remaining.firstOrNull()?.id
                if (nextId != null) {
                    prefs[KEY_ACTIVE_PROFILE_ID] = nextId
                } else {
                    prefs.remove(KEY_ACTIVE_PROFILE_ID)
                }
            }
        }
    }

    suspend fun setTheme(preference: ThemePreference) {
        dataStore.edit { prefs ->
            prefs[KEY_THEME] = preference.wire
        }
    }

    private fun decodeProfiles(raw: String?): List<ServerProfile> =
        if (!raw.isNullOrBlank()) {
            runCatching {
                ShowMeJson.decodeFromString(ListSerializer(ServerProfile.serializer()), raw)
            }.getOrDefault(emptyList())
        } else {
            emptyList()
        }

    companion object {
        private val KEY_PROFILES = stringPreferencesKey("server_profiles_json")
        private val KEY_ACTIVE_PROFILE_ID = stringPreferencesKey("active_server_profile_id")
        private val KEY_THEME = stringPreferencesKey("theme_preference")
    }
}
