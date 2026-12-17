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
import com.shenall.store.model.StoreApp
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
        private const val KEY_CUSTOM_BASE_URL = "custom_base_url"
        private const val KEY_AISTUDIO_COOKIE = "aistudio_cookie"
        private const val KEY_CACHED_APPS = "cached_apps_json"
        private const val KEY_DARK_MODE = "dark_mode"
        private const val KEY_NOTIFICATIONS = "notifications_enabled"
        private const val KEY_USER_SESSION = "user_session_json"
        private const val KEY_PKCE_TX = "veloid_pkce_tx"
        private const val DEFAULT_VELOID_CLIENT_ID = "vid_cde3d8011ceccd0f"
        private const val DEFAULT_VELOID_ORIGIN = "https://ais-dev-fkqrtcavactaddxulpvsgx-74288553499.asia-southeast1.run.app"
        const val NATIVE_REDIRECT_URI = "myapp://auth/callback"
    }

    data class FetchAppsResult(
        val apps: List<StoreApp>,
        val syncStatus: SyncStatus,
        val activeBaseUrl: String
    )

    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    @Volatile
    var activeBaseUrl: String = getCustomBaseUrl() ?: BuildConfig.PRE_BASE_URL
        private set

    fun isDarkMode(): Boolean = prefs.getBoolean(KEY_DARK_MODE, false)

    fun setDarkMode(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_DARK_MODE, enabled).apply()
    }

    fun isNotificationsEnabled(): Boolean = prefs.getBoolean(KEY_NOTIFICATIONS, true)

    fun setNotificationsEnabled(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_NOTIFICATIONS, enabled).apply()
    }

    fun getCustomBaseUrl(): String? {
        return prefs.getString(KEY_CUSTOM_BASE_URL, null)
            ?.trim()
            ?.trimEnd('/')
            ?.takeIf { it.startsWith("http://") || it.startsWith("https://") }
    }

    fun setCustomBaseUrl(rawUrl: String?) {
        val clean = rawUrl?.trim()?.trimEnd('/')
        if (clean.isNullOrBlank()) {
            prefs.edit().remove(KEY_CUSTOM_BASE_URL).apply()
            activeBaseUrl = BuildConfig.PRE_BASE_URL
        } else {
            val withScheme = if (clean.startsWith("http://") || clean.startsWith("https://")) clean else "https://$clean"
            prefs.edit().putString(KEY_CUSTOM_BASE_URL, withScheme).apply()
            activeBaseUrl = withScheme
        }
    }

    fun getAiStudioCookie(): String = prefs.getString(KEY_AISTUDIO_COOKIE, "") ?: ""

    fun setAiStudioCookie(cookie: String) {
        prefs.edit().putString(KEY_AISTUDIO_COOKIE, cookie).apply()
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

    fun resolveAssetUrl(raw: String): String {
        val clean = raw.trim()
        if (clean.isBlank()) return ""
        if (clean.startsWith("http://") || clean.startsWith("https://") || clean.startsWith("data:")) {
            return clean
        }
        val base = activeBaseUrl.trimEnd('/')
        val path = if (clean.startsWith("/")) clean else "/$clean"
        return "$base$path"
    }

    fun cookieForUrl(url: String): String {
        val cookie = getAiStudioCookie()
        if (cookie.isBlank()) return ""
        return if (url.startsWith(BuildConfig.DEV_BASE_URL) || url.startsWith(activeBaseUrl)) cookie else ""
    }

    private fun candidateBaseUrls(): List<String> {
        val list = linkedSetOf<String>()
        getCustomBaseUrl()?.let { list.add(it) }
        list.add(BuildConfig.PRE_BASE_URL.trimEnd('/'))
        list.add(BuildConfig.DEV_BASE_URL.trimEnd('/'))
        return list.toList()
    }

    private data class HttpResult(val code: Int, val body: String)

    private fun executeHttp(
        urlStr: String,
        method: String = "GET",
        jsonBody: String? = null
    ): HttpResult {
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                requestMethod = method
                instanceFollowRedirects = false
                connectTimeout = 7000
                readTimeout = 10000
                setRequestProperty("Accept", "application/json")
                setRequestProperty("User-Agent", "ShenallNativeAndroid/${BuildConfig.VERSION_NAME}")
                val cookie = cookieForUrl(urlStr)
                if (cookie.isNotBlank()) {
                    setRequestProperty("Cookie", cookie)
                }
                if (jsonBody != null) {
                    doOutput = true
                    setRequestProperty("Content-Type", "application/json; charset=UTF-8")
                    outputStream.use { it.write(jsonBody.toByteArray(Charsets.UTF_8)) }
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

    fun fetchStoreApps(): FetchAppsResult {
        var sawDevAuthGate = false

        for (base in candidateBaseUrls()) {
            val res = executeHttp("$base/api/apps")
            if (res.code == 200 && res.body.trimStart().startsWith("[")) {
                val parsed = parseAppsJson(res.body)
                if (parsed.isNotEmpty()) {
                    activeBaseUrl = base
                    prefs.edit().putString(KEY_CACHED_APPS, res.body).apply()
                    return FetchAppsResult(parsed, SyncStatus.LIVE_SYNCED, base)
                }
            } else if ((res.code in 300..399 || res.code == 401 || res.code == 403) && base == BuildConfig.DEV_BASE_URL.trimEnd('/')) {
                sawDevAuthGate = true
            }
        }

        if (sawDevAuthGate && getCustomBaseUrl() == null) {
            activeBaseUrl = BuildConfig.DEV_BASE_URL.trimEnd('/')
        }
        val cachedRaw = prefs.getString(KEY_CACHED_APPS, null)
        val cachedApps = if (!cachedRaw.isNullOrBlank()) parseAppsJson(cachedRaw) else emptyList()
        val fallbackApps = cachedApps.ifEmpty { loadBundledSeedApps() }
        val status = if (sawDevAuthGate) SyncStatus.NEEDS_DEV_AUTH else SyncStatus.OFFLINE_CACHE
        return FetchAppsResult(fallbackApps, status, activeBaseUrl)
    }

    private fun loadBundledSeedApps(): List<StoreApp> {
        return try {
            val raw = context.assets.open("store_seed.json").bufferedReader(Charsets.UTF_8).use { it.readText() }
            parseAppsJson(raw)
        } catch (_: Exception) {
            emptyList()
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
                        priceType = obj.optString("priceType", "free"),
                        price = obj.optDouble("price", 0.0),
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

        val cfgRes = executeHttp("${activeBaseUrl}/api/oauth/config")
        if (cfgRes.code == 200) {
            try {
                val obj = JSONObject(cfgRes.body)
                obj.optString("veloidClientId", "").takeIf { it.isNotBlank() }?.let { clientId = it }
                obj.optString("veloidOrigin", "").takeIf { it.startsWith("http") }?.let { origin = it }
                obj.optString("veloidDiscoveryUrl", "").takeIf { it.startsWith("http") }?.let { discoveryUrl = it }
            } catch (_: Exception) {
                // Use defaults
            }
        }

        var authEndpoint = "$origin/authorize"
        var tokenEndpoint = "$origin/token"
        var userinfoEndpoint = "$origin/userinfo"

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
            prefs.edit().remove(KEY_PKCE_TX).apply()

            if (state.isNotBlank() && savedState.isNotBlank() && state != savedState) {
                return Result.failure(IllegalStateException("ค่า State ไม่ตรงกัน (ความปลอดภัยไม่ผ่าน)"))
            }

            val payload = JSONObject().apply {
                put("provider", "veloid")
                put("code", code)
                put("codeVerifier", verifier)
                put("redirectUri", NATIVE_REDIRECT_URI)
            }
            val res = executeHttp(
                "${activeBaseUrl}/api/oauth/veloid/session",
                method = "POST",
                jsonBody = payload.toString()
            )
            if (res.code !in 200..299) {
                val msg = try {
                    JSONObject(res.body).optString("error", "ไม่สามารถยืนยันตัวตนกับ VeloID ได้")
                } catch (_: Exception) {
                    "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ยืนยันตัวตนได้ (HTTP ${res.code})"
                }
                return Result.failure(IllegalStateException(msg))
            }

            val data = JSONObject(res.body)
            val uObj = data.optJSONObject("user")
                ?: return Result.failure(IllegalStateException("ไม่พบข้อมูลผู้ใช้จาก VeloID"))

            val user = UserSession(
                email = uObj.optString("email", ""),
                name = uObj.optString("name", "ผู้ใช้งาน VeloID"),
                avatar = uObj.optString("avatar", ""),
                provider = uObj.optString("provider", "veloid"),
                sub = uObj.optString("sub", "")
            )
            saveUserSession(user)
            Result.success(user)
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
        onProgress: (Int, String) -> Unit
    ): Result<File> {
        val resolvedUrl = resolveAssetUrl(rawUrl)
        if (resolvedUrl.isBlank() || resolvedUrl.startsWith("#")) {
            return Result.failure(IllegalArgumentException("ยังไม่มีไฟล์ APK สำหรับแอปนี้"))
        }
        var conn: HttpURLConnection? = null
        return try {
            onProgress(5, "กำลังเชื่อมต่อไฟล์ APK...")
            val apkDir = File(context.cacheDir, "apks").apply { mkdirs() }
            val safeName = appTitle.replace(Regex("[^a-zA-Z0-9._-]"), "_").ifBlank { "shenall_app" }
            val outFile = File(apkDir, "${safeName}_${System.currentTimeMillis()}.apk")

            conn = (URL(resolvedUrl).openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = true
                connectTimeout = 15000
                readTimeout = 30000
                val cookie = cookieForUrl(resolvedUrl)
                if (cookie.isNotBlank()) {
                    setRequestProperty("Cookie", cookie)
                }
            }
            conn.connect()

            if (conn.responseCode !in 200..299) {
                return Result.failure(IllegalStateException("ดาวน์โหลดไม่สำเร็จ (HTTP ${conn.responseCode})"))
            }

            val totalBytes = conn.contentLengthLong.coerceAtLeast(1L)
            var downloaded = 0L
            var lastPct = 5

            conn.inputStream.use { input ->
                FileOutputStream(outFile).use { output ->
                    val buf = ByteArray(16 * 1024)
                    while (true) {
                        val read = input.read(buf)
                        if (read <= 0) break
                        output.write(buf, 0, read)
                        downloaded += read
                        val pct = ((downloaded * 90) / totalBytes).toInt().coerceIn(8, 96)
                        if (pct >= lastPct + 3) {
                            lastPct = pct
                            onProgress(pct, "กำลังดาวน์โหลดไฟล์ ($pct%)")
                        }
                    }
                }
            }
            onProgress(100, "ดาวน์โหลดเสร็จสิ้น พร้อมติดตั้ง!")
            Result.success(outFile)
        } catch (e: Exception) {
            Result.failure(e)
        } finally {
            conn?.disconnect()
        }
    }
}
