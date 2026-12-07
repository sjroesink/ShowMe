package com.showme.android.system

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.showme.android.MainActivity
import com.showme.android.data.model.ApprovalDecision
import com.showme.android.data.remote.ShowMeApiClient
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

object ShowMeNotifications {
    const val CHANNEL_STREAM = "showme_stream"
    const val CHANNEL_APPROVALS = "showme_approvals"
    const val CHANNEL_UPDATES = "showme_updates"

    const val FOREGROUND_NOTIFICATION_ID = 1001
    const val EXTRA_SESSION_ID = "extra_session_id"
    const val EXTRA_NODE_ID = "extra_node_id"
    const val EXTRA_BASE_URL = "extra_base_url"
    const val EXTRA_APPROVAL_ID = "extra_approval_id"
    const val EXTRA_DECISION = "extra_decision"

    fun ensureChannels(context: Context) {
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channels = listOf(
            NotificationChannel(
                CHANNEL_STREAM,
                "Active ShowMe Streams",
                NotificationManager.IMPORTANCE_LOW,
            ).apply {
                description = "Keeps active ShowMe streaming sessions connected in the background."
            },
            NotificationChannel(
                CHANNEL_APPROVALS,
                "Action Approvals",
                NotificationManager.IMPORTANCE_HIGH,
            ).apply {
                description = "Alerts when a ShowMe agent requests approval to inspect files, run commands, or make edits."
            },
            NotificationChannel(
                CHANNEL_UPDATES,
                "Generation Updates",
                NotificationManager.IMPORTANCE_DEFAULT,
            ).apply {
                description = "Alerts when a ShowMe explanation or chat reply completes."
            },
        )
        manager.createNotificationChannels(channels)
    }

