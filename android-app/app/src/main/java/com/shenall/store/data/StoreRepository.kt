package com.shenall.store.data

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.util.Base64
import com.shenall.store.BuildConfig
import com.shenall.store.model.AppReview
import com.shenall.store.model.ArchVariant
import com.shenall.store.model.DeveloperProfile
import com.shenall.store.model.PaymentConfig
import com.shenall.store.model.PaymentSessionInfo
import com.shenall.store.model.PromptPayQrInfo
import com.shenall.store.model.PurchaseRecord
import com.shenall.store.model.StoreApp
import com.shenall.store.model.StripePaymentStatus
import com.shenall.store.model.SyncStatus
import com.shenall.store.model.UserSession
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.security.MessageDigest
import java.security.SecureRandom

class StoreRepository(private val context: Context) {

    companion object {
        private const val PREFS_NAME = "shenall_native_prefs"
        private const val KEY_CACHED_APPS = "cached_apps_json"
        private const val KEY_DARK_MODE = "dark_mode"
        private const val KEY_NOTIFICATIONS = "notifications_enabled"
        private const val KEY_LANGUAGE = "app_language"
        private const val KEY_USER_SESSION = "user_session_json"
        private const val KEY_PKCE_TX = "veloid_pkce_tx"
        private const val DEFAULT_VELOID_CLIENT_ID = "vid_54cfbf777092132a"
        private const val DEFAULT_VELOID_ORIGIN = "https://omniauth-connect.ai.studio"
        const val NATIVE_REDIRECT_URI = "myapp://auth/callback"
    }

    data class FetchAppsResult(
        val apps: List<StoreApp>,
        val syncStatus: SyncStatus,
        val activeBaseUrl: String
    )

    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    val activeBaseUrl: String = BuildConfig.PRIMARY_BASE_URL.trim().trimEnd('/')

    fun isDarkMode(): Boolean = prefs.getBoolean(KEY_DARK_MODE, false)

