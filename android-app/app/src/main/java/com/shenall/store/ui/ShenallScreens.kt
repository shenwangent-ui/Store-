package com.shenall.store.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ArrowBack
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Code
import androidx.compose.material.icons.rounded.DarkMode
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Flag
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material.icons.rounded.Language
import androidx.compose.material.icons.rounded.Notifications
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.VerifiedUser
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import coil.compose.AsyncImage
import coil.request.ImageRequest
import com.shenall.store.BuildConfig
import com.shenall.store.R
import com.shenall.store.data.StoreRepository
import android.content.ContentValues
import android.content.Context
import android.graphics.BitmapFactory
import android.media.MediaScannerConnection
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import com.shenall.store.model.AppReview
import com.shenall.store.model.BackgroundDownloadTask
import com.shenall.store.model.DeveloperProfile
import com.shenall.store.model.MainTab
import com.shenall.store.model.PaymentConfig
import com.shenall.store.model.PaymentSessionInfo
import com.shenall.store.model.PromptPayQrInfo
import com.shenall.store.model.StoreApp
import com.shenall.store.model.UserSession
import com.shenall.store.model.compareVersions
import com.shenall.store.model.formatCompactCount
import com.shenall.store.model.normalizeCategoryKey
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

@Composable
fun ShenallStoreRoot(
    repository: StoreRepository,
    apps: List<StoreApp>,
    loadFailed: Boolean,
    onRetryLoadApps: () -> Unit,
    installedPackages: Map<String, String>,
    purchasedAppIds: Set<String>,
    pendingPurchaseIds: Set<String>,
    paymentConfig: PaymentConfig,
    checkoutApp: StoreApp?,
    isSubmittingSlip: Boolean,
    onDismissCheckout: () -> Unit,
    onPickSlip: (StoreApp) -> Unit,
    onRefreshCheckoutStatus: (StoreApp) -> Unit,
    onSessionPaid: (StoreApp, String) -> Unit,
    onSessionPending: (StoreApp) -> Unit,
    userSession: UserSession?,
    developerProfile: DeveloperProfile?,
    darkMode: Boolean,
    language: String,
    downloadTasks: List<BackgroundDownloadTask>,
    focusedDownloadTaskId: String?,
    selectedApp: StoreApp?,
    onSelectApp: (StoreApp?) -> Unit,
    onToggleDarkMode: (Boolean) -> Unit,
    onChangeLanguage: (String) -> Unit,
    onStartInstall: (StoreApp, String) -> Unit,
    onFocusDownloadTask: (String?) -> Unit,
    onCancelDownloadTask: (String) -> Unit,
    onClearCompletedDownloads: () -> Unit,
    onTriggerApkIntent: (File) -> Unit,
    onLaunchApp: (String) -> Unit,
    onStartVeloIdLogin: () -> Unit,
    onGuestLogin: () -> Unit,
    onLogout: () -> Unit,
    snackbarHostState: SnackbarHostState
) {
    var currentTab by remember { mutableStateOf(MainTab.DISCOVER) }
    var selectedCategory by remember { mutableStateOf("all") }

    val updatesCount = remember(apps, installedPackages) {
        apps.count { app ->
            val instVer = installedPackages[app.packageName]
            instVer != null && compareVersions(app.version, instVer) > 0
        }
    }

    val uiStrings = remember(language) { stringsForLanguage(language) }
    CompositionLocalProvider(LocalUiStrings provides uiStrings) {
    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = { SnackbarHost(hostState = snackbarHostState) },
        topBar = {
            if (selectedApp == null) {
                ShenallTopBar(
                    userSession = userSession,
                    onBrandClick = {
                        currentTab = MainTab.DISCOVER
                        selectedCategory = "all"
                    },
                    onSearchClick = { currentTab = MainTab.SEARCH },
                    onProfileClick = { currentTab = MainTab.PROFILE }
                )
            }
        },
        bottomBar = {
            Column {
                val showMiniBar = downloadTasks.isNotEmpty() && (focusedDownloadTaskId == null || downloadTasks.size > 1)
                if (showMiniBar) {
                    BackgroundDownloadsDock(
                        repository = repository,
                        tasks = downloadTasks,
                        onFocusTask = { onFocusDownloadTask(it.id) },
                        onCancelTask = onCancelDownloadTask,
                        onRetryTask = { onStartInstall(it.app, it.arch) },
                        onInstallTask = { it.apkFile?.let(onTriggerApkIntent) },
                        onClearCompleted = onClearCompletedDownloads
                    )
                }
                if (selectedApp == null) {
                    ShenallBottomDock(
                        currentTab = currentTab,
                        updatesCount = updatesCount,
                        onSelectTab = { currentTab = it }
                    )
                }
            }
        }
    ) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
        ) {
            if (selectedApp != null) {
                AppDetailScreen(
                    repository = repository,
                    app = selectedApp,
                    installedVersion = installedPackages[selectedApp.packageName],
                    purchasedAppIds = purchasedAppIds,
                    pendingPurchaseIds = pendingPurchaseIds,
                    userSession = userSession,
                    snackbarHostState = snackbarHostState,
                    onBack = { onSelectApp(null) },
                    onInstallClick = onStartInstall,
                    onLaunchClick = onLaunchApp
                )
            } else {
                when (currentTab) {
                    MainTab.DISCOVER -> DiscoverScreen(
                        repository = repository,
                        apps = apps,
                        loadFailed = loadFailed,
                        onRetryLoadApps = onRetryLoadApps,
                        selectedCategory = selectedCategory,
                        installedPackages = installedPackages,
                        purchasedAppIds = purchasedAppIds,
                        pendingPurchaseIds = pendingPurchaseIds,
                        onSelectCategory = { selectedCategory = it },
                        onOpenApp = { onSelectApp(it) },
                        onActionClick = { app ->
                            val inst = installedPackages[app.packageName]
                            if (inst != null && compareVersions(app.version, inst) <= 0) {
                                onLaunchApp(app.packageName)
                            } else {
                                onStartInstall(app, "arm64")
                            }
                        }
                    )

                    MainTab.SEARCH -> SearchScreen(
                        repository = repository,
                        apps = apps,
                        installedPackages = installedPackages,
                        purchasedAppIds = purchasedAppIds,
                        pendingPurchaseIds = pendingPurchaseIds,
                        onOpenApp = { onSelectApp(it) },
                        onActionClick = { app ->
                            val inst = installedPackages[app.packageName]
                            if (inst != null && compareVersions(app.version, inst) <= 0) {
                                onLaunchApp(app.packageName)
                            } else {
                                onStartInstall(app, "arm64")
                            }
                        }
                    )

                    MainTab.UPDATES -> ManageAppsScreen(
                        repository = repository,
                        apps = apps,
                        installedPackages = installedPackages,
                        onOpenApp = { onSelectApp(it) },
                        onUpdateClick = { app -> onStartInstall(app, "arm64") },
                        onLaunchClick = onLaunchApp
                    )

                    MainTab.PROFILE -> ProfileScreen(
                        repository = repository,
                        userSession = userSession,
                        developerProfile = developerProfile,
                        installedCount = apps.count { installedPackages.containsKey(it.packageName) },
                        updatesCount = updatesCount,
                        darkMode = darkMode,
                        language = language,
                        onToggleDarkMode = onToggleDarkMode,
                        onChangeLanguage = onChangeLanguage,
                        onNavigateToUpdates = { currentTab = MainTab.UPDATES },
                        onStartVeloIdLogin = onStartVeloIdLogin,
                        onGuestLogin = onGuestLogin,
                        onLogout = onLogout
                    )
                }
            }
        }
    }

    val focusedTask = downloadTasks.firstOrNull { it.id == focusedDownloadTaskId }
    if (focusedTask != null) {
        DownloadInstallDialog(
            repository = repository,
            task = focusedTask,
            onTriggerInstall = onTriggerApkIntent,
            onMinimize = { onFocusDownloadTask(null) },
            onCancel = { onCancelDownloadTask(focusedTask.id) },
            onRetry = { onStartInstall(focusedTask.app, focusedTask.arch) }
        )
    }

    if (checkoutApp != null) {
        PromptPayCheckoutSheet(
            repository = repository,
            app = checkoutApp,
            userSession = userSession,
            paymentConfig = paymentConfig,
            isPendingVerification = pendingPurchaseIds.contains(checkoutApp.id) ||
                (checkoutApp.packageName.isNotBlank() && pendingPurchaseIds.contains(checkoutApp.packageName)),
            isSubmittingSlip = isSubmittingSlip,
            onDismiss = onDismissCheckout,
            onStartVeloIdLogin = onStartVeloIdLogin,
            onPickSlip = { onPickSlip(checkoutApp) },
            onRefreshStatus = { onRefreshCheckoutStatus(checkoutApp) },
            onSessionPaid = { dlUrl -> onSessionPaid(checkoutApp, dlUrl) },
            onSessionPending = { onSessionPending(checkoutApp) }
        )
    }
    }
}

@Composable
private fun ShenallTopBar(
    userSession: UserSession?,
    onBrandClick: () -> Unit,
    onSearchClick: () -> Unit,
    onProfileClick: () -> Unit
) {
    val s = LocalUiStrings.current
    Surface(
        color = MaterialTheme.colorScheme.surface,
        shadowElevation = 0.dp,
        tonalElevation = 0.dp
    ) {
        Column {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(56.dp)
                    .padding(horizontal = 16.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.clickable { onBrandClick() }
                ) {
                    Box(
                        modifier = Modifier
                            .size(28.dp)
                            .clip(RoundedCornerShape(8.dp))
                            .background(MaterialTheme.colorScheme.onBackground),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = "S",
                            color = MaterialTheme.colorScheme.background,
                            fontWeight = FontWeight.ExtraBold,
                            fontSize = 14.sp
                        )
                    }
                    Spacer(Modifier.width(8.dp))
                    Text(
                        text = "SHENALL",
                        fontWeight = FontWeight.ExtraBold,
                        fontSize = 17.sp,
                        letterSpacing = (-0.4).sp,
                        color = MaterialTheme.colorScheme.onBackground
                    )
                    Text(
                        text = ".",
                        fontWeight = FontWeight.ExtraBold,
                        fontSize = 19.sp,
                        color = MaterialTheme.colorScheme.primary
                    )
                }

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Surface(
                        shape = RoundedCornerShape(99.dp),
                        color = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.055f),
                        modifier = Modifier
                            .height(36.dp)
                            .clickable { onSearchClick() }
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Search,
                                contentDescription = s.dockSearch,
                                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(Modifier.width(6.dp))
                            Text(
                                text = s.searchPlaceholderShort,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Medium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }

                    Box(
                        modifier = Modifier
                            .size(34.dp)
                            .clip(CircleShape)
                            .background(MaterialTheme.colorScheme.onBackground)
                            .clickable { onProfileClick() },
                        contentAlignment = Alignment.Center
                    ) {
                        if (userSession != null) {
                            Text(
                                text = userSession.name.take(1).uppercase(),
                                color = MaterialTheme.colorScheme.background,
                                fontWeight = FontWeight.Bold,
                                fontSize = 13.sp
                            )
                        } else {
                            Icon(
                                imageVector = Icons.Rounded.Person,
                                contentDescription = s.dockAccount,
                                tint = MaterialTheme.colorScheme.background,
                                modifier = Modifier.size(17.dp)
                            )
                        }
                    }
                }
            }
            HorizontalDivider(thickness = 1.dp, color = MaterialTheme.colorScheme.outline)
        }
    }
}

