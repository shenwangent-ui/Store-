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
import com.shenall.store.model.PaymentConfig
import com.shenall.store.model.StoreApp
import com.shenall.store.model.UserSession
import com.shenall.store.service.ShenallDownloadService
import com.shenall.store.ui.ShenallStoreRoot
import com.shenall.store.ui.ShenallTheme
import com.shenall.store.ui.stringsForLanguage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

class MainActivity : AppCompatActivity() {

    private lateinit var repository: StoreRepository
    private val snackbarHostState = SnackbarHostState()

    private var apps by mutableStateOf<List<StoreApp>>(emptyList())
    private var loadFailed by mutableStateOf(false)
    private var installedPackages by mutableStateOf<Map<String, String>>(emptyMap())
    private var purchasedAppIds by mutableStateOf<Set<String>>(emptySet())
    private var pendingPurchaseIds by mutableStateOf<Set<String>>(emptySet())
    private var paymentConfig by mutableStateOf(PaymentConfig())
    private var checkoutApp by mutableStateOf<StoreApp?>(null)
    private var isSubmittingSlip by mutableStateOf(false)
    private var userSession by mutableStateOf<UserSession?>(null)
    private var developerProfile by mutableStateOf<DeveloperProfile?>(null)
    private var darkMode by mutableStateOf(false)
    private var language by mutableStateOf("th")
    private var selectedApp by mutableStateOf<StoreApp?>(null)
    private var focusedDownloadTaskId by mutableStateOf<String?>(null)

    private var pendingInstallAfterPermission: File? = null
    private var pendingSlipApp: StoreApp? = null
    private var askedNotificationPermission = false

    private val slipPickerLauncher = registerForActivityResult(
        ActivityResultContracts.GetContent()
    ) { uri ->
        val app = pendingSlipApp ?: checkoutApp
        pendingSlipApp = null
        if (uri != null && app != null) {
            handleNativeSlipPicked(app, uri)
        }
    }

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
                if (checkoutApp != null) {
                    checkoutApp = null
                } else if (focusedDownloadTaskId != null) {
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
                    purchasedAppIds = purchasedAppIds,
                    pendingPurchaseIds = pendingPurchaseIds,
                    paymentConfig = paymentConfig,
                    checkoutApp = checkoutApp,
                    isSubmittingSlip = isSubmittingSlip,
                    onDismissCheckout = { checkoutApp = null },
                    onPickSlip = { app ->
                        pendingSlipApp = app
                        slipPickerLauncher.launch("image/*")
                    },
                    onRefreshCheckoutStatus = { app -> refreshCheckoutStatusForApp(app) },
                    onSessionPaid = { app, downloadUrl ->
                        purchasedAppIds = purchasedAppIds + setOfNotNull(
                            app.id.takeIf { it.isNotBlank() },
                            app.packageName.takeIf { it.isNotBlank() }
                        )
                        checkoutApp = null
                        syncStoreCatalogSilently()
                        val unlockedApp = if (downloadUrl.isNotBlank()) {
                            app.copy(isPurchased = true, apkUrl = downloadUrl)
                        } else {
                            app.copy(isPurchased = true)
                        }
                        lifecycleScope.launch {
                            snackbarHostState.showSnackbar("ตรวจพบการชำระเงินแล้ว! กำลังเริ่มดาวน์โหลด...")
                        }
                        startNativeDownload(unlockedApp, "arm64")
                    },
                    onSessionPending = { app ->
                        pendingPurchaseIds = pendingPurchaseIds + setOfNotNull(
                            app.id.takeIf { it.isNotBlank() },
                            app.packageName.takeIf { it.isNotBlank() }
                        )
                        syncStoreCatalogSilently()
                        lifecycleScope.launch {
                            snackbarHostState.showSnackbar("ได้รับสลิปจากอีกเครื่องแล้ว กำลังรอตรวจสอบยอดโอน")
                        }
                    },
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
                        purchasedAppIds = emptySet()
                        pendingPurchaseIds = emptySet()
                        syncStoreCatalogSilently()
                    },
                    onLogout = {
                        repository.saveUserSession(null)
                        userSession = null
                        developerProfile = null
                        purchasedAppIds = emptySet()
                        pendingPurchaseIds = emptySet()
                        syncStoreCatalogSilently()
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
        syncStoreCatalogSilently()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleIncomingIntent(intent)
    }

