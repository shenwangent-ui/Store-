package com.shenall.store

import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.FileProvider
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var swipeRefresh: SwipeRefreshLayout
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var lastDownloadedApk: File? = null
    private var pendingInstallAfterPermission: File? = null
    private val downloadExecutor = Executors.newSingleThreadExecutor()

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val uris = if (result.resultCode == RESULT_OK && result.data != null) {
            result.data?.data?.let { arrayOf(it) }
                ?: WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
        } else {
            null
        }
        filePathCallback?.onReceiveValue(uris)
        filePathCallback = null
    }

    private val unknownSourcesLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) {
        val pendingFile = pendingInstallAfterPermission
        pendingInstallAfterPermission = null
        if (pendingFile != null && pendingFile.exists()) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || packageManager.canRequestPackageInstalls()) {
                launchApkInstaller(pendingFile)
            } else {
                notifyJsProgress(0, "กรุณาอนุญาตการติดตั้งแอปจากแหล่งนี้ก่อน", "error")
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        swipeRefresh = SwipeRefreshLayout(this).apply {
            setColorSchemeColors(0xFF059669.toInt())
        }

        webView = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.allowFileAccess = true
            settings.loadsImagesAutomatically = true
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            settings.setSupportMultipleWindows(true)
            settings.javaScriptCanOpenWindowsAutomatically = true
            settings.userAgentString = "${settings.userAgentString} ShenallAndroidApp/${BuildConfig.VERSION_NAME}"
            addJavascriptInterface(ShenallBridge(), "ShenallNative")
        }

        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true)

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val uri = request?.url ?: return false
                val scheme = uri.scheme?.lowercase() ?: ""

                if (scheme == "myapp" && uri.host == "auth" && uri.path == "/callback") {
                    forwardOAuthCallbackToWeb(uri)
                    return true
                }

                if (scheme == "http" || scheme == "https") {
                    val urlStr = uri.toString()
                    if (urlStr.endsWith(".apk", ignoreCase = true)) {
                        downloadAndInstallInternal(urlStr, "Shenall App")
                        return true
                    }
                    return false
                }

                return try {
                    startActivity(Intent(Intent.ACTION_VIEW, uri))
                    true
                } catch (_: Exception) {
                    true
                }
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                swipeRefresh.isRefreshing = false
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                this@MainActivity.filePathCallback?.onReceiveValue(null)
                this@MainActivity.filePathCallback = filePathCallback
                return try {
                    val intent = fileChooserParams?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "*/*"
                    }
                    fileChooserLauncher.launch(intent)
                    true
                } catch (_: Exception) {
                    this@MainActivity.filePathCallback = null
                    false
                }
            }
        }

        swipeRefresh.addView(webView)
        swipeRefresh.setOnRefreshListener { webView.reload() }
        setContentView(swipeRefresh)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })

        webView.loadUrl(BuildConfig.STORE_URL)
        handleIncomingIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleIncomingIntent(intent)
    }

    private fun handleIncomingIntent(intent: Intent?) {
        val data = intent?.data ?: return
        if (data.scheme == "myapp" && data.host == "auth" && data.path == "/callback") {
            forwardOAuthCallbackToWeb(data)
        }
    }

    private fun forwardOAuthCallbackToWeb(uri: Uri) {
        val code = JSONObject.quote(uri.getQueryParameter("code") ?: "")
        val state = JSONObject.quote(uri.getQueryParameter("state") ?: "")
        val error = JSONObject.quote(uri.getQueryParameter("error") ?: "")
        webView.post {
            webView.evaluateJavascript(
                "window.VeloIDAuth && window.VeloIDAuth.handleNativeCallback && window.VeloIDAuth.handleNativeCallback($code, $state, $error);",
                null
            )
        }
    }

    private fun notifyJsProgress(percent: Int, statusText: String, stage: String) {
        val msgQuoted = JSONObject.quote(statusText)
        val stageQuoted = JSONObject.quote(stage)
        runOnUiThread {
            webView.evaluateJavascript(
                "window.onShenallNativeProgress && window.onShenallNativeProgress($percent, $msgQuoted, $stageQuoted);",
                null
            )
        }
    }

    private fun resolveDownloadUrl(rawUrl: String): String {
        if (rawUrl.startsWith("http://") || rawUrl.startsWith("https://")) return rawUrl
        val base = Uri.parse(BuildConfig.STORE_URL)
        val path = if (rawUrl.startsWith("/")) rawUrl else "/$rawUrl"
        return "${base.scheme}://${base.authority}$path"
    }

    private fun downloadAndInstallInternal(rawUrl: String, appTitle: String) {
        val resolvedUrl = resolveDownloadUrl(rawUrl)
        downloadExecutor.execute {
            try {
                notifyJsProgress(5, "กำลังเชื่อมต่อเซิร์ฟเวอร์...", "downloading")
                val apkDir = File(cacheDir, "apks").apply { mkdirs() }
                val safeName = appTitle.replace(Regex("[^a-zA-Z0-9._-]"), "_").ifBlank { "shenall_app" }
                val outFile = File(apkDir, "${safeName}_${System.currentTimeMillis()}.apk")

                val conn = (URL(resolvedUrl).openConnection() as HttpURLConnection).apply {
                    instanceFollowRedirects = true
                    connectTimeout = 15000
                    readTimeout = 30000
                }
                conn.connect()

                if (conn.responseCode !in 200..299) {
                    notifyJsProgress(0, "ดาวน์โหลดไม่สำเร็จ (HTTP ${conn.responseCode})", "error")
                    return@execute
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
                            val pct = ((downloaded * 90) / totalBytes).toInt().coerceIn(8, 95)
                            if (pct >= lastPct + 3) {
                                lastPct = pct
                                notifyJsProgress(pct, "กำลังดาวน์โหลด APK ($pct%)", "downloading")
                            }
                        }
                    }
                }

                lastDownloadedApk = outFile
                notifyJsProgress(100, "ดาวน์โหลดเสร็จสิ้น พร้อมติดตั้ง!", "ready")
                runOnUiThread { installApkWithPermissionCheck(outFile) }
            } catch (e: Exception) {
                notifyJsProgress(0, "เกิดข้อผิดพลาด: ${e.message ?: "ดาวน์โหลดไม่สำเร็จ"}", "error")
            }
        }
    }

    private fun installApkWithPermissionCheck(apkFile: File) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !packageManager.canRequestPackageInstalls()) {
            pendingInstallAfterPermission = apkFile
            val intent = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES).apply {
                data = Uri.parse("package:$packageName")
            }
            unknownSourcesLauncher.launch(intent)
            return
        }
        launchApkInstaller(apkFile)
    }

    private fun launchApkInstaller(apkFile: File) {
        val contentUri = FileProvider.getUriForFile(
            this,
            "${BuildConfig.APPLICATION_ID}.fileprovider",
            apkFile
        )
        val installIntent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(contentUri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        startActivity(installIntent)
    }

    inner class ShenallBridge {
        @JavascriptInterface
        fun isAndroidApp(): Boolean = true

        @JavascriptInterface
        fun getAppVersion(): String = BuildConfig.VERSION_NAME

        @JavascriptInterface
        fun downloadAndInstallApk(url: String, appTitle: String, packageName: String) {
            if (url.isBlank() || url.startsWith("#")) {
                notifyJsProgress(0, "ไม่พบลิงก์ไฟล์ APK สำหรับติดตั้ง", "error")
                return
            }
            downloadAndInstallInternal(url, appTitle.ifBlank { packageName })
        }

        @JavascriptInterface
        fun openDownloadedApk(): Boolean {
            val file = lastDownloadedApk ?: return false
            if (!file.exists()) return false
            runOnUiThread { installApkWithPermissionCheck(file) }
            return true
        }

        @JavascriptInterface
        fun getInstalledPackagesJson(): String {
            val map = JSONObject()
            try {
                val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    PackageManager.PackageInfoFlags.of(0)
                } else {
                    null
                }
                val packages = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && flags != null) {
                    packageManager.getInstalledPackages(flags)
                } else {
                    @Suppress("DEPRECATION")
                    packageManager.getInstalledPackages(0)
                }
                for (info in packages) {
                    map.put(info.packageName, info.versionName ?: "1.0.0")
                }
            } catch (_: Exception) {
                // Return empty map if restricted
            }
            return map.toString()
        }

        @JavascriptInterface
        fun launchApp(targetPackage: String): Boolean {
            return try {
                val intent = packageManager.getLaunchIntentForPackage(targetPackage) ?: return false
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                startActivity(intent)
                true
            } catch (_: Exception) {
                false
            }
        }
    }
}
