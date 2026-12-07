package com.showme.android.openui

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Test

class OpenUiLibraryParityTest {
    @Test
    fun allSixteenShowMeComponentsMatchCatalogNamesAndPositionalPropOrder() {
        val expectedPropsByComponent = mapOf(
            "Page" to listOf("title", "subtitle", "badges", "sections"),
            "Section" to listOf("title", "summary", "children"),
            "Card" to listOf("title", "subtitle", "children"),
            "Text" to listOf("content"),
            "MetricRow" to listOf("items"),
            "Metric" to listOf("label", "value", "tone"),
            "KeyValueList" to listOf("title", "items"),
            "KeyValueItem" to listOf("key", "value"),
            "BulletList" to listOf("title", "items"),
            "RiskBadge" to listOf("level", "label"),
            "Callout" to listOf("variant", "title", "body"),
            "CodeBlock" to listOf("title", "filePath", "language", "startLine", "code"),
            "CodeDiff" to listOf("title", "filePath", "language", "diff"),
            "Diagram" to listOf("title", "mermaid", "caption"),
            "ExploreGroup" to listOf("title", "items"),
            "ExploreButton" to listOf("id", "title", "description", "focusHint", "filePaths"),
        )

        assertEquals(expectedPropsByComponent.keys, ShowMeLibrary.componentNames.toSet())
        for ((name, expectedProps) in expectedPropsByComponent) {
            val component = ShowMeLibrary.component(name)
            assertNotNull("Missing component $name", component)
            assertEquals("Prop order mismatch for $name", expectedProps, component!!.props)
        }
    }
}
