package com.showme.android

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ProcessLifecycleOwner
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import com.showme.android.system.ShowMeNotifications
import com.showme.android.ui.ShowMeRootScreen
import com.showme.android.ui.ShowMeViewModel

class MainActivity : ComponentActivity() {
    private lateinit var viewModel: ShowMeViewModel
    private var processObserver: DefaultLifecycleObserver? = null

    private val requestNotificationPermission =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { _ -> }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        val app = application as ShowMeApplication
        viewModel = ViewModelProvider(
            this,
            object : ViewModelProvider.Factory {
                @Suppress("UNCHECKED_CAST")
                override fun <T : ViewModel> create(modelClass: Class<T>): T =
                    ShowMeViewModel(
                        profileStore = app.profileStore,
                        cacheStore = app.cacheStore,
                        api = app.apiClient,
                        sse = app.sseClient,
                        onNotificationDirectives = { directives ->
                            ShowMeNotifications.applyDirectives(applicationContext, directives)
                        },
                    ) as T
            },
        )[ShowMeViewModel::class.java]

        val observer = object : DefaultLifecycleObserver {
            override fun onStart(owner: LifecycleOwner) {
                viewModel.onAppForegroundChanged(inForeground = true)
            }

            override fun onStop(owner: LifecycleOwner) {
                viewModel.onAppForegroundChanged(inForeground = false)
            }
        }
        processObserver = observer
        ProcessLifecycleOwner.get().lifecycle.addObserver(observer)

        maybeRequestNotificationPermission()
        handleIncomingIntent(intent)

        setContent {
            ShowMeRootScreen(viewModel = viewModel)
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncomingIntent(intent)
    }

    override fun onDestroy() {
        processObserver?.let { ProcessLifecycleOwner.get().lifecycle.removeObserver(it) }
        super.onDestroy()
    }

    private fun maybeRequestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS,
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) {
                requestNotificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
    }

    private fun handleIncomingIntent(intent: Intent?) {
        if (intent == null) return

        val notifSessionId = intent.getStringExtra(ShowMeNotifications.EXTRA_SESSION_ID)
        if (!notifSessionId.isNullOrBlank()) {
            val notifNodeId = intent.getStringExtra(ShowMeNotifications.EXTRA_NODE_ID)
            viewModel.openNotificationTarget(notifSessionId, notifNodeId)
            return
        }

        when (intent.action) {
            Intent.ACTION_SEND -> {
                if (intent.type?.startsWith("text/") == true) {
                    val sharedText = intent.getStringExtra(Intent.EXTRA_TEXT)
                        ?: intent.getStringExtra(Intent.EXTRA_SUBJECT)
                    viewModel.handleSharedText(sharedText)
                }
            }

            Intent.ACTION_VIEW -> {
                viewModel.handleDeepLink(intent.dataString)
            }
        }
    }
}
