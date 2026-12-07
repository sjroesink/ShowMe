package com.showme.android.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.MenuBook
import androidx.compose.material.icons.outlined.AccountTree
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.Dns
import androidx.compose.material.icons.outlined.Forum
import androidx.compose.material.icons.outlined.KeyboardArrowDown
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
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
import com.showme.android.ui.screens.ChatScreen
import com.showme.android.ui.screens.ConfirmWebUrlDialog
import com.showme.android.ui.screens.ServerOnboardingScreen
import com.showme.android.ui.screens.ServerProfilesSheet
import com.showme.android.ui.screens.SessionSwitcherSheet
import com.showme.android.ui.screens.TreeScreen
import com.showme.android.ui.screens.ViewScreen
import com.showme.android.ui.theme.KarlaFontFamily
import com.showme.android.ui.theme.LocalShowMeColors
import com.showme.android.ui.theme.MontserratFontFamily
import com.showme.android.ui.theme.ShowMeTheme

@Composable
fun ShowMeRootScreen(viewModel: ShowMeViewModel) {
    val state by viewModel.uiState.collectAsState()
    var showServersSheet by remember { mutableStateOf(false) }
    var showSessionsSheet by remember { mutableStateOf(false) }
    val snackbarHostState = remember { SnackbarHostState() }

    LaunchedEffect(state.bannerMessage) {
        val msg = state.bannerMessage
        if (!msg.isNullOrBlank()) {
            snackbarHostState.showSnackbar(msg)
            viewModel.dismissBanner()
        }
    }

    ShowMeTheme(preference = state.preferences.theme) {
        val colors = LocalShowMeColors.current

        if (!state.preferencesLoaded) {
            Box(modifier = Modifier.fillMaxSize().background(colors.canvas))
            return@ShowMeTheme
        }

        if (state.activeServer == null) {
            ServerOnboardingScreen(
                onSaveServer = { name, url -> viewModel.saveServerProfile(name, url) },
            )
            return@ShowMeTheme
        }

        val nodeCount = state.session?.nodes?.size ?: 0
        val chatBadgeCount = when {
            state.pendingApprovals.isNotEmpty() -> state.pendingApprovals.size
            state.draftReferences.isNotEmpty() -> state.draftReferences.size
            else -> state.session?.messages?.size ?: 0
        }
        val chatBadgeUrgent = state.pendingApprovals.isNotEmpty() || state.draftReferences.isNotEmpty()

        Scaffold(
            containerColor = colors.canvas,
            snackbarHost = { SnackbarHost(snackbarHostState) },
            topBar = {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(colors.panel)
                        .statusBarsPadding(),
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.AutoAwesome,
                            contentDescription = "ShowMe",
                            tint = colors.fgStrong,
                            modifier = Modifier.size(18.dp),
                        )

                        Row(
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(10.dp))
                                .border(1.dp, colors.line, RoundedCornerShape(10.dp))
                                .background(colors.card)
                                .clickable { showSessionsSheet = true }
                                .padding(horizontal = 12.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(
                                text = state.session?.name ?: state.session?.title ?: "Sessions",
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                style = TextStyle(
                                    fontFamily = MontserratFontFamily,
                                    fontWeight = FontWeight.SemiBold,
                                    fontSize = 13.sp,
                                    color = colors.fgStrong,
                                ),
                                modifier = Modifier.weight(1f),
                            )
                            Icon(
                                imageVector = Icons.Outlined.KeyboardArrowDown,
                                contentDescription = "Switch session",
                                tint = colors.fgMuted,
                                modifier = Modifier.size(16.dp),
                            )
                        }

                        IconButton(onClick = { showServersSheet = true }) {
                            Icon(
                                imageVector = Icons.Outlined.Dns,
                                contentDescription = "Servers and theme",
                                tint = colors.fgMuted,
                            )
                        }
                    }
                    HorizontalDivider(color = colors.line)
                }
            },
            bottomBar = {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(colors.panel)
                        .navigationBarsPadding(),
                ) {
                    HorizontalDivider(color = colors.line)
                    NavigationBar(containerColor = colors.panel, tonalElevation = 0.dp) {
                        NavigationBarItem(
                            selected = state.activeTab == MobileTab.TREE,
                            onClick = { viewModel.selectTab(MobileTab.TREE) },
                            icon = {
                                BadgedBox(
                                    badge = {
                                        if (nodeCount > 1) {
                                            Badge(containerColor = colors.chip, contentColor = colors.fgMuted) {
                                                Text(nodeCount.toString())
                                            }
                                        }
                                    },
                                ) {
                                    Icon(Icons.Outlined.AccountTree, contentDescription = "Tree")
                                }
                            },
                            label = { Text("Tree", fontFamily = KarlaFontFamily) },
                        )

                        NavigationBarItem(
                            selected = state.activeTab == MobileTab.VIEW,
                            onClick = { viewModel.selectTab(MobileTab.VIEW) },
                            icon = { Icon(Icons.AutoMirrored.Outlined.MenuBook, contentDescription = "View") },
                            label = { Text("View", fontFamily = KarlaFontFamily) },
                        )

                        NavigationBarItem(
                            selected = state.activeTab == MobileTab.CHAT,
                            onClick = { viewModel.selectTab(MobileTab.CHAT) },
                            icon = {
                                BadgedBox(
                                    badge = {
                                        if (chatBadgeCount > 0) {
                                            Badge(
                                                containerColor = if (chatBadgeUrgent) colors.accent else colors.chip,
                                                contentColor = if (chatBadgeUrgent) colors.onAccent else colors.fgMuted,
                                            ) {
                                                Text(chatBadgeCount.toString())
                                            }
                                        }
                                    },
                                ) {
                                    Icon(Icons.Outlined.Forum, contentDescription = "Chat")
                                }
                            },
                            label = { Text("Chat", fontFamily = KarlaFontFamily) },
                        )
                    }
                }
            },
        ) { innerPadding ->
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding),
            ) {
                when (state.activeTab) {
                    MobileTab.TREE -> TreeScreen(
                        session = state.session,
                        activeNodeId = state.activeNodeId,
                        offlineReadOnly = state.offlineReadOnly,
                        onSelectNode = viewModel::selectNode,
                        onAddRoot = viewModel::addRoot,
                    )

                    MobileTab.VIEW -> ViewScreen(
                        state = state,
                        onSelectNode = viewModel::selectNode,
                        onExploreDrilldown = viewModel::triggerDrilldown,
                        onCommentBlock = viewModel::attachDraftReference,
                        onRetryNode = viewModel::retryNode,
                        onRestoreSnapshot = viewModel::restoreSnapshot,
                        onOpenSessions = { showSessionsSheet = true },
                    )

                    MobileTab.CHAT -> ChatScreen(
                        state = state,
                        onSendChat = viewModel::sendChat,
                        onRemoveDraftReference = viewModel::removeDraftReference,
                        onJumpToReference = viewModel::jumpToReference,
                        onPromoteChat = viewModel::promoteChat,
                        onOpenPromotedNode = viewModel::selectNode,
                        onRetryChat = viewModel::retryChat,
                        onResolveApproval = viewModel::resolveApproval,
                        onExploreDrilldown = viewModel::triggerDrilldown,
                    )
                }
            }
        }

        if (showServersSheet) {
            ServerProfilesSheet(
                profiles = state.preferences.profiles,
                activeProfileId = state.activeServer?.id,
                theme = state.preferences.theme,
                onSelectProfile = viewModel::switchServerProfile,
                onSaveProfile = { name, url, existingId -> viewModel.saveServerProfile(name, url, existingId) },
                onDeleteProfile = viewModel::deleteServerProfile,
                onSelectTheme = viewModel::setTheme,
                onDismiss = { showServersSheet = false },
            )
        }

        if (showSessionsSheet) {
            SessionSwitcherSheet(
                sessions = state.sessions,
                activeSessionId = state.session?.id,
                offlineReadOnly = state.offlineReadOnly,
                allowLocalPaths = state.serverHealth?.allowLocalPaths == true,
                onSelectSession = { viewModel.selectSession(it) },
                onCreateSession = { target, prompt, agent ->
                    viewModel.createSession(target = target, prompt = prompt, agent = agent)
                },
                onRenameSession = viewModel::renameSession,
                onDeleteSession = viewModel::deleteSession,
                onDismiss = { showSessionsSheet = false },
            )
        }

        state.pendingConfirmUrl?.let { pending ->
            ConfirmWebUrlDialog(
                pending = pending,
                onConfirm = viewModel::confirmPendingWebUrl,
                onDismiss = viewModel::dismissPendingWebUrl,
            )
        }
    }
}
