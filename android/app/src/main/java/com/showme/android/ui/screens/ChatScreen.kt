package com.showme.android.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Send
import androidx.compose.material.icons.outlined.AccountTree
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Forum
import androidx.compose.material.icons.outlined.GppMaybe
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.VerifiedUser
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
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
import com.showme.android.data.model.ApprovalDecision
import com.showme.android.data.model.ApprovalRequest
import com.showme.android.data.model.BlockReference
import com.showme.android.data.model.ChatMessage
import com.showme.android.data.model.ChatMessageStatus
import com.showme.android.openui.ChatMarkdown
import com.showme.android.openui.LocalShowMeActions
import com.showme.android.openui.ShowMeLibrary
import com.showme.android.openui.ShowMeOpenUiActions
import com.showme.android.ui.ShowMeUiState
import com.showme.android.ui.theme.KarlaFontFamily
import com.showme.android.ui.theme.LocalShowMeColors
import com.showme.android.ui.theme.MontserratFontFamily
import com.showme.android.ui.theme.NotoSansMonoFontFamily

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ChatScreen(
    state: ShowMeUiState,
    onSendChat: (String) -> Unit,
    onRemoveDraftReference: (String) -> Unit,
    onJumpToReference: (BlockReference) -> Unit,
    onPromoteChat: (String) -> Unit,
    onOpenPromotedNode: (String) -> Unit,
    onRetryChat: (String) -> Unit,
    onResolveApproval: (String, ApprovalDecision) -> Unit,
    onExploreDrilldown: (String, String, String?, List<String>?) -> Unit,
) {
    val colors = LocalShowMeColors.current
    val messages = state.session?.messages.orEmpty()
    var input by remember { mutableStateOf("") }
    val listState = rememberLazyListState()

    LaunchedEffect(messages.size) {
        if (messages.isNotEmpty()) {
            listState.animateScrollToItem(messages.lastIndex)
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.panel)
            .imePadding(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(Icons.Outlined.Forum, contentDescription = null, tint = colors.fgMuted, modifier = Modifier.size(18.dp))
            Text(
                text = "Chat & comments",
                style = TextStyle(
                    fontFamily = MontserratFontFamily,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 14.sp,
                    color = colors.fgStrong,
                ),
            )
        }

        LazyColumn(
            state = listState,
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .padding(horizontal = 14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (messages.isEmpty()) {
                item {
                    Text(
                        text = "Ask a question below, or tap the comment icon on any block in the View tab to attach a clickable reference here.",
                        style = TextStyle(
                            fontFamily = KarlaFontFamily,
                            fontSize = 14.sp,
                            lineHeight = 22.sp,
                            color = colors.fgMuted,
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .border(1.dp, colors.lineStrong, RoundedCornerShape(12.dp))
                            .padding(16.dp),
                    )
                }
            }

            items(messages, key = { it.id }) { msg ->
                ChatMessageCard(
                    message = msg,
                    activeNodeId = state.activeNodeId,
                    activeNodeTitle = state.activeNode?.title ?: "",
                    offlineReadOnly = state.offlineReadOnly,
                    onJumpToReference = onJumpToReference,
                    onPromoteChat = onPromoteChat,
                    onOpenPromotedNode = onOpenPromotedNode,
                    onRetryChat = onRetryChat,
                    onExploreDrilldown = onExploreDrilldown,
                )
            }
        }

        if (state.pendingApprovals.isNotEmpty()) {
            HorizontalDivider(color = colors.line)
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(colors.canvas.copy(alpha = 0.65f))
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                state.pendingApprovals.forEach { approval ->
                    ApprovalCard(
                        approval = approval,
                        disabled = state.offlineReadOnly,
                        onResolve = { decision -> onResolveApproval(approval.id, decision) },
                    )
                }
            }
        }

        HorizontalDivider(color = colors.line)

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(colors.panel)
                .padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (state.draftReferences.isNotEmpty()) {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    state.draftReferences.forEach { ref ->
                        Row(
                            modifier = Modifier
                                .clip(RoundedCornerShape(8.dp))
                                .border(1.dp, colors.lineStrong, RoundedCornerShape(8.dp))
                                .background(colors.chip)
                                .padding(start = 8.dp, end = 4.dp, top = 4.dp, bottom = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Icon(
                                Icons.Outlined.LocationOn,
                                contentDescription = null,
                                tint = colors.fgMuted,
                                modifier = Modifier.size(13.dp),
                            )
                            Text(
                                text = "${ref.nodeTitle} > ${ref.label}",
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                style = TextStyle(
                                    fontFamily = KarlaFontFamily,
                                    fontSize = 12.sp,
                                    color = colors.fgStrong,
                                ),
                            )
                            IconButton(
                                onClick = { onRemoveDraftReference(ref.blockId) },
                                modifier = Modifier.size(20.dp),
                            ) {
                                Icon(
                                    Icons.Outlined.Close,
                                    contentDescription = "Remove reference",
                                    tint = colors.fgMuted,
                                    modifier = Modifier.size(13.dp),
                                )
                            }
                        }
                    }
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.Bottom,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedTextField(
                    value = input,
                    onValueChange = { input = it },
                    enabled = state.session != null && !state.offlineReadOnly,
                    placeholder = {
                        Text(
                            if (state.offlineReadOnly) "Offline — reconnect to chat" else "Ask a question or edit the view...",
                            fontSize = 14.sp,
                        )
                    },
                    maxLines = 4,
                    modifier = Modifier.weight(1f),
                )
                IconButton(
                    onClick = {
                        if (input.isBlank()) return@IconButton
                        val toSend = input.trim()
                        input = ""
                        onSendChat(toSend)
                    },
                    enabled = state.session != null && !state.offlineReadOnly && input.isNotBlank(),
                    modifier = Modifier
                        .size(48.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(
                            if (input.isNotBlank() && !state.offlineReadOnly) colors.accent else colors.chip,
                        ),
                ) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Outlined.Send,
                        contentDescription = "Send",
                        tint = if (input.isNotBlank() && !state.offlineReadOnly) colors.onAccent else colors.fgFaint,
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ChatMessageCard(
    message: ChatMessage,
    activeNodeId: String,
    activeNodeTitle: String,
    offlineReadOnly: Boolean,
    onJumpToReference: (BlockReference) -> Unit,
    onPromoteChat: (String) -> Unit,
    onOpenPromotedNode: (String) -> Unit,
    onRetryChat: (String) -> Unit,
    onExploreDrilldown: (String, String, String?, List<String>?) -> Unit,
) {
    val colors = LocalShowMeColors.current
    val isUser = message.role == "user"

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .border(1.dp, if (isUser) colors.line else colors.lineSoft, RoundedCornerShape(14.dp))
            .background(if (isUser) colors.mine else colors.card)
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(
                text = if (isUser) "You" else "ShowMe Agent",
                style = TextStyle(
                    fontFamily = KarlaFontFamily,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 12.sp,
                    color = colors.fgMuted,
                ),
            )
            if (message.status == ChatMessageStatus.STREAMING) {
                CircularProgressIndicator(modifier = Modifier.size(14.dp), strokeWidth = 1.8.dp, color = colors.fgMuted)
            }
        }

        if (message.references.isNotEmpty()) {
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                message.references.forEach { ref ->
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(6.dp))
                            .border(1.dp, colors.lineSoft, RoundedCornerShape(6.dp))
                            .background(colors.chip)
                            .clickable { onJumpToReference(ref) }
                            .padding(horizontal = 8.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Icon(
                            Icons.Outlined.LocationOn,
                            contentDescription = null,
                            tint = colors.fgMuted,
                            modifier = Modifier.size(12.dp),
                        )
                        Text(
                            text = "${ref.nodeTitle} > ${ref.label}",
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            style = TextStyle(fontFamily = KarlaFontFamily, fontSize = 12.sp, color = colors.fgMuted),
                        )
                    }
                }
            }
        }

        if (message.content.isNotBlank()) {
            ChatMarkdown(
                content = message.content,
                isStreaming = message.status == ChatMessageStatus.STREAMING,
                compact = true,
            )
        } else if (message.status == ChatMessageStatus.STREAMING && message.openUiSource.isNullOrBlank()) {
            Text(
                text = "Thinking...",
                style = TextStyle(fontFamily = KarlaFontFamily, fontSize = 14.sp, color = colors.fgMuted),
            )
        }

        if (!message.openUiSource.isNullOrBlank()) {
            CompositionLocalProvider(
                LocalShowMeActions provides ShowMeOpenUiActions(
                    activeNodeId = activeNodeId,
                    activeNodeTitle = activeNodeTitle,
                    compact = true,
                    offlineReadOnly = offlineReadOnly,
                    onExploreDrilldown = onExploreDrilldown,
                ),
            ) {
                key("chat-ui-${message.id}") {
                    OpenUIView(
                        source = message.openUiSource,
                        isStreaming = message.status == ChatMessageStatus.STREAMING,
                        library = ShowMeLibrary,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
        }

        if (!message.error.isNullOrBlank()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(8.dp))
                    .border(1.dp, colors.bad.copy(alpha = 0.35f), RoundedCornerShape(8.dp))
                    .background(colors.badBg)
                    .padding(horizontal = 10.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    text = message.error,
                    style = TextStyle(fontFamily = KarlaFontFamily, fontSize = 12.sp, color = colors.bad),
                    modifier = Modifier.weight(1f),
                )
                if (!isUser && message.status == ChatMessageStatus.ERROR && !offlineReadOnly) {
                    OutlinedButton(onClick = { onRetryChat(message.id) }) {
                        Icon(Icons.Outlined.Refresh, contentDescription = null, modifier = Modifier.size(13.dp))
                        Spacer(Modifier.size(4.dp))
                        Text("Retry", fontSize = 12.sp)
                    }
                }
            }
        }

        if (!isUser && message.status == ChatMessageStatus.READY) {
            if (message.promotedNodeId != null) {
                OutlinedButton(onClick = { onOpenPromotedNode(message.promotedNodeId) }) {
                    Icon(Icons.Outlined.AccountTree, contentDescription = null, modifier = Modifier.size(15.dp))
                    Spacer(Modifier.size(6.dp))
                    Text("Open branch", fontSize = 13.sp)
                }
            } else if (!offlineReadOnly) {
                OutlinedButton(onClick = { onPromoteChat(message.id) }) {
                    Icon(Icons.Outlined.AccountTree, contentDescription = null, modifier = Modifier.size(15.dp))
                    Spacer(Modifier.size(6.dp))
                    Text("Explore as branch", fontSize = 13.sp)
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ApprovalCard(
    approval: ApprovalRequest,
    disabled: Boolean,
    onResolve: (ApprovalDecision) -> Unit,
) {
    val colors = LocalShowMeColors.current
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .border(
                1.dp,
                if (approval.isMutation) colors.warn.copy(alpha = 0.5f) else colors.lineStrong,
                RoundedCornerShape(12.dp),
            )
            .background(if (approval.isMutation) colors.warnBg else colors.card)
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(
                modifier = Modifier.weight(1f),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Icon(
                    imageVector = if (approval.isMutation) Icons.Outlined.GppMaybe else Icons.Outlined.VerifiedUser,
                    contentDescription = null,
                    tint = if (approval.isMutation) colors.warn else colors.ok,
                    modifier = Modifier.size(16.dp),
                )
                Text(
                    text = approval.title,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    style = TextStyle(
                        fontFamily = MontserratFontFamily,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 13.sp,
                        color = colors.fgStrong,
                    ),
                )
            }
            Text(
                text = if (approval.isMutation) "${approval.toolName} · mutation" else approval.toolName,
                style = TextStyle(
                    fontFamily = NotoSansMonoFontFamily,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 10.sp,
                    color = if (approval.isMutation) colors.warn else colors.fgMuted,
                ),
                modifier = Modifier
                    .clip(RoundedCornerShape(4.dp))
                    .background(if (approval.isMutation) colors.card.copy(alpha = 0.85f) else colors.chip)
                    .padding(horizontal = 6.dp, vertical = 2.dp),
            )
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(max = 96.dp)
                .clip(RoundedCornerShape(8.dp))
                .border(1.dp, colors.line, RoundedCornerShape(8.dp))
                .background(colors.code)
                .horizontalScroll(rememberScrollState())
                .padding(8.dp),
        ) {
            Text(
                text = approval.detail,
                style = TextStyle(
                    fontFamily = NotoSansMonoFontFamily,
                    fontSize = 11.sp,
                    lineHeight = 16.sp,
                    color = colors.fg,
                ),
            )
        }

        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Button(
                onClick = { onResolve(ApprovalDecision.ALLOW_ONCE) },
                enabled = !disabled,
                colors = ButtonDefaults.buttonColors(
                    containerColor = colors.accent,
                    contentColor = colors.onAccent,
                ),
            ) {
                Text("Allow once", fontSize = 12.sp)
            }
            OutlinedButton(
                onClick = { onResolve(ApprovalDecision.ALLOW_SESSION) },
                enabled = !disabled,
            ) {
                Text("Allow for session", fontSize = 12.sp)
            }
            OutlinedButton(
                onClick = { onResolve(ApprovalDecision.DENY) },
                enabled = !disabled,
            ) {
                Text("Deny", fontSize = 12.sp, color = colors.bad)
            }
        }
    }
}