    fun canPostNotifications(context: Context): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS,
            ) == PackageManager.PERMISSION_GRANTED
        }
        return NotificationManagerCompat.from(context).areNotificationsEnabled()
    }

    fun applyDirectives(context: Context, directives: List<NotificationDirective>) {
        ensureChannels(context)
        val canNotify = canPostNotifications(context)

        for (directive in directives) {
            when (directive) {
                is NotificationDirective.StartOrKeepForeground -> {
                    if (canNotify) {
                        val intent = Intent(context, ShowMeStreamService::class.java).apply {
                            putExtra(ShowMeStreamService.EXTRA_TITLE, directive.sessionTitle)
                        }
                        runCatching { ContextCompat.startForegroundService(context, intent) }
                    }
                }

                NotificationDirective.StopForeground -> {
                    runCatching { context.stopService(Intent(context, ShowMeStreamService::class.java)) }
                }

                is NotificationDirective.ShowApprovalAlert -> {
                    if (!canNotify) continue
                    val openIntent = buildOpenSessionPendingIntent(
                        context = context,
                        sessionId = directive.sessionId,
                        nodeId = null,
                        requestCode = directive.approval.id.hashCode(),
                    )
                    val allowIntent = buildApprovalActionPendingIntent(
                        context = context,
                        baseUrl = directive.baseUrl,
                        sessionId = directive.sessionId,
                        approvalId = directive.approval.id,
                        decision = ApprovalDecision.ALLOW_ONCE,
                    )
                    val denyIntent = buildApprovalActionPendingIntent(
                        context = context,
                        baseUrl = directive.baseUrl,
                        sessionId = directive.sessionId,
                        approvalId = directive.approval.id,
                        decision = ApprovalDecision.DENY,
                    )
                    val badge = if (directive.approval.isMutation) "MUTATION · ${directive.approval.toolName}" else directive.approval.toolName
                    val notification = NotificationCompat.Builder(context, CHANNEL_APPROVALS)
                        .setSmallIcon(android.R.drawable.ic_dialog_info)
                        .setContentTitle("Approval needed ($badge)")
                        .setContentText("${directive.approval.title}: ${directive.approval.detail}")
                        .setStyle(
                            NotificationCompat.BigTextStyle()
                                .bigText("${directive.approval.title}\n${directive.approval.detail}"),
                        )
                        .setPriority(NotificationCompat.PRIORITY_HIGH)
                        .setAutoCancel(true)
                        .setContentIntent(openIntent)
                        .addAction(0, "Allow once", allowIntent)
                        .addAction(0, "Deny", denyIntent)
                        .build()

                    runCatching {
                        NotificationManagerCompat.from(context)
                            .notify(approvalNotificationId(directive.approval.id), notification)
                    }
                }

                is NotificationDirective.CancelApprovalAlert -> {
                    NotificationManagerCompat.from(context)
                        .cancel(approvalNotificationId(directive.approvalId))
                }

                is NotificationDirective.ShowCompletionAlert -> {
                    if (!canNotify) continue
                    val openIntent = buildOpenSessionPendingIntent(
                        context = context,
                        sessionId = directive.sessionId,
                        nodeId = directive.nodeId,
                        requestCode = (directive.sessionId + (directive.nodeId ?: "")).hashCode(),
                    )
                    val notification = NotificationCompat.Builder(context, CHANNEL_UPDATES)
                        .setSmallIcon(android.R.drawable.ic_dialog_info)
                        .setContentTitle(directive.title)
                        .setContentText(directive.body)
                        .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                        .setAutoCancel(true)
                        .setContentIntent(openIntent)
                        .build()
                    runCatching {
                        NotificationManagerCompat.from(context)
                            .notify(directive.sessionId.hashCode() and 0x7FFFFFFF, notification)
                    }
                }
            }
        }
    }

    fun approvalNotificationId(approvalId: String): Int =
        2000 + (approvalId.hashCode() and 0x0FFF)

    private fun buildOpenSessionPendingIntent(
        context: Context,
        sessionId: String,
        nodeId: String?,
        requestCode: Int,
    ): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(EXTRA_SESSION_ID, sessionId)
            if (nodeId != null) putExtra(EXTRA_NODE_ID, nodeId)
        }
        return PendingIntent.getActivity(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    private fun buildApprovalActionPendingIntent(
        context: Context,
        baseUrl: String,
        sessionId: String,
        approvalId: String,
        decision: ApprovalDecision,
    ): PendingIntent {
        val intent = Intent(context, ApprovalActionReceiver::class.java).apply {
            action = "com.showme.android.ACTION_RESOLVE_APPROVAL"
            putExtra(EXTRA_BASE_URL, baseUrl)
            putExtra(EXTRA_SESSION_ID, sessionId)
            putExtra(EXTRA_APPROVAL_ID, approvalId)
            putExtra(EXTRA_DECISION, decision.wire)
        }
        val code = (approvalId + decision.wire).hashCode()
        return PendingIntent.getBroadcast(
            context,
            code,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }
}

class ShowMeStreamService : Service() {
    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        ShowMeNotifications.ensureChannels(this)
        val title = intent?.getStringExtra(EXTRA_TITLE)?.takeIf { it.isNotBlank() } ?: "ShowMe"
        val notification: Notification = NotificationCompat.Builder(this, ShowMeNotifications.CHANNEL_STREAM)
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .setContentTitle("ShowMe is streaming")
            .setContentText(title)
            .setOngoing(true)
            .setSilent(true)
            .build()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                ShowMeNotifications.FOREGROUND_NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC,
            )
        } else {
            startForeground(ShowMeNotifications.FOREGROUND_NOTIFICATION_ID, notification)
        }
        return START_NOT_STICKY
    }

    companion object {
        const val EXTRA_TITLE = "extra_title"
    }
}

class ApprovalActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val baseUrl = intent.getStringExtra(ShowMeNotifications.EXTRA_BASE_URL) ?: return
        val sessionId = intent.getStringExtra(ShowMeNotifications.EXTRA_SESSION_ID) ?: return
        val approvalId = intent.getStringExtra(ShowMeNotifications.EXTRA_APPROVAL_ID) ?: return
        val decisionWire = intent.getStringExtra(ShowMeNotifications.EXTRA_DECISION) ?: return
        val decision = ApprovalDecision.entries.firstOrNull { it.wire == decisionWire } ?: return

        val pendingResult = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            try {
                ShowMeApiClient().resolveApproval(baseUrl, sessionId, approvalId, decision)
                NotificationManagerCompat.from(context)
                    .cancel(ShowMeNotifications.approvalNotificationId(approvalId))
            } catch (_: Throwable) {
                // Ignore transient errors; user can still resolve in-app
            } finally {
                pendingResult.finish()
            }
        }
    }
}
