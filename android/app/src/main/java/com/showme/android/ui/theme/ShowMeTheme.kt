package com.showme.android.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import com.showme.android.R

enum class ThemePreference(val wire: String) {
    SYSTEM("system"),
    LIGHT("light"),
    DARK("dark");

    companion object {
        fun fromWire(value: String?): ThemePreference =
            entries.firstOrNull { it.wire == value } ?: SYSTEM
    }
}

@Immutable
data class ShowMeColors(
    val isDark: Boolean,
    val canvas: Color,
    val panel: Color,
    val card: Color,
    val code: Color,
    val chip: Color,
    val selected: Color,
    val mine: Color,
    val line: Color,
    val lineSoft: Color,
    val lineStrong: Color,
    val fgStrong: Color,
    val fg: Color,
    val fgMuted: Color,
    val fgFaint: Color,
    val ok: Color,
    val okBg: Color,
    val warn: Color,
    val warnBg: Color,
    val bad: Color,
    val badBg: Color,
    val accent: Color,
    val onAccent: Color,
    val codePlain: Color,
    val codePunct: Color,
    val codeKeyword: Color,
    val codeFunction: Color,
    val codeType: Color,
    val codeString: Color,
    val codeNumber: Color,
    val codeComment: Color,
)

val ShowMeLightColors = ShowMeColors(
    isDark = false,
    canvas = Color(0xFFF2F2F2),
    panel = Color(0xFFFAFAFA),
    card = Color(0xFFFFFFFF),
    code = Color(0xFFFCFCFC),
    chip = Color(0xFFEFEFEF),
    selected = Color(0xFFE6E6E6),
    mine = Color(0xFFF4F4F4),
    line = Color(0xFFE2E2E2),
    lineSoft = Color(0xFFECECEC),
    lineStrong = Color(0xFFCFCFCF),
    fgStrong = Color(0xFF111111),
    fg = Color(0xFF1F1F1F),
    fgMuted = Color(0xFF525252),
    fgFaint = Color(0xFF6B6B6B),
    ok = Color(0xFF3F6B48),
    okBg = Color(0xFFEDF3EE),
    warn = Color(0xFF7A6330),
    warnBg = Color(0xFFF6F1E4),
    bad = Color(0xFF8F4646),
    badBg = Color(0xFFF7EDED),
    accent = Color(0xFF111111),
    onAccent = Color(0xFFF2F2F2),
    codePlain = Color(0xFF2B2B2B),
    codePunct = Color(0xFF6E6E6E),
    codeKeyword = Color(0xFF6F4E8C),
    codeFunction = Color(0xFF2C5B84),
    codeType = Color(0xFF2C6B66),
    codeString = Color(0xFF3D6B47),
    codeNumber = Color(0xFF8A5A32),
    codeComment = Color(0xFF767676),
)

val ShowMeDarkColors = ShowMeColors(
    isDark = true,
    canvas = Color(0xFF111111),
    panel = Color(0xFF161616),
    card = Color(0xFF1C1C1C),
    code = Color(0xFF181818),
    chip = Color(0xFF262626),
    selected = Color(0xFF2A2A2A),
    mine = Color(0xFF212121),
    line = Color(0xFF2B2B2B),
    lineSoft = Color(0xFF242424),
    lineStrong = Color(0xFF3D3D3D),
    fgStrong = Color(0xFFF5F5F5),
    fg = Color(0xFFE4E4E4),
    fgMuted = Color(0xFFA6A6A6),
    fgFaint = Color(0xFF8C8C8C),
    ok = Color(0xFF9CB8A0),
    okBg = Color(0xFF1E2620),
    warn = Color(0xFFC8B48A),
    warnBg = Color(0xFF29261D),
    bad = Color(0xFFC9A0A0),
    badBg = Color(0xFF2A2020),
    accent = Color(0xFFF5F5F5),
    onAccent = Color(0xFF111111),
    codePlain = Color(0xFFD0D0D0),
    codePunct = Color(0xFF8A8A8A),
    codeKeyword = Color(0xFFC4A7D8),
    codeFunction = Color(0xFF93B8D9),
    codeType = Color(0xFF8FC4BD),
    codeString = Color(0xFFA3C49B),
    codeNumber = Color(0xFFD4B08C),
    codeComment = Color(0xFF7A7A7A),
)

val KarlaFontFamily = FontFamily(
    Font(R.font.karla_400, FontWeight.Normal),
    Font(R.font.karla_400_italic, FontWeight.Normal, FontStyle.Italic),
    Font(R.font.karla_500, FontWeight.Medium),
    Font(R.font.karla_600, FontWeight.SemiBold),
    Font(R.font.karla_700, FontWeight.Bold),
)

