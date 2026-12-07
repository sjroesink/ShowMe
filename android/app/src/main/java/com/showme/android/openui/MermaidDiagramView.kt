package com.showme.android.openui

import android.annotation.SuppressLint
import android.graphics.Color as AndroidColor
import android.webkit.JavascriptInterface
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AccountTree
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.OpenInFull
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.ZoomIn
import androidx.compose.material.icons.outlined.ZoomOut
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.showme.android.ui.theme.KarlaFontFamily
import com.showme.android.ui.theme.LocalShowMeColors
import com.showme.android.ui.theme.MontserratFontFamily
import com.showme.android.ui.theme.NotoSansMonoFontFamily
import org.json.JSONObject

private const val MIN_ZOOM = 0.25f
private const val MAX_ZOOM = 4.0f
private const val ZOOM_STEP = 0.25f

fun clampDiagramZoom(value: Float): Float =
    ((value * 100f).toInt() / 100f).coerceIn(MIN_ZOOM, MAX_ZOOM)

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun MermaidDiagramView(
    title: String,
    mermaidSource: String,
    caption: String? = null,
    isStreaming: Boolean = false,
    compact: Boolean = false,
    modifier: Modifier = Modifier,
) {
    val colors = LocalShowMeColors.current
    val modeStr = if (colors.isDark) "dark" else "light"
    var renderedHeightDp by remember { mutableIntStateOf(160) }
    var renderedWidthPx by remember { mutableIntStateOf(640) }
    var renderOk by remember(mermaidSource) { mutableStateOf(false) }
    var renderFailed by remember(mermaidSource) { mutableStateOf(false) }
    var expanded by remember { mutableStateOf(false) }

    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .border(1.dp, colors.line, RoundedCornerShape(12.dp))
            .background(colors.card),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(
                    start = if (compact) 12.dp else 16.dp,
                    end = if (compact) 12.dp else 44.dp,
                    top = if (compact) 8.dp else 10.dp,
                    bottom = if (compact) 8.dp else 10.dp,
                ),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(
                modifier = Modifier.weight(1f),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(
                    imageVector = Icons.Outlined.AccountTree,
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

            if (renderOk) {
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(6.dp))
                        .border(1.dp, colors.line, RoundedCornerShape(6.dp))
                        .background(colors.panel)
                        .clickable { expanded = true }
                        .padding(horizontal = 8.dp, vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Icon(
                        imageVector = Icons.Outlined.OpenInFull,
                        contentDescription = "Enlarge diagram",
                        tint = colors.fgMuted,
                        modifier = Modifier.size(13.dp),
                    )
                    if (!compact) {
                        Text(
                            text = "Enlarge",
                            style = TextStyle(
                                fontFamily = KarlaFontFamily,
                                fontWeight = FontWeight.Medium,
                                fontSize = 11.sp,
                                color = colors.fgMuted,
                            ),
                        )
                    }
                }
            }
        }
        HorizontalDivider(color = colors.lineSoft)

        Column(modifier = Modifier.padding(if (compact) 12.dp else 16.dp)) {
            if (!renderFailed) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(renderedHeightDp.coerceIn(100, 560).dp)
                        .clickable(enabled = renderOk) { expanded = true },
                ) {
                    OfflineMermaidWebView(
                        source = mermaidSource,
                        mode = modeStr,
                        zoomMode = false,
                        onRendered = { w, h ->
                            renderedWidthPx = w
                            renderedHeightDp = (h + 16).coerceIn(100, 560)
                            renderOk = true
                            renderFailed = false
                        },
                        onError = {
                            renderOk = false
                            renderFailed = true
                        },
                        modifier = Modifier.fillMaxSize(),
                    )
                }
            }

            if (!renderOk) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        text = when {
                            isStreaming -> "Streaming diagram..."
                            renderFailed -> "Showing Mermaid source (diagram syntax could not be rendered):"
                            else -> "Rendering diagram..."
                        },
                        style = TextStyle(
                            fontFamily = KarlaFontFamily,
                            fontSize = 12.sp,
                            color = colors.fgMuted,
                        ),
                    )
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(8.dp))
                            .background(colors.code)
                            .horizontalScroll(rememberScrollState())
                            .padding(12.dp),
                    ) {
                        Text(
                            text = mermaidSource,
                            softWrap = false,
                            style = TextStyle(
                                fontFamily = NotoSansMonoFontFamily,
                                fontSize = 12.sp,
                                lineHeight = 18.sp,
                                color = colors.codePlain,
                            ),
                        )
                    }
                }
            }

            if (!caption.isNullOrBlank()) {
                InlineRichText(
                    text = caption,
                    style = TextStyle(
                        fontFamily = KarlaFontFamily,
                        fontSize = if (compact) 12.sp else 14.sp,
                        lineHeight = if (compact) 19.sp else 23.sp,
                    ),
                    color = colors.fgMuted,
                    modifier = Modifier.padding(top = 10.dp),
                )
            }
        }
    }

    if (expanded) {
        DiagramLightboxDialog(
            title = title,
            mermaidSource = mermaidSource,
            caption = caption,
            mode = modeStr,
            initialIntrinsicWidth = renderedWidthPx,
            initialIntrinsicHeight = renderedHeightDp,
            onDismiss = { expanded = false },
        )
    }
}

