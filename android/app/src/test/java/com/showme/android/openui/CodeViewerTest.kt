package com.showme.android.openui

import com.showme.android.ui.theme.ShowMeDarkColors
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class CodeViewerTest {
    @Test
    fun parsesUnifiedDiffRowsWithAccurateKindsAndMarkers() {
        val diff = """
            --- a/src/auth.ts
            +++ b/src/auth.ts
            @@ -10,3 +10,4 @@
             const token = req.token;
            -verifyOld(token);
            +verifyJwt(token);
        """.trimIndent()

        val rows = parseUnifiedDiff(diff)
        assertEquals(6, rows.size)
        assertEquals(DiffRowKind.META, rows[0].kind)
        assertEquals(DiffRowKind.META, rows[1].kind)
        assertEquals(DiffRowKind.HUNK, rows[2].kind)
        assertEquals(DiffRowKind.CTX, rows[3].kind)
        assertEquals(DiffRowKind.DEL, rows[4].kind)
        assertEquals("-", rows[4].marker)
        assertEquals("verifyOld(token);", rows[4].text)
        assertEquals(DiffRowKind.ADD, rows[5].kind)
        assertEquals("+", rows[5].marker)
        assertEquals("verifyJwt(token);", rows[5].text)
    }

    @Test
    fun highlightsKeywordsStringsCommentsAndNumbers() {
        val annotated = highlightCode(
            code = "const count = 42; // answer\nconst name = \"ShowMe\";",
            language = "ts",
            colors = ShowMeDarkColors,
        )
        assertTrue(annotated.spanStyles.any { it.item.color == ShowMeDarkColors.codeKeyword })
        assertTrue(annotated.spanStyles.any { it.item.color == ShowMeDarkColors.codeNumber })
        assertTrue(annotated.spanStyles.any { it.item.color == ShowMeDarkColors.codeComment })
        assertTrue(annotated.spanStyles.any { it.item.color == ShowMeDarkColors.codeString })
    }

    @Test
    fun clampsDiagramZoomWithinBounds() {
        assertEquals(0.25f, clampDiagramZoom(0.1f))
        assertEquals(4.0f, clampDiagramZoom(9.0f))
        assertEquals(1.5f, clampDiagramZoom(1.5f))
    }
}
