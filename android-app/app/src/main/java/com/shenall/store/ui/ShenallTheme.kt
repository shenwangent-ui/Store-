package com.shenall.store.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.SubcomposeAsyncImage
import coil.request.ImageRequest

object ShenallColors {
    val EmeraldPrimary = Color(0xFF059669)
    val EmeraldLight = Color(0xFF10B981)
    val AmberStar = Color(0xFFF59E0B)
    val RoseAlert = Color(0xFFE11D48)

    val LightBg = Color(0xFFF5F6F8)
    val LightSurface = Color(0xFFFFFFFF)
    val LightSubtle = Color(0xFFE9ECEF)
    val LightBorder = Color(0x120F172A)
    val LightInk = Color(0xFF0F172A)
    val LightMuted = Color(0xFF64748B)

    val DarkBg = Color(0xFF09090B)
    val DarkSurface = Color(0xFF18181B)
    val DarkSubtle = Color(0xFF27272A)
    val DarkBorder = Color(0x1AFFFFFF)
    val DarkInk = Color(0xFFF4F4F5)
    val DarkMuted = Color(0xFFA1A1AA)
}

@Composable
fun ShenallTheme(
    darkTheme: Boolean,
    content: @Composable () -> Unit
) {
    val scheme = if (darkTheme) {
        darkColorScheme(
            primary = ShenallColors.EmeraldLight,
            onPrimary = Color.White,
            background = ShenallColors.DarkBg,
            onBackground = ShenallColors.DarkInk,
            surface = ShenallColors.DarkSurface,
            onSurface = ShenallColors.DarkInk,
            surfaceVariant = ShenallColors.DarkSubtle,
            onSurfaceVariant = ShenallColors.DarkMuted,
            outline = ShenallColors.DarkBorder
        )
    } else {
        lightColorScheme(
            primary = ShenallColors.EmeraldPrimary,
            onPrimary = Color.White,
            background = ShenallColors.LightBg,
            onBackground = ShenallColors.LightInk,
            surface = ShenallColors.LightSurface,
            onSurface = ShenallColors.LightInk,
            surfaceVariant = ShenallColors.LightSubtle,
            onSurfaceVariant = ShenallColors.LightMuted,
            outline = ShenallColors.LightBorder
        )
    }

    MaterialTheme(
        colorScheme = scheme,
        content = content
    )
}

fun gradientForBgClass(bgClass: String, seed: String): Brush {
    val lower = bgClass.lowercase()
    return when {
        lower.contains("emerald") || lower.contains("green") ->
            Brush.linearGradient(listOf(Color(0xFF10B981), Color(0xFF047857)))
        lower.contains("blue") || lower.contains("indigo") || lower.contains("sky") ->
            Brush.linearGradient(listOf(Color(0xFF3B82F6), Color(0xFF4F46E5)))
        lower.contains("amber") || lower.contains("orange") || lower.contains("yellow") ->
            Brush.linearGradient(listOf(Color(0xFFF59E0B), Color(0xFFEA580C)))
        lower.contains("rose") || lower.contains("pink") || lower.contains("red") ->
            Brush.linearGradient(listOf(Color(0xFFF43F5E), Color(0xFFDB2777)))
        lower.contains("purple") || lower.contains("violet") ->
            Brush.linearGradient(listOf(Color(0xFF8B5CF6), Color(0xFF7C3AED)))
        else -> {
            val palette = listOf(
                listOf(Color(0xFF059669), Color(0xFF0D9488)),
                listOf(Color(0xFF2563EB), Color(0xFF6366F1)),
                listOf(Color(0xFFEA580C), Color(0xFFF59E0B)),
                listOf(Color(0xFF7C3AED), Color(0xFFEC4899))
            )
            val idx = (seed.hashCode() and 0x7FFFFFFF) % palette.size
            Brush.linearGradient(palette[idx])
        }
    }
}

@Composable
fun ShenallAppSquircle(
    iconUrl: String,
    emojiIcon: String,
    appName: String,
    bgClass: String,
    cookieHeader: String,
    size: Dp,
    cornerRadius: Dp,
    emojiFontSize: TextUnit = 26.sp,
    fallbackAssetUri: String? = null,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val shape = RoundedCornerShape(cornerRadius)
    val gradient = gradientForBgClass(bgClass, appName)
    val preferredUrl = fallbackAssetUri?.takeIf { it.isNotBlank() } ?: iconUrl

    Box(
        modifier = modifier
            .size(size)
            .clip(shape)
            .background(gradient)
            .border(1.dp, MaterialTheme.colorScheme.outline, shape),
        contentAlignment = Alignment.Center
    ) {
        if (preferredUrl.isNotBlank()) {
            val req = ImageRequest.Builder(context)
                .data(preferredUrl)
                .crossfade(true)
                .apply {
                    if (cookieHeader.isNotBlank() && preferredUrl.startsWith("http")) {
                        addHeader("Cookie", cookieHeader)
                    }
                }
                .build()

            SubcomposeAsyncImage(
                model = req,
                contentDescription = appName,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
                loading = {
                    CenteredFallbackEmoji(emojiIcon, appName, emojiFontSize)
                },
                error = {
                    CenteredFallbackEmoji(emojiIcon, appName, emojiFontSize)
                }
            )
        } else {
            CenteredFallbackEmoji(emojiIcon, appName, emojiFontSize)
        }
    }
}

@Composable
private fun CenteredFallbackEmoji(emojiIcon: String, appName: String, fontSize: TextUnit) {
    val text = emojiIcon.trim().ifBlank { appName.take(1).uppercase() }
    Box(
        modifier = Modifier.fillMaxSize(),
        contentAlignment = Alignment.Center
    ) {
        Text(
            text = text,
            fontSize = fontSize,
            fontWeight = FontWeight.ExtraBold,
            color = Color.White
        )
    }
}
