package com.showme.android.openui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Code
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.showme.android.ui.theme.LocalShowMeColors
import com.showme.android.ui.theme.MontserratFontFamily
import com.showme.android.ui.theme.NotoSansMonoFontFamily
import com.showme.android.ui.theme.ShowMeColors

enum class DiffRowKind {
    ADD,
    DEL,
    CTX,
    HUNK,
    META,
}

data class DiffRow(
    val kind: DiffRowKind,
    val marker: String,
    val text: String,
)

fun parseUnifiedDiff(diff: String): List<DiffRow> =
    diff.replace("\r\n", "\n").split("\n").map { line ->
        when {
            line.startsWith("+++") || line.startsWith("---") || line.startsWith("\\") ->
                DiffRow(DiffRowKind.META, "", line)
            line.startsWith("@@") ->
                DiffRow(DiffRowKind.HUNK, "", line)
            line.startsWith("+") ->
                DiffRow(DiffRowKind.ADD, "+", line.drop(1))
            line.startsWith("-") ->
                DiffRow(DiffRowKind.DEL, "-", line.drop(1))
            line.startsWith(" ") ->
                DiffRow(DiffRowKind.CTX, " ", line.drop(1))
            else ->
                DiffRow(DiffRowKind.CTX, "", line)
        }
    }

private val COMMON_KEYWORDS = setOf(
    "abstract", "as", "async", "await", "break", "case", "catch", "class", "const", "continue",
    "data", "def", "default", "defer", "do", "elif", "else", "enum", "export", "extends", "false",
    "final", "finally", "fn", "for", "from", "fun", "function", "go", "if", "impl", "implements",
    "import", "in", "interface", "internal", "is", "let", "match", "mut", "namespace", "new", "nil",
    "None", "null", "object", "override", "package", "private", "protected", "pub", "public",
    "return", "sealed", "select", "self", "static", "struct", "super", "suspend", "switch", "this",
    "throw", "trait", "true", "True", "False", "try", "type", "typeof", "using", "val", "var",
    "void", "when", "where", "while", "with", "yield", "SELECT", "FROM", "WHERE", "INSERT",
    "UPDATE", "DELETE", "JOIN", "CREATE", "TABLE", "INDEX", "AND", "OR", "NOT", "AS",
)

private val CODE_TOKEN_REGEX = Regex(
    """(//[^\n]*|#[^\n]*|/\*[\s\S]*?\*/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Z][A-Za-z0-9_]*\b|\b[a-zA-Z_][A-Za-z0-9_]*\b)""",
)