    private fun syncStoreCatalogSilently() {
        lifecycleScope.launch {
            loadFailed = false
            val currentUser = userSession
            val cleanEmail = if (currentUser != null && currentUser.provider != "guest") {
                currentUser.email.trim().lowercase()
            } else {
                ""
            }

            val appsDeferred = async(Dispatchers.IO) { repository.fetchStoreApps(cleanEmail) }
            val payCfgDeferred = async(Dispatchers.IO) { repository.fetchPaymentConfig() }
            val purchasesDeferred = async(Dispatchers.IO) {
                if (cleanEmail.isNotBlank()) repository.fetchUserPurchases(cleanEmail) else emptyList()
            }
            val devDeferred = async(Dispatchers.IO) {
                if (cleanEmail.isNotBlank()) repository.fetchDeveloperProfile(cleanEmail) else null
            }

            val result = appsDeferred.await()
            paymentConfig = payCfgDeferred.await()
            val purchases = purchasesDeferred.await()
            developerProfile = devDeferred.await()

            val owned = mutableSetOf<String>()
            val pendingSet = mutableSetOf<String>()
            purchases.forEach { p ->
                if (p.status == "paid") {
                    if (p.appId.isNotBlank()) owned.add(p.appId)
                    if (p.packageName.isNotBlank()) owned.add(p.packageName)
                } else if (p.status == "pending_verification") {
                    if (p.appId.isNotBlank()) pendingSet.add(p.appId)
                    if (p.packageName.isNotBlank()) pendingSet.add(p.packageName)
                }
            }

            if (result.syncStatus == com.shenall.store.model.SyncStatus.LIVE_SYNCED) {
                result.apps.filter { it.isPurchased }.forEach { a ->
                    owned.add(a.id)
                    if (a.packageName.isNotBlank()) owned.add(a.packageName)
                }
                apps = result.apps
                loadFailed = false
                val currentSelected = selectedApp
                if (currentSelected != null) {
                    selectedApp = result.apps.firstOrNull { it.id == currentSelected.id } ?: currentSelected
                }
            } else {
                apps = emptyList()
                loadFailed = true
            }
            purchasedAppIds = owned
            pendingPurchaseIds = pendingSet
            installedPackages = withContext(Dispatchers.IO) { repository.getInstalledPackagesMap() }

            val activeCheckout = checkoutApp
            if (activeCheckout != null) {
                val refreshed = if (result.syncStatus == com.shenall.store.model.SyncStatus.LIVE_SYNCED) {
                    result.apps.firstOrNull { it.id == activeCheckout.id } ?: activeCheckout
                } else {
                    activeCheckout
                }
                val isNowOwned = !refreshed.isPaid ||
                    refreshed.isPurchased ||
                    owned.contains(refreshed.id) ||
                    (refreshed.packageName.isNotBlank() && owned.contains(refreshed.packageName))
                if (isNowOwned) {
                    checkoutApp = null
                    snackbarHostState.showSnackbar("บัญชีนี้ซื้อแอป ${refreshed.name} แล้ว พร้อมติดตั้งทันที")
                } else {
                    checkoutApp = refreshed
                }
            }
        }
    }

    private fun isOwnedApp(app: StoreApp): Boolean {
        if (!app.isPaid) return true
        if (app.isPurchased) return true
        if (purchasedAppIds.contains(app.id)) return true
        if (app.packageName.isNotBlank() && purchasedAppIds.contains(app.packageName)) return true
        return false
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
        if (!isOwnedApp(app)) {
            checkoutApp = app
            return
        }

        val url = app.primaryDownloadUrl(arch)
        if (url.isNotBlank() && !url.startsWith("#")) {
            requestNotificationsIfNeeded()
            val taskId = ShenallDownloadService.enqueue(this, app, url, arch)
            focusedDownloadTaskId = taskId
            return
        }

        if (app.isPaid) {
            val buyerEmail = userSession?.email ?: ""
            lifecycleScope.launch {
                val resolved = withContext(Dispatchers.IO) {
                    repository.resolveAuthorizedDownloadUrl(app.id, buyerEmail, arch)
                }
                resolved.onSuccess { authUrl ->
                    requestNotificationsIfNeeded()
                    val taskId = ShenallDownloadService.enqueue(this@MainActivity, app, authUrl, arch)
                    focusedDownloadTaskId = taskId
                }.onFailure { err ->
                    snackbarHostState.showSnackbar(err.message ?: "กรุณาชำระเงินก่อนดาวน์โหลด")
                }
            }
            return
        }

        lifecycleScope.launch {
            snackbarHostState.showSnackbar("แอป ${app.name} ยังไม่มีไฟล์ APK ให้ดาวน์โหลด")
        }
    }