val MontserratFontFamily = FontFamily(
    Font(R.font.montserrat_600, FontWeight.SemiBold),
    Font(R.font.montserrat_700, FontWeight.Bold),
)

val NotoSansMonoFontFamily = FontFamily(
    Font(R.font.noto_sans_mono_400, FontWeight.Normal),
    Font(R.font.noto_sans_mono_600, FontWeight.SemiBold),
)

val LocalShowMeColors = staticCompositionLocalOf { ShowMeDarkColors }

fun resolveShowMeColors(preference: ThemePreference, systemDark: Boolean): ShowMeColors =
    when (preference) {
        ThemePreference.LIGHT -> ShowMeLightColors
        ThemePreference.DARK -> ShowMeDarkColors
        ThemePreference.SYSTEM -> if (systemDark) ShowMeDarkColors else ShowMeLightColors
    }

private val ShowMeTypography = Typography(
    displaySmall = TextStyle(
        fontFamily = MontserratFontFamily,
        fontWeight = FontWeight.Bold,
        fontSize = 30.sp,
        lineHeight = 35.sp,
    ),
    headlineLarge = TextStyle(
        fontFamily = MontserratFontFamily,
        fontWeight = FontWeight.Bold,
        fontSize = 28.sp,
        lineHeight = 33.sp,
    ),
    headlineMedium = TextStyle(
        fontFamily = MontserratFontFamily,
        fontWeight = FontWeight.Bold,
        fontSize = 23.sp,
        lineHeight = 28.sp,
    ),
    headlineSmall = TextStyle(
        fontFamily = MontserratFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 19.sp,
        lineHeight = 24.sp,
    ),
    titleLarge = TextStyle(
        fontFamily = MontserratFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 18.sp,
        lineHeight = 24.sp,
    ),
    titleMedium = TextStyle(
        fontFamily = MontserratFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 16.sp,
        lineHeight = 22.sp,
    ),
    titleSmall = TextStyle(
        fontFamily = MontserratFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 14.sp,
        lineHeight = 20.sp,
    ),
    bodyLarge = TextStyle(
        fontFamily = KarlaFontFamily,
        fontWeight = FontWeight.Normal,
        fontSize = 17.sp,
        lineHeight = 29.sp,
    ),
    bodyMedium = TextStyle(
        fontFamily = KarlaFontFamily,
        fontWeight = FontWeight.Normal,
        fontSize = 15.sp,
        lineHeight = 25.sp,
    ),
    bodySmall = TextStyle(
        fontFamily = KarlaFontFamily,
        fontWeight = FontWeight.Normal,
        fontSize = 13.sp,
        lineHeight = 21.sp,
    ),
    labelLarge = TextStyle(
        fontFamily = KarlaFontFamily,
        fontWeight = FontWeight.Medium,
        fontSize = 14.sp,
        lineHeight = 20.sp,
    ),
    labelMedium = TextStyle(
        fontFamily = KarlaFontFamily,
        fontWeight = FontWeight.Medium,
        fontSize = 12.sp,
        lineHeight = 16.sp,
    ),
    labelSmall = TextStyle(
        fontFamily = KarlaFontFamily,
        fontWeight = FontWeight.Medium,
        fontSize = 11.sp,
        lineHeight = 14.sp,
    ),
)

@Composable
fun ShowMeTheme(
    preference: ThemePreference = ThemePreference.SYSTEM,
    content: @Composable () -> Unit,
) {
    val systemDark = isSystemInDarkTheme()
    val colors = resolveShowMeColors(preference, systemDark)

    val materialScheme = if (colors.isDark) {
        darkColorScheme(
            primary = colors.accent,
            onPrimary = colors.onAccent,
            background = colors.canvas,
            onBackground = colors.fg,
            surface = colors.panel,
            onSurface = colors.fg,
            surfaceVariant = colors.card,
            onSurfaceVariant = colors.fgMuted,
            outline = colors.line,
            outlineVariant = colors.lineSoft,
            error = colors.bad,
            onError = colors.onAccent,
        )
    } else {
        lightColorScheme(
            primary = colors.accent,
            onPrimary = colors.onAccent,
            background = colors.canvas,
            onBackground = colors.fg,
            surface = colors.panel,
            onSurface = colors.fg,
            surfaceVariant = colors.card,
            onSurfaceVariant = colors.fgMuted,
            outline = colors.line,
            outlineVariant = colors.lineSoft,
            error = colors.bad,
            onError = colors.onAccent,
        )
    }

    CompositionLocalProvider(LocalShowMeColors provides colors) {
        MaterialTheme(
            colorScheme = materialScheme,
            typography = ShowMeTypography,
            content = content,
        )
    }
}
