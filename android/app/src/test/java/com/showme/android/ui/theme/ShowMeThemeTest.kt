package com.showme.android.ui.theme

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ShowMeThemeTest {
    @Test
    fun resolvesSystemLightAndDarkThemesCorrectly() {
        assertTrue(resolveShowMeColors(ThemePreference.SYSTEM, systemDark = true).isDark)
        assertFalse(resolveShowMeColors(ThemePreference.SYSTEM, systemDark = false).isDark)
        assertFalse(resolveShowMeColors(ThemePreference.LIGHT, systemDark = true).isDark)
        assertTrue(resolveShowMeColors(ThemePreference.DARK, systemDark = false).isDark)
    }

    @Test
    fun parsesThemePreferenceWireValues() {
        assertEquals(ThemePreference.LIGHT, ThemePreference.fromWire("light"))
        assertEquals(ThemePreference.DARK, ThemePreference.fromWire("dark"))
        assertEquals(ThemePreference.SYSTEM, ThemePreference.fromWire("system"))
        assertEquals(ThemePreference.SYSTEM, ThemePreference.fromWire(null))
        assertEquals(ThemePreference.SYSTEM, ThemePreference.fromWire("unknown"))
    }
}