@Composable
private fun ShenallBottomDock(
    currentTab: MainTab,
    updatesCount: Int,
    onSelectTab: (MainTab) -> Unit
) {
    val s = LocalUiStrings.current
    Surface(
        color = MaterialTheme.colorScheme.surface,
        shadowElevation = 0.dp,
        tonalElevation = 0.dp
    ) {
        Column(modifier = Modifier.navigationBarsPadding()) {
            HorizontalDivider(thickness = 1.dp, color = MaterialTheme.colorScheme.outline)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(60.dp)
                    .padding(horizontal = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceAround
            ) {
                DockTabItem(
                    icon = Icons.Rounded.Home,
                    label = s.dockHome,
                    selected = currentTab == MainTab.DISCOVER,
                    showBadge = false,
                    onClick = { onSelectTab(MainTab.DISCOVER) }
                )
                DockTabItem(
                    icon = Icons.Rounded.Search,
                    label = s.dockSearch,
                    selected = currentTab == MainTab.SEARCH,
                    showBadge = false,
                    onClick = { onSelectTab(MainTab.SEARCH) }
                )
                DockTabItem(
                    icon = Icons.Rounded.Download,
                    label = s.dockUpdates,
                    selected = currentTab == MainTab.UPDATES,
                    showBadge = updatesCount > 0,
                    onClick = { onSelectTab(MainTab.UPDATES) }
                )
                DockTabItem(
                    icon = Icons.Rounded.Person,
                    label = s.dockAccount,
                    selected = currentTab == MainTab.PROFILE,
                    showBadge = false,
                    onClick = { onSelectTab(MainTab.PROFILE) }
                )
            }
        }
    }
}

