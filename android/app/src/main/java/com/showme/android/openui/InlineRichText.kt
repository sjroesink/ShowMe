package com.showme.android.openui

import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.em
import com.showme.android.ui.theme.LocalShowMeColors
import com.showme.android.ui.theme.NotoSansMonoFontFamily
import com.showme.android.ui.theme.ShowMeColors

private val INLINE_TOKEN_REGEX = Regex(
    """(`[^`\n]+`|\[([^\]]+)\]\((https?://(?:[^\s()]|\([^\s()]*\))+)\)|\*\*[^*\n]+\*\*|\*[^*\n]+\*)""",
)

sealed class InlineToken {
    data class Plain(val text: String) : InlineToken()
    data class Code(val text: String) : InlineToken()
    data class Bold(val text: String) : InlineToken()
    data class Italic(val text: String) : InlineToken()
    data class Link(val label: String, val url: String) : InlineToken()
}

fun tokenizeInlineMarkdown(text: String): List<InlineToken> {
    if (text.isEmpty()) return emptyList()
    val tokens = mutableListOf<InlineToken>()
    var lastIndex = 0
    for (match in INLINE_TOKEN_REGEX.findAll(text)) {
        if (match.range.first > lastIndex) {
            tokens += InlineToken.Plain(text.substring(lastIndex, match.range.first))
        }
        val raw = match.value
        val linkLabel = match.groups[2]?.value
        val linkUrl = match.groups[3]?.value
        when {
            raw.startsWith("`") && raw.endsWith("`") ->
                tokens += InlineToken.Code(raw.substring(1, raw.length - 1))
            linkLabel != null && linkUrl != null && isSafeWebUrl(linkUrl) ->
                tokens += InlineToken.Link(linkLabel, linkUrl)
            raw.startsWith("**") && raw.endsWith("**") ->
                tokens += InlineToken.Bold(raw.substring(2, raw.length - 2))
            raw.startsWith("*") && raw.endsWith("*") ->
                tokens += InlineToken.Italic(raw.substring(1, raw.length - 1))
            else ->
                tokens += InlineToken.Plain(raw)
        }
        lastIndex = match.range.last + 1
    }
    if (lastIndex < text.length) {
        tokens += InlineToken.Plain(text.substring(lastIndex))
    }
    return tokens
}

fun isSafeWebUrl(url: String): Boolean {
    val trimmed = url.trim().lowercase()
    return trimmed.startsWith("https://") || trimmed.startsWith("http://")
}

fun buildInlineRichText(
    text: String,
    colors: ShowMeColors,
): AnnotatedString = buildAnnotatedString {
    appendInlineTokens(tokenizeInlineMarkdown(text), colors)
}

private fun AnnotatedString.Builder.appendInlineTokens(
    tokens: List<InlineToken>,
    colors: ShowMeColors,
) {
    for (token in tokens) {
        when (token) {
            is InlineToken.Plain -> append(token.text)
            is InlineToken.Code -> {
                withStyle(
                    SpanStyle(
                        fontFamily = NotoSansMonoFontFamily,
                        fontWeight = FontWeight.Normal,
                        fontSize = 0.85.em,
                        color = colors.fgStrong,
                        background = colors.chip,
                    ),
                ) {
                    append("\u00A0${token.text}\u00A0")
                }
            }
            is InlineToken.Bold -> {
                withStyle(
                    SpanStyle(
                        fontWeight = FontWeight.SemiBold,
                        color = colors.fgStrong,
                    ),
                ) {
                    append(token.text)
                }
            }
            is InlineToken.Italic -> {
                withStyle(SpanStyle(fontStyle = FontStyle.Italic)) {
                    append(token.text)
                }
            }
            is InlineToken.Link -> {
                withLink(
                    LinkAnnotation.Url(
                        url = token.url,
                        styles = TextLinkStyles(
                            style = SpanStyle(
                                color = colors.fgStrong,
                                textDecoration = TextDecoration.Underline,
                            ),
                        ),
                    ),
                ) {
                    appendInlineTokens(tokenizeInlineMarkdown(token.label), colors)
                }
            }
        }
    }
}

@Composable
fun InlineRichText(
    text: String?,
    style: TextStyle,
    modifier: Modifier = Modifier,
    color: androidx.compose.ui.graphics.Color = LocalShowMeColors.current.fg,
) {
    if (text.isNullOrEmpty()) return
    val colors = LocalShowMeColors.current
    val annotated = buildInlineRichText(text, colors)
    Text(
        text = annotated,
        style = style.copy(color = color),
        modifier = modifier,
    )
}
