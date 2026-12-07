package com.showme.android.openui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.showme.android.ui.theme.KarlaFontFamily
import com.showme.android.ui.theme.LocalShowMeColors
import com.showme.android.ui.theme.MontserratFontFamily

sealed class MarkdownBlock {
    data class Code(val lang: String, val content: String) : MarkdownBlock()
    data class Heading(val level: Int, val text: String) : MarkdownBlock()
    data class UnorderedList(val items: List<String>) : MarkdownBlock()
    data class OrderedList(val items: List<String>) : MarkdownBlock()
    data class Blockquote(val lines: List<String>) : MarkdownBlock()
    data class Table(val headers: List<String>, val rows: List<List<String>>) : MarkdownBlock()
    data object HorizontalRule : MarkdownBlock()
    data class Paragraph(val text: String) : MarkdownBlock()
}

private val FENCE_OPEN_REGEX = Regex("""^```([a-zA-Z0-9_+-]*)\s*$""")
private val FENCE_CLOSE_REGEX = Regex("""^```\s*$""")
private val HEADING_REGEX = Regex("""^(#{1,6})\s+(.+)$""")
private val UL_REGEX = Regex("""^[-*•]\s+(.+)$""")
private val OL_REGEX = Regex("""^\d+\.\s+(.+)$""")
private val HR_REGEX = Regex("""^(?:---+|\*\*\*+|___+)\s*$""")
private val TABLE_SEP_REGEX = Regex("""^\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?$""")

private val BLOCK_MD_DETECTOR = Regex(
    """(?:^|\n)\s*(?:```|#{1,6}\s+|[-*•]\s+|\d+\.\s+|>\s+|\|.+\|\s*\n\s*\|?\s*:?-{2,})""",
)

fun hasBlockMarkdown(text: String?): Boolean =
    !text.isNullOrEmpty() && BLOCK_MD_DETECTOR.containsMatchIn(text)

private fun splitTableCells(line: String): List<String> =
    line.trim().removePrefix("|").removeSuffix("|").split("|").map { it.trim() }

private fun isBlockStart(lines: List<String>, idx: Int): Boolean {
    val trimmed = lines.getOrNull(idx)?.trim() ?: return true
    if (trimmed.isEmpty()) return true
    if (FENCE_OPEN_REGEX.matches(trimmed)) return true
    if (HEADING_REGEX.matches(trimmed)) return true
    if (UL_REGEX.matches(trimmed)) return true
    if (OL_REGEX.matches(trimmed)) return true
    if (trimmed.startsWith(">")) return true
    if (HR_REGEX.matches(trimmed)) return true
    if (trimmed.contains("|") && idx + 1 < lines.size && TABLE_SEP_REGEX.matches(lines[idx + 1].trim())) {
        return true
    }
    return false
}

fun parseChatMarkdown(source: String): List<MarkdownBlock> {
    val lines = source.replace("\r\n", "\n").split("\n")
    val blocks = mutableListOf<MarkdownBlock>()
    var i = 0

    while (i < lines.size) {
        val rawLine = lines[i]
        val trimmed = rawLine.trim()
        if (trimmed.isEmpty()) {
            i += 1
            continue
        }

        val fenceMatch = FENCE_OPEN_REGEX.matchEntire(trimmed)
        if (fenceMatch != null) {
            val lang = fenceMatch.groupValues[1].lowercase()
            val codeLines = mutableListOf<String>()
            i += 1
            while (i < lines.size && !FENCE_CLOSE_REGEX.matches(lines[i].trim())) {
                codeLines += lines[i]
                i += 1
            }
            if (i < lines.size && FENCE_CLOSE_REGEX.matches(lines[i].trim())) {
                i += 1
            }
            blocks += MarkdownBlock.Code(lang, codeLines.joinToString("\n"))
            continue
        }

        if (HR_REGEX.matches(trimmed)) {
            blocks += MarkdownBlock.HorizontalRule
            i += 1
            continue
        }

        val headingMatch = HEADING_REGEX.matchEntire(trimmed)
        if (headingMatch != null) {
            blocks += MarkdownBlock.Heading(
                level = headingMatch.groupValues[1].length,
                text = headingMatch.groupValues[2].trim(),
            )
            i += 1
            continue
        }

        if (trimmed.contains("|") && i + 1 < lines.size && TABLE_SEP_REGEX.matches(lines[i + 1].trim())) {
            val headers = splitTableCells(trimmed)
            i += 2
            val rows = mutableListOf<List<String>>()
            while (i < lines.size && lines[i].trim().contains("|")) {
                rows += splitTableCells(lines[i])
                i += 1
            }
            blocks += MarkdownBlock.Table(headers, rows)
            continue
        }

        if (trimmed.startsWith(">")) {
            val quoteLines = mutableListOf<String>()
            while (i < lines.size && lines[i].trim().startsWith(">")) {
                quoteLines += lines[i].trim().removePrefix(">").trimStart()
                i += 1
            }
            blocks += MarkdownBlock.Blockquote(quoteLines)
            continue
        }

        if (UL_REGEX.matches(trimmed)) {
            val items = mutableListOf<String>()
            while (i < lines.size) {
                val m = UL_REGEX.matchEntire(lines[i].trim()) ?: break
                items += m.groupValues[1]
                i += 1
            }
            blocks += MarkdownBlock.UnorderedList(items)
            continue
        }

        if (OL_REGEX.matches(trimmed)) {
            val items = mutableListOf<String>()
            while (i < lines.size) {
                val m = OL_REGEX.matchEntire(lines[i].trim()) ?: break
                items += m.groupValues[1]
                i += 1
            }
            blocks += MarkdownBlock.OrderedList(items)
            continue
        }

        val paraLines = mutableListOf(rawLine)
        i += 1
        while (i < lines.size && !isBlockStart(lines, i)) {
            paraLines += lines[i]
            i += 1
        }
        blocks += MarkdownBlock.Paragraph(paraLines.joinToString("\n"))
    }

    return blocks
}

