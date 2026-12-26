package com.shenall.store.model

import java.io.File

data class ArchVariant(
    val key: String,
    val label: String,
    val url: String,
    val size: String
)

data class StoreApp(
    val id: String,
    val name: String,
    val packageName: String,
    val developer: String,
    val developerEmail: String = "",
    val category: String = "แอปพลิเคชัน",
    val subCategory: String = "",
    val icon: String = "📱",
    val iconUrl: String = "",
    val screenshotUrls: List<String> = emptyList(),
    val apkUrl: String = "",
    val size: String = "0 MB",
    val rating: String = "4.8",
    val downloadCount: Long = 0L,
    val reviewCount: Int = 0,
    val status: String = "approved",
    val description: String = "",
    val shortDescription: String = "",
    val fullDescription: String = "",
    val version: String = "1.0.0",
    val androidVersion: String = "8.0 ขึ้นไป",
    val bgClass: String = "",
    val priceType: String = "free",
    val price: Double = 0.0,
    val isPurchased: Boolean = false,
    val timestamp: String = "",
    val archVariants: List<ArchVariant> = emptyList()
) {
    val isPaid: Boolean
        get() = priceType.trim().equals("paid", ignoreCase = true) && price > 0.0

    fun formattedPrice(forceDecimals: Boolean = false): String {
        if (price <= 0.0) return "ฟรี"
        val isWhole = (price % 1.0) == 0.0
        return if (forceDecimals || !isWhole) {
            "฿" + String.format(java.util.Locale.US, "%,.2f", price)
        } else {
            "฿" + String.format(java.util.Locale.US, "%,.0f", price)
        }
    }

    val displayDescription: String
        get() = fullDescription.ifBlank { description.ifBlank { shortDescription.ifBlank { "แอปพลิเคชันคุณภาพบน Shenall Store" } } }

    val shortSummary: String
        get() = shortDescription.ifBlank { description.ifBlank { "พร้อมดาวน์โหลดและติดตั้งทันที" } }

    val numericRating: Double
        get() = rating.toDoubleOrNull() ?: 0.0

    fun primaryDownloadUrl(selectedArch: String = "arm64"): String {
        val archMatch = archVariants.firstOrNull { it.key == selectedArch }?.url
        return when {
            !archMatch.isNullOrBlank() -> archMatch
            apkUrl.isNotBlank() -> apkUrl
            archVariants.isNotEmpty() -> archVariants.first().url
            else -> ""
        }
    }

    fun primaryDownloadSize(selectedArch: String = "arm64"): String {
        val archMatch = archVariants.firstOrNull { it.key == selectedArch }?.size
        return when {
            !archMatch.isNullOrBlank() -> archMatch
            size.isNotBlank() -> size
            else -> "0 MB"
        }
    }
}

data class PurchaseRecord(
    val id: String,
    val appId: String,
    val appName: String,
    val packageName: String,
    val amount: Double,
    val paymentMethod: String,
    val purchasedAt: String,
    val status: String = "paid",
    val slipUrl: String = ""
)

data class PaymentConfig(
    val paymentProvider: String = "promptpay_slip",
    val stripeConfigured: Boolean = false,
    val stripeMode: String = "",
    val stripeRecipientName: String = "STRIPE PAYMENTS (THAILAND) LTD",
    val promptPayConfigured: Boolean = false,
    val promptPayId: String = "",
    val promptPayName: String = "Shenall Store",
    val promptPayRecipientName: String = "นายวรากร ไฮ้สุวรรณ์",
    val autoSlipVerify: Boolean = false
)

data class PromptPayQrInfo(
    val appId: String,
    val appName: String,
    val amount: Double,
    val promptPayId: String,
    val promptPayName: String,
    val autoSlipVerify: Boolean,
    val qrDataUrl: String,
    val paymentIntentId: String = "",
    val provider: String = "promptpay_slip",
    val belowStripeMinimum: Boolean = false,
    val recipientName: String = ""
)

data class StripePaymentStatus(
    val paymentIntentId: String,
    val status: String,
    val downloadUrl: String = ""
)

data class PaymentSessionInfo(
    val sessionId: String,
    val status: String,
    val uploadUrl: String,
    val uploadQrDataUrl: String,
    val expiresAt: String,
    val expired: Boolean = false,
    val downloadUrl: String = ""
)

data class AppReview(
    val id: String,
    val author: String,
    val rating: Int,
    val text: String,
    val createdAt: String
)

data class UserSession(
    val email: String,
    val name: String,
    val avatar: String = "",
    val provider: String = "veloid",
    val sub: String = ""
)

data class DeveloperProfile(
    val email: String,
    val brandName: String,
    val accountType: String = "บุคคลทั่วไป",
    val website: String = "",
    val logoUrl: String = ""
)

enum class SyncStatus {
    CONNECTING,
    LIVE_SYNCED,
    NEEDS_DEV_AUTH,
    OFFLINE_CACHE
}

enum class MainTab {
    DISCOVER,
    SEARCH,
    UPDATES,
    PROFILE
}

data class DownloadState(
    val app: StoreApp? = null,
    val percent: Int = 0,
    val statusText: String = "กำลังเชื่อมต่อ...",
    val stage: String = "idle", // idle, downloading, ready, error
    val apkFile: File? = null
)

data class BackgroundDownloadTask(
    val id: String,
    val app: StoreApp,
    val downloadUrl: String,
    val arch: String = "arm64",
    val percent: Int = 0,
    val statusText: String = "กำลังเตรียมดาวน์โหลด...",
    val stage: String = "downloading", // downloading, ready, error, cancelled
    val apkFile: File? = null
)

fun normalizeCategoryKey(category: String): String {
    val c = category.lowercase().trim()
    return when {
        c.contains("เกม") || c.contains("game") -> "games"
        c.contains("เครื่องมือ") || c.contains("tool") || c.contains("utility") -> "tools"
        else -> "apps"
    }
}

fun compareVersions(v1: String, v2: String): Int {
    val p1 = v1.replace(Regex("[^0-9.]"), "").split(".").filter { it.isNotEmpty() }.map { it.toIntOrNull() ?: 0 }
    val p2 = v2.replace(Regex("[^0-9.]"), "").split(".").filter { it.isNotEmpty() }.map { it.toIntOrNull() ?: 0 }
    val maxLen = maxOf(p1.size, p2.size)
    for (i in 0 until maxLen) {
        val a = p1.getOrElse(i) { 0 }
        val b = p2.getOrElse(i) { 0 }
        if (a != b) return a.compareTo(b)
    }
    return 0
}

fun formatCompactCount(count: Long): String {
    return when {
        count >= 1_000_000 -> String.format("%.1fM+", count / 1_000_000.0)
        count >= 1_000 -> String.format("%.1fK+", count / 1_000.0)
        else -> "${count}+"
    }
}
