package com.showme.android.openui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowForward
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Explore
import androidx.compose.material.icons.outlined.GppBad
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.WarningAmber
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName
import com.openui.compose.LocalOpenUIIsStreaming
import com.openui.compose.OpenUIChildren
import com.showme.android.ui.theme.KarlaFontFamily
import com.showme.android.ui.theme.LocalShowMeColors
import com.showme.android.ui.theme.MontserratFontFamily

enum class RiskLevel { low, medium, high, critical }
enum class MetricTone { neutral, positive, warning, danger }
enum class CalloutVariant { info, warning, danger, success }

/** Displays a compact risk or status badge. */
@OpenUIName("RiskBadge")
@OpenUIComponent
@Composable
fun ShowMeRiskBadge(
    level: RiskLevel,
    label: String,
    modifier: Modifier = Modifier,
) {
    val colors = LocalShowMeColors.current
    val (bg, fg, borderColor, weight) = when (level) {
        RiskLevel.low -> Quad(colors.okBg, colors.ok, colors.ok.copy(alpha = 0.35f), FontWeight.Medium)
        RiskLevel.medium -> Quad(colors.warnBg, colors.warn, colors.warn.copy(alpha = 0.35f), FontWeight.Medium)
        RiskLevel.high -> Quad(colors.badBg, colors.bad, colors.bad.copy(alpha = 0.35f), FontWeight.Medium)
        RiskLevel.critical -> Quad(colors.badBg, colors.bad, colors.bad.copy(alpha = 0.65f), FontWeight.SemiBold)
    }

    Box(
        modifier = modifier
            .clip(CircleShape)
            .background(bg)
            .border(1.dp, borderColor, CircleShape)
            .padding(horizontal = 12.dp, vertical = 5.dp),
    ) {
        InlineRichText(
            text = label,
            style = TextStyle(
                fontFamily = KarlaFontFamily,
                fontWeight = weight,
                fontSize = 12.sp,
                lineHeight = 15.sp,
            ),
            color = fg,
        )
    }
}

private data class Quad<A, B, C, D>(val a: A, val b: B, val c: C, val d: D)

/** Displays a concise paragraph of explanatory prose. */
@OpenUIName("Text")
@OpenUIComponent
@Composable
fun ShowMeText(
    content: String,
    modifier: Modifier = Modifier,
) {
    val colors = LocalShowMeColors.current
    val compact = LocalShowMeActions.current.compact
    if (hasBlockMarkdown(content)) {
        ChatMarkdown(content = content, compact = compact, modifier = modifier)
    } else {
        InlineRichText(
            text = content,
            style = TextStyle(
                fontFamily = KarlaFontFamily,
                fontSize = if (compact) 14.sp else 17.sp,
                lineHeight = if (compact) 23.sp else 29.sp,
            ),
            color = colors.fg,
            modifier = modifier.fillMaxWidth(),
        )
    }
}

/** Displays a single KPI or summary statistic. */
@OpenUIName("Metric")
@OpenUIComponent
@Composable
fun ShowMeMetric(
    label: String,
    value: String,
    tone: MetricTone? = null,
    modifier: Modifier = Modifier,
) {
    val colors = LocalShowMeColors.current
    val compact = LocalShowMeActions.current.compact
    val valueColor = when (tone ?: MetricTone.neutral) {
        MetricTone.neutral -> colors.fgStrong
        MetricTone.positive -> colors.ok
        MetricTone.warning -> colors.warn
        MetricTone.danger -> colors.bad
    }

    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .border(1.dp, colors.line, RoundedCornerShape(12.dp))
            .background(colors.card)
            .padding(horizontal = if (compact) 12.dp else 16.dp, vertical = if (compact) 10.dp else 14.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        InlineRichText(
            text = label,
            style = TextStyle(
                fontFamily = KarlaFontFamily,
                fontWeight = FontWeight.Medium,
                fontSize = if (compact) 12.sp else 13.sp,
                lineHeight = 18.sp,
            ),
            color = colors.fgMuted,
        )
        InlineRichText(
            text = value,
            style = TextStyle(
                fontFamily = MontserratFontFamily,
                fontWeight = FontWeight.Bold,
                fontSize = if (compact) 16.sp else 20.sp,
                lineHeight = if (compact) 21.sp else 26.sp,
            ),
            color = valueColor,
        )
    }
}

