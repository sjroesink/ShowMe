package com.showme.android.openui

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ChatMarkdownTest {
    @Test
    fun tokenizesInlineCodeBoldItalicAndSafeLinksOnly() {
        val tokens = tokenizeInlineMarkdown(
            "Use `check_foundations` with **bold**, *italic*, [Wikipedia](https://en.wikipedia.org/wiki/Kubernetes_(software)) and [bad](javascript:alert(1)).",
        )
        assertTrue(tokens.any { it == InlineToken.Code("check_foundations") })
        assertTrue(tokens.any { it == InlineToken.Bold("bold") })
        assertTrue(tokens.any { it == InlineToken.Italic("italic") })
        assertTrue(
            tokens.any {
                it == InlineToken.Link("Wikipedia", "https://en.wikipedia.org/wiki/Kubernetes_(software)")
            },
        )
        assertFalse(tokens.any { it is InlineToken.Link && it.url.startsWith("javascript:") })
    }

    @Test
    fun parsesHeadingsListsTablesBlockquotesAndFencedBlocks() {
        val md = """
            ### BPMN Overview

            See [Spec](https://example.com/spec).

            - Item one
            - Item two

            1. Step one
            2. Step two

            > Important note

            | Pool | Role |
            | --- | --- |
            | Client | Orders |

            ```mermaid
            flowchart LR
              A --> B
            ```

            ```ts
            const x = 1;
            ```
        """.trimIndent()

        val blocks = parseChatMarkdown(md)
        assertTrue(blocks[0] is MarkdownBlock.Heading)
        assertTrue(blocks[1] is MarkdownBlock.Paragraph)
        assertEquals(2, (blocks[2] as MarkdownBlock.UnorderedList).items.size)
        assertEquals(2, (blocks[3] as MarkdownBlock.OrderedList).items.size)
        assertEquals("Important note", (blocks[4] as MarkdownBlock.Blockquote).lines.single())
        assertEquals(listOf("Pool", "Role"), (blocks[5] as MarkdownBlock.Table).headers)
        assertEquals("mermaid", (blocks[6] as MarkdownBlock.Code).lang)
        assertEquals("ts", (blocks[7] as MarkdownBlock.Code).lang)
        assertTrue(hasBlockMarkdown(md))
        assertFalse(hasBlockMarkdown("Plain inline text with `code` only."))
    }

    @Test
    fun buildsStableBlockIdsMatchingWebFormat() {
        assertEquals("root:diff1", buildBlockId("root", "diff1", "CodeDiff", "Auth"))
        assertEquals("n1:codediff-src-auth-ts", buildBlockId("n1", null, "CodeDiff", "src/auth.ts"))
    }
}