@Composable
fun ChatMarkdown(
    content: String,
    isStreaming: Boolean = false,
    compact: Boolean = true,
    modifier: Modifier = Modifier,
) {
    val colors = LocalShowMeColors.current
    val blocks = remember(content) { parseChatMarkdown(content) }
    val bodyStyle = TextStyle(
        fontFamily = KarlaFontFamily,
        fontSize = if (compact) 15.sp else 17.sp,
        lineHeight = if (compact) 25.sp else 29.sp,
    )

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(if (compact) 10.dp else 14.dp),
    ) {
        for (block in blocks) {
            when (block) {
                is MarkdownBlock.Code -> {
                    when (block.lang) {
                        "mermaid" -> MermaidDiagramView(
                            title = "Diagram",
                            mermaidSource = block.content,
                            isStreaming = isStreaming,
                            compact = compact,
                        )
                        "diff" -> CodeDiffView(
                            title = "Diff",
                            filePath = "",
                            diff = block.content,
                            compact = compact,
                        )
                        else -> CodeBlockView(
                            title = "Code",
                            language = block.lang.ifBlank { null },
                            code = block.content,
                            compact = compact,
                        )
                    }
                }

                is MarkdownBlock.Heading -> InlineRichText(
                    text = block.text,
                    style = TextStyle(
                        fontFamily = MontserratFontFamily,
                        fontWeight = if (block.level <= 2) FontWeight.Bold else FontWeight.SemiBold,
                        fontSize = when {
                            block.level <= 2 -> if (compact) 15.sp else 19.sp
                            else -> if (compact) 14.sp else 16.sp
                        },
                        lineHeight = if (compact) 21.sp else 25.sp,
                    ),
                    color = colors.fgStrong,
                )

                is MarkdownBlock.UnorderedList -> Column(
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    for (item in block.items) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(
                                text = "•",
                                style = bodyStyle.copy(color = colors.fgFaint),
                            )
                            InlineRichText(
                                text = item,
                                style = bodyStyle,
                                color = colors.fg,
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }
                }

                is MarkdownBlock.OrderedList -> Column(
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    block.items.forEachIndexed { index, item ->
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(
                                text = "${index + 1}.",
                                style = bodyStyle.copy(color = colors.fgFaint),
                            )
                            InlineRichText(
                                text = item,
                                style = bodyStyle,
                                color = colors.fg,
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }
                }

                is MarkdownBlock.Blockquote -> Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .drawBehind {
                            drawLine(
                                color = colors.lineStrong,
                                start = Offset(0f, 0f),
                                end = Offset(0f, size.height),
                                strokeWidth = 3.dp.toPx(),
                            )
                        }
                        .padding(start = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    for (line in block.lines) {
                        InlineRichText(
                            text = line,
                            style = bodyStyle.copy(fontStyle = FontStyle.Italic),
                            color = colors.fgMuted,
                        )
                    }
                }

                is MarkdownBlock.Table -> Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(8.dp))
                        .border(1.dp, colors.line, RoundedCornerShape(8.dp))
                        .horizontalScroll(rememberScrollState())
                        .width(IntrinsicSize.Max),
                ) {
                    Row(modifier = Modifier.fillMaxWidth().background(colors.chip)) {
                        for (h in block.headers) {
                            InlineRichText(
                                text = h,
                                style = TextStyle(
                                    fontFamily = KarlaFontFamily,
                                    fontWeight = FontWeight.SemiBold,
                                    fontSize = 12.sp,
                                    lineHeight = 18.sp,
                                ),
                                color = colors.fgStrong,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp).width(120.dp),
                            )
                        }
                    }
                    HorizontalDivider(color = colors.line)
                    block.rows.forEachIndexed { rIdx, row ->
                        Row(modifier = Modifier.fillMaxWidth()) {
                            for (cell in row) {
                                InlineRichText(
                                    text = cell,
                                    style = TextStyle(
                                        fontFamily = KarlaFontFamily,
                                        fontSize = 12.sp,
                                        lineHeight = 18.sp,
                                    ),
                                    color = colors.fg,
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp).width(120.dp),
                                )
                            }
                        }
                        if (rIdx < block.rows.lastIndex) {
                            HorizontalDivider(color = colors.lineSoft)
                        }
                    }
                }

                MarkdownBlock.HorizontalRule -> HorizontalDivider(color = colors.lineSoft)

                is MarkdownBlock.Paragraph -> InlineRichText(
                    text = block.text,
                    style = bodyStyle,
                    color = colors.fg,
                )
            }
        }
    }
}
