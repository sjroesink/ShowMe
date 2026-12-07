package com.showme.android.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.ChevronLeft
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.KeyboardArrowDown
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.openui.compose.OpenUIView
import com.showme.android.data.model.BlockReference
import com.showme.android.data.model.ExplorationNode
import com.showme.android.data.model.NodeStatus
import com.showme.android.data.model.SessionState
import com.showme.android.data.model.SourceMetadata
import com.showme.android.openui.LocalShowMeActions
import com.showme.android.openui.ShowMeLibrary
import com.showme.android.openui.ShowMeOpenUiActions
import com.showme.android.ui.ConnectionStatus
import com.showme.android.ui.ShowMeUiState
import com.showme.android.ui.theme.KarlaFontFamily
import com.showme.android.ui.theme.LocalShowMeColors
import com.showme.android.ui.theme.MontserratFontFamily
import com.showme.android.ui.theme.NotoSansMonoFontFamily

@Composable
fun ViewScreen(
    state: ShowMeUiState,
    onSelectNode: (String) -> Unit,
    onExploreDrilldown: (String, String, String?, List<String>?) -> Unit,
    onCommentBlock: (BlockReference) -> Unit,
    onRetryNode: (String) -> Unit,
    onRestoreSnapshot: (String, String) -> Unit,
    onOpenSessions: () -> Unit,
) {
    val colors = LocalShowMeColors.current
    val session = state.session
    val activeNode = state.activeNode
    val trail = remember(session, state.activeNodeId) {
        if (session != null) buildBreadcrumbTrail(session, state.activeNodeId) else emptyList()
    }

    val existingChildKeys = remember(session, activeNode) {
        if (session == null || activeNode == null) {
            emptySet()
        } else {
            activeNode.childIds.mapNotNull { session.nodes[it]?.triggerKey }.toSet()
        }
    }
    val commentCounts = remember(session?.messages) {
        buildMap {
            session?.messages?.forEach { msg ->
                msg.references.forEach { ref ->
                    put(ref.blockId, (get(ref.blockId) ?: 0) + 1)
                }
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.canvas)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 20.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp),
    ) {
        if (state.isOfflineStale || state.connectionStatus == ConnectionStatus.OFFLINE) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .border(1.dp, colors.warn.copy(alpha = 0.4f), RoundedCornerShape(12.dp))
                    .background(colors.warnBg)
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Icon(Icons.Outlined.CloudOff, contentDescription = null, tint = colors.warn, modifier = Modifier.size(16.dp))
                Text(
                    text = "Offline — showing cached session in read-only mode.",
                    style = TextStyle(fontFamily = KarlaFontFamily, fontSize = 13.sp, color = colors.fg),
                )
            }
        }

        if (trail.size > 1) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                trail.forEachIndexed { idx, node ->
                    if (idx > 0) {
                        Icon(
                            Icons.Outlined.ChevronRight,
                            contentDescription = null,
                            tint = colors.fgFaint,
                            modifier = Modifier.size(14.dp),
                        )
                    }
                    val isLast = idx == trail.lastIndex
                    Text(
                        text = node.title,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        style = TextStyle(
                            fontFamily = KarlaFontFamily,
                            fontWeight = if (isLast) FontWeight.SemiBold else FontWeight.Normal,
                            fontSize = 12.sp,
                            color = if (isLast) colors.fgStrong else colors.fgMuted,
                        ),
                        modifier = Modifier
                            .clip(RoundedCornerShape(6.dp))
                            .background(if (isLast) colors.chip else colors.canvas)
                            .clickable { onSelectNode(node.id) }
                            .padding(horizontal = 8.dp, vertical = 4.dp),
                    )
                }
            }
        }

        if (state.connectionError != null && session == null) {
            ErrorBannerCard(
                title = "Connection error",
                message = state.connectionError,
                onRetry = null,
            )
        }

        if (session == null && state.connectionStatus == ConnectionStatus.CONNECTED) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .border(1.dp, colors.line, RoundedCornerShape(16.dp))
                    .background(colors.card)
                    .padding(24.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(
                    text = "Start a ShowMe session",
                    style = TextStyle(
                        fontFamily = MontserratFontFamily,
                        fontWeight = FontWeight.Bold,
                        fontSize = 19.sp,
                        color = colors.fgStrong,
                    ),
                )
                Text(
                    text = "Tap Sessions above or share any GitHub PR or web link from another app to explore it interactively.",
                    style = TextStyle(fontFamily = KarlaFontFamily, fontSize = 15.sp, lineHeight = 24.sp, color = colors.fgMuted),
                )
                OutlinedButton(onClick = onOpenSessions) {
                    Text("Open Sessions")
                }
            }
        } else if (activeNode == null) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .border(1.dp, colors.line, RoundedCornerShape(16.dp))
                    .background(colors.card)
                    .padding(20.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp, color = colors.fgMuted)
                Text(
                    text = if (state.connectionStatus == ConnectionStatus.CONNECTING) {
                        "Connecting to ShowMe session..."
                    } else {
                        "Preparing exploration view..."
                    },
                    style = TextStyle(fontFamily = KarlaFontFamily, fontSize = 15.sp, color = colors.fgMuted),
                )
            }
        } else {
            if (activeNode.status == NodeStatus.ERROR && !activeNode.error.isNullOrBlank()) {
                ErrorBannerCard(
                    title = if (activeNode.sourceError == activeNode.error) "Source loading error" else "Generation error",
                    message = activeNode.error,
                    onRetry = if (state.offlineReadOnly) null else {
                        { onRetryNode(activeNode.id) }
                    },
                )
            }

            if (activeNode.openUiSource.isBlank() &&
                (activeNode.status == NodeStatus.PENDING || activeNode.status == NodeStatus.STREAMING)
            ) {
                val activeSource = activeNode.source ?: session?.source
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(16.dp))
                        .border(1.dp, colors.line, RoundedCornerShape(16.dp))
                        .background(colors.card)
                        .padding(22.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp, color = colors.fgMuted)
                        Text(
                            text = activeNode.title,
                            style = TextStyle(
                                fontFamily = MontserratFontFamily,
                                fontWeight = FontWeight.Bold,
                                fontSize = 17.sp,
                                color = colors.fgStrong,
                            ),
                        )
                    }
                    Text(
                        text = if (activeSource is SourceMetadata.GitHubPr && activeSource.changedFiles != null) {
                            "Loaded PR metadata (${activeSource.changedFiles} changed files). Streaming OpenUI explanation..."
                        } else {
                            "Streaming OpenUI explanation..."
                        },
                        style = TextStyle(fontFamily = KarlaFontFamily, fontSize = 15.sp, color = colors.fgMuted),
                    )
                }
            }

            if (activeNode.openUiSource.isNotBlank()) {
                NodeSnapshotBar(
                    node = activeNode,
                    disabled = state.offlineReadOnly || activeNode.status == NodeStatus.STREAMING,
                    onRestore = { snapId -> onRestoreSnapshot(activeNode.id, snapId) },
                )

                if (activeNode.status == NodeStatus.STREAMING) {
                    Row(
                        modifier = Modifier
                            .clip(CircleShape)
                            .border(1.dp, colors.line, CircleShape)
                            .background(colors.chip)
                            .padding(horizontal = 12.dp, vertical = 5.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        CircularProgressIndicator(modifier = Modifier.size(12.dp), strokeWidth = 1.8.dp, color = colors.fgMuted)
                        Text(
                            text = "Streaming live OpenUI...",
                            style = TextStyle(fontFamily = KarlaFontFamily, fontSize = 12.sp, color = colors.fgMuted),
                        )
                    }
                }

                CompositionLocalProvider(
                    LocalShowMeActions provides ShowMeOpenUiActions(
                        activeNodeId = activeNode.id,
                        activeNodeTitle = activeNode.title,
                        compact = false,
                        offlineReadOnly = state.offlineReadOnly,
                        existingChildTriggerKeys = existingChildKeys,
                        commentCountsByBlockId = commentCounts,
                        highlightedBlockId = state.highlightedBlockId,
                        onExploreDrilldown = onExploreDrilldown,
                        onCommentBlock = onCommentBlock,
                    ),
                ) {
                    key("${activeNode.id}:${activeNode.activeSnapshotId ?: "live"}") {
                        OpenUIView(
                            source = activeNode.openUiSource,
                            isStreaming = activeNode.status == NodeStatus.STREAMING,
                            library = ShowMeLibrary,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
            }
        }

        Spacer(Modifier.height(32.dp))
    }
}

@Composable
private fun NodeSnapshotBar(
    node: ExplorationNode,
    disabled: Boolean,
    onRestore: (String) -> Unit,
) {
    val snapshots = node.snapshots.orEmpty()
    if (snapshots.size <= 1) return

    val colors = LocalShowMeColors.current
    val activeIdx = node.activeSnapshotId
        ?.let { id -> snapshots.indexOfFirst { it.id == id }.takeIf { it >= 0 } }
        ?: snapshots.lastIndex
    val current = snapshots[activeIdx]
    var menuExpanded by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .border(1.dp, colors.line, RoundedCornerShape(12.dp))
            .background(colors.panel)
            .padding(horizontal = 10.dp, vertical = 6.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Icon(
                imageVector = Icons.Outlined.History,
                contentDescription = null,
                tint = colors.fgFaint,
                modifier = Modifier.size(16.dp),
            )
            IconButton(
                onClick = { if (activeIdx > 0) onRestore(snapshots[activeIdx - 1].id) },
                enabled = !disabled && activeIdx > 0,
                modifier = Modifier.size(30.dp),
            ) {
                Icon(Icons.Outlined.ChevronLeft, contentDescription = "Previous version", tint = colors.fgStrong)
            }

            Box(modifier = Modifier.weight(1f)) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(8.dp))
                        .border(1.dp, colors.line, RoundedCornerShape(8.dp))
                        .background(colors.card)
                        .clickable(enabled = !disabled) { menuExpanded = true }
                        .padding(horizontal = 10.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Row(
                        modifier = Modifier.weight(1f),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "v${activeIdx + 1}/${snapshots.size}",
                            style = TextStyle(
                                fontFamily = NotoSansMonoFontFamily,
                                fontSize = 11.sp,
                                color = colors.fgMuted,
                            ),
                        )
                        Text(
                            text = current.label,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            style = TextStyle(
                                fontFamily = KarlaFontFamily,
                                fontWeight = FontWeight.Medium,
                                fontSize = 12.sp,
                                color = colors.fgStrong,
                            ),
                        )
                    }
                    Icon(
                        Icons.Outlined.KeyboardArrowDown,
                        contentDescription = null,
                        tint = colors.fgFaint,
                        modifier = Modifier.size(16.dp),
                    )
                }

                DropdownMenu(
                    expanded = menuExpanded,
                    onDismissRequest = { menuExpanded = false },
                ) {
                    snapshots.reversed().forEachIndexed { revIdx, snap ->
                        val versionNum = snapshots.size - revIdx
                        val selected = snap.id == current.id
                        DropdownMenuItem(
                            text = {
                                Text(
                                    text = "v$versionNum · ${snap.label}",
                                    fontFamily = KarlaFontFamily,
                                    fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                                )
                            },
                            trailingIcon = if (selected) {
                                { Icon(Icons.Outlined.Check, contentDescription = null, modifier = Modifier.size(16.dp)) }
                            } else {
                                null
                            },
                            onClick = {
                                menuExpanded = false
                                if (!selected) onRestore(snap.id)
                            },
                        )
                    }
                }
            }

            IconButton(
                onClick = { if (activeIdx < snapshots.lastIndex) onRestore(snapshots[activeIdx + 1].id) },
                enabled = !disabled && activeIdx < snapshots.lastIndex,
                modifier = Modifier.size(30.dp),
            ) {
                Icon(Icons.Outlined.ChevronRight, contentDescription = "Next version", tint = colors.fgStrong)
            }
        }

        if (activeIdx < snapshots.lastIndex) {
            Text(
                text = "Back to latest (v${snapshots.size})",
                style = TextStyle(
                    fontFamily = KarlaFontFamily,
                    fontWeight = FontWeight.Medium,
                    fontSize = 12.sp,
                    color = colors.fgStrong,
                ),
                modifier = Modifier
                    .clip(RoundedCornerShape(6.dp))
                    .border(1.dp, colors.lineStrong, RoundedCornerShape(6.dp))
                    .background(colors.card)
                    .clickable(enabled = !disabled) { onRestore(snapshots.last().id) }
                    .padding(horizontal = 10.dp, vertical = 4.dp),
            )
        }
    }
}

