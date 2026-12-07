package com.showme.android.openui

import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import com.showme.android.data.model.BlockReference

@Immutable
data class ShowMeOpenUiActions(
    val activeNodeId: String = "root",
    val activeNodeTitle: String = "",
    val compact: Boolean = false,
    val offlineReadOnly: Boolean = false,
    val existingChildTriggerKeys: Set<String> = emptySet(),
    val commentCountsByBlockId: Map<String, Int> = emptyMap(),
    val highlightedBlockId: String? = null,
    val onExploreDrilldown: (
        triggerKey: String,
        title: String,
        focusHint: String?,
        filePaths: List<String>?,
    ) -> Unit = { _, _, _, _ -> },
    val onCommentBlock: (BlockReference) -> Unit = {},
)

val LocalShowMeActions = staticCompositionLocalOf { ShowMeOpenUiActions() }

fun buildBlockId(
    activeNodeId: String,
    statementId: String?,
    blockType: String,
    label: String,
): String {
    val suffix = statementId?.takeIf { it.isNotBlank() }
        ?: "${slugifyBlockPart(blockType)}-${slugifyBlockPart(label.ifBlank { "block" })}"
    return "$activeNodeId:$suffix"
}

private fun slugifyBlockPart(value: String): String =
    value.lowercase()
        .replace(Regex("[^a-z0-9]+"), "-")
        .trim('-')
        .take(40)
