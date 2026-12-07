package com.showme.android.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Dns
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.Language
import androidx.compose.material.icons.outlined.VerifiedUser
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.showme.android.data.local.ServerProfile
import com.showme.android.data.model.AgentDriverId
import com.showme.android.data.model.SessionSummary
import com.showme.android.ui.PendingConfirmUrl
import com.showme.android.ui.theme.KarlaFontFamily
import com.showme.android.ui.theme.LocalShowMeColors
import com.showme.android.ui.theme.MontserratFontFamily
import com.showme.android.ui.theme.NotoSansMonoFontFamily
import com.showme.android.ui.theme.ThemePreference
import kotlinx.coroutines.launch

@Composable
fun ServerOnboardingScreen(
    onSaveServer: suspend (name: String, url: String) -> Result<ServerProfile>,
) {
    val colors = LocalShowMeColors.current
    val scope = rememberCoroutineScope()
    var name by remember { mutableStateOf("Home Server") }
    var url by remember { mutableStateOf("https://") }
    var checking by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.canvas)
            .padding(24.dp),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(20.dp))
                .border(1.dp, colors.line, RoundedCornerShape(20.dp))
                .background(colors.card)
                .padding(24.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Icon(
                    imageVector = Icons.Outlined.AutoAwesome,
                    contentDescription = null,
                    tint = colors.fgStrong,
                    modifier = Modifier.size(22.dp),
                )
                Text(
                    text = "Connect to ShowMe",
                    style = TextStyle(
                        fontFamily = MontserratFontFamily,
                        fontWeight = FontWeight.Bold,
                        fontSize = 20.sp,
                        color = colors.fgStrong,
                    ),
                )
            }

            Text(
                text = "Enter your ShowMe server URL (e.g. your Tailscale HTTPS host or http://127.0.0.1:4173 over adb reverse).",
                style = TextStyle(
                    fontFamily = KarlaFontFamily,
                    fontSize = 15.sp,
                    lineHeight = 23.sp,
                    color = colors.fgMuted,
                ),
            )

            OutlinedTextField(
                value = name,
                onValueChange = { name = it },
                label = { Text("Profile name") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )

            OutlinedTextField(
                value = url,
                onValueChange = {
                    url = it
                    error = null
                },
                label = { Text("Server URL") },
                placeholder = { Text("https://showme.example.net") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )

            if (error != null) {
                Text(
                    text = error!!,
                    style = TextStyle(
                        fontFamily = KarlaFontFamily,
                        fontSize = 13.sp,
                        color = colors.bad,
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(8.dp))
                        .background(colors.badBg)
                        .border(1.dp, colors.bad.copy(alpha = 0.35f), RoundedCornerShape(8.dp))
                        .padding(10.dp),
                )
            }

            Button(
                onClick = {
                    if (checking || url.trim().isEmpty()) return@Button
                    checking = true
                    error = null
                    scope.launch {
                        val res = onSaveServer(name, url)
                        checking = false
                        res.onFailure { error = it.message ?: "Unable to connect to server." }
                    }
                },
                enabled = !checking && url.trim().length > 8,
                colors = ButtonDefaults.buttonColors(
                    containerColor = colors.accent,
                    contentColor = colors.onAccent,
                ),
                modifier = Modifier.fillMaxWidth(),
            ) {
                if (checking) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(16.dp),
                        strokeWidth = 2.dp,
                        color = colors.onAccent,
                    )
                } else {
                    Text("Verify & Connect")
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ServerProfilesSheet(
    profiles: List<ServerProfile>,
    activeProfileId: String?,
    theme: ThemePreference,
    onSelectProfile: (String) -> Unit,
    onSaveProfile: suspend (name: String, url: String, existingId: String?) -> Result<ServerProfile>,
    onDeleteProfile: (String) -> Unit,
    onSelectTheme: (ThemePreference) -> Unit,
    onDismiss: () -> Unit,
) {
    val colors = LocalShowMeColors.current
    val scope = rememberCoroutineScope()
    var adding by remember { mutableStateOf(false) }
    var newName by remember { mutableStateOf("") }
    var newUrl by remember { mutableStateOf("https://") }
    var saving by remember { mutableStateOf(false) }
    var formError by remember { mutableStateOf<String?>(null) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = colors.panel,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text(
                text = "Servers & Appearance",
                style = TextStyle(
                    fontFamily = MontserratFontFamily,
                    fontWeight = FontWeight.Bold,
                    fontSize = 18.sp,
                    color = colors.fgStrong,
                ),
            )

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ThemePreference.entries.forEach { pref ->
                    FilterChip(
                        selected = theme == pref,
                        onClick = { onSelectTheme(pref) },
                        label = {
                            Text(
                                pref.wire.replaceFirstChar { it.uppercase() },
                                fontFamily = KarlaFontFamily,
                            )
                        },
                    )
                }
            }

            HorizontalDivider(color = colors.line)

            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                profiles.forEach { profile ->
                    val selected = profile.id == activeProfileId
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .border(
                                1.dp,
                                if (selected) colors.lineStrong else colors.line,
                                RoundedCornerShape(12.dp),
                            )
                            .background(if (selected) colors.selected else colors.card)
                            .clickable {
                                onSelectProfile(profile.id)
                                onDismiss()
                            }
                            .padding(horizontal = 14.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Row(
                            modifier = Modifier.weight(1f),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Icon(
                                imageVector = if (selected) Icons.Outlined.Check else Icons.Outlined.Dns,
                                contentDescription = null,
                                tint = if (selected) colors.fgStrong else colors.fgMuted,
                                modifier = Modifier.size(18.dp),
                            )
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = profile.name,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    style = TextStyle(
                                        fontFamily = KarlaFontFamily,
                                        fontWeight = FontWeight.SemiBold,
                                        fontSize = 15.sp,
                                        color = colors.fgStrong,
                                    ),
                                )
                                Text(
                                    text = profile.baseUrl,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    style = TextStyle(
                                        fontFamily = NotoSansMonoFontFamily,
                                        fontSize = 11.sp,
                                        color = colors.fgMuted,
                                    ),
                                )
                            }
                        }

                        if (profiles.size > 1) {
                            IconButton(onClick = { onDeleteProfile(profile.id) }) {
                                Icon(
                                    imageVector = Icons.Outlined.DeleteOutline,
                                    contentDescription = "Remove server",
                                    tint = colors.fgMuted,
                                )
                            }
                        }
                    }
                }
            }

            if (adding) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .border(1.dp, colors.line, RoundedCornerShape(12.dp))
                        .background(colors.card)
                        .padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    OutlinedTextField(
                        value = newName,
                        onValueChange = { newName = it },
                        label = { Text("Name") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = newUrl,
                        onValueChange = {
                            newUrl = it
                            formError = null
                        },
                        label = { Text("Server URL") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    if (formError != null) {
                        Text(formError!!, color = colors.bad, fontSize = 12.sp)
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.End,
                    ) {
                        TextButton(onClick = { adding = false }) { Text("Cancel") }
                        Button(
                            onClick = {
                                if (saving) return@Button
                                saving = true
                                formError = null
                                scope.launch {
                                    val res = onSaveProfile(newName, newUrl, null)
                                    saving = false
                                    res.onSuccess {
                                        adding = false
                                        newName = ""
                                        newUrl = "https://"
                                        onDismiss()
                                    }.onFailure {
                                        formError = it.message ?: "Unable to connect."
                                    }
                                }
                            },
                            enabled = !saving && newUrl.trim().length > 8,
                            colors = ButtonDefaults.buttonColors(
                                containerColor = colors.accent,
                                contentColor = colors.onAccent,
                            ),
                        ) {
                            Text(if (saving) "Checking..." else "Save")
                        }
                    }
                }
            } else {
                OutlinedButton(
                    onClick = { adding = true },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Icon(Icons.Outlined.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.size(6.dp))
                    Text("Add server profile")
                }
            }

            Spacer(Modifier.height(16.dp))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun SessionSwitcherSheet(
    sessions: List<SessionSummary>,
    activeSessionId: String?,
    offlineReadOnly: Boolean,
    allowLocalPaths: Boolean,
    onSelectSession: (String) -> Unit,
    onCreateSession: suspend (target: String, prompt: String?, agent: AgentDriverId?) -> Result<*>,
    onRenameSession: suspend (sessionId: String, name: String?) -> Result<*>,
    onDeleteSession: suspend (sessionId: String) -> Result<*>,
    onDismiss: () -> Unit,
) {
    val colors = LocalShowMeColors.current
    val scope = rememberCoroutineScope()
    var target by remember { mutableStateOf("") }
    var prompt by remember { mutableStateOf("") }
    var selectedAgent by remember { mutableStateOf<AgentDriverId?>(null) }
    var creating by remember { mutableStateOf(false) }
    var createError by remember { mutableStateOf<String?>(null) }

    var renamingSession by remember { mutableStateOf<SessionSummary?>(null) }
    var renameText by remember { mutableStateOf("") }
    var renameError by remember { mutableStateOf<String?>(null) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = colors.panel,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text(
                text = "Sessions",
                style = TextStyle(
                    fontFamily = MontserratFontFamily,
                    fontWeight = FontWeight.Bold,
                    fontSize = 18.sp,
                    color = colors.fgStrong,
                ),
            )

            if (!offlineReadOnly) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .border(1.dp, colors.line, RoundedCornerShape(12.dp))
                        .background(colors.card)
                        .padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Text(
                        text = "New session",
                        style = TextStyle(
                            fontFamily = MontserratFontFamily,
                            fontWeight = FontWeight.SemiBold,
                            fontSize = 14.sp,
                            color = colors.fgStrong,
                        ),
                    )
                    OutlinedTextField(
                        value = target,
                        onValueChange = {
                            target = it
                            createError = null
                        },
                        placeholder = {
                            Text(
                                if (allowLocalPaths) {
                                    "GitHub PR URL, https:// page, local path, or question..."
                                } else {
                                    "GitHub PR URL, https:// page, or technical question..."
                                },
                                fontSize = 13.sp,
                            )
                        },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = prompt,
                        onValueChange = { prompt = it },
                        placeholder = { Text("Optional focus prompt...", fontSize = 13.sp) },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilterChip(
                            selected = selectedAgent == null,
                            onClick = { selectedAgent = null },
                            label = { Text("Auto") },
                        )
                        FilterChip(
                            selected = selectedAgent == AgentDriverId.CLAUDE,
                            onClick = { selectedAgent = AgentDriverId.CLAUDE },
                            label = { Text("Claude") },
                        )
                        FilterChip(
                            selected = selectedAgent == AgentDriverId.CODEX,
                            onClick = { selectedAgent = AgentDriverId.CODEX },
                            label = { Text("Codex") },
                        )
                    }
                    if (createError != null) {
                        Text(createError!!, color = colors.bad, fontSize = 12.sp)
                    }
                    Button(
                        onClick = {
                            if (creating || target.isBlank()) return@Button
                            creating = true
                            createError = null
                            scope.launch {
                                val res = onCreateSession(target, prompt, selectedAgent)
                                creating = false
                                res.onSuccess {
                                    target = ""
                                    prompt = ""
                                    onDismiss()
                                }.onFailure {
                                    createError = it.message ?: "Failed to create session."
                                }
                            }
                        },
                        enabled = !creating && target.isNotBlank(),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = colors.accent,
                            contentColor = colors.onAccent,
                        ),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(if (creating) "Starting..." else "Start session")
                    }
                }
            }

            if (sessions.isEmpty()) {
                Text(
                    text = "No saved sessions yet.",
                    style = TextStyle(fontFamily = KarlaFontFamily, fontSize = 14.sp, color = colors.fgMuted),
                )
            } else {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    sessions.forEach { s ->
                        val active = s.id == activeSessionId
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .border(
                                    1.dp,
                                    if (active) colors.lineStrong else colors.line,
                                    RoundedCornerShape(12.dp),
                                )
                                .background(if (active) colors.selected else colors.card)
                                .clickable {
                                    onSelectSession(s.id)
                                    onDismiss()
                                }
                                .padding(horizontal = 14.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = s.name ?: s.title,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    style = TextStyle(
                                        fontFamily = KarlaFontFamily,
                                        fontWeight = FontWeight.SemiBold,
                                        fontSize = 15.sp,
                                        color = colors.fgStrong,
                                    ),
                                )
                                Text(
                                    text = "${s.driver.name.lowercase()} · ${s.nodeCount} nodes · ${s.messageCount} msgs",
                                    style = TextStyle(
                                        fontFamily = KarlaFontFamily,
                                        fontSize = 12.sp,
                                        color = colors.fgMuted,
                                    ),
                                )
                            }
                            if (!offlineReadOnly) {
                                IconButton(
                                    onClick = {
                                        renamingSession = s
                                        renameText = s.name ?: ""
                                        renameError = null
                                    },
                                ) {
                                    Icon(
                                        Icons.Outlined.Edit,
                                        contentDescription = "Rename session",
                                        tint = colors.fgMuted,
                                        modifier = Modifier.size(18.dp),
                                    )
                                }
                                IconButton(
                                    onClick = {
                                        scope.launch { onDeleteSession(s.id) }
                                    },
                                ) {
                                    Icon(
                                        Icons.Outlined.DeleteOutline,
                                        contentDescription = "Delete session",
                                        tint = colors.fgMuted,
                                        modifier = Modifier.size(18.dp),
                                    )
                                }
                            }
                        }
                    }
                }
            }

            Spacer(Modifier.height(16.dp))
        }
    }

    renamingSession?.let { s ->
        AlertDialog(
            onDismissRequest = { renamingSession = null },
            title = { Text("Rename session", fontFamily = MontserratFontFamily) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = renameText,
                        onValueChange = {
                            renameText = it
                            renameError = null
                        },
                        placeholder = { Text("Optional custom name") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    if (renameError != null) {
                        Text(renameError!!, color = colors.bad, fontSize = 12.sp)
                    }
                }
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        scope.launch {
                            val res = onRenameSession(s.id, renameText)
                            res.onSuccess { renamingSession = null }
                                .onFailure { renameError = it.message ?: "Rename failed." }
                        }
                    },
                ) {
                    Text("Save")
                }
            },
            dismissButton = {
                TextButton(onClick = { renamingSession = null }) { Text("Cancel") }
            },
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ConfirmWebUrlDialog(
    pending: PendingConfirmUrl,
    onConfirm: (prompt: String?, agent: AgentDriverId?) -> Unit,
    onDismiss: () -> Unit,
) {
    val colors = LocalShowMeColors.current
    var prompt by remember { mutableStateOf("") }
    var agent by remember { mutableStateOf<AgentDriverId?>(null) }

    AlertDialog(
        onDismissRequest = onDismiss,
        icon = { Icon(Icons.Outlined.Language, contentDescription = null) },
        title = { Text("Open web page in ShowMe?", fontFamily = MontserratFontFamily) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "Confirm before ShowMe fetches ${pending.hostname} and starts an explanation session.",
                    style = TextStyle(fontFamily = KarlaFontFamily, fontSize = 14.sp, color = colors.fgMuted),
                )
                Text(
                    text = pending.url,
                    style = TextStyle(
                        fontFamily = NotoSansMonoFontFamily,
                        fontSize = 11.sp,
                        color = colors.fgStrong,
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(8.dp))
                        .background(colors.canvas)
                        .border(1.dp, colors.line, RoundedCornerShape(8.dp))
                        .padding(10.dp),
                )
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.Top,
                ) {
                    Icon(
                        Icons.Outlined.VerifiedUser,
                        contentDescription = null,
                        tint = colors.ok,
                        modifier = Modifier.size(16.dp),
                    )
                    Text(
                        text = "Page content is treated as untrusted data in an isolated sandbox directory.",
                        style = TextStyle(fontFamily = KarlaFontFamily, fontSize = 12.sp, color = colors.fgMuted),
                    )
                }
                OutlinedTextField(
                    value = prompt,
                    onValueChange = { prompt = it },
                    placeholder = { Text("Optional focus prompt...") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(selected = agent == null, onClick = { agent = null }, label = { Text("Auto") })
                    FilterChip(
                        selected = agent == AgentDriverId.CLAUDE,
                        onClick = { agent = AgentDriverId.CLAUDE },
                        label = { Text("Claude") },
                    )
                    FilterChip(
                        selected = agent == AgentDriverId.CODEX,
                        onClick = { agent = AgentDriverId.CODEX },
                        label = { Text("Codex") },
                    )
                }
            }
        },
        confirmButton = {
            Button(
                onClick = { onConfirm(prompt.takeIf { it.isNotBlank() }, agent) },
                colors = ButtonDefaults.buttonColors(
                    containerColor = colors.accent,
                    contentColor = colors.onAccent,
                ),
            ) {
                Text("Open & explain")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        },
    )
}