    private fun handleNativeSlipPicked(app: StoreApp, uri: Uri) {
        val currentUser = userSession
        if (currentUser == null || currentUser.provider == "guest" || currentUser.email.isBlank()) {
            lifecycleScope.launch {
                snackbarHostState.showSnackbar(stringsForLanguage(language).checkoutLoginRequired)
            }
            return
        }
        lifecycleScope.launch {
            isSubmittingSlip = true
            try {
                val uploadRes = withContext(Dispatchers.IO) { repository.uploadSlipImage(uri) }
                val slipUrl = uploadRes.getOrElse { err ->
                    snackbarHostState.showSnackbar(err.message ?: "อัปโหลดสลิปไม่สำเร็จ")
                    return@launch
                }
                val submitRes = withContext(Dispatchers.IO) {
                    repository.submitPromptPaySlip(app.id, currentUser.email, currentUser.name, slipUrl)
                }
                submitRes.onSuccess { record ->
                    syncStoreCatalogSilently()
                    if (record.status == "paid") {
                        purchasedAppIds = purchasedAppIds + setOfNotNull(
                            app.id.takeIf { it.isNotBlank() },
                            app.packageName.takeIf { it.isNotBlank() }
                        )
                        checkoutApp = null
                        snackbarHostState.showSnackbar("ชำระเงินสำเร็จ! กำลังเริ่มดาวน์โหลด...")
                        startNativeDownload(app.copy(isPurchased = true), "arm64")
                    } else {
                        pendingPurchaseIds = pendingPurchaseIds + setOfNotNull(
                            app.id.takeIf { it.isNotBlank() },
                            app.packageName.takeIf { it.isNotBlank() }
                        )
                        snackbarHostState.showSnackbar("ส่งสลิปแล้ว กำลังรอแอดมินตรวจสอบเพื่อปลดล็อกแอป")
                    }
                }.onFailure { err ->
                    snackbarHostState.showSnackbar(err.message ?: "บันทึกสลิปไม่สำเร็จ")
                }
            } finally {
                isSubmittingSlip = false
            }
        }
    }

    private fun refreshCheckoutStatusForApp(app: StoreApp) {
        lifecycleScope.launch {
            val cleanEmail = userSession?.email?.trim()?.lowercase() ?: ""
            if (cleanEmail.isBlank() || cleanEmail == "guest@shenall.store") return@launch
            val purchases = withContext(Dispatchers.IO) { repository.fetchUserPurchases(cleanEmail) }
            val owned = mutableSetOf<String>()
            val pending = mutableSetOf<String>()
            purchases.forEach { p ->
                if (p.status == "paid") {
                    if (p.appId.isNotBlank()) owned.add(p.appId)
                    if (p.packageName.isNotBlank()) owned.add(p.packageName)
                } else if (p.status == "pending_verification") {
                    if (p.appId.isNotBlank()) pending.add(p.appId)
                    if (p.packageName.isNotBlank()) pending.add(p.packageName)
                }
            }
            purchasedAppIds = owned
            pendingPurchaseIds = pending
            syncStoreCatalogSilently()
            if (owned.contains(app.id) || (app.packageName.isNotBlank() && owned.contains(app.packageName))) {
                checkoutApp = null
                snackbarHostState.showSnackbar("อนุมัติแล้ว! กำลังเริ่มดาวน์โหลด...")
                startNativeDownload(app.copy(isPurchased = true), "arm64")
            } else if (pending.contains(app.id) || (app.packageName.isNotBlank() && pending.contains(app.packageName))) {
                snackbarHostState.showSnackbar("ยังคงรอตรวจสอบสลิป กรุณารอสักครู่แล้วลองใหม่")
            } else {
                snackbarHostState.showSnackbar("กรุณาแนบสลิปโอนเงินใหม่อีกครั้ง")
            }
        }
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
                    syncStoreCatalogSilently()
                    snackbarHostState.showSnackbar("ยินดีต้อนรับ ${user.name}")
                }.onFailure { err ->
                    snackbarHostState.showSnackbar(err.message ?: "เข้าสู่ระบบ VeloID ไม่สำเร็จ")
                }
            }
        }
    }
}