@Composable
private fun DockTabItem(
    icon: ImageVector,
    label: String,
    selected: Boolean,
    showBadge: Boolean,
    onClick: () -> Unit
) {
    val tint = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
    Column(
        modifier = Modifier
            .clip(RoundedCornerShape(14.dp))
            .clickable { onClick() }
            .padding(horizontal = 16.dp, vertical = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Box {
            Icon(
                imageVector = icon,
                contentDescription = label,
                tint = tint,
                modifier = Modifier.size(22.dp)
            )
            if (showBadge) {
                Box(
                    modifier = Modifier
                        .size(7.dp)
                        .clip(CircleShape)
                        .background(ShenallColors.RoseAlert)
                        .align(Alignment.TopEnd)
                )
            }
        }
        Spacer(Modifier.height(2.dp))
        Text(
            text = label,
            fontSize = 10.sp,
            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
            color = tint
        )
    }
}

@Composable
private fun DiscoverScreen(
    repository: StoreRepository,
    apps: List<StoreApp>,
    loadFailed: Boolean,
    onRetryLoadApps: () -> Unit,
    selectedCategory: String,
    installedPackages: Map<String, String>,
    purchasedAppIds: Set<String>,
    pendingPurchaseIds: Set<String>,
    onSelectCategory: (String) -> Unit,
    onOpenApp: (StoreApp) -> Unit,
    onActionClick: (StoreApp) -> Unit
) {
    val s = LocalUiStrings.current
    val listState = rememberLazyListState()

    val featuredApp = remember(apps) {
        apps.maxByOrNull { it.downloadCount } ?: apps.firstOrNull()
    }
    val filteredApps = remember(apps, selectedCategory) {
        if (selectedCategory == "all") apps
        else apps.filter { normalizeCategoryKey(it.category) == selectedCategory }
    }
    val trendingApps = remember(apps) {
        apps.sortedByDescending { it.downloadCount }.take(8)
    }
    val newReleases = remember(apps) {
        apps.sortedByDescending { it.timestamp }.take(8)
    }
    val topCharts = remember(apps) {
        apps.sortedByDescending { it.downloadCount }.take(10)
    }

    LazyColumn(
        state = listState,
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 16.dp),
        verticalArrangement = Arrangement.spacedBy(20.dp)
    ) {
        // Editorial Spotlight Hero Card
        item {
            Card(
                shape = RoundedCornerShape(26.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(220.dp)
                    .clickable { featuredApp?.let(onOpenApp) }
            ) {
                Box(modifier = Modifier.fillMaxSize()) {
                    Image(
                        painter = painterResource(id = R.drawable.hero_spotlight),
                        contentDescription = "Shenall Featured",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize()
                    )
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(
                                Brush.verticalGradient(
                                    colors = listOf(
                                        Color(0x2809090B),
                                        Color(0x9E09090B),
                                        Color(0xF009090B)
                                    )
                                )
                            )
                    )
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(20.dp),
                        verticalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = s.heroKicker,
                                color = Color(0xFF6EE7B7),
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Bold,
                                letterSpacing = 0.8.sp
                            )
                            Text(
                                text = s.heroAiVerified,
                                color = Color.White.copy(alpha = 0.78f),
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Medium
                            )
                        }

                        Column {
                            Text(
                                text = featuredApp?.name ?: s.heroFallbackTitle,
                                color = Color.White,
                                fontSize = 23.sp,
                                fontWeight = FontWeight.ExtraBold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Spacer(Modifier.height(4.dp))
                            Text(
                                text = featuredApp?.shortSummary ?: s.heroFallbackDesc,
                                color = Color(0xFFD4D4D8),
                                fontSize = 12.sp,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                                lineHeight = 17.sp
                            )
                            Spacer(Modifier.height(12.dp))
                            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                Button(
                                    onClick = { featuredApp?.let(onOpenApp) },
                                    shape = RoundedCornerShape(99.dp),
                                    colors = ButtonDefaults.buttonColors(containerColor = ShenallColors.EmeraldPrimary),
                                    contentPadding = PaddingValues(horizontal = 18.dp, vertical = 9.dp)
                                ) {
                                    Text(s.heroExplore, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                                }
                                if (featuredApp != null) {
                                    val heroInstVer = installedPackages[featuredApp.packageName]
                                    val heroInstalled = heroInstVer != null
                                    val heroHasUpdate = heroInstVer != null && compareVersions(featuredApp.version, heroInstVer) > 0
                                    val heroOwned = !featuredApp.isPaid ||
                                        featuredApp.isPurchased ||
                                        purchasedAppIds.contains(featuredApp.id) ||
                                        (featuredApp.packageName.isNotBlank() && purchasedAppIds.contains(featuredApp.packageName))
                                    val heroPending = !heroOwned && (
                                        pendingPurchaseIds.contains(featuredApp.id) ||
                                            (featuredApp.packageName.isNotBlank() && pendingPurchaseIds.contains(featuredApp.packageName))
                                        )
                                    OutlinedButton(
                                        onClick = { onActionClick(featuredApp) },
                                        shape = RoundedCornerShape(99.dp),
                                        border = BorderStroke(1.dp, Color.White.copy(alpha = 0.35f)),
                                        colors = ButtonDefaults.outlinedButtonColors(contentColor = Color.White),
                                        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 9.dp)
                                    ) {
                                        Text(
                                            text = when {
                                                heroHasUpdate && heroOwned -> s.ctaUpdate
                                                heroInstalled && !heroHasUpdate -> s.heroOpen
                                                heroPending -> s.ctaPending
                                                !heroOwned -> s.heroBuyNow(featuredApp.formattedPrice())
                                                else -> s.heroGetNow
                                            },
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.SemiBold
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // Floating iOS Segmented Category Bar
        item {
            val categories = listOf(
                "all" to s.catAll,
                "apps" to s.catApps,
                "games" to s.catGames,
                "tools" to s.catTools
            )
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.72f))
                    .border(1.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(16.dp))
                    .padding(4.dp)
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                categories.forEach { (key, label) ->
                    val active = selectedCategory == key
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = if (active) MaterialTheme.colorScheme.surface else Color.Transparent,
                        shadowElevation = if (active) 1.dp else 0.dp,
                        modifier = Modifier.clickable { onSelectCategory(key) }
                    ) {
                        Text(
                            text = label,
                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 9.dp),
                            fontSize = 12.sp,
                            fontWeight = if (active) FontWeight.Bold else FontWeight.Medium,
                            color = if (active) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }
        }

        if (loadFailed && apps.isEmpty()) {
            item {
                Card(
                    shape = RoundedCornerShape(22.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 24.dp, vertical = 28.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Text(
                            text = s.loadFailedTitle,
                            fontSize = 16.sp,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.onBackground
                        )
                        Text(
                            text = s.loadFailedDesc,
                            fontSize = 13.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Spacer(Modifier.height(4.dp))
                        Button(
                            onClick = onRetryLoadApps,
                            shape = RoundedCornerShape(99.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = ShenallColors.EmeraldPrimary)
                        ) {
                            Text(s.retryNow, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
        } else if (selectedCategory == "all") {
            // Trending Section
            item {
                Column {
                    Text(
                        text = s.secTrending,
                        fontSize = 18.sp,
                        fontWeight = FontWeight.ExtraBold,
                        color = MaterialTheme.colorScheme.onBackground,
                        modifier = Modifier.padding(bottom = 10.dp)
                    )
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        items(trendingApps, key = { "trend-${it.id}" }) { app ->
                            HorizontalAppCard(
                                repository = repository,
                                app = app,
                                installedVersion = installedPackages[app.packageName],
                                purchasedAppIds = purchasedAppIds,
                                pendingPurchaseIds = pendingPurchaseIds,
                                onOpen = { onOpenApp(app) },
                                onAction = { onActionClick(app) }
                            )
                        }
                    }
                }
            }

            // New Releases Section
            item {
                Column {
                    Text(
                        text = s.secNew,
                        fontSize = 18.sp,
                        fontWeight = FontWeight.ExtraBold,
                        color = MaterialTheme.colorScheme.onBackground,
                        modifier = Modifier.padding(bottom = 10.dp)
                    )
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        items(newReleases, key = { "new-${it.id}" }) { app ->
                            HorizontalAppCard(
                                repository = repository,
                                app = app,
                                installedVersion = installedPackages[app.packageName],
                                purchasedAppIds = purchasedAppIds,
                                pendingPurchaseIds = pendingPurchaseIds,
                                onOpen = { onOpenApp(app) },
                                onAction = { onActionClick(app) }
                            )
                        }
                    }
                }
            }

            // Top Charts Section
            item {
                Text(
                    text = s.secTopCharts,
                    fontSize = 18.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = MaterialTheme.colorScheme.onBackground
                )
            }

            item {
                Card(
                    shape = RoundedCornerShape(24.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                ) {
                    Column {
                        topCharts.forEachIndexed { idx, app ->
                            AppRankRow(
                                repository = repository,
                                rank = idx + 1,
                                app = app,
                                installedVersion = installedPackages[app.packageName],
                                purchasedAppIds = purchasedAppIds,
                                pendingPurchaseIds = pendingPurchaseIds,
                                onOpen = { onOpenApp(app) },
                                onAction = { onActionClick(app) }
                            )
                            if (idx < topCharts.lastIndex) {
                                HorizontalDivider(
                                    thickness = 1.dp,
                                    color = MaterialTheme.colorScheme.outline,
                                    modifier = Modifier.padding(horizontal = 16.dp)
                                )
                            }
                        }
                    }
                }
            }
        } else {
            item {
                val catTitle = when (selectedCategory) {
                    "apps" -> s.allAppsTitle
                    "games" -> s.allGamesTitle
                    else -> s.allToolsTitle
                }
                Text(
                    text = "$catTitle (${filteredApps.size})",
                    fontSize = 18.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = MaterialTheme.colorScheme.onBackground
                )
            }

            if (filteredApps.isEmpty()) {
                item {
                    Card(
                        shape = RoundedCornerShape(24.dp),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(
                            text = s.emptyCategory,
                            modifier = Modifier.padding(24.dp),
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 14.sp
                        )
                    }
                }
            } else {
                items(filteredApps, key = { "cat-${it.id}" }) { app ->
                    Card(
                        shape = RoundedCornerShape(22.dp),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                    ) {
                        AppRankRow(
                            repository = repository,
                            rank = null,
                            app = app,
                            installedVersion = installedPackages[app.packageName],
                            purchasedAppIds = purchasedAppIds,
                            pendingPurchaseIds = pendingPurchaseIds,
                            onOpen = { onOpenApp(app) },
                            onAction = { onActionClick(app) }
                        )
                    }
                }
            }
        }

        item { Spacer(Modifier.height(10.dp)) }
    }
}

@Composable
private fun HorizontalAppCard(
    repository: StoreRepository,
    app: StoreApp,
    installedVersion: String?,
    purchasedAppIds: Set<String>,
    pendingPurchaseIds: Set<String>,
    onOpen: () -> Unit,
    onAction: () -> Unit
) {
    val iconUrl = repository.resolveAssetUrl(app.iconUrl)
    val fallbackUri = repository.findCachedAssetUri(app.iconUrl)
    val cookie = repository.cookieForUrl(iconUrl)

    Card(
        shape = RoundedCornerShape(22.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
        modifier = Modifier
            .width(166.dp)
            .clickable { onOpen() }
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Top
            ) {
                ShenallAppSquircle(
                    iconUrl = iconUrl,
                    emojiIcon = app.icon,
                    appName = app.name,
                    bgClass = app.bgClass,
                    cookieHeader = cookie,
                    size = 56.dp,
                    cornerRadius = 16.dp,
                    emojiFontSize = 26.sp,
                    fallbackAssetUri = fallbackUri
                )
                Surface(
                    shape = RoundedCornerShape(99.dp),
                    color = ShenallColors.AmberStar.copy(alpha = 0.12f)
                ) {
                    Text(
                        text = "★ ${app.rating}",
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        color = ShenallColors.AmberStar,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                    )
                }
            }

            Spacer(Modifier.height(12.dp))
            Text(
                text = app.name,
                fontSize = 15.sp,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.onBackground,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                text = app.developer,
                fontSize = 11.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )

            Spacer(Modifier.height(12.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = app.size,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Medium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                ActionCompactButton(
                    app = app,
                    installedVersion = installedVersion,
                    purchasedAppIds = purchasedAppIds,
                    pendingPurchaseIds = pendingPurchaseIds,
                    onClick = onAction
                )
            }
        }
    }
}

@Composable
private fun AppRankRow(
    repository: StoreRepository,
    rank: Int?,
    app: StoreApp,
    installedVersion: String?,
    purchasedAppIds: Set<String>,
    pendingPurchaseIds: Set<String>,
    onOpen: () -> Unit,
    onAction: () -> Unit
) {
    val iconUrl = repository.resolveAssetUrl(app.iconUrl)
    val fallbackUri = repository.findCachedAssetUri(app.iconUrl)
    val cookie = repository.cookieForUrl(iconUrl)

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onOpen() }
            .padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (rank != null) {
            Text(
                text = "$rank",
                fontWeight = FontWeight.ExtraBold,
                fontSize = 15.sp,
                color = if (rank <= 3) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.width(24.dp)
            )
        }
        ShenallAppSquircle(
            iconUrl = iconUrl,
            emojiIcon = app.icon,
            appName = app.name,
            bgClass = app.bgClass,
            cookieHeader = cookie,
            size = 52.dp,
            cornerRadius = 15.dp,
            emojiFontSize = 24.sp,
            fallbackAssetUri = fallbackUri
        )
        Spacer(Modifier.width(12.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = app.name,
                fontSize = 15.sp,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.onBackground,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                text = "${app.developer} · ${app.size} · ★ ${app.rating}",
                fontSize = 12.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
        Spacer(Modifier.width(8.dp))
        ActionCompactButton(
            app = app,
            installedVersion = installedVersion,
            purchasedAppIds = purchasedAppIds,
            pendingPurchaseIds = pendingPurchaseIds,
            onClick = onAction
        )
    }
}

@Composable
private fun ActionCompactButton(
    app: StoreApp,
    installedVersion: String?,
    purchasedAppIds: Set<String>,
    pendingPurchaseIds: Set<String>,
    onClick: () -> Unit
) {
    val s = LocalUiStrings.current
    val needsUpdate = installedVersion != null && compareVersions(app.version, installedVersion) > 0
    val isInstalled = installedVersion != null
    val isOwned = !app.isPaid ||
        app.isPurchased ||
        purchasedAppIds.contains(app.id) ||
        (app.packageName.isNotBlank() && purchasedAppIds.contains(app.packageName))
    val isPending = !isOwned && (
        pendingPurchaseIds.contains(app.id) ||
            (app.packageName.isNotBlank() && pendingPurchaseIds.contains(app.packageName))
        )
    val needsPurchase = !isOwned && (!isInstalled || needsUpdate)

    val label = when {
        needsUpdate && isOwned -> s.ctaUpdate
        isInstalled && !needsUpdate -> s.ctaOpen
        isPending -> s.ctaPending
        needsPurchase -> app.formattedPrice()
        else -> s.ctaGet
    }
    val bgColor = when {
        (needsUpdate && isOwned) || isPending -> ShenallColors.AmberStar.copy(alpha = 0.16f)
        isInstalled && !needsUpdate -> MaterialTheme.colorScheme.onBackground.copy(alpha = 0.08f)
        else -> MaterialTheme.colorScheme.primary.copy(alpha = 0.13f)
    }
    val textColor = when {
        (needsUpdate && isOwned) || isPending -> ShenallColors.AmberStar
        isInstalled && !needsUpdate -> MaterialTheme.colorScheme.onBackground
        else -> MaterialTheme.colorScheme.primary
    }

    Surface(
        shape = RoundedCornerShape(99.dp),
        color = bgColor,
        modifier = Modifier.clickable { onClick() }
    ) {
        Text(
            text = label,
            color = textColor,
            fontSize = 12.sp,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp)
        )
    }
}

@Composable
private fun SearchScreen(
    repository: StoreRepository,
    apps: List<StoreApp>,
    installedPackages: Map<String, String>,
    purchasedAppIds: Set<String>,
    pendingPurchaseIds: Set<String>,
    onOpenApp: (StoreApp) -> Unit,
    onActionClick: (StoreApp) -> Unit
) {
    val s = LocalUiStrings.current
    var query by remember { mutableStateOf("") }
    val results = remember(apps, query) {
        val q = query.trim().lowercase()
        if (q.isEmpty()) apps
        else apps.filter {
            it.name.lowercase().contains(q) ||
                it.developer.lowercase().contains(q) ||
                it.packageName.lowercase().contains(q) ||
                it.category.lowercase().contains(q) ||
                it.description.lowercase().contains(q)
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 16.dp, vertical = 14.dp)
    ) {
        OutlinedTextField(
            value = query,
            onValueChange = { query = it },
            placeholder = { Text(s.searchPlaceholderFull, fontSize = 14.sp) },
            leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null) },
            trailingIcon = {
                if (query.isNotEmpty()) {
                    IconButton(onClick = { query = "" }) {
                        Icon(Icons.Rounded.Close, contentDescription = s.searchClear)
                    }
                }
            },
            singleLine = true,
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth()
        )

        Spacer(Modifier.height(14.dp))
        Text(
            text = if (query.isBlank()) s.allAppsCount(results.size) else s.resultsCount(results.size),
            fontSize = 13.sp,
            fontWeight = FontWeight.Bold,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(bottom = 10.dp)
        )

        LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            items(results, key = { "search-${it.id}" }) { app ->
                Card(
                    shape = RoundedCornerShape(20.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                ) {
                    AppRankRow(
                        repository = repository,
                        rank = null,
                        app = app,
                        installedVersion = installedPackages[app.packageName],
                        purchasedAppIds = purchasedAppIds,
                        pendingPurchaseIds = pendingPurchaseIds,
                        onOpen = { onOpenApp(app) },
                        onAction = { onActionClick(app) }
                    )
                }
            }
        }
    }
}

@Composable
private fun ManageAppsScreen(
    repository: StoreRepository,
    apps: List<StoreApp>,
    installedPackages: Map<String, String>,
    onOpenApp: (StoreApp) -> Unit,
    onUpdateClick: (StoreApp) -> Unit,
    onLaunchClick: (String) -> Unit
) {
    val s = LocalUiStrings.current
    var tab by remember { mutableStateOf("installed") }
    val installedStoreApps = remember(apps, installedPackages) {
        apps.filter { installedPackages.containsKey(it.packageName) }
    }
    val updateApps = remember(installedStoreApps, installedPackages) {
        installedStoreApps.filter { app ->
            val v = installedPackages[app.packageName] ?: "0"
            compareVersions(app.version, v) > 0
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 16.dp, vertical = 16.dp)
    ) {
        Text(
            text = s.manageTitle,
            fontSize = 21.sp,
            fontWeight = FontWeight.ExtraBold,
            color = MaterialTheme.colorScheme.onBackground
        )
        Spacer(Modifier.height(12.dp))

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(16.dp))
                .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.72f))
                .padding(4.dp)
        ) {
            val tabs = listOf("installed" to s.manageInstalledTab(installedStoreApps.size), "updates" to s.manageUpdatesTab(updateApps.size))
            tabs.forEach { (key, title) ->
                val active = tab == key
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = if (active) MaterialTheme.colorScheme.surface else Color.Transparent,
                    modifier = Modifier
                        .weight(1f)
                        .clickable { tab = key }
                ) {
                    Box(contentAlignment = Alignment.Center, modifier = Modifier.padding(vertical = 10.dp)) {
                        Text(
                            text = title,
                            fontSize = 13.sp,
                            fontWeight = if (active) FontWeight.Bold else FontWeight.Medium,
                            color = if (active) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }
        }

        Spacer(Modifier.height(14.dp))
        val activeList = if (tab == "updates") updateApps else installedStoreApps

        if (activeList.isEmpty()) {
            Card(
                shape = RoundedCornerShape(24.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(28.dp),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Icon(
                        imageVector = Icons.Rounded.CheckCircle,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(36.dp)
                    )
                    Spacer(Modifier.height(10.dp))
                    Text(
                        text = if (tab == "updates") s.manageAllUpToDate else s.manageNoneInstalled,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.onBackground
                    )
                }
            }
        } else {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                items(activeList, key = { "mgr-${it.id}" }) { app ->
                    val instVer = installedPackages[app.packageName] ?: "1.0.0"
                    val hasUpdate = compareVersions(app.version, instVer) > 0
                    Card(
                        shape = RoundedCornerShape(22.dp),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { onOpenApp(app) }
                                .padding(14.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            val iconUrl = repository.resolveAssetUrl(app.iconUrl)
                            ShenallAppSquircle(
                                iconUrl = iconUrl,
                                emojiIcon = app.icon,
                                appName = app.name,
                                bgClass = app.bgClass,
                                cookieHeader = repository.cookieForUrl(iconUrl),
                                size = 52.dp,
                                cornerRadius = 15.dp,
                                fallbackAssetUri = repository.findCachedAssetUri(app.iconUrl)
                            )
                            Spacer(Modifier.width(12.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(app.name, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = MaterialTheme.colorScheme.onBackground)
                                Text(
                                    text = if (hasUpdate) s.manageInstalledVerUpdate(instVer, app.version) else s.manageVersion(instVer),
                                    fontSize = 12.sp,
                                    color = if (hasUpdate) ShenallColors.AmberStar else MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            Button(
                                onClick = { if (hasUpdate) onUpdateClick(app) else onLaunchClick(app.packageName) },
                                shape = RoundedCornerShape(99.dp),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = if (hasUpdate) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onBackground
                                ),
                                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 6.dp)
                            ) {
                                Text(if (hasUpdate) s.ctaUpdate else s.manageOpenApp, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ProfileScreen(
    repository: StoreRepository,
    userSession: UserSession?,
    developerProfile: DeveloperProfile?,
    installedCount: Int,
    updatesCount: Int,
    darkMode: Boolean,
    language: String,
    onToggleDarkMode: (Boolean) -> Unit,
    onChangeLanguage: (String) -> Unit,
    onNavigateToUpdates: () -> Unit,
    onStartVeloIdLogin: () -> Unit,
    onGuestLogin: () -> Unit,
    onLogout: () -> Unit
) {
    val s = LocalUiStrings.current
    var notifications by remember { mutableStateOf(repository.isNotificationsEnabled()) }
    var showLanguageDialog by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Text(
            text = s.profileTitle,
            fontSize = 21.sp,
            fontWeight = FontWeight.ExtraBold,
            color = MaterialTheme.colorScheme.onBackground
        )

        // Account Card
        Card(
            shape = RoundedCornerShape(24.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(20.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                if (userSession == null) {
                    Box(
                        modifier = Modifier
                            .size(60.dp)
                            .clip(RoundedCornerShape(18.dp))
                            .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.12f)),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Person,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(30.dp)
                        )
                    }
                    Spacer(Modifier.height(12.dp))
                    Text(
                        text = s.loginTitle,
                        fontSize = 17.sp,
                        fontWeight = FontWeight.ExtraBold,
                        color = MaterialTheme.colorScheme.onBackground
                    )
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = s.loginDesc,
                        fontSize = 12.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Spacer(Modifier.height(16.dp))
                    Button(
                        onClick = onStartVeloIdLogin,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.fillMaxWidth().height(46.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary)
                    ) {
                        Text(s.loginVeloId, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    }
                    Spacer(Modifier.height(8.dp))
                    OutlinedButton(
                        onClick = onGuestLogin,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.fillMaxWidth().height(44.dp)
                    ) {
                        Text(s.loginGuest, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
                    }
                } else {
                    Box(
                        modifier = Modifier
                            .size(68.dp)
                            .clip(CircleShape)
                            .background(
                                Brush.linearGradient(
                                    listOf(ShenallColors.EmeraldLight, ShenallColors.EmeraldPrimary)
                                )
                            ),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = userSession.name.take(1).uppercase(),
                            color = Color.White,
                            fontSize = 26.sp,
                            fontWeight = FontWeight.ExtraBold
                        )
                    }
                    Spacer(Modifier.height(10.dp))
                    Text(
                        text = userSession.name,
                        fontSize = 17.sp,
                        fontWeight = FontWeight.ExtraBold,
                        color = MaterialTheme.colorScheme.onBackground
                    )
                    Text(
                        text = userSession.email,
                        fontSize = 12.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Spacer(Modifier.height(6.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(
                            imageVector = Icons.Rounded.VerifiedUser,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(15.dp)
                        )
                        Spacer(Modifier.width(4.dp))
                        Text(
                            text = if (userSession.provider == "guest") s.guestLabel else s.veloidVerified,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = MaterialTheme.colorScheme.primary
                        )
                    }
                    Spacer(Modifier.height(14.dp))
                    OutlinedButton(
                        onClick = onLogout,
                        shape = RoundedCornerShape(14.dp),
                        border = BorderStroke(1.dp, ShenallColors.RoseAlert.copy(alpha = 0.35f)),
                        colors = ButtonDefaults.outlinedButtonColors(contentColor = ShenallColors.RoseAlert),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(s.logout, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                    }
                }
            }
        }

        // Developer Profile Card (auto-shown if registered)
        if (developerProfile != null) {
            Card(
                shape = RoundedCornerShape(22.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.32f))
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(16.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Box(
                        modifier = Modifier
                            .size(46.dp)
                            .clip(RoundedCornerShape(13.dp))
                            .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.14f)),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Code,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary
                        )
                    }
                    Spacer(Modifier.width(12.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(s.developerProfile, fontSize = 11.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
                        Text(developerProfile.brandName, fontSize = 15.sp, fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.onBackground)
                        Text(
                            text = "${developerProfile.accountType}${if (developerProfile.website.isNotBlank()) " · ${developerProfile.website}" else ""}",
                            fontSize = 12.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
            }
        }

        // Activity Section
        Text(s.sectionActivity, fontSize = 12.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Card(
            shape = RoundedCornerShape(20.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { onNavigateToUpdates() }
                    .padding(16.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(Icons.Rounded.Download, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                Spacer(Modifier.width(12.dp))
                Text(s.menuInstalledApps, modifier = Modifier.weight(1f), fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                Text(
                    text = if (updatesCount > 0) s.installedSummaryWithUpdates(installedCount, updatesCount) else s.installedSummary(installedCount),
                    fontSize = 12.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Icon(Icons.Rounded.ChevronRight, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }

        // System Settings Section
        Text(s.sectionSettings, fontSize = 12.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Card(
            shape = RoundedCornerShape(20.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
        ) {
            Column {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(Icons.Rounded.DarkMode, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
                    Spacer(Modifier.width(12.dp))
                    Text(s.settingDarkMode, modifier = Modifier.weight(1f), fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                    Switch(
                        checked = darkMode,
                        onCheckedChange = onToggleDarkMode,
                        colors = SwitchDefaults.colors(checkedTrackColor = MaterialTheme.colorScheme.primary)
                    )
                }
                HorizontalDivider(thickness = 1.dp, color = MaterialTheme.colorScheme.outline)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(Icons.Rounded.Notifications, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
                    Spacer(Modifier.width(12.dp))
                    Text(s.settingNotifications, modifier = Modifier.weight(1f), fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                    Switch(
                        checked = notifications,
                        onCheckedChange = {
                            notifications = it
                            repository.setNotificationsEnabled(it)
                        },
                        colors = SwitchDefaults.colors(checkedTrackColor = MaterialTheme.colorScheme.primary)
                    )
                }
                HorizontalDivider(thickness = 1.dp, color = MaterialTheme.colorScheme.outline)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { showLanguageDialog = true }
                        .padding(horizontal = 16.dp, vertical = 14.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(Icons.Rounded.Language, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
                    Spacer(Modifier.width(12.dp))
                    Text(s.settingLanguage, modifier = Modifier.weight(1f), fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                    Text(s.displayName, fontSize = 12.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
                    Spacer(Modifier.width(4.dp))
                    Icon(Icons.Rounded.ChevronRight, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(18.dp))
                }
            }
        }

        Text(
            text = s.versionFooter(BuildConfig.VERSION_NAME),
            fontSize = 11.sp,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier
                .align(Alignment.CenterHorizontally)
                .padding(top = 4.dp, bottom = 12.dp)
        )
    }

    if (showLanguageDialog) {
        val options = listOf(
            "th" to "ภาษาไทย (Thai)",
            "en" to "English (US)",
            "zh" to "中文 (Chinese)"
        )
        AlertDialog(
            onDismissRequest = { showLanguageDialog = false },
            title = { Text(s.langPickerTitle, fontWeight = FontWeight.Bold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    options.forEach { (code, label) ->
                        val active = language == code
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = if (active) MaterialTheme.colorScheme.primary.copy(alpha = 0.12f) else MaterialTheme.colorScheme.background,
                            border = BorderStroke(
                                width = if (active) 1.5.dp else 1.dp,
                                color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline
                            ),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable {
                                    onChangeLanguage(code)
                                    showLanguageDialog = false
                                }
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 16.dp, vertical = 14.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(
                                    text = label,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 14.sp,
                                    color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onBackground
                                )
                                if (active) {
                                    Icon(
                                        imageVector = Icons.Rounded.CheckCircle,
                                        contentDescription = null,
                                        tint = MaterialTheme.colorScheme.primary,
                                        modifier = Modifier.size(20.dp)
                                    )
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showLanguageDialog = false }) {
                    Text(s.close)
                }
            }
        )
    }
}

@Composable
private fun AppDetailScreen(
    repository: StoreRepository,
    app: StoreApp,
    installedVersion: String?,
    purchasedAppIds: Set<String>,
    pendingPurchaseIds: Set<String>,
    userSession: UserSession?,
    snackbarHostState: SnackbarHostState,
    onBack: () -> Unit,
    onInstallClick: (StoreApp, String) -> Unit,
    onLaunchClick: (String) -> Unit
) {
    val s = LocalUiStrings.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var selectedArch by remember(app.id) {
        mutableStateOf(app.archVariants.firstOrNull()?.key ?: "arm64")
    }
    var reviews by remember(app.id) { mutableStateOf<List<AppReview>>(emptyList()) }
    var liveRating by remember(app.id) { mutableStateOf(app.rating) }
    var liveReviewCount by remember(app.id) { mutableIntStateOf(app.reviewCount) }
    var showReviewDialog by remember { mutableStateOf(false) }
    var showReportDialog by remember { mutableStateOf(false) }

    LaunchedEffect(app.id) {
        val loaded = withContext(Dispatchers.IO) { repository.fetchReviews(app.id) }
        reviews = loaded
    }

    val isInstalled = installedVersion != null
    val hasUpdate = isInstalled && compareVersions(app.version, installedVersion ?: "0") > 0
    val isOwned = !app.isPaid ||
        app.isPurchased ||
        purchasedAppIds.contains(app.id) ||
        (app.packageName.isNotBlank() && purchasedAppIds.contains(app.packageName))
    val isPending = !isOwned && (
        pendingPurchaseIds.contains(app.id) ||
            (app.packageName.isNotBlank() && pendingPurchaseIds.contains(app.packageName))
        )
    val needsPurchase = !isOwned && (!isInstalled || hasUpdate)

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Surface(
                shape = RoundedCornerShape(99.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                modifier = Modifier.clickable { onBack() }
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(Icons.Rounded.ArrowBack, contentDescription = s.back, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text(s.backToStore, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                }
            }

            TextButton(onClick = { showReportDialog = true }) {
                Icon(Icons.Rounded.Flag, contentDescription = null, tint = ShenallColors.RoseAlert, modifier = Modifier.size(15.dp))
                Spacer(Modifier.width(4.dp))
                Text(s.reportViolation, color = ShenallColors.RoseAlert, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            }
        }

        Card(
            shape = RoundedCornerShape(26.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
        ) {
            Column(modifier = Modifier.padding(20.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    val iconUrl = repository.resolveAssetUrl(app.iconUrl)
                    ShenallAppSquircle(
                        iconUrl = iconUrl,
                        emojiIcon = app.icon,
                        appName = app.name,
                        bgClass = app.bgClass,
                        cookieHeader = repository.cookieForUrl(iconUrl),
                        size = 78.dp,
                        cornerRadius = 21.dp,
                        emojiFontSize = 34.sp,
                        fallbackAssetUri = repository.findCachedAssetUri(app.iconUrl)
                    )
                    Spacer(Modifier.width(16.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = app.name,
                            fontSize = 20.sp,
                            fontWeight = FontWeight.ExtraBold,
                            color = MaterialTheme.colorScheme.onBackground
                        )
                        Text(
                            text = app.developer,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = MaterialTheme.colorScheme.primary
                        )
                        Spacer(Modifier.height(4.dp))
                        Text(
                            text = app.category,
                            fontSize = 12.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }

                Spacer(Modifier.height(16.dp))
                HorizontalDivider(thickness = 1.dp, color = MaterialTheme.colorScheme.outline)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 12.dp),
                    horizontalArrangement = Arrangement.SpaceEvenly
                ) {
                    MetricItem(value = "$liveRating ★", label = s.metricRating)
                    MetricItem(value = app.primaryDownloadSize(selectedArch), label = s.metricSize)
                    MetricItem(value = formatCompactCount(app.downloadCount), label = s.metricDownloads)
                }
                HorizontalDivider(thickness = 1.dp, color = MaterialTheme.colorScheme.outline)

                if (app.archVariants.isNotEmpty()) {
                    Spacer(Modifier.height(14.dp))
                    Text(s.archLabel, fontSize = 11.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Spacer(Modifier.height(6.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        app.archVariants.forEach { arch ->
                            val active = selectedArch == arch.key
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = if (active) MaterialTheme.colorScheme.primary.copy(alpha = 0.14f) else MaterialTheme.colorScheme.background,
                                border = BorderStroke(
                                    width = if (active) 2.dp else 1.dp,
                                    color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline
                                ),
                                modifier = Modifier
                                    .weight(1f)
                                    .clickable { selectedArch = arch.key }
                            ) {
                                Box(contentAlignment = Alignment.Center, modifier = Modifier.padding(vertical = 10.dp)) {
                                    Text(
                                        text = arch.label,
                                        fontSize = 12.sp,
                                        fontWeight = if (active) FontWeight.Bold else FontWeight.Medium,
                                        color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onBackground
                                    )
                                }
                            }
                        }
                    }
                }

                Spacer(Modifier.height(16.dp))
                Button(
                    onClick = {
                        if (isInstalled && !hasUpdate) {
                            onLaunchClick(app.packageName)
                        } else {
                            onInstallClick(app, selectedArch)
                        }
                    },
                    shape = RoundedCornerShape(16.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = if (isInstalled && !hasUpdate) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.primary
                    ),
                    modifier = Modifier.fillMaxWidth().height(50.dp)
                ) {
                    Text(
                        text = when {
                            hasUpdate && isOwned -> s.detailUpdateBtn(app.version, app.primaryDownloadSize(selectedArch))
                            isInstalled && !hasUpdate -> s.detailOpenBtn(installedVersion ?: "")
                            isPending -> s.detailPendingBtn(app.formattedPrice(true))
                            needsPurchase -> s.detailBuyBtn(app.formattedPrice(true), app.primaryDownloadSize(selectedArch))
                            else -> s.detailInstallBtn(app.primaryDownloadSize(selectedArch))
                        },
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Bold
                    )
                }

                if (app.isPaid && isOwned && !isInstalled) {
                    Spacer(Modifier.height(8.dp))
                    Text(
                        text = s.detailPurchasedHint,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.primary
                    )
                }

                Spacer(Modifier.height(10.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(Icons.Rounded.VerifiedUser, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(15.dp))
                    Spacer(Modifier.width(6.dp))
                    Text(s.detailAiVerified, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.primary)
                }
            }
        }

        if (app.screenshotUrls.isNotEmpty()) {
            Card(
                shape = RoundedCornerShape(24.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
            ) {
                Column(modifier = Modifier.padding(18.dp)) {
                    Text(s.detailScreenshots, fontSize = 15.sp, fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.onBackground)
                    Spacer(Modifier.height(12.dp))
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        items(app.screenshotUrls) { rawUrl ->
                            val resolved = repository.resolveAssetUrl(rawUrl)
                            val cookie = repository.cookieForUrl(resolved)
                            val req = ImageRequest.Builder(context)
                                .data(resolved)
                                .crossfade(true)
                                .apply { if (cookie.isNotBlank()) addHeader("Cookie", cookie) }
                                .build()
                            AsyncImage(
                                model = req,
                                contentDescription = "Screenshot",
                                contentScale = ContentScale.Crop,
                                modifier = Modifier
                                    .width(166.dp)
                                    .height(290.dp)
                                    .clip(RoundedCornerShape(16.dp))
                                    .border(1.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(16.dp))
                            )
                        }
                    }
                }
            }
        }

        Card(
            shape = RoundedCornerShape(24.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
        ) {
            Column(modifier = Modifier.padding(18.dp)) {
                Text(s.detailAbout, fontSize = 15.sp, fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.onBackground)
                Spacer(Modifier.height(8.dp))
                Text(
                    text = app.displayDescription,
                    fontSize = 13.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    lineHeight = 20.sp
                )
            }
        }

        Card(
            shape = RoundedCornerShape(24.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
        ) {
            Column(modifier = Modifier.padding(18.dp)) {
                Text(s.detailTech, fontSize = 15.sp, fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.onBackground)
                Spacer(Modifier.height(10.dp))
                TechSpecRow(s.specLatestVersion, app.version)
                HorizontalDivider(thickness = 1.dp, color = MaterialTheme.colorScheme.outline)
                TechSpecRow(s.specAndroid, app.androidVersion)
                HorizontalDivider(thickness = 1.dp, color = MaterialTheme.colorScheme.outline)
                TechSpecRow(s.specPackage, app.packageName, mono = true)
            }
        }

        Card(
            shape = RoundedCornerShape(24.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
        ) {
            Column(modifier = Modifier.padding(18.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(s.detailReviews, fontSize = 15.sp, fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.onBackground)
                    Button(
                        onClick = { showReviewDialog = true },
                        shape = RoundedCornerShape(99.dp),
                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.14f), contentColor = MaterialTheme.colorScheme.primary)
                    ) {
                        Text(s.writeReview, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    }
                }
                Spacer(Modifier.height(12.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(liveRating, fontSize = 32.sp, fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.onBackground)
                    Spacer(Modifier.width(12.dp))
                    Column {
                        Text("★★★★★", color = ShenallColors.AmberStar, fontSize = 14.sp)
                        Text(
                            text = if (liveReviewCount > 0) s.reviewCountLabel(liveReviewCount) else s.noReviewsYet,
                            fontSize = 12.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }

                if (reviews.isNotEmpty()) {
                    Spacer(Modifier.height(14.dp))
                    reviews.take(10).forEach { rev ->
                        HorizontalDivider(thickness = 1.dp, color = MaterialTheme.colorScheme.outline)
                        Column(modifier = Modifier.padding(vertical = 10.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(rev.author, fontWeight = FontWeight.Bold, fontSize = 13.sp, color = MaterialTheme.colorScheme.onBackground)
                                Text("★".repeat(rev.rating), color = ShenallColors.AmberStar, fontSize = 12.sp)
                            }
                            if (rev.text.isNotBlank()) {
                                Spacer(Modifier.height(4.dp))
                                Text(rev.text, fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                    }
                }
            }
        }

        Spacer(Modifier.height(16.dp))
    }

    if (showReviewDialog) {
        var starCount by remember { mutableIntStateOf(5) }
        var reviewText by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showReviewDialog = false },
            title = { Text(s.reviewDialogTitle(app.name), fontWeight = FontWeight.Bold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        for (i in 1..5) {
                            Icon(
                                imageVector = Icons.Rounded.Star,
                                contentDescription = "$i ★",
                                tint = if (i <= starCount) ShenallColors.AmberStar else MaterialTheme.colorScheme.surfaceVariant,
                                modifier = Modifier
                                    .size(32.dp)
                                    .clickable { starCount = i }
                            )
                        }
                    }
                    OutlinedTextField(
                        value = reviewText,
                        onValueChange = { reviewText = it },
                        placeholder = { Text(s.reviewPlaceholder) },
                        minLines = 3,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        showReviewDialog = false
                        scope.launch {
                            val author = userSession?.name ?: s.defaultReviewer
                            val res = withContext(Dispatchers.IO) {
                                repository.postReview(app.id, starCount, author, reviewText)
                            }
                            if (res != null) {
                                liveRating = res.first
                                liveReviewCount = res.second
                                reviews = listOf(AppReview("new", author, starCount, reviewText, "")) + reviews
                                snackbarHostState.showSnackbar(s.reviewSaved)
                            } else {
                                snackbarHostState.showSnackbar(s.reviewFailed)
                            }
                        }
                    }
                ) {
                    Text(s.submitReview)
                }
            },
            dismissButton = {
                TextButton(onClick = { showReviewDialog = false }) { Text(s.cancel) }
            }
        )
    }

    if (showReportDialog) {
        var reason by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showReportDialog = false },
            title = { Text(s.reportViolation, fontWeight = FontWeight.Bold) },
            text = {
                OutlinedTextField(
                    value = reason,
                    onValueChange = { reason = it },
                    placeholder = { Text(s.reportPlaceholder) },
                    minLines = 3,
                    modifier = Modifier.fillMaxWidth()
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        val clean = reason.trim()
                        showReportDialog = false
                        if (clean.isNotEmpty()) {
                            scope.launch {
                                val ok = withContext(Dispatchers.IO) {
                                    repository.submitReport(app.id, app.name, clean, userSession?.email ?: "")
                                }
                                snackbarHostState.showSnackbar(
                                    if (ok) s.reportSent else s.reportFailed
                                )
                            }
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = ShenallColors.RoseAlert)
                ) {
                    Text(s.submitReport)
                }
            },
            dismissButton = {
                TextButton(onClick = { showReportDialog = false }) { Text(s.cancel) }
            }
        )
    }
}

@Composable
private fun MetricItem(value: String, label: String) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(value, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp, color = MaterialTheme.colorScheme.onBackground)
        Text(label, fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun TechSpecRow(title: String, value: String, mono: Boolean = false) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 10.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(title, fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.width(12.dp))
        Text(
            text = value,
            fontSize = 13.sp,
            fontWeight = FontWeight.Bold,
            fontFamily = if (mono) FontFamily.Monospace else FontFamily.Default,
            color = MaterialTheme.colorScheme.onBackground,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
    }
}

@Composable
private fun BackgroundDownloadsDock(
    repository: StoreRepository,
    tasks: List<BackgroundDownloadTask>,
    onFocusTask: (BackgroundDownloadTask) -> Unit,
    onCancelTask: (String) -> Unit,
    onRetryTask: (BackgroundDownloadTask) -> Unit,
    onInstallTask: (BackgroundDownloadTask) -> Unit,
    onClearCompleted: () -> Unit
) {
    val s = LocalUiStrings.current
    var expanded by remember { mutableStateOf(false) }
    val activeTasks = tasks.filter { it.stage == "downloading" }
    val lead = activeTasks.firstOrNull() ?: tasks.firstOrNull() ?: return
    val leadIconUrl = repository.resolveAssetUrl(lead.app.iconUrl)

    Surface(
        color = MaterialTheme.colorScheme.surface,
        tonalElevation = 4.dp,
        shadowElevation = 6.dp,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(modifier = Modifier.fillMaxWidth()) {
            if (expanded) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 10.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        s.bgQueueTitle(tasks.size),
                        fontWeight = FontWeight.ExtraBold,
                        fontSize = 13.sp,
                        color = MaterialTheme.colorScheme.onBackground
                    )
                    TextButton(onClick = onClearCompleted) {
                        Text(s.bgQueueClear, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    }
                }
                HorizontalDivider(color = MaterialTheme.colorScheme.outline)
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    tasks.forEach { t ->
                        val tIcon = repository.resolveAssetUrl(t.app.iconUrl)
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                .background(MaterialTheme.colorScheme.background)
                                .clickable { onFocusTask(t) }
                                .padding(10.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            ShenallAppSquircle(
                                iconUrl = tIcon,
                                emojiIcon = t.app.icon,
                                appName = t.app.name,
                                bgClass = t.app.bgClass,
                                cookieHeader = repository.cookieForUrl(tIcon),
                                size = 38.dp,
                                cornerRadius = 11.dp,
                                fallbackAssetUri = repository.findCachedAssetUri(t.app.iconUrl)
                            )
                            Spacer(Modifier.width(10.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(t.app.name, fontWeight = FontWeight.Bold, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(t.statusText, fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Spacer(Modifier.height(4.dp))
                                LinearProgressIndicator(
                                    progress = { (t.percent / 100f).coerceIn(0f, 1f) },
                                    modifier = Modifier.fillMaxWidth().height(5.dp).clip(RoundedCornerShape(99.dp)),
                                    color = if (t.stage == "error" || t.stage == "cancelled") ShenallColors.RoseAlert else MaterialTheme.colorScheme.primary
                                )
                            }
                            Spacer(Modifier.width(8.dp))
                            when (t.stage) {
                                "downloading" -> TextButton(onClick = { onCancelTask(t.id) }) {
                                    Text(s.cancel, color = ShenallColors.RoseAlert, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                                }
                                "ready" -> Button(
                                    onClick = { onInstallTask(t) },
                                    shape = RoundedCornerShape(99.dp),
                                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
                                    modifier = Modifier.height(32.dp)
                                ) {
                                    Text(s.install, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                                }
                                else -> TextButton(onClick = { onRetryTask(t) }) {
                                    Text(s.retry, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                    }
                }
                HorizontalDivider(color = MaterialTheme.colorScheme.outline)
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { expanded = !expanded }
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                ShenallAppSquircle(
                    iconUrl = leadIconUrl,
                    emojiIcon = lead.app.icon,
                    appName = lead.app.name,
                    bgClass = lead.app.bgClass,
                    cookieHeader = repository.cookieForUrl(leadIconUrl),
                    size = 38.dp,
                    cornerRadius = 11.dp,
                    fallbackAssetUri = repository.findCachedAssetUri(lead.app.iconUrl)
                )
                Spacer(Modifier.width(10.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(
                            text = if (activeTasks.size > 1) s.bgQueueMore(lead.app.name, activeTasks.size - 1) else lead.app.name,
                            fontWeight = FontWeight.Bold,
                            fontSize = 13.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f)
                        )
                        Spacer(Modifier.width(8.dp))
                        Text(
                            text = if (lead.stage == "ready") s.bgReady else "${lead.percent}%",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.ExtraBold,
                            color = MaterialTheme.colorScheme.primary
                        )
                    }
                    Text(
                        lead.statusText,
                        fontSize = 11.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Spacer(Modifier.height(4.dp))
                    LinearProgressIndicator(
                        progress = { (lead.percent / 100f).coerceIn(0f, 1f) },
                        modifier = Modifier.fillMaxWidth().height(4.dp).clip(RoundedCornerShape(99.dp)),
                        color = if (lead.stage == "error" || lead.stage == "cancelled") ShenallColors.RoseAlert else MaterialTheme.colorScheme.primary
                    )
                }
                Spacer(Modifier.width(6.dp))
                Icon(
                    imageVector = if (expanded) Icons.Rounded.KeyboardArrowDown else Icons.Rounded.KeyboardArrowUp,
                    contentDescription = s.bgQueueTitle(tasks.size),
                    tint = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }
    }
}

@Composable
private fun DownloadInstallDialog(
    repository: StoreRepository,
    task: BackgroundDownloadTask,
    onTriggerInstall: (File) -> Unit,
    onMinimize: () -> Unit,
    onCancel: () -> Unit,
    onRetry: () -> Unit
) {
    val s = LocalUiStrings.current
    val app = task.app
    val iconUrl = repository.resolveAssetUrl(app.iconUrl)

    Dialog(onDismissRequest = onMinimize) {
        Card(
            shape = RoundedCornerShape(26.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(22.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Box(modifier = Modifier.fillMaxWidth()) {
                    Text(
                        "SHENALL.",
                        fontWeight = FontWeight.ExtraBold,
                        fontSize = 16.sp,
                        color = MaterialTheme.colorScheme.onBackground,
                        modifier = Modifier.align(Alignment.Center)
                    )
                    IconButton(
                        onClick = onMinimize,
                        modifier = Modifier.align(Alignment.CenterEnd).size(28.dp)
                    ) {
                        Icon(Icons.Rounded.Close, contentDescription = s.minimizeToBg, tint = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
                Spacer(Modifier.height(14.dp))

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(16.dp))
                        .background(MaterialTheme.colorScheme.background)
                        .padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    ShenallAppSquircle(
                        iconUrl = iconUrl,
                        emojiIcon = app.icon,
                        appName = app.name,
                        bgClass = app.bgClass,
                        cookieHeader = repository.cookieForUrl(iconUrl),
                        size = 46.dp,
                        cornerRadius = 14.dp,
                        fallbackAssetUri = repository.findCachedAssetUri(app.iconUrl)
                    )
                    Spacer(Modifier.width(12.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(app.name, fontWeight = FontWeight.Bold, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text("APK · ${app.size}", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }

                Spacer(Modifier.height(16.dp))
                when (task.stage) {
                    "ready" -> {
                        Icon(Icons.Rounded.CheckCircle, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(42.dp))
                        Spacer(Modifier.height(8.dp))
                        Text(s.dlReadyTitle, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp)
                        Text(s.dlReadyDesc, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Spacer(Modifier.height(14.dp))
                        Button(
                            onClick = { task.apkFile?.let(onTriggerInstall) },
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier.fillMaxWidth().height(46.dp)
                        ) {
                            Text(s.dlInstallNow, fontWeight = FontWeight.Bold)
                        }
                    }

                    "error", "cancelled" -> {
                        Text(task.statusText, color = ShenallColors.RoseAlert, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
                        Spacer(Modifier.height(14.dp))
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(onClick = onMinimize, shape = RoundedCornerShape(14.dp), modifier = Modifier.weight(1f)) {
                                Text(s.close)
                            }
                            Button(onClick = onRetry, shape = RoundedCornerShape(14.dp), modifier = Modifier.weight(1f)) {
                                Text(s.retry)
                            }
                        }
                    }

                    else -> {
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text(task.statusText, fontSize = 12.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
                            Text("${task.percent}%", fontSize = 12.sp, fontWeight = FontWeight.ExtraBold)
                        }
                        Spacer(Modifier.height(8.dp))
                        LinearProgressIndicator(
                            progress = { (task.percent / 100f).coerceIn(0f, 1f) },
                            modifier = Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(99.dp)),
                            color = MaterialTheme.colorScheme.primary
                        )
                        Spacer(Modifier.height(10.dp))
                        Text(s.dlBgHint, fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Spacer(Modifier.height(14.dp))
                        OutlinedButton(
                            onClick = onMinimize,
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier.fillMaxWidth().height(44.dp)
                        ) {
                            Text(s.dlContinueBg, fontWeight = FontWeight.Bold)
                        }
                        Spacer(Modifier.height(6.dp))
                        TextButton(onClick = onCancel) {
                            Text(s.dlCancel, color = ShenallColors.RoseAlert, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PromptPayCheckoutSheet(
    repository: StoreRepository,
    app: StoreApp,
    userSession: UserSession?,
    paymentConfig: PaymentConfig,
    isPendingVerification: Boolean,
    isSubmittingSlip: Boolean,
    onDismiss: () -> Unit,
    onStartVeloIdLogin: () -> Unit,
    onPickSlip: () -> Unit,
    onRefreshStatus: () -> Unit,
    onSessionPaid: (String) -> Unit,
    onSessionPending: () -> Unit
) {
    val s = LocalUiStrings.current
    val context = LocalContext.current
    val clipboard = LocalClipboardManager.current
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val iconUrl = repository.resolveAssetUrl(app.iconUrl)
    val isSignedIn = userSession != null &&
        userSession.provider != "guest" &&
        userSession.email.isNotBlank() &&
        userSession.email.trim().lowercase() != "guest@shenall.store"

    var qrInfo by remember(app.id) { mutableStateOf<PromptPayQrInfo?>(null) }
    var qrError by remember(app.id) { mutableStateOf<String?>(null) }
    var isLoadingQr by remember(app.id) { mutableStateOf(false) }
    var qrSaved by remember(app.id) { mutableStateOf(false) }
    var autoSavedQrKey by remember(app.id) { mutableStateOf("") }
    var paymentSession by remember(app.id) { mutableStateOf<PaymentSessionInfo?>(null) }
    var sessionStatusText by remember(app.id) { mutableStateOf("") }
    var sessionUnlocked by remember(app.id) { mutableStateOf(false) }
    var sessionPendingNotified by remember(app.id) { mutableStateOf(false) }
    var stripeStatusText by remember(app.id) { mutableStateOf("") }
    var stripeChecking by remember(app.id) { mutableStateOf(false) }
    val coroutineScope = rememberCoroutineScope()

    LaunchedEffect(app.id, isSignedIn, paymentConfig.stripeConfigured, paymentConfig.promptPayId) {
        if (!isSignedIn) {
            isLoadingQr = false
            return@LaunchedEffect
        }
        isLoadingQr = true
        qrError = null
        val email = userSession?.email.orEmpty()
        val name = userSession?.name.orEmpty()

        // Refresh payment config so switching to Stripe takes effect immediately
        val liveCfg = withContext(Dispatchers.IO) { repository.fetchPaymentConfig() }
        val useStripe = liveCfg.stripeConfigured || paymentConfig.stripeConfigured
        if (useStripe && email.isNotBlank()) {
            val stripeRes = withContext(Dispatchers.IO) {
                repository.createStripePromptPay(app.id, email, name)
            }
            val sInfo = stripeRes.getOrNull()
            if (sInfo != null && sInfo.paymentIntentId == "ALREADY_OWNED") {
                sessionUnlocked = true
                onSessionPaid("")
                isLoadingQr = false
                return@LaunchedEffect
            }
            if (sInfo != null && sInfo.provider == "stripe" && sInfo.qrDataUrl.isNotBlank()) {
                qrInfo = sInfo
                stripeStatusText = s.checkoutStripeWaiting
                isLoadingQr = false
                return@LaunchedEffect
            }
            if (sInfo == null || !sInfo.belowStripeMinimum || !liveCfg.promptPayConfigured) {
                qrError = stripeRes.exceptionOrNull()?.message ?: s.checkoutGatewayWarning
                isLoadingQr = false
                return@LaunchedEffect
            }
            // Hybrid routing: price < ฿10 routes directly to Shenall Store PromptPay QR + slip
        }

        val result = withContext(Dispatchers.IO) { repository.fetchPromptPayQr(app.id) }
        result.onSuccess { info ->
            qrInfo = info
            if (email.isNotBlank()) {
                val sessionRes = withContext(Dispatchers.IO) {
                    repository.createPaymentSession(app.id, email, name)
                }
                sessionRes.onSuccess { sess ->
                    paymentSession = sess
                    sessionStatusText = s.checkoutWaitingCrossDevice
                }
            }
        }.onFailure { err ->
            qrError = err.message
        }
        isLoadingQr = false
    }

    // Live polling for Stripe PromptPay QR (instant auto-unlock, no slip needed)
    LaunchedEffect(qrInfo?.paymentIntentId, qrInfo?.provider) {
        val piId = qrInfo?.paymentIntentId.orEmpty()
        if (qrInfo?.provider != "stripe" || piId.isBlank() || piId == "ALREADY_OWNED") return@LaunchedEffect
        while (!sessionUnlocked) {
            delay(2500L)
            val statusRes = withContext(Dispatchers.IO) {
                repository.fetchStripePaymentStatus(piId)
            }
            val info = statusRes.getOrNull() ?: continue
            when (info.status) {
                "paid" -> {
                    sessionUnlocked = true
                    onSessionPaid(info.downloadUrl)
                    break
                }
                "canceled", "failed" -> {
                    stripeStatusText = s.checkoutStripeExpired
                    break
                }
            }
        }
    }

    LaunchedEffect(paymentSession?.sessionId) {
        val sid = paymentSession?.sessionId ?: return@LaunchedEffect
        while (!sessionUnlocked) {
            delay(3000L)
            val pollRes = withContext(Dispatchers.IO) {
                repository.fetchPaymentSessionStatus(sid)
            }
            val info = pollRes.getOrNull() ?: continue
            when {
                info.status == "paid" -> {
                    sessionUnlocked = true
                    onSessionPaid(info.downloadUrl)
                    break
                }
                info.status == "pending_verification" -> {
                    sessionStatusText = s.checkoutReceivedCrossDevice
                    if (!sessionPendingNotified) {
                        sessionPendingNotified = true
                        onSessionPending()
                    }
                }
                info.status == "rejected" -> {
                    sessionStatusText = s.checkoutRejectedCrossDevice
                }
                info.expired -> {
                    sessionStatusText = s.checkoutExpiredCrossDevice
                    break
                }
            }
        }
    }

    val uploadQrBitmap = remember(paymentSession?.uploadQrDataUrl) {
        val raw = paymentSession?.uploadQrDataUrl ?: return@remember null
        val base64Part = raw.substringAfter("base64,", "")
        if (base64Part.isBlank()) return@remember null
        try {
            val bytes = Base64.decode(base64Part, Base64.DEFAULT)
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()
        } catch (_: Exception) {
            null
        }
    }

    val qrBytes = remember(qrInfo?.qrDataUrl) {
        val raw = qrInfo?.qrDataUrl ?: return@remember null
        val base64Part = raw.substringAfter("base64,", "")
        if (base64Part.isBlank()) return@remember null
        try {
            Base64.decode(base64Part, Base64.DEFAULT)
        } catch (_: Exception) {
            null
        }
    }

    val qrBitmap = remember(qrBytes) {
        val bytes = qrBytes ?: return@remember null
        try {
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()
        } catch (_: Exception) {
            null
        }
    }

    val qrFileName = remember(app.packageName, app.id, qrInfo?.amount) {
        val rawKey = app.packageName.ifBlank { app.id }.trim()
        val safeKey = rawKey.replace(Regex("[^a-zA-Z0-9._-]"), "_").trim('_').ifBlank { "shenall_app" }
        val amt = qrInfo?.amount ?: app.price
        val amtStr = if ((amt % 1.0) == 0.0) amt.toInt().toString() else String.format(java.util.Locale.US, "%.2f", amt)
        "PromptPay_${safeKey}_${amtStr}THB.png"
    }

    LaunchedEffect(qrBytes, qrFileName) {
        val bytes = qrBytes ?: return@LaunchedEffect
        val key = "${app.id}|$qrFileName|${bytes.size}"
        if (autoSavedQrKey == key) return@LaunchedEffect
        autoSavedQrKey = key
        val ok = withContext(Dispatchers.IO) {
            saveQrPngToGallery(context, bytes, qrFileName)
        }
        qrSaved = ok
        if (!ok) {
            android.widget.Toast.makeText(
                context,
                s.checkoutQrSaveFailed,
                android.widget.Toast.LENGTH_SHORT
            ).show()
        }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = MaterialTheme.colorScheme.surface,
        shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .navigationBarsPadding()
                .padding(horizontal = 20.dp)
                .padding(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = s.checkoutSheetTitle,
                    fontSize = 17.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = MaterialTheme.colorScheme.onBackground
                )
                IconButton(onClick = onDismiss, modifier = Modifier.size(32.dp)) {
                    Icon(Icons.Rounded.Close, contentDescription = s.close, tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(18.dp))
                    .background(MaterialTheme.colorScheme.background)
                    .border(1.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(18.dp))
                    .padding(14.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                ShenallAppSquircle(
                    iconUrl = iconUrl,
                    emojiIcon = app.icon,
                    appName = app.name,
                    bgClass = app.bgClass,
                    cookieHeader = repository.cookieForUrl(iconUrl),
                    size = 52.dp,
                    cornerRadius = 15.dp,
                    fallbackAssetUri = repository.findCachedAssetUri(app.iconUrl)
                )
                Spacer(Modifier.width(12.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = app.name,
                        fontWeight = FontWeight.ExtraBold,
                        fontSize = 15.sp,
                        color = MaterialTheme.colorScheme.onBackground,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = app.developer,
                        fontSize = 12.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Spacer(Modifier.width(10.dp))
                Text(
                    text = app.formattedPrice(true),
                    fontSize = 18.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = MaterialTheme.colorScheme.primary
                )
            }

            if (!isSignedIn) {
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = ShenallColors.AmberStar.copy(alpha = 0.12f),
                    border = BorderStroke(1.dp, ShenallColors.AmberStar.copy(alpha = 0.45f))
                ) {
                    Text(
                        text = s.checkoutGuestNotice,
                        fontSize = 12.sp,
                        lineHeight = 18.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = ShenallColors.AmberStar,
                        modifier = Modifier.padding(12.dp)
                    )
                }

                Card(
                    shape = RoundedCornerShape(16.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.background),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 11.dp),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(s.checkoutBuyerLabel, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(
                            text = s.guestLabel,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.onBackground
                        )
                    }
                }

                Button(
                    onClick = onStartVeloIdLogin,
                    shape = RoundedCornerShape(16.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.primary
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(50.dp)
                ) {
                    Text(
                        text = s.checkoutLoginCta,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Bold
                    )
                }
            } else {
                if (isPendingVerification) {
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = ShenallColors.AmberStar.copy(alpha = 0.12f),
                        border = BorderStroke(1.dp, ShenallColors.AmberStar.copy(alpha = 0.45f))
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Text(
                                text = s.checkoutPendingNotice,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = ShenallColors.AmberStar
                            )
                            OutlinedButton(
                                onClick = onRefreshStatus,
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text(s.checkoutRefreshStatus, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }

                val currentQr = qrInfo
                if (isLoadingQr) {
                    LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                } else if (qrBitmap != null && currentQr != null) {
                    Card(
                        shape = RoundedCornerShape(18.dp),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.background),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(14.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(16.dp))
                                    .background(Color.White)
                                    .padding(10.dp)
                            ) {
                                Image(
                                    bitmap = qrBitmap,
                                    contentDescription = "PromptPay QR",
                                    modifier = Modifier.size(170.dp),
                                    contentScale = ContentScale.Fit
                                )
                            }
                            Text(
                                text = currentQr.promptPayName.ifBlank { paymentConfig.promptPayName },
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Bold,
                                color = MaterialTheme.colorScheme.onBackground
                            )
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                if (currentQr.provider != "stripe" && currentQr.promptPayId.isNotBlank()) {
                                    Text(
                                        text = currentQr.promptPayId,
                                        fontSize = 13.sp,
                                        fontFamily = FontFamily.Monospace,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                    TextButton(
                                        onClick = {
                                            clipboard.setText(AnnotatedString(currentQr.promptPayId))
                                            android.widget.Toast.makeText(
                                                context,
                                                s.checkoutCopiedPromptPay,
                                                android.widget.Toast.LENGTH_SHORT
                                            ).show()
                                        }
                                    ) {
                                        Text(s.checkoutCopyPromptPay, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                                    }
                                }
                                TextButton(
                                    onClick = {
                                        val bytes = qrBytes ?: return@TextButton
                                        coroutineScope.launch {
                                            val ok = withContext(Dispatchers.IO) {
                                                saveQrPngToGallery(context, bytes, qrFileName)
                                            }
                                            qrSaved = ok
                                            android.widget.Toast.makeText(
                                                context,
                                                if (ok) s.checkoutQrAutoSaved else s.checkoutQrSaveFailed,
                                                android.widget.Toast.LENGTH_SHORT
                                            ).show()
                                        }
                                    }
                                ) {
                                    Text(s.checkoutSaveQr, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                                }
                            }
                            val isStripeQr = currentQr.provider == "stripe"
                            if (isStripeQr || (paymentConfig.stripeConfigured && currentQr.amount < 10.0)) {
                                val cardAccent = if (isStripeQr) {
                                    MaterialTheme.colorScheme.primary
                                } else {
                                    Color(0xFF0284C7)
                                }
                                val recipientDisplay = if (isStripeQr) {
                                    currentQr.recipientName
                                        .ifBlank { paymentConfig.stripeRecipientName }
                                        .ifBlank { "STRIPE PAYMENTS (THAILAND) LTD" }
                                } else {
                                    currentQr.recipientName
                                        .ifBlank { paymentConfig.promptPayRecipientName }
                                        .ifBlank { "นายวรากร ไฮ้สุวรรณ์" }
                                }
                                val recipientLabel = if (isStripeQr) {
                                    s.checkoutBankRecipientLabel
                                } else {
                                    s.checkoutStoreRecipientLabel
                                }
                                val recipientNote = if (isStripeQr) {
                                    s.checkoutBankRecipientNote
                                } else {
                                    s.checkoutStoreRecipientNote
                                }
                                Surface(
                                    modifier = Modifier.fillMaxWidth(),
                                    shape = RoundedCornerShape(14.dp),
                                    color = cardAccent.copy(alpha = 0.08f),
                                    border = BorderStroke(1.dp, cardAccent.copy(alpha = 0.28f))
                                ) {
                                    Column(
                                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                                        verticalArrangement = Arrangement.spacedBy(2.dp)
                                    ) {
                                        Text(
                                            text = recipientLabel,
                                            fontSize = 10.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = cardAccent
                                        )
                                        Text(
                                            text = recipientDisplay,
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.ExtraBold,
                                            color = MaterialTheme.colorScheme.onBackground
                                        )
                                        Text(
                                            text = recipientNote,
                                            fontSize = 10.sp,
                                            lineHeight = 14.sp,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                }
                            }
                            if (qrSaved) {
                                Text(
                                    text = s.checkoutQrAutoSaved,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = MaterialTheme.colorScheme.primary,
                                    textAlign = TextAlign.Center
                                )
                            }
                        }
                    }
                } else {
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = ShenallColors.AmberStar.copy(alpha = 0.12f),
                        border = BorderStroke(1.dp, ShenallColors.AmberStar.copy(alpha = 0.4f))
                    ) {
                        Text(
                            text = qrError ?: s.checkoutGatewayWarning,
                            fontSize = 12.sp,
                            lineHeight = 17.sp,
                            color = ShenallColors.AmberStar,
                            modifier = Modifier.padding(12.dp)
                        )
                    }
                }

                Card(
                    shape = RoundedCornerShape(16.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.background),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 11.dp),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(s.checkoutBuyerLabel, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(
                            text = userSession?.email ?: "-",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.onBackground
                        )
                    }
                }

                val isStripeMode = qrInfo?.provider == "stripe" && qrInfo?.paymentIntentId?.isNotBlank() == true
                if (isStripeMode) {
                    val activePiId = qrInfo?.paymentIntentId.orEmpty()
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = MaterialTheme.colorScheme.primary.copy(alpha = 0.08f),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.28f))
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(14.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Text(
                                text = stripeStatusText.ifBlank { s.checkoutStripeWaiting },
                                fontSize = 13.sp,
                                fontWeight = FontWeight.ExtraBold,
                                color = MaterialTheme.colorScheme.onBackground
                            )
                            Text(
                                text = s.checkoutStripeDesc,
                                fontSize = 11.sp,
                                lineHeight = 16.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                textAlign = TextAlign.Center
                            )
                            Button(
                                onClick = {
                                    if (stripeChecking || activePiId.isBlank()) return@Button
                                    coroutineScope.launch {
                                        stripeChecking = true
                                        val res = withContext(Dispatchers.IO) {
                                            repository.fetchStripePaymentStatus(activePiId)
                                        }
                                        val st = res.getOrNull()
                                        if (st?.status == "paid") {
                                            sessionUnlocked = true
                                            onSessionPaid(st.downloadUrl)
                                        } else if (st?.status == "canceled" || st?.status == "failed") {
                                            stripeStatusText = s.checkoutStripeExpired
                                        } else {
                                            android.widget.Toast.makeText(
                                                context,
                                                s.checkoutStripeNotYet,
                                                android.widget.Toast.LENGTH_SHORT
                                            ).show()
                                        }
                                        stripeChecking = false
                                    }
                                },
                                enabled = !stripeChecking,
                                shape = RoundedCornerShape(14.dp),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = MaterialTheme.colorScheme.primary
                                ),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(46.dp)
                            ) {
                                Text(
                                    text = s.checkoutStripeCheckNow,
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                        }
                    }
                } else {
                    val currentSession = paymentSession
                    if (currentSession != null && uploadQrBitmap != null) {
                        Surface(
                            shape = RoundedCornerShape(16.dp),
                            color = MaterialTheme.colorScheme.primary.copy(alpha = 0.08f),
                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.28f))
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(12.dp),
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(
                                    modifier = Modifier.weight(1f),
                                    verticalArrangement = Arrangement.spacedBy(4.dp)
                                ) {
                                    Text(
                                        text = s.checkoutCrossDeviceTitle,
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.ExtraBold,
                                        color = MaterialTheme.colorScheme.onBackground
                                    )
                                    Text(
                                        text = s.checkoutCrossDeviceDesc,
                                        fontSize = 11.sp,
                                        lineHeight = 15.sp,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                                    ) {
                                        TextButton(
                                            onClick = {
                                                clipboard.setText(AnnotatedString(currentSession.uploadUrl))
                                                android.widget.Toast.makeText(
                                                    context,
                                                    s.checkoutCopiedSlipLink,
                                                    android.widget.Toast.LENGTH_SHORT
                                                ).show()
                                            }
                                        ) {
                                            Text(
                                                text = s.checkoutCopySlipLink,
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.Bold
                                            )
                                        }
                                    }
                                    if (sessionStatusText.isNotBlank()) {
                                        Text(
                                            text = sessionStatusText,
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = MaterialTheme.colorScheme.primary
                                        )
                                    }
                                }
                                Box(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(12.dp))
                                        .background(Color.White)
                                        .border(1.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(12.dp))
                                        .padding(6.dp)
                                ) {
                                    Image(
                                        bitmap = uploadQrBitmap,
                                        contentDescription = "Cross-device slip upload QR",
                                        modifier = Modifier.size(78.dp),
                                        contentScale = ContentScale.Fit
                                    )
                                }
                            }
                        }
                    }

                    if (isSubmittingSlip) {
                        Text(
                            text = s.checkoutUploadingSlip,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.primary
                        )
                    }

                    Button(
                        onClick = onPickSlip,
                        enabled = qrBitmap != null && !isSubmittingSlip,
                        shape = RoundedCornerShape(16.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = MaterialTheme.colorScheme.primary
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(50.dp)
                    ) {
                        Text(
                            text = s.checkoutPayCta(app.formattedPrice(true)),
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
            }
        }
    }
}

private fun saveQrPngToGallery(context: Context, pngBytes: ByteArray, fileName: String): Boolean {
    return try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val resolver = context.contentResolver
            val values = ContentValues().apply {
                put(MediaStore.Images.Media.DISPLAY_NAME, fileName)
                put(MediaStore.Images.Media.MIME_TYPE, "image/png")
                put(MediaStore.Images.Media.RELATIVE_PATH, "${Environment.DIRECTORY_PICTURES}/ShenallStore")
                put(MediaStore.Images.Media.IS_PENDING, 1)
            }
            val uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values) ?: return false
            try {
                val written = resolver.openOutputStream(uri)?.use { stream ->
                    stream.write(pngBytes)
                    stream.flush()
                    true
                } ?: false
                if (!written) {
                    resolver.delete(uri, null, null)
                    return false
                }
                val doneValues = ContentValues().apply {
                    put(MediaStore.Images.Media.IS_PENDING, 0)
                }
                resolver.update(uri, doneValues, null, null)
                true
            } catch (_: Exception) {
                resolver.delete(uri, null, null)
                false
            }
        } else {
            @Suppress("DEPRECATION")
            val publicDir = File(
                Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES),
                "ShenallStore"
            )
            val targetDir = if (publicDir.exists() || publicDir.mkdirs()) {
                publicDir
            } else {
                File(context.getExternalFilesDir(Environment.DIRECTORY_PICTURES), "ShenallStore").apply { mkdirs() }
            }
            val outFile = File(targetDir, fileName)
            outFile.writeBytes(pngBytes)
            MediaScannerConnection.scanFile(
                context,
                arrayOf(outFile.absolutePath),
                arrayOf("image/png"),
                null
            )
            true
        }
    } catch (_: Exception) {
        false
    }
}