/** Lays out a horizontal row of Metric cards. */
@OpenUIName("MetricRow")
@OpenUIComponent
@Composable
fun ShowMeMetricRow(
    items: OpenUIChildren,
    modifier: Modifier = Modifier,
) {
    val compact = LocalShowMeActions.current.compact
    CommentableBlock(
        blockType = "MetricRow",
        label = "Key Metrics",
        excerpt = "Summary statistics",
        modifier = modifier,
    ) {
        val columns = if (compact) 1 else 2
        Column(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            items.chunked(columns).forEach { rowItems ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    rowItems.forEach { child ->
                        Box(modifier = Modifier.weight(1f)) {
                            child.Content()
                        }
                    }
                    repeat(columns - rowItems.size) {
                        Box(modifier = Modifier.weight(1f))
                    }
                }
            }
        }
    }
}

/** Displays a single key/value entry inside KeyValueList. */
@OpenUIName("KeyValueItem")
@OpenUIComponent
@Composable
fun ShowMeKeyValueItem(
    key: String,
    value: String,
    modifier: Modifier = Modifier,
) {
    val colors = LocalShowMeColors.current
    val compact = LocalShowMeActions.current.compact
    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(vertical = if (compact) 8.dp else 10.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        InlineRichText(
            text = key,
            style = TextStyle(
                fontFamily = KarlaFontFamily,
                fontWeight = FontWeight.SemiBold,
                fontSize = if (compact) 13.sp else 14.sp,
                lineHeight = 20.sp,
            ),
            color = colors.fgMuted,
        )
        InlineRichText(
            text = value,
            style = TextStyle(
                fontFamily = KarlaFontFamily,
                fontSize = if (compact) 14.sp else 16.sp,
                lineHeight = if (compact) 22.sp else 27.sp,
            ),
            color = colors.fg,
        )
    }
}

/** Renders structured key-value metadata. */
@OpenUIName("KeyValueList")
@OpenUIComponent
@Composable
fun ShowMeKeyValueList(
    title: String? = null,
    items: OpenUIChildren,
    modifier: Modifier = Modifier,
) {
    val colors = LocalShowMeColors.current
    val compact = LocalShowMeActions.current.compact
    CommentableBlock(
        blockType = "KeyValueList",
        label = title ?: "Metadata",
        excerpt = title ?: "Key-value details",
        modifier = modifier,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(12.dp))
                .border(1.dp, colors.line, RoundedCornerShape(12.dp))
                .background(colors.card)
                .padding(
                    start = if (compact) 14.dp else 20.dp,
                    end = if (compact) 14.dp else 44.dp,
                    top = if (compact) 12.dp else 18.dp,
                    bottom = if (compact) 12.dp else 18.dp,
                ),
        ) {
            if (!title.isNullOrBlank()) {
                InlineRichText(
                    text = title,
                    style = TextStyle(
                        fontFamily = MontserratFontFamily,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = if (compact) 14.sp else 17.sp,
                        lineHeight = 22.sp,
                    ),
                    color = colors.fgStrong,
                    modifier = Modifier.padding(bottom = 8.dp),
                )
            }
            items.forEachIndexed { idx, child ->
                child.Content()
                if (idx < items.lastIndex) {
                    HorizontalDivider(color = colors.lineSoft)
                }
            }
        }
    }
}

