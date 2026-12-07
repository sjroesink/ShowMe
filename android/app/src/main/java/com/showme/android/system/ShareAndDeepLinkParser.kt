package com.showme.android.system

import java.net.URI

sealed class IncomingTarget {
    data class OpenSession(val sessionId: String, val nodeId: String? = null) : IncomingTarget()
    data class GitHubPr(val url: String, val owner: String, val repo: String, val number: Int) : IncomingTarget()
    data class PublicWebUrl(val url: String, val hostname: String) : IncomingTarget()
    data class FreeformPrompt(val text: String) : IncomingTarget()
}

private val GITHUB_PR_REGEX = Regex(
    """https?://github\.com/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+)/pull/(\d+)(?:[/?#][^\s]*)?""",
    RegexOption.IGNORE_CASE,
)

private val HTTPS_URL_REGEX = Regex(
    """https://[^\s<>"]+""",
    RegexOption.IGNORE_CASE,
)

fun parseSharedText(rawText: String?): IncomingTarget? {
    val trimmed = rawText?.trim().orEmpty()
    if (trimmed.isEmpty()) return null

    GITHUB_PR_REGEX.find(trimmed)?.let { match ->
        val owner = match.groupValues[1]
        val repo = match.groupValues[2]
        val number = match.groupValues[3].toIntOrNull()
        if (number != null && number > 0) {
            return IncomingTarget.GitHubPr(
                url = "https://github.com/$owner/$repo/pull/$number",
                owner = owner,
                repo = repo,
                number = number,
            )
        }
    }

    HTTPS_URL_REGEX.find(trimmed)?.let { match ->
        val cleaned = match.value.trimEnd('.', ',', ';', ')', ']', '>')
        val host = runCatching { URI(cleaned).host }.getOrNull()?.takeIf { it.isNotBlank() }
        if (host != null) {
            return IncomingTarget.PublicWebUrl(url = cleaned, hostname = host)
        }
    }

    return IncomingTarget.FreeformPrompt(trimmed)
}

fun parseShowMeDeepLink(rawUri: String?): IncomingTarget? {
    val trimmed = rawUri?.trim().orEmpty()
    if (!trimmed.lowercase().startsWith("showme://")) return null

    val afterScheme = trimmed.substring("showme://".length).trim()
    if (afterScheme.isEmpty()) return null

    // showme://session/<id>[?node=<nodeId>]
    if (afterScheme.startsWith("session/", ignoreCase = true)) {
        val rest = afterScheme.substring("session/".length)
        val parts = rest.split("?", limit = 2)
        val sessionId = parts[0].trim().trimEnd('/')
        if (sessionId.isNotEmpty()) {
            val nodeId = parts.getOrNull(1)
                ?.split("&")
                ?.map { it.split("=", limit = 2) }
                ?.firstOrNull { it.firstOrNull() == "node" }
                ?.getOrNull(1)
                ?.takeIf { it.isNotBlank() }
            return IncomingTarget.OpenSession(sessionId = sessionId, nodeId = nodeId)
        }
    }

    // showme://https://... or showme://github.com/owner/repo/pull/123 or showme://example.com
    val candidate = when {
        afterScheme.startsWith("https://", ignoreCase = true) ||
            afterScheme.startsWith("http://", ignoreCase = true) -> afterScheme
        afterScheme.startsWith("github.com/", ignoreCase = true) -> "https://$afterScheme"
        afterScheme.contains(".") && !afterScheme.contains(" ") -> "https://$afterScheme"
        else -> afterScheme
    }
    return parseSharedText(candidate)
}