@Composable
private fun ErrorBannerCard(
    title: String,
    message: String,
    onRetry: (() -> Unit)?,
) {
    val colors = LocalShowMeColors.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .border(1.dp, colors.bad.copy(alpha = 0.35f), RoundedCornerShape(12.dp))
            .background(colors.badBg)
            .padding(14.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.Top,
    ) {
        Row(
            modifier = Modifier.weight(1f),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.Top,
        ) {
            Icon(Icons.Outlined.ErrorOutline, contentDescription = null, tint = colors.bad, modifier = Modifier.size(18.dp))
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    text = title,
                    style = TextStyle(
                        fontFamily = MontserratFontFamily,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 14.sp,
                        color = colors.fgStrong,
                    ),
                )
                Text(
                    text = message,
                    style = TextStyle(fontFamily = KarlaFontFamily, fontSize = 13.sp, color = colors.fg),
                )
            }
        }
        if (onRetry != null) {
            OutlinedButton(onClick = onRetry, modifier = Modifier.padding(start = 8.dp)) {
                Icon(Icons.Outlined.Refresh, contentDescription = null, modifier = Modifier.size(14.dp))
                Spacer(Modifier.size(4.dp))
                Text("Retry", fontSize = 12.sp)
            }
        }
    }
}

private fun buildBreadcrumbTrail(session: SessionState, activeNodeId: String): List<ExplorationNode> {
    val trail = mutableListOf<ExplorationNode>()
    val visited = mutableSetOf<String>()
    var curr = session.nodes[activeNodeId]
    while (curr != null && visited.add(curr.id)) {
        trail.add(0, curr)
        curr = curr.parentId?.let { session.nodes[it] }
    }
    return trail
}