/** Displays a structured bulleted list of points. */
@OpenUIName("BulletList")
@OpenUIComponent
@Composable
fun ShowMeBulletList(
    title: String? = null,
    items: List<String>,
    modifier: Modifier = Modifier,
) {
    val colors = LocalShowMeColors.current
    val compact = LocalShowMeActions.current.compact
    CommentableBlock(
        blockType = "BulletList",
        label = title ?: "Key Points",
        excerpt = items.take(3).joinToString("; "),
        modifier = modifier,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(end = if (compact) 0.dp else 40.dp, top = 2.dp, bottom = 2.dp),
            verticalArrangement = Arrangement.spacedBy(if (compact) 6.dp else 10.dp),
        ) {
            if (!title.isNullOrBlank()) {
                InlineRichText(
                    text = title,
                    style = TextStyle(
                        fontFamily = MontserratFontFamily,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = if (compact) 14.sp else 17.sp,
                        lineHeight = 23.sp,
                    ),
                    color = colors.fgStrong,
                )
            }
            val itemStyle = TextStyle(
                fontFamily = KarlaFontFamily,
                fontSize = if (compact) 14.sp else 17.sp,
                lineHeight = if (compact) 23.sp else 29.sp,
            )
            items.forEach { item ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Text(
                        text = "•",
                        style = itemStyle.copy(color = colors.fgFaint),
                    )
                    InlineRichText(
                        text = item,
                        style = itemStyle,
                        color = colors.fg,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
    }
}

/** Highlights important risks, breaking changes, security notes, or takeaways. */
@OpenUIName("Callout")
@OpenUIComponent
@Composable
fun ShowMeCallout(
    variant: CalloutVariant,
    title: String,
    body: String,
    modifier: Modifier = Modifier,
) {
    val colors = LocalShowMeColors.current
    val compact = LocalShowMeActions.current.compact
    val (bg, borderColor, accentColor, icon) = when (variant) {
        CalloutVariant.info -> Quad(colors.chip, colors.line, colors.fgMuted, Icons.Outlined.Info)
        CalloutVariant.warning -> Quad(colors.warnBg, colors.warn.copy(alpha = 0.35f), colors.warn, Icons.Outlined.WarningAmber)
        CalloutVariant.danger -> Quad(colors.badBg, colors.bad.copy(alpha = 0.35f), colors.bad, Icons.Outlined.GppBad)
        CalloutVariant.success -> Quad(colors.okBg, colors.ok.copy(alpha = 0.35f), colors.ok, Icons.Outlined.CheckCircle)
    }

    CommentableBlock(
        blockType = "Callout",
        label = title,
        excerpt = body,
        modifier = modifier,
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(12.dp))
                .background(bg)
                .border(1.dp, borderColor, RoundedCornerShape(12.dp))
                .drawBehind {
                    drawLine(
                        color = accentColor,
                        start = Offset(0f, 0f),
                        end = Offset(0f, size.height),
                        strokeWidth = 4.dp.toPx(),
                    )
                }
                .padding(
                    start = if (compact) 14.dp else 18.dp,
                    end = if (compact) 14.dp else 44.dp,
                    top = if (compact) 12.dp else 16.dp,
                    bottom = if (compact) 12.dp else 16.dp,
                ),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.Top,
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = accentColor,
                modifier = Modifier.padding(top = 2.dp).size(if (compact) 16.dp else 18.dp),
            )
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                InlineRichText(
                    text = title,
                    style = TextStyle(
                        fontFamily = MontserratFontFamily,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = if (compact) 14.sp else 16.sp,
                        lineHeight = 22.sp,
                    ),
                    color = colors.fgStrong,
                )
                if (hasBlockMarkdown(body)) {
                    ChatMarkdown(content = body, compact = true)
                } else {
                    InlineRichText(
                        text = body,
                        style = TextStyle(
                            fontFamily = KarlaFontFamily,
                            fontSize = if (compact) 13.sp else 16.sp,
                            lineHeight = if (compact) 21.sp else 27.sp,
                        ),
                        color = colors.fg,
                    )
                }
            }
        }
    }
}

/** Shows a syntax-highlighted code snippet with optional file path and line number. */
@OpenUIName("CodeBlock")
@OpenUIComponent
@Composable
fun ShowMeCodeBlock(
    title: String,
    filePath: String? = null,
    language: String? = null,
    startLine: Int? = null,
    code: String,
    modifier: Modifier = Modifier,
) {
    val compact = LocalShowMeActions.current.compact
    CommentableBlock(
        blockType = "CodeBlock",
        label = if (!filePath.isNullOrBlank()) "$title ($filePath)" else title,
        excerpt = code,
        modifier = modifier,
    ) {
        CodeBlockView(
            title = title,
            filePath = filePath,
            language = language,
            startLine = startLine,
            code = code,
            compact = compact,
        )
    }
}

/** Shows a unified code diff hunk for a changed file in a PR or commit. */
@OpenUIName("CodeDiff")
@OpenUIComponent
@Composable
fun ShowMeCodeDiff(
    title: String,
    filePath: String,
    language: String? = null,
    diff: String,
    modifier: Modifier = Modifier,
) {
    val compact = LocalShowMeActions.current.compact
    CommentableBlock(
        blockType = "CodeDiff",
        label = "$title ($filePath)",
        excerpt = diff,
        modifier = modifier,
    ) {
        CodeDiffView(
            title = title,
            filePath = filePath,
            language = language,
            diff = diff,
            compact = compact,
        )
    }
}

