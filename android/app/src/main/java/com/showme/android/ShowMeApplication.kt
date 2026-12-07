package com.showme.android

import android.app.Application
import com.showme.android.data.local.RoomSessionCacheStore
import com.showme.android.data.local.ServerProfileStore
import com.showme.android.data.local.ShowMeDatabase
import com.showme.android.data.remote.ShowMeApiClient
import com.showme.android.data.remote.ShowMeSseClient
import com.showme.android.system.ShowMeNotifications

class ShowMeApplication : Application() {
    lateinit var profileStore: ServerProfileStore
        private set
    lateinit var cacheStore: RoomSessionCacheStore
        private set
    lateinit var apiClient: ShowMeApiClient
        private set
    lateinit var sseClient: ShowMeSseClient
        private set

    override fun onCreate() {
        super.onCreate()
        ShowMeNotifications.ensureChannels(this)
        profileStore = ServerProfileStore(this)
        cacheStore = RoomSessionCacheStore(ShowMeDatabase.getInstance(this).cachedSessionDao())
        apiClient = ShowMeApiClient()
        sseClient = ShowMeSseClient()
    }
}
