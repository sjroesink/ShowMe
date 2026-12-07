package com.showme.android.system

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ShareAndDeepLinkParserTest {
    @Test
    fun extractsGitHubPrFromSharedTextWithSurroundingProse() {
        val target = parseSharedText(
            "Check out this PR: https://github.com/openui-org/showme/pull/42/files?w=1 — looks great!",
        )
        assertTrue(target is IncomingTarget.GitHubPr)
        val pr = target as IncomingTarget.GitHubPr
        assertEquals("openui-org", pr.owner)
        assertEquals("showme", pr.repo)
        assertEquals(42, pr.number)
        assertEquals("https://github.com/openui-org/showme/pull/42", pr.url)
    }

    @Test
    fun extractsPublicWebUrlAndStripsTrailingPunctuation() {
        val target = parseSharedText("Read the docs at (https://docs.example.com/guide/intro).")
        assertTrue(target is IncomingTarget.PublicWebUrl)
        val web = target as IncomingTarget.PublicWebUrl
        assertEquals("https://docs.example.com/guide/intro", web.url)
        assertEquals("docs.example.com", web.hostname)
    }

    @Test
    fun fallsBackToFreeformPromptWhenNoHttpsUrlPresent() {
        val target = parseSharedText("Explain how Kotlin structured concurrency works")
        assertTrue(target is IncomingTarget.FreeformPrompt)
        assertEquals(
            "Explain how Kotlin structured concurrency works",
            (target as IncomingTarget.FreeformPrompt).text,
        )
    }

    @Test
    fun returnsNullForBlankSharedText() {
        assertNull(parseSharedText("   "))
        assertNull(parseSharedText(null))
    }

    @Test
    fun parsesShowMeSessionDeepLinkWithOptionalNodeParam() {
        val withNode = parseShowMeDeepLink("showme://session/sess_abc123?node=node_child_1")
        assertEquals(
            IncomingTarget.OpenSession(sessionId = "sess_abc123", nodeId = "node_child_1"),
            withNode,
        )

        val rootOnly = parseShowMeDeepLink("showme://session/sess_abc123/")
        assertEquals(
            IncomingTarget.OpenSession(sessionId = "sess_abc123", nodeId = null),
            rootOnly,
        )
    }

    @Test
    fun parsesShowMeTargetDeepLinksForGitHubAndWebUrls() {
        val pr = parseShowMeDeepLink("showme://github.com/acme/widgets/pull/108")
        assertEquals(
            IncomingTarget.GitHubPr(
                url = "https://github.com/acme/widgets/pull/108",
                owner = "acme",
                repo = "widgets",
                number = 108,
            ),
            pr,
        )

        val https = parseShowMeDeepLink("showme://https://example.org/spec")
        assertEquals(
            IncomingTarget.PublicWebUrl(url = "https://example.org/spec", hostname = "example.org"),
            https,
        )

        val nonShowMe = parseShowMeDeepLink("https://example.org/spec")
        assertNull(nonShowMe)
    }
}