/** Renders a Mermaid diagram illustrating architecture, data flow, or sequences. */
@OpenUIName("Diagram")
@OpenUIComponent
@Composable
fun ShowMeDiagram(
    title: String,
    mermaid: String,
    caption: String? = null,
    modifier: Modifier = Modifier,
) {
    val compact = LocalShowMeActions.current.compact
    val isStreaming = LocalOpenUIIsStreaming.current
    CommentableBlock(
        blockType = "Diagram",
        label = title,
        excerpt = mermaid,
        modifier = modifier,
    ) {
        MermaidDiagramView(
            title = title,
            mermaidSource = mermaid,
            caption = caption,
            isStreaming = isStreaming,
            compact = compact,
        )
    }
}

/** Interactive lazy-load drill-down trigger that spawns and opens a child explanation node. */
@OpenUIName("ExploreButton")
@OpenUIComponent
@Composable
fun ShowMeExploreButton(
    id: String,
    title: String,
    description: String,
    focusHint: String? = null,
    filePaths: List<String>? = null,
    modifier: Modifier = Modifier,
) {
    val colors = LocalShowMeColors.current
    val actions = LocalShowMeActions.current
    val alreadyLoaded = id in actions.existingChildTriggerKeys
    val canClick = alreadyLoaded || !actions.offlineReadOnly

    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .border(1.dp, colors.line, RoundedCornerShape(12.dp))
            .background(colors.card)
            .clickable(enabled = canClick) {
                actions.onExploreDrilldown(
                    id,
                    title,
                    focusHint ?: description,
                    filePaths,
                )
            }
            .padding(if (actions.compact) 12.dp else 16.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.Top,
    ) {
        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                InlineRichText(
                    text = title,
                    style = TextStyle(
                        fontFamily = MontserratFontFamily,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = if (actions.compact) 14.sp else 15.sp,
                        lineHeight = 20.sp,
                    ),
                    color = colors.fgStrong,
                )
                if (alreadyLoaded) {
                    Text(
                        text = "Loaded",
                        style = TextStyle(
                            fontFamily = KarlaFontFamily,
                            fontWeight = FontWeight.Medium,
                            fontSize = 11.sp,
                            color = colors.fgMuted,
                        ),
                        modifier = Modifier
                            .border(1.dp, colors.line, CircleShape)
                            .padding(horizontal = 8.dp, vertical = 2.dp),
                    )
                }
            }
            InlineRichText(
                text = description,
                style = TextStyle(
                    fontFamily = KarlaFontFamily,
                    fontSize = if (actions.compact) 13.sp else 14.sp,
                    lineHeight = 21.sp,
                ),
                color = colors.fgMuted,
            )
        }
        Icon(
            imageVector = Icons.AutoMirrored.Outlined.ArrowForward,
            contentDescription = null,
            tint = if (canClick) colors.fgMuted else colors.fgFaint.copy(alpha = 0.4f),
            modifier = Modifier.padding(start = 10.dp, top = 2.dp).size(16.dp),
        )
    }
}

/** Groups ExploreButton drill-down triggers so the user can lazily zoom into subtopics. */
@OpenUIName("ExploreGroup")
@OpenUIComponent
@Composable
fun ShowMeExploreGroup(
    title: String,
    items: OpenUIChildren,
    modifier: Modifier = Modifier,
) {
    val colors = LocalShowMeColors.current
    val compact = LocalShowMeActions.current.compact
    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .border(1.dp, colors.line, RoundedCornerShape(16.dp))
            .background(colors.panel)
            .padding(if (compact) 14.dp else 20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(
                imageVector = Icons.Outlined.Explore,
                contentDescription = null,
                tint = colors.fgStrong,
                modifier = Modifier.size(16.dp),
            )
            InlineRichText(
                text = title,
                style = TextStyle(
                    fontFamily = MontserratFontFamily,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = if (compact) 14.sp else 16.sp,
                ),
                color = colors.fgStrong,
            )
        }
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            items.forEach { it.Content() }
        }
    }
}

