package com.showme.android.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AccountTree
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.KeyboardArrowDown
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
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
import com.showme.android.data.model.ExplorationNode
import com.showme.android.data.model.NodeStatus
import com.showme.android.data.model.SessionState
import com.showme.android.data.model.SourceMetadata
import com.showme.android.ui.theme.KarlaFontFamily
import com.showme.android.ui.theme.LocalShowMeColors
import com.showme.android.ui.theme.MontserratFontFamily
import com.showme.android.ui.theme.NotoSansMonoFontFamily

@Composable
fun TreeScreen(
    session: SessionState?,
    activeNodeId: String,
    offlineReadOnly: Boolean,
    onSelectNode: (String) -> Unit,
    onAddRoot: (target: String, prompt: String?) -> Unit,
) {
    val colors = LocalShowMeColors.current
    var adding by remember { mutableStateOf(false) }
    var targetInput by remember { mutableStateOf("") }
    var promptInput by remember { mutableStateOf("") }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.panel),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(
                    imageVector = Icons.Outlined.AccountTree,
                    contentDescription = null,
                    tint = colors.fgMuted,
                    modifier = Modifier.size(18.dp),
                )
                Text(
                    text = "Exploration tree",
                    style = TextStyle(
                        fontFamily = MontserratFontFamily,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 14.sp,
                        color = colors.fgStrong,
                    ),
                )
            }

            if (session != null && !offlineReadOnly) {
                IconButton(onClick = { adding = !adding }) {
                    Icon(
                        imageVector = if (adding) Icons.Outlined.Close else Icons.Outlined.Add,
                        contentDescription = if (adding) "Close add root form" else "Add topic",
                        tint = colors.fgMuted,
                    )
                }
            }
        }

        if (adding && session != null && !offlineReadOnly) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 6.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .border(1.dp, colors.line, RoundedCornerShape(12.dp))
                    .background(colors.card)
                    .padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedTextField(
                    value = targetInput,
                    onValueChange = { targetInput = it },
                    placeholder = { Text("GitHub PR, https:// URL, or question...", fontSize = 13.sp) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = promptInput,
                    onValueChange = { promptInput = it },
                    placeholder = { Text("Optional focus prompt...", fontSize = 13.sp) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                Button(
                    onClick = {
                        if (targetInput.isBlank()) return@Button
                        onAddRoot(targetInput, promptInput.takeIf { it.isNotBlank() })
                        targetInput = ""
                        promptInput = ""
                        adding = false
                    },
                    enabled = targetInput.isNotBlank(),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = colors.accent,
                        contentColor = colors.onAccent,
                    ),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text("Add to tree")
                }
            }
        }

        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 12.dp, vertical = 4.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            if (session == null) {
                Text(
                    text = "No active session selected.",
                    style = TextStyle(fontFamily = KarlaFontFamily, fontSize = 14.sp, color = colors.fgMuted),
                    modifier = Modifier.padding(12.dp),
                )
            } else {
                session.effectiveRootNodeIds().forEach { rootId ->
                    TreeBranchItems(
                        nodes = session.nodes,
                        nodeId = rootId,
                        depth = 0,
                        activeNodeId = activeNodeId,
                        onSelectNode = onSelectNode,
                    )
                }
            }
        }

        if (session != null) {
            HorizontalDivider(color = colors.line)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 10.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "Driver: ${session.driver.name}",
                    style = TextStyle(
                        fontFamily = NotoSansMonoFontFamily,
                        fontSize = 11.sp,
                        color = colors.fgMuted,
                    ),
                )
                val sourceLabel = when (val src = session.source) {
                    is SourceMetadata.GitHubPr -> "${src.owner}/${src.repo}#${src.number}"
                    is SourceMetadata.WebUrl -> src.hostname
                    is SourceMetadata.LocalPath -> src.displayPath
                    is SourceMetadata.Prompt -> "Prompt"
                }
                Text(
                    text = sourceLabel,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    style = TextStyle(
                        fontFamily = NotoSansMonoFontFamily,
                        fontSize = 11.sp,
                        color = colors.fgFaint,
                    ),
                )
            }
        }
    }
}

@Composable
private fun TreeBranchItems(
    nodes: Map<String, ExplorationNode>,
    nodeId: String,
    depth: Int,
    activeNodeId: String,
    onSelectNode: (String) -> Unit,
) {
    val node = nodes[nodeId] ?: return
    val colors = LocalShowMeColors.current
    val isActive = node.id == activeNodeId

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(if (isActive) colors.selected else colors.panel)
            .clickable { onSelectNode(node.id) }
            .padding(
                start = (10 + depth * 18).dp,
                end = 12.dp,
                top = 10.dp,
                bottom = 10.dp,
            ),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (node.childIds.isNotEmpty()) {
            Icon(
                imageVector = Icons.Outlined.KeyboardArrowDown,
                contentDescription = null,
                tint = colors.fgFaint,
                modifier = Modifier.size(16.dp),
            )
        } else {
            Spacer(Modifier.width(16.dp))
        }

        when (node.status) {
            NodeStatus.PENDING, NodeStatus.STREAMING -> CircularProgressIndicator(
                modifier = Modifier.size(15.dp),
                strokeWidth = 2.dp,
                color = colors.fgMuted,
            )
            NodeStatus.ERROR -> Icon(
                imageVector = Icons.Outlined.ErrorOutline,
                contentDescription = "Error",
                tint = colors.bad,
                modifier = Modifier.size(16.dp),
            )
            NodeStatus.READY -> Icon(
                imageVector = Icons.Outlined.CheckCircle,
                contentDescription = "Ready",
                tint = colors.fgMuted,
                modifier = Modifier.size(16.dp),
            )
        }

        Text(
            text = node.title,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            style = TextStyle(
                fontFamily = KarlaFontFamily,
                fontWeight = if (isActive) FontWeight.SemiBold else FontWeight.Normal,
                fontSize = 15.sp,
                color = if (isActive) colors.fgStrong else colors.fg,
            ),
            modifier = Modifier.weight(1f),
        )
    }

    for (childId in node.childIds) {
        TreeBranchItems(
            nodes = nodes,
            nodeId = childId,
            depth = depth + 1,
            activeNodeId = activeNodeId,
            onSelectNode = onSelectNode,
        )
    }
}