fun highlightCode(
    code: String,
    language: String?,
    colors: ShowMeColors,
): AnnotatedString = buildAnnotatedString {
    val lang = language?.trim()?.lowercase().orEmpty()
    val allowHashComment = lang in setOf("py", "python", "sh", "bash", "shell", "zsh", "yml", "yaml", "ps1", "powershell", "toml", "dockerfile")

    var lastIndex = 0
    for (match in CODE_TOKEN_REGEX.findAll(code)) {
        val start = match.range.first
        val token = match.value
        if (start > lastIndex) {
            append(code.substring(lastIndex, start))
        }
        val style = when {
            token.startsWith("//") || token.startsWith("/*") ->
                SpanStyle(color = colors.codeComment, fontStyle = FontStyle.Italic)
            token.startsWith("#") -> {
                if (allowHashComment) {
                    SpanStyle(color = colors.codeComment, fontStyle = FontStyle.Italic)
                } else {
                    SpanStyle(color = colors.codePlain)
                }
            }
            token.startsWith("\"") || token.startsWith("'") || token.startsWith("`") ->
                SpanStyle(color = colors.codeString)
            token.first().isDigit() ->
                SpanStyle(color = colors.codeNumber)
            token in COMMON_KEYWORDS ->
                SpanStyle(color = colors.codeKeyword, fontWeight = FontWeight.Medium)
            token.first().isUpperCase() ->
                SpanStyle(color = colors.codeType)
            else -> {
                val nextChar = code.getOrNull(match.range.last + 1)
                if (nextChar == '(') {
                    SpanStyle(color = colors.codeFunction)
                } else {
                    SpanStyle(color = colors.codePlain)
                }
            }
        }
        pushStyle(style)
        append(token)
        pop()
        lastIndex = match.range.last + 1
    }
    if (lastIndex < code.length) {
        append(code.substring(lastIndex))
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun CodeHeaderBar(
    title: String,
    filePath: String?,
    language: String?,
    compact: Boolean,
) {
    val colors = LocalShowMeColors.current
    FlowRow(
        modifier = Modifier
            .fillMaxWidth()
            .padding(
                start = if (compact) 12.dp else 16.dp,
                end = if (compact) 12.dp else 44.dp,
                top = if (compact) 8.dp else 12.dp,
                bottom = if (compact) 8.dp else 12.dp,
            ),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Icon(
                imageVector = Icons.Outlined.Code,
                contentDescription = null,
                tint = colors.fgMuted,
                modifier = Modifier.size(if (compact) 14.dp else 16.dp),
            )
            InlineRichText(
                text = title,
                style = TextStyle(
                    fontFamily = MontserratFontFamily,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = if (compact) 12.sp else 14.sp,
                ),
                color = colors.fgStrong,
            )
        }

        if (!filePath.isNullOrBlank()) {
            Text(
                text = filePath,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                style = TextStyle(
                    fontFamily = NotoSansMonoFontFamily,
                    fontSize = 11.sp,
                    color = colors.fgMuted,
                ),
                modifier = Modifier
                    .clip(RoundedCornerShape(6.dp))
                    .background(colors.chip)
                    .padding(horizontal = 8.dp, vertical = 2.dp),
            )
        }

        if (!language.isNullOrBlank()) {
            Text(
                text = language.uppercase(),
                style = TextStyle(
                    fontFamily = NotoSansMonoFontFamily,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 10.sp,
                    color = colors.fgMuted,
                ),
                modifier = Modifier
                    .border(1.dp, colors.line, RoundedCornerShape(4.dp))
                    .padding(horizontal = 6.dp, vertical = 2.dp),
            )
        }
    }
    HorizontalDivider(color = colors.lineSoft)
}

@Composable
fun CodeBlockView(
    title: String,
    code: String,
    filePath: String? = null,
    language: String? = null,
    startLine: Int? = null,
    compact: Boolean = false,
    modifier: Modifier = Modifier,
) {
    val colors = LocalShowMeColors.current
    val displayPath = filePath?.let { if (startLine != null) "$it:$startLine" else it }
    val highlighted = remember(code, language, colors.isDark) {
        highlightCode(code, language, colors)
    }

    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .border(1.dp, colors.line, RoundedCornerShape(12.dp))
            .background(colors.card),
    ) {
        CodeHeaderBar(title = title, filePath = displayPath, language = language, compact = compact)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(colors.code)
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = if (compact) 12.dp else 16.dp, vertical = if (compact) 10.dp else 14.dp),
        ) {
            Text(
                text = highlighted,
                softWrap = false,
                style = TextStyle(
                    fontFamily = NotoSansMonoFontFamily,
                    fontSize = if (compact) 12.sp else 13.sp,
                    lineHeight = if (compact) 19.sp else 21.sp,
                    color = colors.codePlain,
                ),
            )
        }
    }
}

@Composable
fun CodeDiffView(
    title: String,
    filePath: String,
    diff: String,
    language: String? = null,
    compact: Boolean = false,
    modifier: Modifier = Modifier,
) {
    val colors = LocalShowMeColors.current
    val rows = remember(diff) { parseUnifiedDiff(diff) }

    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .border(1.dp, colors.line, RoundedCornerShape(12.dp))
            .background(colors.card),
    ) {
        CodeHeaderBar(title = title, filePath = filePath.ifBlank { null }, language = language, compact = compact)
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(colors.code)
                .horizontalScroll(rememberScrollState())
                .padding(vertical = if (compact) 8.dp else 10.dp)
                .width(IntrinsicSize.Max),
        ) {
            for (row in rows) {
                val rowBg = when (row.kind) {
                    DiffRowKind.ADD -> colors.okBg
                    DiffRowKind.DEL -> colors.badBg
                    DiffRowKind.HUNK -> colors.chip
                    else -> Color.Transparent
                }
                val markerColor = when (row.kind) {
                    DiffRowKind.ADD -> colors.ok
                    DiffRowKind.DEL -> colors.bad
                    else -> colors.fgFaint
                }
                val isCode = row.kind == DiffRowKind.ADD || row.kind == DiffRowKind.DEL || row.kind == DiffRowKind.CTX
                val textContent = remember(row.text, language, colors.isDark, isCode) {
                    if (isCode) highlightCode(row.text.ifEmpty { " " }, language, colors)
                    else AnnotatedString(row.text.ifEmpty { " " })
                }
                val textColor = when (row.kind) {
                    DiffRowKind.HUNK -> colors.fgMuted
                    DiffRowKind.META -> colors.fgFaint
                    else -> colors.codePlain
                }

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(rowBg)
                        .padding(end = 16.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = row.marker,
                        textAlign = TextAlign.Center,
                        style = TextStyle(
                            fontFamily = NotoSansMonoFontFamily,
                            fontSize = if (compact) 12.sp else 13.sp,
                            lineHeight = if (compact) 19.sp else 21.sp,
                            color = markerColor,
                        ),
                        modifier = Modifier.width(30.dp),
                    )
                    Text(
                        text = textContent,
                        softWrap = false,
                        style = TextStyle(
                            fontFamily = NotoSansMonoFontFamily,
                            fontSize = if (compact) 12.sp else 13.sp,
                            lineHeight = if (compact) 19.sp else 21.sp,
                            color = textColor,
                        ),
                    )
                }
            }
        }
    }
}