/** Groups related explanation blocks inside a bordered card. */
@OpenUIName("Card")
@OpenUIComponent
@Composable
fun ShowMeCard(
    title: String,
    subtitle: String? = null,
    children: OpenUIChildren,
    modifier: Modifier = Modifier,
) {
    val colors = LocalShowMeColors.current
    val compact = LocalShowMeActions.current.compact
    CommentableBlock(
        blockType = "Card",
        label = title,
        excerpt = subtitle ?: title,
        modifier = modifier,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(16.dp))
                .border(1.dp, colors.line, RoundedCornerShape(16.dp))
                .background(colors.card)
                .padding(if (compact) 14.dp else 20.dp),
            verticalArrangement = Arrangement.spacedBy(if (compact) 12.dp else 16.dp),
        ) {
            Column(
                modifier = Modifier.padding(end = if (compact) 0.dp else 40.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                InlineRichText(
                    text = title,
                    style = TextStyle(
                        fontFamily = MontserratFontFamily,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = if (compact) 15.sp else 19.sp,
                        lineHeight = if (compact) 21.sp else 25.sp,
                    ),
                    color = colors.fgStrong,
                )
                if (!subtitle.isNullOrBlank()) {
                    InlineRichText(
                        text = subtitle,
                        style = TextStyle(
                            fontFamily = KarlaFontFamily,
                            fontSize = if (compact) 13.sp else 15.sp,
                            lineHeight = 23.sp,
                        ),
                        color = colors.fgMuted,
                    )
                }
            }
            Column(verticalArrangement = Arrangement.spacedBy(if (compact) 10.dp else 14.dp)) {
                children.forEach { it.Content() }
            }
        }
    }
}

/** A logical titled section of an explanation view. */
@OpenUIName("Section")
@OpenUIComponent
@Composable
fun ShowMeSection(
    title: String,
    summary: String? = null,
    children: OpenUIChildren,
    modifier: Modifier = Modifier,
) {
    val colors = LocalShowMeColors.current
    val compact = LocalShowMeActions.current.compact
    CommentableBlock(
        blockType = "Section",
        label = title,
        excerpt = summary ?: title,
        modifier = modifier,
    ) {
        Column(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(if (compact) 12.dp else 18.dp),
        ) {
            Column(
                modifier = Modifier.padding(end = if (compact) 0.dp else 40.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                InlineRichText(
                    text = title,
                    style = TextStyle(
                        fontFamily = MontserratFontFamily,
                        fontWeight = FontWeight.Bold,
                        fontSize = if (compact) 16.sp else 23.sp,
                        lineHeight = if (compact) 21.sp else 28.sp,
                    ),
                    color = colors.fgStrong,
                )
                if (!summary.isNullOrBlank()) {
                    InlineRichText(
                        text = summary,
                        style = TextStyle(
                            fontFamily = KarlaFontFamily,
                            fontSize = if (compact) 13.sp else 16.sp,
                            lineHeight = if (compact) 21.sp else 27.sp,
                        ),
                        color = colors.fgMuted,
                    )
                }
            }
            Column(verticalArrangement = Arrangement.spacedBy(if (compact) 12.dp else 18.dp)) {
                children.forEach { it.Content() }
            }
        }
    }
}

/** Root container for every ShowMe explanation view. */
@OptIn(ExperimentalLayoutApi::class)
@OpenUIName("Page")
@OpenUIComponent
@Composable
fun ShowMePage(
    title: String,
    subtitle: String? = null,
    badges: OpenUIChildren? = null,
    sections: OpenUIChildren,
    modifier: Modifier = Modifier,
) {
    val colors = LocalShowMeColors.current
    val compact = LocalShowMeActions.current.compact
    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(if (compact) 12.dp else 28.dp),
    ) {
        Column(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(if (compact) 6.dp else 12.dp),
        ) {
            if (title.isNotBlank()) {
                InlineRichText(
                    text = title,
                    style = TextStyle(
                        fontFamily = MontserratFontFamily,
                        fontWeight = FontWeight.Bold,
                        fontSize = if (compact) 17.sp else 28.sp,
                        lineHeight = if (compact) 22.sp else 33.sp,
                    ),
                    color = colors.fgStrong,
                )
            }
            if (!subtitle.isNullOrBlank()) {
                InlineRichText(
                    text = subtitle,
                    style = TextStyle(
                        fontFamily = KarlaFontFamily,
                        fontSize = if (compact) 14.sp else 18.sp,
                        lineHeight = if (compact) 22.sp else 30.sp,
                    ),
                    color = colors.fgMuted,
                )
            }
            if (!badges.isNullOrEmpty()) {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.padding(top = 4.dp),
                ) {
                    badges.forEach { it.Content() }
                }
            }
            if (title.isNotBlank() || !subtitle.isNullOrBlank() || !badges.isNullOrEmpty()) {
                HorizontalDivider(
                    color = colors.line,
                    modifier = Modifier.padding(top = if (compact) 8.dp else 14.dp),
                )
            }
        }

        Column(verticalArrangement = Arrangement.spacedBy(if (compact) 14.dp else 32.dp)) {
            sections.forEachIndexed { idx, section ->
                if (idx > 0) {
                    HorizontalDivider(color = colors.lineSoft)
                }
                section.Content()
            }
        }
    }
}
