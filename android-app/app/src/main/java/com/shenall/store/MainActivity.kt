package com.shenall.store

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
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
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.lifecycle.lifecycleScope
import com.shenall.store.data.StoreRepository
import com.shenall.store.model.DeveloperProfile
import com.shenall.store.model.StoreApp
import com.shenall.store.model.UserSession
import com.shenall.store.service.ShenallDownloadService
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
    private var loadFailed by mutableStateOf(false)
    private var installedPackages by mutableStateOf<Map<String, String>>(emptyMap())
    private var userSession by mutableStateOf<UserSession?>(null)
    private var developerProfile by mutableStateOf<DeveloperProfile?>(null)
    private var darkMode by mutableStateOf(false)
    private var language by mutableStateOf("th")
    private var selectedApp by mutableStateOf<StoreApp?>(null)
    private var focusedDownloadTaskId by mutableStateOf<String?>(null)

    private var pendingInstallAfterPermission: File? = null
    private var askedNotificationPermission = false

    private val notificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) {
        // Notification display uses best-effort runtime permission on Android 13+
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
                lifecycleScope.launch {
                    snackbarHostState.showSnackbar("กรุณาอนุญาตการติดตั้งแอปจากแหล่งนี้ก่อน")
                }
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        repository = StoreRepository(this)
        darkMode = repository.isDarkMode()
        language = repository.getLanguage()
        userSession = repository.loadUserSession()
        installedPackages = repository.getInstalledPackagesMap()

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (focusedDownloadTaskId != null) {
                    focusedDownloadTaskId = null
                } else if (selectedApp != null) {
                    selectedApp = null
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })

        setContent {
            val downloadTasks by ShenallDownloadService.tasks.collectAsState()
            val focusedTask = downloadTasks.firstOrNull { it.id == focusedDownloadTaskId }
            var autoTriggeredTaskId by remember { mutableStateOf<String?>(null) }

            LaunchedEffect(focusedTask?.id, focusedTask?.stage) {
                if (
                    focusedTask != null &&
                    focusedTask.stage == "ready" &&
                    focusedTask.apkFile != null &&
                    autoTriggeredTaskId != focusedTask.id
                ) {
                    autoTriggeredTaskId = focusedTask.id
                    installApkWithPermissionCheck(focusedTask.apkFile)
                }
            }

            ShenallTheme(darkTheme = darkMode) {
                ShenallStoreRoot(
                    repository = repository,
                    apps = apps,
                    loadFailed = loadFailed,
                    onRetryLoadApps = { syncStoreCatalogSilently() },
                    installedPackages = installedPackages,
                    userSession = userSession,
                    developerProfile = developerProfile,
                    darkMode = darkMode,
                    language = language,
                    downloadTasks = downloadTasks,
                    focusedDownloadTaskId = focusedDownloadTaskId,
                    selectedApp = selectedApp,
                    onSelectApp = { selectedApp = it },
                    onToggleDarkMode = { enabled ->
                        darkMode = enabled
                        repository.setDarkMode(enabled)
                    },
                    onChangeLanguage = { newLang ->
                        language = newLang
                        repository.setLanguage(newLang)
                    },
                    onStartInstall = { app, arch -> startNativeDownload(app, arch) },
                    onFocusDownloadTask = { focusedDownloadTaskId = it },
                    onCancelDownloadTask = { taskId ->
                        ShenallDownloadService.cancel(this@MainActivity, taskId)
                        if (focusedDownloadTaskId == taskId) {
                            focusedDownloadTaskId = null
                        }
                    },
                    onClearCompletedDownloads = {
                        ShenallDownloadService.dismissCompleted()
                    },
                    onTriggerApkIntent = { file -> installApkWithPermissionCheck(file) },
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
                    snackbarHostState = snackbarHostState
                )
            }
        }

        syncStoreCatalogSilently()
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

    private fun syncStoreCatalogSilently() {
        lifecycleScope.launch {
            loadFailed = false
            val result = withContext(Dispatchers.IO) { repository.fetchStoreApps() }
            if (result.syncStatus == com.shenall.store.model.SyncStatus.LIVE_SYNCED) {
                apps = result.apps
                loadFailed = false
            } else {
                apps = emptyList()
                loadFailed = true
            }
            installedPackages = withContext(Dispatchers.IO) { repository.getInstalledPackagesMap() }
            val currentUser = userSession
            if (currentUser != null && currentUser.provider != "guest") {
                developerProfile = withContext(Dispatchers.IO) {
                    repository.fetchDeveloperProfile(currentUser.email)
                }
            }
        }
    }

    private fun requestNotificationsIfNeeded() {
        if (askedNotificationPermission) return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) {
                askedNotificationPermission = true
                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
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

        requestNotificationsIfNeeded()
        val taskId = ShenallDownloadService.enqueue(this, app, url, arch)
        focusedDownloadTaskId = taskId
    }

    private fun installApkWithPermissionCheck(apkFile: File) {
        if (!apkFile.exists()) {
            lifecycleScope.launch {
                snackbarHostState.showSnackbar("ไม่พบไฟล์ติดตั้ง กรุณาดาวน์โหลดใหม่อีกครั้ง")
            }
            return
        }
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
        val apkPath = intent?.getStringExtra(ShenallDownloadService.EXTRA_INSTALL_APK_PATH)
        if (!apkPath.isNullOrBlank()) {
            val apkFile = File(apkPath)
            if (apkFile.exists()) {
                installApkWithPermissionCheck(apkFile)
                return
            }
        }

        val data = intent?.data ?: return
        if ((data.scheme == "pulsepay" || data.scheme == "myapp") && data.host == "auth" && data.path == "/callback") {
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
