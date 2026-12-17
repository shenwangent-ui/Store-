package com.shenall.store

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import androidx.activity.OnBackPressedCallback
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.FileProvider
import androidx.lifecycle.lifecycleScope
import com.shenall.store.data.StoreRepository
import com.shenall.store.model.DeveloperProfile
import com.shenall.store.model.DownloadState
import com.shenall.store.model.StoreApp
import com.shenall.store.model.SyncStatus
import com.shenall.store.model.UserSession
import com.shenall.store.ui.ShenallStoreRoot
import com.shenall.store.ui.ShenallTheme
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

class MainActivity : AppCompatActivity() {

    private lateinit var repository: StoreRepository
    private val snackbarHostState = SnackbarHostState()

    private var apps by mutableStateOf<List<StoreApp>>(emptyList())
    private var syncStatus by mutableStateOf(SyncStatus.CONNECTING)
    private var isLoadingApps by mutableStateOf(false)
    private var installedPackages by mutableStateOf<Map<String, String>>(emptyMap())
    private var userSession by mutableStateOf<UserSession?>(null)
    private var developerProfile by mutableStateOf<DeveloperProfile?>(null)
    private var darkMode by mutableStateOf(false)
    private var selectedApp by mutableStateOf<StoreApp?>(null)
    private var downloadState by mutableStateOf(DownloadState())

    private var pendingInstallAfterPermission: File? = null

    private val unknownSourcesLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) {
        val pendingFile = pendingInstallAfterPermission
        pendingInstallAfterPermission = null
        if (pendingFile != null && pendingFile.exists()) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || packageManager.canRequestPackageInstalls()) {
                launchApkInstaller(pendingFile)
            } else {
                downloadState = downloadState.copy(
                    stage = "error",
                    statusText = "กรุณาอนุญาตการติดตั้งแอปจากแหล่งนี้ก่อน"
                )
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        repository = StoreRepository(this)
        darkMode = repository.isDarkMode()
        userSession = repository.loadUserSession()
        installedPackages = repository.getInstalledPackagesMap()

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (selectedApp != null) {
                    selectedApp = null
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })

        setContent {
            ShenallTheme(darkTheme = darkMode) {
                ShenallStoreRoot(
                    repository = repository,
                    apps = apps,
                    syncStatus = syncStatus,
                    isLoadingApps = isLoadingApps,
                    installedPackages = installedPackages,
                    userSession = userSession,
                    developerProfile = developerProfile,
                    darkMode = darkMode,
                    downloadState = downloadState,
                    selectedApp = selectedApp,
                    onSelectApp = { selectedApp = it },
                    onToggleDarkMode = { enabled ->
                        darkMode = enabled
                        repository.setDarkMode(enabled)
                    },
                    onRefreshCatalog = { refreshAllData() },
                    onStartInstall = { app, arch -> startNativeDownload(app, arch) },
                    onTriggerApkIntent = { file -> installApkWithPermissionCheck(file) },
                    onDismissDownload = { downloadState = DownloadState() },
                    onLaunchApp = { pkg ->
                        if (!repository.launchInstalledApp(pkg)) {
                            lifecycleScope.launch {
                                snackbarHostState.showSnackbar("ไม่สามารถเปิดแพ็กเกจ $pkg ได้")
                            }
                        }
                    },
                    onStartVeloIdLogin = { launchVeloIdLogin() },
                    onGuestLogin = {
                        val guest = UserSession(
                            email = "guest@shenall.store",
                            name = "ผู้เยี่ยมชม",
                            provider = "guest"
                        )
                        repository.saveUserSession(guest)
                        userSession = guest
                        developerProfile = null
                    },
                    onLogout = {
                        repository.saveUserSession(null)
                        userSession = null
                        developerProfile = null
                    },
                    onUpdateCustomServer = { rawUrl ->
                        repository.setCustomBaseUrl(rawUrl)
                        refreshAllData()
                    },
                    onSaveDevCookie = { cookie ->
                        repository.setAiStudioCookie(cookie)
                        refreshAllData()
                    },
                    snackbarHostState = snackbarHostState
                )
            }
        }

        refreshAllData()
        handleIncomingIntent(intent)
    }

    override fun onResume() {
        super.onResume()
        installedPackages = repository.getInstalledPackagesMap()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleIncomingIntent(intent)
    }

    private fun refreshAllData() {
        if (isLoadingApps) return
        isLoadingApps = true
        lifecycleScope.launch {
            val result = withContext(Dispatchers.IO) { repository.fetchStoreApps() }
            apps = result.apps
            syncStatus = result.syncStatus
            installedPackages = withContext(Dispatchers.IO) { repository.getInstalledPackagesMap() }
            val currentUser = userSession
            if (currentUser != null && currentUser.provider != "guest") {
                developerProfile = withContext(Dispatchers.IO) {
                    repository.fetchDeveloperProfile(currentUser.email)
                }
            }
            isLoadingApps = false
        }
    }

    private fun startNativeDownload(app: StoreApp, arch: String) {
        val url = app.primaryDownloadUrl(arch)
        if (url.isBlank() || url.startsWith("#")) {
            lifecycleScope.launch {
                snackbarHostState.showSnackbar("แอป ${app.name} ยังไม่มีไฟล์ APK ให้ดาวน์โหลด")
            }
            return
        }

        downloadState = DownloadState(
            app = app,
            percent = 5,
            statusText = "กำลังเชื่อมต่อ...",
            stage = "downloading",
            apkFile = null
        )

        lifecycleScope.launch {
            val result = withContext(Dispatchers.IO) {
                repository.trackDownload(app.id)
                repository.downloadApk(url, app.name) { pct, msg ->
                    runOnUiThread {
                        downloadState = downloadState.copy(percent = pct, statusText = msg)
                    }
                }
            }

            result.onSuccess { file ->
                downloadState = downloadState.copy(
                    percent = 100,
                    statusText = "ดาวน์โหลดเสร็จสิ้น พร้อมติดตั้ง!",
                    stage = "ready",
                    apkFile = file
                )
                installApkWithPermissionCheck(file)
            }.onFailure { err ->
                downloadState = downloadState.copy(
                    stage = "error",
                    statusText = err.message ?: "ดาวน์โหลดไฟล์ไม่สำเร็จ"
                )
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

    private fun launchVeloIdLogin() {
        lifecycleScope.launch {
            val authUrl = withContext(Dispatchers.IO) { repository.buildVeloIdAuthorizeUrl() }
            try {
                CustomTabsIntent.Builder().build().launchUrl(this@MainActivity, Uri.parse(authUrl))
            } catch (_: Exception) {
                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(authUrl)))
            }
        }
    }

    private fun handleIncomingIntent(intent: Intent?) {
        val data = intent?.data ?: return
        if (data.scheme == "myapp" && data.host == "auth" && data.path == "/callback") {
            val code = data.getQueryParameter("code") ?: ""
            val state = data.getQueryParameter("state") ?: ""
            val error = data.getQueryParameter("error") ?: ""

            lifecycleScope.launch {
                val res = withContext(Dispatchers.IO) {
                    repository.completeVeloIdCallback(code, state, error)
                }
                res.onSuccess { user ->
                    userSession = user
                    developerProfile = withContext(Dispatchers.IO) {
                        repository.fetchDeveloperProfile(user.email)
                    }
                    snackbarHostState.showSnackbar("ยินดีต้อนรับ ${user.name}")
                }.onFailure { err ->
                    snackbarHostState.showSnackbar(err.message ?: "เข้าสู่ระบบ VeloID ไม่สำเร็จ")
                }
            }
        }
    }
}