@Composable
private fun DiagramLightboxDialog(
    title: String,
    mermaidSource: String,
    caption: String?,
    mode: String,
    initialIntrinsicWidth: Int,
    initialIntrinsicHeight: Int,
    onDismiss: () -> Unit,
) {
    val colors = LocalShowMeColors.current
    var zoom by remember { mutableFloatStateOf(1f) }
    var aspectRatio by remember {
        mutableFloatStateOf(
            if (initialIntrinsicWidth > 0 && initialIntrinsicHeight > 0) {
                initialIntrinsicHeight.toFloat() / initialIntrinsicWidth.toFloat()
            } else {
                0.55f
            },
        )
    }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Surface(
            modifier = Modifier
                .fillMaxSize()
                .padding(12.dp),
            shape = RoundedCornerShape(16.dp),
            color = colors.card,
            border = androidx.compose.foundation.BorderStroke(1.dp, colors.line),
        ) {
            Column(modifier = Modifier.fillMaxSize()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(colors.panel)
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Row(
                        modifier = Modifier.weight(1f),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.AccountTree,
                            contentDescription = null,
                            tint = colors.fgMuted,
                            modifier = Modifier.size(16.dp),
                        )
                        InlineRichText(
                            text = title,
                            style = TextStyle(
                                fontFamily = MontserratFontFamily,
                                fontWeight = FontWeight.SemiBold,
                                fontSize = 14.sp,
                            ),
                            color = colors.fgStrong,
                        )
                    }

                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        IconButton(
                            onClick = { zoom = clampDiagramZoom(zoom - ZOOM_STEP) },
                            enabled = zoom > MIN_ZOOM,
                        ) {
                            Icon(Icons.Outlined.ZoomOut, contentDescription = "Zoom out", tint = colors.fgStrong)
                        }
                        Text(
                            text = "${(zoom * 100).toInt()}%",
                            style = TextStyle(
                                fontFamily = NotoSansMonoFontFamily,
                                fontSize = 12.sp,
                                color = colors.fgStrong,
                            ),
                            modifier = Modifier
                                .clip(RoundedCornerShape(6.dp))
                                .border(1.dp, colors.line, RoundedCornerShape(6.dp))
                                .clickable { zoom = 1f }
                                .padding(horizontal = 8.dp, vertical = 4.dp),
                        )
                        IconButton(
                            onClick = { zoom = clampDiagramZoom(zoom + ZOOM_STEP) },
                            enabled = zoom < MAX_ZOOM,
                        ) {
                            Icon(Icons.Outlined.ZoomIn, contentDescription = "Zoom in", tint = colors.fgStrong)
                        }
                        IconButton(onClick = { zoom = 1f }) {
                            Icon(Icons.Outlined.Refresh, contentDescription = "Fit diagram", tint = colors.fgMuted)
                        }
                        IconButton(onClick = onDismiss) {
                            Icon(Icons.Outlined.Close, contentDescription = "Close diagram", tint = colors.fgMuted)
                        }
                    }
                }
                HorizontalDivider(color = colors.lineSoft)

                BoxWithConstraints(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .background(colors.card)
                        .pointerInput(Unit) {
                            detectTransformGestures { _, _, gestureZoom, _ ->
                                if (gestureZoom != 1f) {
                                    zoom = clampDiagramZoom(zoom * gestureZoom)
                                }
                            }
                        },
                ) {
                    val baseWidth = (maxWidth - 32.dp).coerceAtLeast(240.dp)
                    val targetWidth = baseWidth * zoom
                    val targetHeight = (targetWidth * aspectRatio).coerceAtLeast(180.dp)

                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .horizontalScroll(rememberScrollState())
                            .verticalScroll(rememberScrollState())
                            .padding(16.dp),
                        contentAlignment = Alignment.TopStart,
                    ) {
                        Box(modifier = Modifier.width(targetWidth).height(targetHeight)) {
                            OfflineMermaidWebView(
                                source = mermaidSource,
                                mode = mode,
                                zoomMode = true,
                                onRendered = { w, h ->
                                    if (w > 0 && h > 0) {
                                        aspectRatio = (h.toFloat() / w.toFloat()).coerceIn(0.2f, 3.0f)
                                    }
                                },
                                onError = {},
                                modifier = Modifier.fillMaxSize(),
                            )
                        }
                    }
                }

                if (!caption.isNullOrBlank()) {
                    HorizontalDivider(color = colors.lineSoft)
                    InlineRichText(
                        text = caption,
                        style = TextStyle(
                            fontFamily = KarlaFontFamily,
                            fontSize = 13.sp,
                            lineHeight = 20.sp,
                        ),
                        color = colors.fgMuted,
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(colors.panel)
                            .padding(horizontal = 16.dp, vertical = 10.dp),
                    )
                }
            }
        }
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
private fun OfflineMermaidWebView(
    source: String,
    mode: String,
    zoomMode: Boolean,
    onRendered: (Int, Int) -> Unit,
    onError: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val pageLoaded = remember { mutableStateOf(false) }
    val lastKey = remember { mutableStateOf("") }

    AndroidView(
        modifier = modifier,
        factory = { context ->
            WebView(context).apply {
                setBackgroundColor(AndroidColor.TRANSPARENT)
                isVerticalScrollBarEnabled = false
                isHorizontalScrollBarEnabled = false
                settings.apply {
                    javaScriptEnabled = true
                    domStorageEnabled = false
                    allowFileAccess = true
                    allowContentAccess = false
                    @Suppress("DEPRECATION")
                    allowFileAccessFromFileURLs = false
                    @Suppress("DEPRECATION")
                    allowUniversalAccessFromFileURLs = false
                    blockNetworkLoads = true
                    cacheMode = WebSettings.LOAD_NO_CACHE
                }
                addJavascriptInterface(
                    object {
                        @JavascriptInterface
                        fun onRendered(width: Int, height: Int, @Suppress("UNUSED_PARAMETER") svg: String) {
                            post { onRendered(width, height) }
                        }

                        @JavascriptInterface
                        fun onError(message: String) {
                            post { onError(message) }
                        }
                    },
                    "ShowMeMermaidBridge",
                )
                webViewClient = object : WebViewClient() {
                    override fun onPageFinished(view: WebView, url: String?) {
                        pageLoaded.value = true
                        val js = "window.renderShowMeMermaid(${JSONObject.quote(source)}, ${JSONObject.quote(mode)}, $zoomMode);"
                        view.evaluateJavascript(js, null)
                        lastKey.value = "$source|$mode|$zoomMode"
                    }
                }
                loadUrl("file:///android_asset/mermaid/host.html")
            }
        },
        update = { webView ->
            val key = "$source|$mode|$zoomMode"
            if (pageLoaded.value && lastKey.value != key) {
                lastKey.value = key
                val js = "window.renderShowMeMermaid(${JSONObject.quote(source)}, ${JSONObject.quote(mode)}, $zoomMode);"
                webView.evaluateJavascript(js, null)
            }
        },
    )
}
