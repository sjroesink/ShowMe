package com.showme.android.openui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AddComment
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.openui.compose.LocalOpenUIStatementId
import com.showme.android.data.model.BlockReference
import com.showme.android.ui.theme.KarlaFontFamily
import com.showme.android.ui.theme.LocalShowMeColors

@Composable
fun CommentableBlock(
    blockType: String,
    label: String,
    excerpt: String,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    val colors = LocalShowMeColors.current
    val actions = LocalShowMeActions.current
    val statementId = LocalOpenUIStatementId.current
    val blockId = buildBlockId(
        activeNodeId = actions.activeNodeId,
        statementId = statementId,
        blockType = blockType,
        label = label,
    )
    val commentCount = actions.commentCountsByBlockId[blockId] ?: 0
    val isHighlighted = actions.highlightedBlockId == blockId

    Box(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .then(
                if (isHighlighted) {
                    Modifier.border(2.dp, colors.fgFaint, RoundedCornerShape(12.dp))
                } else {
                    Modifier
                },
            ),
    ) {
        content()

        if (!actions.compact && !actions.offlineReadOnly) {
            Row(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(top = 8.dp, end = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                if (commentCount > 0) {
                    Text(
                        text = commentCount.toString(),
                        style = TextStyle(
                            fontFamily = KarlaFontFamily,
                            fontWeight = FontWeight.Medium,
                            fontSize = 11.sp,
                            color = colors.fgMuted,
                        ),
                        modifier = Modifier
                            .clip(CircleShape)
                            .background(colors.chip)
                            .border(1.dp, colors.line, CircleShape)
                            .padding(horizontal = 6.dp, vertical = 2.dp),
                    )
                }

                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(6.dp))
                        .background(colors.card.copy(alpha = 0.92f))
                        .border(1.dp, colors.line, RoundedCornerShape(6.dp))
                        .clickable {
                            actions.onCommentBlock(
                                BlockReference(
                                    nodeId = actions.activeNodeId,
                                    nodeTitle = actions.activeNodeTitle.ifBlank { actions.activeNodeId },
                                    blockId = blockId,
                                    blockType = blockType,
                                    label = label.ifBlank { blockType },
                                    excerpt = excerpt.take(320),
                                ),
                            )
                        }
                        .padding(6.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Outlined.AddComment,
                        contentDescription = "Comment on ${label.ifBlank { blockType }}",
                        tint = colors.fgMuted,
                        modifier = Modifier.size(14.dp),
                    )
                }
            }
        }
    }
}