    fun setDarkMode(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_DARK_MODE, enabled).apply()
    }

    fun isNotificationsEnabled(): Boolean = prefs.getBoolean(KEY_NOTIFICATIONS, true)

    fun setNotificationsEnabled(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_NOTIFICATIONS, enabled).apply()
    }

    fun getLanguage(): String {
        val raw = prefs.getString(KEY_LANGUAGE, "th") ?: "th"
        return when (raw.lowercase()) {
            "en", "english" -> "en"
            "zh", "chinese", "中文", "จีน" -> "zh"
            else -> "th"
        }
    }

    fun setLanguage(lang: String) {
        val normalized = when (lang.lowercase()) {
            "en", "english" -> "en"
            "zh", "chinese", "中文", "จีน" -> "zh"
            else -> "th"
        }
        prefs.edit().putString(KEY_LANGUAGE, normalized).apply()
    }

    fun saveUserSession(user: UserSession?) {
        if (user == null) {
            prefs.edit().remove(KEY_USER_SESSION).apply()
        } else {
            val obj = JSONObject().apply {
                put("email", user.email)
                put("name", user.name)
                put("avatar", user.avatar)
                put("provider", user.provider)
                put("sub", user.sub)
            }
            prefs.edit().putString(KEY_USER_SESSION, obj.toString()).apply()
        }
    }

    fun loadUserSession(): UserSession? {
        val raw = prefs.getString(KEY_USER_SESSION, null) ?: return null
        return try {
            val obj = JSONObject(raw)
            val email = obj.optString("email", "")
            if (email.isBlank()) return null
            UserSession(
                email = email,
                name = obj.optString("name", "ผู้ใช้งาน Shenall"),
                avatar = obj.optString("avatar", ""),
                provider = obj.optString("provider", "veloid"),
                sub = obj.optString("sub", "")
            )
        } catch (_: Exception) {
            null
        }
    }

    private val cachedIcons: Set<String> by lazy {
        try {
            (context.assets.list("cached_icons") ?: emptyArray()).toSet()
        } catch (_: Exception) {
            emptySet()
        }
    }

    fun resolveAssetUrl(raw: String): String {
        val clean = raw.trim()
        if (clean.isBlank()) return ""
        if (clean.startsWith("https://") || clean.startsWith("data:")) {
            return clean
        }
        if (clean.startsWith("http://")) {
            return "https://" + clean.removePrefix("http://")
        }
        val normalized = clean.removePrefix(".")
        val path = if (normalized.startsWith("/")) normalized else "/$normalized"
        return "$activeBaseUrl$path"
    }

    fun findCachedAssetUri(raw: String): String? {
        val fileName = raw.trim().substringAfterLast('/')
        return if (fileName.isNotBlank() && cachedIcons.contains(fileName)) {
            "file:///android_asset/cached_icons/$fileName"
        } else {
            null
        }
    }

    fun cookieForUrl(url: String): String = ""

    private data class HttpResult(val code: Int, val body: String)

    private fun executeHttp(
        urlStr: String,
        method: String = "GET",
        jsonBody: String? = null,
        rawBody: String? = null,
        contentType: String = "application/json; charset=UTF-8",
        bearerToken: String? = null
    ): HttpResult {
        if (!urlStr.startsWith("https://")) {
            return HttpResult(-1, "")
        }
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                requestMethod = method
                instanceFollowRedirects = true
                connectTimeout = 8000
                readTimeout = 12000
                setRequestProperty("Accept", "application/json")
                setRequestProperty("User-Agent", "ShenallNativeAndroid/${BuildConfig.VERSION_NAME}")
                if (!bearerToken.isNullOrBlank()) {
                    setRequestProperty("Authorization", "Bearer $bearerToken")
                }
                val bodyToSend = rawBody ?: jsonBody
                if (bodyToSend != null) {
                    doOutput = true
                    setRequestProperty("Content-Type", contentType)
                    outputStream.use { it.write(bodyToSend.toByteArray(Charsets.UTF_8)) }
                }
            }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val body = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
            HttpResult(code, body)
        } catch (_: Exception) {
            HttpResult(-1, "")
        } finally {
            conn?.disconnect()
        }
    }

    private fun isStaticHostingBase(url: String): Boolean {
        return try {
            val host = (URL(url).host ?: "").lowercase()
            host == "shenweb.swplayer.online" || host.endsWith(".github.io")
        } catch (_: Exception) {
            false
        }
    }

    private fun decodeJwtPayload(jwt: String): JSONObject? {
        val parts = jwt.split(".")
        if (parts.size < 2) return null
        return try {
            val decoded = Base64.decode(
                parts[1],
                Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING
            )
            JSONObject(String(decoded, Charsets.UTF_8))
        } catch (_: Exception) {
            null
        }
    }

    fun fetchStoreApps(buyerEmail: String = ""): FetchAppsResult {
        prefs.edit().remove(KEY_CACHED_APPS).apply()
        val cleanEmail = buyerEmail.trim().lowercase()
        val query = if (cleanEmail.isNotBlank() && cleanEmail != "guest@shenall.store") {
            "scope=store&buyerEmail=${Uri.encode(cleanEmail)}"
        } else {
            "scope=store"
        }
        val res = executeHttp("$activeBaseUrl/api/apps?$query")
        if (res.code == 200 && res.body.trimStart().startsWith("[")) {
            val parsed = parseAppsJson(res.body)
            return FetchAppsResult(parsed, SyncStatus.LIVE_SYNCED, activeBaseUrl)
        }
        return FetchAppsResult(emptyList(), SyncStatus.OFFLINE_CACHE, activeBaseUrl)
    }

    fun fetchUserPurchases(email: String): List<PurchaseRecord> {
        val cleanEmail = email.trim().lowercase()
        if (cleanEmail.isBlank() || cleanEmail == "guest@shenall.store") return emptyList()
        val res = executeHttp("$activeBaseUrl/api/purchases?email=${Uri.encode(cleanEmail)}")
        if (res.code != 200 || !res.body.trimStart().startsWith("[")) return emptyList()
        return try {
            val arr = JSONArray(res.body)
            val list = mutableListOf<PurchaseRecord>()
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                list.add(
                    PurchaseRecord(
                        id = obj.optString("id", ""),
                        appId = obj.optString("appId", ""),
                        appName = obj.optString("appName", ""),
                        packageName = obj.optString("packageName", ""),
                        amount = obj.optDouble("amount", 0.0),
                        paymentMethod = obj.optString("paymentMethod", "PromptPay QR"),
                        purchasedAt = obj.optString("purchasedAt", ""),
                        status = obj.optString("status", "paid").trim().lowercase(),
                        slipUrl = obj.optString("slipUrl", "")
                    )
                )
            }
            list
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun fetchPaymentConfig(): PaymentConfig {
        val res = executeHttp("$activeBaseUrl/api/payments/config")
        if (res.code != 200) return PaymentConfig()
        return try {
            val obj = JSONObject(res.body)
            PaymentConfig(
                paymentProvider = obj.optString("paymentProvider", "promptpay_slip"),
                stripeConfigured = obj.optBoolean("stripeConfigured", false),
                stripeMode = obj.optString("stripeMode", ""),
                stripeRecipientName = obj.optString("stripeRecipientName", "STRIPE PAYMENTS (THAILAND) LTD")
                    .ifBlank { "STRIPE PAYMENTS (THAILAND) LTD" },
                promptPayConfigured = obj.optBoolean("promptPayConfigured", false),
                promptPayId = obj.optString("promptPayId", ""),
                promptPayName = obj.optString("promptPayName", "Shenall Store"),
                promptPayRecipientName = obj.optString("promptPayRecipientName", "นายวรากร ไฮ้สุวรรณ์")
                    .ifBlank { "นายวรากร ไฮ้สุวรรณ์" },
                autoSlipVerify = obj.optBoolean("autoSlipVerify", false)
            )
        } catch (_: Exception) {
            PaymentConfig()
        }
    }

    fun createStripePromptPay(
        appId: String,
        buyerEmail: String,
        buyerName: String
    ): Result<PromptPayQrInfo> {
        val payload = JSONObject().apply {
            put("appId", appId)
            put("buyerEmail", buyerEmail.trim().lowercase())
            put("buyerName", buyerName.trim().ifBlank { "Shenall User" })
        }
        val res = executeHttp(
            "$activeBaseUrl/api/payments/stripe/promptpay",
            method = "POST",
            jsonBody = payload.toString()
        )
        return try {
            val obj = JSONObject(res.body)
            if (res.code in 200..299 && obj.optBoolean("alreadyOwned", false)) {
                return Result.success(
                    PromptPayQrInfo(
                        appId = appId,
                        appName = "",
                        amount = 0.0,
                        promptPayId = "",
                        promptPayName = "Shenall Store · Stripe",
                        autoSlipVerify = true,
                        qrDataUrl = "",
                        paymentIntentId = "ALREADY_OWNED",
                        provider = "stripe"
                    )
                )
            }
            val qr = obj.optString("qrDataUrl", "")
            val piId = obj.optString("paymentIntentId", "")
            if (res.code in 200..299 && qr.isNotBlank() && piId.isNotBlank()) {
                Result.success(
                    PromptPayQrInfo(
                        appId = obj.optString("appId", appId),
                        appName = obj.optString("appName", ""),
                        amount = obj.optDouble("amount", 0.0),
                        promptPayId = "",
                        promptPayName = "Shenall Store · Stripe PromptPay",
                        autoSlipVerify = true,
                        qrDataUrl = qr,
                        paymentIntentId = piId,
                        provider = "stripe",
                        recipientName = obj.optString("recipientName", "STRIPE PAYMENTS (THAILAND) LTD")
                            .ifBlank { "STRIPE PAYMENTS (THAILAND) LTD" }
                    )
                )
            } else {
                val belowMin = obj.optBoolean("belowStripeMinimum", false)
                val msg = obj.optString("error", "สร้าง QR PromptPay ผ่าน Stripe ไม่สำเร็จ")
                if (belowMin) {
                    Result.success(
                        PromptPayQrInfo(
                            appId = appId,
                            appName = "",
                            amount = 0.0,
                            promptPayId = "",
                            promptPayName = "",
                            autoSlipVerify = false,
                            qrDataUrl = "",
                            paymentIntentId = "",
                            provider = "promptpay_slip",
                            belowStripeMinimum = true
                        )
                    )
                } else {
                    Result.failure(IllegalStateException(msg))
                }
            }
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    fun fetchStripePaymentStatus(paymentIntentId: String): Result<StripePaymentStatus> {
        val cleanId = paymentIntentId.trim()
        if (cleanId.isBlank()) return Result.failure(IllegalArgumentException("Invalid paymentIntentId"))
        val res = executeHttp("$activeBaseUrl/api/payments/stripe/status/${Uri.encode(cleanId)}")
        return try {
            val obj = JSONObject(res.body)
            if (res.code in 200..299) {
                Result.success(
                    StripePaymentStatus(
                        paymentIntentId = obj.optString("paymentIntentId", cleanId),
                        status = obj.optString("status", "pending").trim().lowercase(),
                        downloadUrl = obj.optString("downloadUrl", "")
                    )
                )
            } else {
                Result.failure(IllegalStateException(obj.optString("error", "ไม่สามารถตรวจสอบสถานะ Stripe ได้")))
            }
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    fun fetchPromptPayQr(appId: String): Result<PromptPayQrInfo> {
        val res = executeHttp("$activeBaseUrl/api/payments/promptpay-qr?appId=${Uri.encode(appId)}")
        return try {
            val obj = JSONObject(res.body)
            if (res.code in 200..299 && obj.optString("qrDataUrl", "").isNotBlank()) {
                Result.success(
                    PromptPayQrInfo(
                        appId = obj.optString("appId", appId),
                        appName = obj.optString("appName", ""),
                        amount = obj.optDouble("amount", 0.0),
                        promptPayId = obj.optString("promptPayId", ""),
                        promptPayName = obj.optString("promptPayName", "Shenall Store"),
                        autoSlipVerify = obj.optBoolean("autoSlipVerify", false),
                        qrDataUrl = obj.optString("qrDataUrl", ""),
                        recipientName = obj.optString("recipientName", "นายวรากร ไฮ้สุวรรณ์")
                            .ifBlank { "นายวรากร ไฮ้สุวรรณ์" }
                    )
                )
            } else {
                Result.failure(IllegalStateException(obj.optString("error", "ร้านค้ายังไม่ได้ตั้งค่า PromptPay")))
            }
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    fun createPaymentSession(
        appId: String,
        buyerEmail: String,
        buyerName: String
    ): Result<PaymentSessionInfo> {
        val payload = JSONObject().apply {
            put("appId", appId)
            put("buyerEmail", buyerEmail.trim().lowercase())
            put("buyerName", buyerName.trim().ifBlank { "Shenall User" })
        }
        val res = executeHttp(
            "$activeBaseUrl/api/payments/session",
            method = "POST",
            jsonBody = payload.toString()
        )
        return try {
            val obj = JSONObject(res.body)
            val sid = obj.optString("sessionId", "")
            val qr = obj.optString("uploadQrDataUrl", "")
            if (res.code in 200..299 && sid.isNotBlank() && qr.isNotBlank()) {
                Result.success(
                    PaymentSessionInfo(
                        sessionId = sid,
                        status = obj.optString("status", "awaiting_slip"),
                        uploadUrl = obj.optString("uploadUrl", ""),
                        uploadQrDataUrl = qr,
                        expiresAt = obj.optString("expiresAt", "")
                    )
                )
            } else {
                Result.failure(IllegalStateException(obj.optString("error", "ไม่สามารถสร้างลิงก์ส่งสลิปได้")))
            }
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    fun fetchPaymentSessionStatus(sessionId: String): Result<PaymentSessionInfo> {
        val cleanId = sessionId.trim()
        if (cleanId.isBlank()) return Result.failure(IllegalArgumentException("Invalid session"))
        val res = executeHttp("$activeBaseUrl/api/payments/session/${Uri.encode(cleanId)}")
        return try {
            val obj = JSONObject(res.body)
            if (res.code in 200..299 && obj.optString("sessionId", "").isNotBlank()) {
                Result.success(
                    PaymentSessionInfo(
                        sessionId = obj.optString("sessionId", cleanId),
                        status = obj.optString("status", "awaiting_slip").trim().lowercase(),
                        uploadUrl = "",
                        uploadQrDataUrl = "",
                        expiresAt = obj.optString("expiresAt", ""),
                        expired = obj.optBoolean("expired", false),
                        downloadUrl = obj.optString("downloadUrl", "")
                    )
                )
            } else {
                Result.failure(IllegalStateException(obj.optString("error", "ไม่สามารถเช็คสถานะได้")))
            }
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    fun uploadSlipImage(uri: Uri): Result<String> {
        if (!activeBaseUrl.startsWith("https://")) {
            return Result.failure(IllegalStateException("ไม่พบเซิร์ฟเวอร์ HTTPS ที่ปลอดภัย"))
        }
        var conn: HttpURLConnection? = null
        return try {
            val mimeType = (context.contentResolver.getType(uri) ?: "image/jpeg").ifBlank { "image/jpeg" }
            val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                ?: return Result.failure(IllegalStateException("ไม่สามารถอ่านไฟล์รูปสลิปได้"))
            if (bytes.isEmpty() || bytes.size > 10 * 1024 * 1024) {
                return Result.failure(IllegalStateException("ไฟล์สลิปต้องมีขนาดไม่เกิน 10 MB"))
            }
            val ext = when {
                mimeType.contains("png", ignoreCase = true) -> "png"
                mimeType.contains("webp", ignoreCase = true) -> "webp"
                else -> "jpg"
            }
            val uploadUrl = "$activeBaseUrl/api/upload/proxy?filename=${Uri.encode("slip_${System.currentTimeMillis()}.$ext")}&contentType=${Uri.encode(mimeType)}"
            conn = (URL(uploadUrl).openConnection() as HttpURLConnection).apply {
                requestMethod = "PUT"
                doOutput = true
                connectTimeout = 12000
                readTimeout = 25000
                setRequestProperty("Content-Type", mimeType)
                setRequestProperty("Accept", "application/json")
                setRequestProperty("User-Agent", "ShenallNativeAndroid/${BuildConfig.VERSION_NAME}")
                setFixedLengthStreamingMode(bytes.size)
                outputStream.use { it.write(bytes) }
            }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val body = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
            val obj = JSONObject(body)
            val publicUrl = obj.optString("publicUrl", "")
            if (code in 200..299 && publicUrl.isNotBlank()) {
                Result.success(publicUrl)
            } else {
                Result.failure(IllegalStateException(obj.optString("error", "อัปโหลดสลิปไม่สำเร็จ")))
            }
        } catch (e: Exception) {
            Result.failure(e)
        } finally {
            conn?.disconnect()
        }
    }

    fun submitPromptPaySlip(
        appId: String,
        buyerEmail: String,
        buyerName: String,
        slipUrl: String
    ): Result<PurchaseRecord> {
        val payload = JSONObject().apply {
            put("appId", appId)
            put("buyerEmail", buyerEmail.trim().lowercase())
            put("buyerName", buyerName.trim().ifBlank { "Shenall User" })
            put("slipUrl", slipUrl)
        }
        val res = executeHttp(
            "$activeBaseUrl/api/purchases/promptpay-slip",
            method = "POST",
            jsonBody = payload.toString()
        )
        return try {
            val obj = JSONObject(res.body)
            if (res.code in 200..299 && obj.optBoolean("success", false)) {
                val pObj = obj.optJSONObject("purchase")
                val status = obj.optString("status", pObj?.optString("status", "pending_verification") ?: "pending_verification")
                Result.success(
                    PurchaseRecord(
                        id = pObj?.optString("id", "") ?: "",
                        appId = pObj?.optString("appId", appId) ?: appId,
                        appName = pObj?.optString("appName", "") ?: "",
                        packageName = pObj?.optString("packageName", "") ?: "",
                        amount = pObj?.optDouble("amount", 0.0) ?: 0.0,
                        paymentMethod = pObj?.optString("paymentMethod", "PromptPay QR") ?: "PromptPay QR",
                        purchasedAt = pObj?.optString("purchasedAt", "") ?: "",
                        status = status,
                        slipUrl = slipUrl
                    )
                )
            } else {
                Result.failure(IllegalStateException(obj.optString("error", "ตรวจสอบสลิปไม่สำเร็จ")))
            }
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    fun resolveAuthorizedDownloadUrl(appId: String, email: String, arch: String): Result<String> {
        val res = executeHttp(
            "$activeBaseUrl/api/apps/${Uri.encode(appId)}/download-url?email=${Uri.encode(email.trim().lowercase())}&arch=${Uri.encode(arch)}"
        )
        return try {
            val obj = JSONObject(res.body)
            if (res.code in 200..299 && obj.optString("url", "").isNotBlank()) {
                Result.success(obj.optString("url"))
            } else {
                Result.failure(IllegalStateException(obj.optString("error", "กรุณาชำระเงินก่อนดาวน์โหลด")))
            }
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    private fun parseAppsJson(raw: String): List<StoreApp> {
        return try {
            val arr = JSONArray(raw)
            val list = mutableListOf<StoreApp>()
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val status = obj.optString("status", "approved")
                if (status != "approved" && status.isNotBlank()) continue

                val screenshots = mutableListOf<String>()
                val ssArr = obj.optJSONArray("screenshotUrls")
                if (ssArr != null) {
                    for (j in 0 until ssArr.length()) {
                        val s = ssArr.optString(j, "").trim()
                        if (s.isNotBlank()) screenshots.add(s)
                    }
                }

                val archList = mutableListOf<ArchVariant>()
                val dlObj = obj.optJSONObject("downloads")
                if (dlObj != null) {
                    listOf(
                        "arm64" to "64-bit",
                        "arm32" to "32-bit",
                        "emu" to "x86 Emu"
                    ).forEach { (key, label) ->
                        val item = dlObj.optJSONObject(key)
                        val url = item?.optString("url", "") ?: ""
                        if (url.isNotBlank()) {
                            archList.add(
                                ArchVariant(
                                    key = key,
                                    label = label,
                                    url = url,
                                    size = item?.optString("size", obj.optString("size", "0 MB")) ?: "0 MB"
                                )
                            )
                        }
                    }
                }

                list.add(
                    StoreApp(
                        id = obj.optString("id", "app-$i"),
                        name = obj.optString("name", "แอปพลิเคชัน"),
                        packageName = obj.optString("package", "com.shenall.app"),
                        developer = obj.optString("developer", "Shenall Developer"),
                        developerEmail = obj.optString("developerEmail", ""),
                        category = obj.optString("category", "แอปพลิเคชัน"),
                        subCategory = obj.optString("subCategory", ""),
                        icon = obj.optString("icon", "📱"),
                        iconUrl = obj.optString("iconUrl", ""),
                        screenshotUrls = screenshots,
                        apkUrl = obj.optString("apkUrl", ""),
                        size = obj.optString("size", "0 MB"),
                        rating = obj.optString("rating", "4.8"),
                        downloadCount = obj.optLong("downloadCount", 0L),
                        reviewCount = obj.optInt("reviewCount", 0),
                        status = status,
                        description = obj.optString("description", ""),
                        shortDescription = obj.optString("shortDescription", ""),
                        fullDescription = obj.optString("fullDescription", ""),
                        version = obj.optString("version", "1.0.0"),
                        androidVersion = obj.optString("androidVersion", "8.0 ขึ้นไป"),
                        bgClass = obj.optString("bgClass", ""),
                        priceType = obj.optString("priceType", "free").trim().lowercase(),
                        price = obj.optDouble("price", Double.NaN).let { d ->
                            if (!d.isNaN()) d else obj.optString("price", "0").trim().toDoubleOrNull() ?: 0.0
                        }.coerceAtLeast(0.0),
                        isPurchased = obj.optBoolean("isPurchased", false),
                        timestamp = obj.optString("timestamp", ""),
                        archVariants = archList
                    )
                )
            }
            list
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun fetchReviews(appId: String): List<AppReview> {
        val res = executeHttp("${activeBaseUrl}/api/apps/${Uri.encode(appId)}/reviews")
        if (res.code != 200) return emptyList()
        return try {
            val obj = JSONObject(res.body)
            val arr = obj.optJSONArray("reviews") ?: return emptyList()
            val out = mutableListOf<AppReview>()
            for (i in 0 until arr.length()) {
                val r = arr.optJSONObject(i) ?: continue
                out.add(
                    AppReview(
                        id = r.optString("id", "rev-$i"),
                        author = r.optString("author", "ผู้ใช้งาน"),
                        rating = r.optInt("rating", 5).coerceIn(1, 5),
                        text = r.optString("text", ""),
                        createdAt = r.optString("createdAt", "")
                    )
                )
            }
            out
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun postReview(appId: String, rating: Int, author: String, text: String): Pair<String, Int>? {
        val payload = JSONObject().apply {
            put("rating", rating)
            put("author", author.ifBlank { "ผู้ใช้งาน Shenall" })
            put("text", text)
        }
        val res = executeHttp(
            "${activeBaseUrl}/api/apps/${Uri.encode(appId)}/reviews",
            method = "POST",
            jsonBody = payload.toString()
        )
        if (res.code !in 200..299) return null
        return try {
            val obj = JSONObject(res.body)
            Pair(obj.optString("rating", "$rating.0"), obj.optInt("reviewCount", 1))
        } catch (_: Exception) {
            null
        }
    }

    fun trackDownload(appId: String) {
        val payload = JSONObject().apply { put("channel", "app") }
        executeHttp(
            "${activeBaseUrl}/api/apps/${Uri.encode(appId)}/track-download",
            method = "POST",
            jsonBody = payload.toString()
        )
    }

    fun submitReport(appId: String, appName: String, reason: String, reporterEmail: String): Boolean {
        val payload = JSONObject().apply {
            put("appId", appId)
            put("appName", appName)
            put("reason", reason)
            put("reporterEmail", reporterEmail.ifBlank { "android-user@shenall.store" })
        }
        val res = executeHttp("${activeBaseUrl}/api/reports", method = "POST", jsonBody = payload.toString())
        return res.code in 200..299
    }

    fun fetchDeveloperProfile(email: String): DeveloperProfile? {
        if (email.isBlank() || email == "guest@shenall.store") return null
        val res = executeHttp("${activeBaseUrl}/api/developers/${Uri.encode(email)}")
        if (res.code != 200) return null
        return try {
            val obj = JSONObject(res.body)
            DeveloperProfile(
                email = obj.optString("email", email),
                brandName = obj.optString("brandName", "Shenall Studio"),
                accountType = obj.optString("accountType", "บุคคลทั่วไป"),
                website = obj.optString("website", ""),
                logoUrl = obj.optString("logoUrl", "")
            )
        } catch (_: Exception) {
            null
        }
    }

    fun syncUserProfile(user: UserSession) {
        val payload = JSONObject().apply {
            put("email", user.email)
            put("name", user.name)
            put("avatar", user.avatar)
        }
        executeHttp("${activeBaseUrl}/api/users/sync", method = "POST", jsonBody = payload.toString())
    }

    // --- VeloID Native OAuth PKCE (S256) ---

    private fun randomUrlSafe(byteCount: Int): String {
        val bytes = ByteArray(byteCount)
        SecureRandom().nextBytes(bytes)
        return Base64.encodeToString(bytes, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
    }

    private fun sha256Base64Url(input: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(input.toByteArray(Charsets.UTF_8))
        return Base64.encodeToString(digest, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
    }

    private data class VeloIdConfig(
        val clientId: String,
        val authorizationEndpoint: String,
        val tokenEndpoint: String,
        val userinfoEndpoint: String
    )

    private fun resolveVeloIdConfig(): VeloIdConfig {
        var clientId = DEFAULT_VELOID_CLIENT_ID
        var origin = DEFAULT_VELOID_ORIGIN
        var discoveryUrl = "$DEFAULT_VELOID_ORIGIN/.well-known/openid-configuration"

        if (!isStaticHostingBase(activeBaseUrl)) {
            val cfgRes = executeHttp("${activeBaseUrl}/api/oauth/config")
            if (cfgRes.code == 200) {
                try {
                    val obj = JSONObject(cfgRes.body)
                    obj.optString("veloidClientId", "").takeIf { it.isNotBlank() && it != "vid_cde3d8011ceccd0f" }?.let { clientId = it }
                    obj.optString("veloidOrigin", "").takeIf { it.startsWith("http") }?.let { origin = it }
                    obj.optString("veloidDiscoveryUrl", "").takeIf { it.startsWith("http") }?.let { discoveryUrl = it }
                } catch (_: Exception) {
                    // Use defaults
                }
            }
        }

        var authEndpoint = "$origin/authorize"
        var tokenEndpoint = "$origin/api/oauth/token"
        var userinfoEndpoint = "$origin/api/oauth/userinfo"

        val discRes = executeHttp(discoveryUrl)
        if (discRes.code == 200) {
            try {
                val d = JSONObject(discRes.body)
                d.optString("authorization_endpoint", "").takeIf { it.startsWith("http") }?.let { authEndpoint = it }
                d.optString("token_endpoint", "").takeIf { it.startsWith("http") }?.let { tokenEndpoint = it }
                d.optString("userinfo_endpoint", "").takeIf { it.startsWith("http") }?.let { userinfoEndpoint = it }
            } catch (_: Exception) {
                // Use standard paths
            }
        }

        return VeloIdConfig(clientId, authEndpoint, tokenEndpoint, userinfoEndpoint)
    }

    fun buildVeloIdAuthorizeUrl(): String {
        val cfg = resolveVeloIdConfig()
        val verifier = randomUrlSafe(48)
        val challenge = sha256Base64Url(verifier)
        val state = randomUrlSafe(18)
        val nonce = randomUrlSafe(18)

        val txObj = JSONObject().apply {
            put("codeVerifier", verifier)
            put("state", state)
            put("nonce", nonce)
            put("redirectUri", NATIVE_REDIRECT_URI)
            put("createdAt", System.currentTimeMillis())
        }
        prefs.edit().putString(KEY_PKCE_TX, txObj.toString()).apply()

        fun enc(v: String) = URLEncoder.encode(v, "UTF-8")
        return "${cfg.authorizationEndpoint}?" +
            "client_id=${enc(cfg.clientId)}" +
            "&redirect_uri=${enc(NATIVE_REDIRECT_URI)}" +
            "&response_type=code" +
            "&scope=${enc("openid profile email phone")}" +
            "&state=${enc(state)}" +
            "&nonce=${enc(nonce)}" +
            "&code_challenge=${enc(challenge)}" +
            "&code_challenge_method=S256"
    }

    fun completeVeloIdCallback(code: String, state: String, error: String): Result<UserSession> {
        if (error.isNotBlank()) {
            prefs.edit().remove(KEY_PKCE_TX).apply()
            return Result.failure(IllegalStateException("VeloID ปฏิเสธการเข้าสู่ระบบ: $error"))
        }
        val rawTx = prefs.getString(KEY_PKCE_TX, null)
            ?: return Result.failure(IllegalStateException("ไม่พบเซสชันการเข้าสู่ระบบ กรุณาลองใหม่"))

        return try {
            val tx = JSONObject(rawTx)
            val savedState = tx.optString("state", "")
            val verifier = tx.optString("codeVerifier", "")
            val savedRedirectUri = tx.optString("redirectUri", NATIVE_REDIRECT_URI).ifBlank { NATIVE_REDIRECT_URI }
            prefs.edit().remove(KEY_PKCE_TX).apply()

            if (state.isNotBlank() && savedState.isNotBlank() && state != savedState) {
                return Result.failure(IllegalStateException("ค่า State ไม่ตรงกัน (ความปลอดภัยไม่ผ่าน)"))
            }
            if (code.isBlank()) {
                return Result.failure(IllegalStateException("ไม่ได้รับรหัสยืนยัน (code) จาก VeloID"))
            }

            // 1. Direct Public PKCE (S256) exchange with VeloID (no static-host backend required)
            val cfg = resolveVeloIdConfig()
            fun enc(v: String) = URLEncoder.encode(v, "UTF-8")
            val formBody =
                "grant_type=authorization_code" +
                    "&code=${enc(code)}" +
                    "&redirect_uri=${enc(savedRedirectUri)}" +
                    "&client_id=${enc(cfg.clientId)}" +
                    "&code_verifier=${enc(verifier)}"

            val tokenRes = executeHttp(
                urlStr = cfg.tokenEndpoint,
                method = "POST",
                rawBody = formBody,
                contentType = "application/x-www-form-urlencoded"
            )

            var mergedClaims = JSONObject()
            var directOk = false
            var directErrMsg: String? = null

            if (tokenRes.code in 200..299 && tokenRes.body.trimStart().startsWith("{")) {
                val tokenObj = JSONObject(tokenRes.body)
                val idToken = tokenObj.optString("id_token", "")
                val accessToken = tokenObj.optString("access_token", "")

                if (idToken.isNotBlank()) {
                    decodeJwtPayload(idToken)?.let { jwt ->
                        val keys = jwt.keys()
                        while (keys.hasNext()) {
                            val k = keys.next()
                            mergedClaims.put(k, jwt.opt(k))
                        }
                    }
                }

                if (accessToken.isNotBlank()) {
                    val uiRes = executeHttp(
                        urlStr = cfg.userinfoEndpoint,
                        method = "GET",
                        bearerToken = accessToken
                    )
                    if (uiRes.code in 200..299 && uiRes.body.trimStart().startsWith("{")) {
                        val uiObj = JSONObject(uiRes.body)
                        val keys = uiObj.keys()
                        while (keys.hasNext()) {
                            val k = keys.next()
                            mergedClaims.put(k, uiObj.opt(k))
                        }
                    }
                }

                directOk = mergedClaims.optString("sub", "").isNotBlank() ||
                    mergedClaims.optString("id", "").isNotBlank() ||
                    mergedClaims.optString("email", "").isNotBlank()
            } else {
                directErrMsg = try {
                    val errObj = JSONObject(tokenRes.body)
                    errObj.optString("error_description", "").ifBlank { errObj.optString("error", "") }.ifBlank { null }
                } catch (_: Exception) {
                    null
                }
            }

            if (directOk) {
                val sub = mergedClaims.optString("sub", "").ifBlank { mergedClaims.optString("id", "") }
                val rawEmail = mergedClaims.optString("email", "").trim().lowercase()
                val email = rawEmail.ifBlank { "${sub.replace(Regex("[^a-zA-Z0-9._-]"), "_")}@veloid.user" }
                val name = mergedClaims.optString("name", "")
                    .ifBlank { mergedClaims.optString("preferred_username", "") }
                    .ifBlank { mergedClaims.optString("nickname", "") }
                    .ifBlank { email.substringBefore("@").ifBlank { "ผู้ใช้งาน VeloID" } }
                val avatar = mergedClaims.optString("picture", "").ifBlank { mergedClaims.optString("avatar", "") }
                val user = UserSession(
                    email = email,
                    name = name,
                    avatar = if (avatar.startsWith("https://") || avatar.startsWith("http://")) avatar else "",
                    provider = "veloid",
                    sub = sub
                )
                saveUserSession(user)
                if (!isStaticHostingBase(activeBaseUrl)) {
                    try {
                        syncUserProfile(user)
                    } catch (_: Exception) {
                        // Best-effort sync only
                    }
                }
                return Result.success(user)
            }

            // 2. Fallback to backend session endpoint only when activeBaseUrl is NOT static hosting
            if (!isStaticHostingBase(activeBaseUrl)) {
                val payload = JSONObject().apply {
                    put("provider", "veloid")
                    put("code", code)
                    put("codeVerifier", verifier)
                    put("redirectUri", savedRedirectUri)
                }
                val res = executeHttp(
                    "${activeBaseUrl}/api/oauth/veloid/session",
                    method = "POST",
                    jsonBody = payload.toString()
                )
                if (res.code in 200..299 && res.body.trimStart().startsWith("{")) {
                    val data = JSONObject(res.body)
                    val uObj = data.optJSONObject("user")
                    if (uObj != null) {
                        val user = UserSession(
                            email = uObj.optString("email", ""),
                            name = uObj.optString("name", "ผู้ใช้งาน VeloID"),
                            avatar = uObj.optString("avatar", ""),
                            provider = uObj.optString("provider", "veloid"),
                            sub = uObj.optString("sub", "")
                        )
                        saveUserSession(user)
                        return Result.success(user)
                    }
                }
            }

            val finalMsg = directErrMsg ?: "ไม่สามารถแลกเปลี่ยนโทเค็นกับ VeloID ได้ (HTTP ${tokenRes.code})"
            Result.failure(IllegalStateException(finalMsg))
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    // --- Native PackageManager & APK Downloader ---

    fun getInstalledPackagesMap(): Map<String, String> {
        val map = mutableMapOf<String, String>()
        try {
            val packages = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                context.packageManager.getInstalledPackages(PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                context.packageManager.getInstalledPackages(0)
            }
            for (info in packages) {
                map[info.packageName] = info.versionName ?: "1.0.0"
            }
        } catch (_: Exception) {
            // Ignore restricted queries
        }
        return map
    }

    fun launchInstalledApp(packageName: String): Boolean {
        return try {
            val launchIntent = context.packageManager.getLaunchIntentForPackage(packageName) ?: return false
            launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(launchIntent)
            true
        } catch (_: Exception) {
            false
        }
    }

    fun downloadApk(
        rawUrl: String,
        appTitle: String,
        packageName: String = "",
        isCancelled: () -> Boolean = { false },
        onProgress: (Int, String) -> Unit
    ): Result<File> {
        val resolvedUrl = resolveAssetUrl(rawUrl)
        if (resolvedUrl.isBlank() || resolvedUrl.startsWith("#") || !resolvedUrl.startsWith("https://")) {
            return Result.failure(IllegalArgumentException("ไม่พบลิงก์ดาวน์โหลดที่ปลอดภัย (HTTPS)"))
        }
        var conn: HttpURLConnection? = null
        var outFile: File? = null
        return try {
            if (isCancelled()) {
                return Result.failure(java.util.concurrent.CancellationException("ยกเลิกการดาวน์โหลดแล้ว"))
            }
            onProgress(5, "กำลังเชื่อมต่อไฟล์ APK...")
            val apkDir = File(context.cacheDir, "apks").apply { mkdirs() }
            val rawKey = packageName.trim().ifBlank { appTitle.trim() }
            val safeKey = rawKey.replace(Regex("[^a-zA-Z0-9._-]"), "_").trim('_').ifBlank {
                "shenall_${rawKey.hashCode().toUInt().toString(16)}"
            }
            apkDir.listFiles()?.forEach { existing ->
                if (existing.isFile && (existing.name == "$safeKey.apk" || existing.name.startsWith("${safeKey}_"))) {
                    existing.delete()
                }
            }
            val targetFile = File(apkDir, "$safeKey.apk")
            outFile = targetFile

            conn = (URL(resolvedUrl).openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = true
                connectTimeout = 15000
                readTimeout = 30000
                setRequestProperty("User-Agent", "ShenallNativeAndroid/${BuildConfig.VERSION_NAME}")
            }
            conn.connect()

            if (conn.responseCode !in 200..299) {
                val errMsg = if (conn.responseCode == 404) {
                    "ไม่พบไฟล์ APK บนเซิร์ฟเวอร์ (HTTP 404) กรุณาให้ผู้พัฒนาอัปโหลดไฟล์แอปนี้ใหม่อีกครั้ง"
                } else {
                    "ดาวน์โหลดไม่สำเร็จ (HTTP ${conn.responseCode})"
                }
                return Result.failure(IllegalStateException(errMsg))
            }

            val totalBytes = conn.contentLengthLong
            var downloaded = 0L
            var lastPct = 5

            conn.inputStream.use { input ->
                FileOutputStream(targetFile).use { output ->
                    val buf = ByteArray(16 * 1024)
                    while (true) {
                        if (isCancelled()) {
                            throw java.util.concurrent.CancellationException("ยกเลิกการดาวน์โหลดแล้ว")
                        }
                        val read = input.read(buf)
                        if (read <= 0) break
                        output.write(buf, 0, read)
                        downloaded += read
                        if (totalBytes > 0L) {
                            val pct = ((downloaded * 94) / totalBytes).toInt().coerceIn(6, 98)
                            if (pct >= lastPct + 2) {
                                lastPct = pct
                                val dlMb = String.format("%.1f", downloaded / (1024.0 * 1024.0))
                                val totMb = String.format("%.1f", totalBytes / (1024.0 * 1024.0))
                                onProgress(pct, "กำลังดาวน์โหลด $dlMb / $totMb MB ($pct%)")
                            }
                        } else if (downloaded / (512 * 1024) > lastPct) {
                            lastPct = (downloaded / (512 * 1024)).toInt().coerceAtMost(95)
                            val dlMb = String.format("%.1f", downloaded / (1024.0 * 1024.0))
                            onProgress(lastPct.coerceIn(10, 95), "กำลังดาวน์โหลด $dlMb MB...")
                        }
                    }
                }
            }
            onProgress(100, "ดาวน์โหลดเสร็จสิ้น พร้อมติดตั้ง!")
            Result.success(targetFile)
        } catch (e: Exception) {
            try {
                outFile?.delete()
            } catch (_: Exception) {
            }
            Result.failure(e)
        } finally {
            conn?.disconnect()
        }
    }
}
