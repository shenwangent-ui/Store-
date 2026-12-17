package com.shenall.store.ui

import android.annotation.SuppressLint
import android.webkit.CookieManager
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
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
import androidx.compose.material.icons.rounded.CloudDone
import androidx.compose.material.icons.rounded.CloudOff
import androidx.compose.material.icons.rounded.Code
import androidx.compose.material.icons.rounded.DarkMode
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Flag
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Notifications
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.VerifiedUser
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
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
import androidx.compose.runtime.Composable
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
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import coil.compose.AsyncImage
import coil.request.ImageRequest
import com.shenall.store.BuildConfig
import com.shenall.store.R
import com.shenall.store.data.StoreRepository
import com.shenall.store.model.AppReview
import com.shenall.store.model.DeveloperProfile
import com.shenall.store.model.DownloadState
import com.shenall.store.model.MainTab
import com.shenall.store.model.StoreApp
import com.shenall.store.model.SyncStatus
import com.shenall.store.model.UserSession
import com.shenall.store.model.compareVersions
import com.shenall.store.model.formatCompactCount
import com.shenall.store.model.normalizeCategoryKey
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

@Composable
fun ShenallStoreRoot(
    repository: StoreRepository,
    apps: List<StoreApp>,
    syncStatus: SyncStatus,
    isLoadingApps: Boolean,
    installedPackages: Map<String, String>,
    userSession: UserSession?,
    developerProfile: DeveloperProfile?,
    darkMode: Boolean,
    downloadState: DownloadState,
    selectedApp: StoreApp?,
    onSelectApp: (StoreApp?) -> Unit,
    onToggleDarkMode: (Boolean) -> Unit,
    onRefreshCatalog: () -> Unit,
    onStartInstall: (StoreApp, String) -> Unit,
    onTriggerApkIntent: (File) -> Unit,
    onDismissDownload: () -> Unit,
    onLaunchApp: (String) -> Unit,
    onStartVeloIdLogin: () -> Unit,
    onGuestLogin: () -> Unit,
    onLogout: () -> Unit,
    onUpdateCustomServer: (String?) -> Unit,
    onSaveDevCookie: (String) -> Unit,
    snackbarHostState: SnackbarHostState
) {
    var currentTab by remember { mutableStateOf(MainTab.DISCOVER) }
    var selectedCategory by remember { mutableStateOf("all") }
    var showDevAuthDialog by remember { mutableStateOf(false) }

    val updatesCount = remember(apps, installedPackages) {
        apps.count { app ->
            val instVer = installedPackages[app.packageName]
            instVer != null && compareVersions(app.version, instVer) > 0
        }
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = { SnackbarHost(hostState = snackbarHostState) },
        topBar = {
            if (selectedApp == null) {
                ShenallTopBar(
                    syncStatus = syncStatus,
                    isLoading = isLoadingApps,
                    userSession = userSession,
                    onBrandClick = {
                        currentTab = MainTab.DISCOVER
                        selectedCategory = "all"
                    },
                    onSearchClick = { currentTab = MainTab.SEARCH },
                    onRefreshClick = onRefreshCatalog,
                    onProfileClick = { currentTab = MainTab.PROFILE }
                )
            }
        },
        bottomBar = {
            if (selectedApp == null) {
                ShenallBottomDock(
                    currentTab = currentTab,
                    updatesCount = updatesCount,
                    onSelectTab = { currentTab = it }
                )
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
                        syncStatus = syncStatus,
                        selectedCategory = selectedCategory,
                        installedPackages = installedPackages,
                        onSelectCategory = { selectedCategory = it },
                        onOpenApp = { onSelectApp(it) },
                        onActionClick = { app ->
                            val inst = installedPackages[app.packageName]
                            if (inst != null && compareVersions(app.version, inst) <= 0) {
                                onLaunchApp(app.packageName)
                            } else {
                                onStartInstall(app, "arm64")
                            }
                        },
                        onConnectDevAuth = { showDevAuthDialog = true },
                        onRetrySync = onRefreshCatalog
                    )

                    MainTab.SEARCH -> SearchScreen(
                        repository = repository,
                        apps = apps,
                        installedPackages = installedPackages,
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
                        syncStatus = syncStatus,
                        installedCount = apps.count { installedPackages.containsKey(it.packageName) },
                        updatesCount = updatesCount,
                        darkMode = darkMode,
                        onToggleDarkMode = onToggleDarkMode,
                        onNavigateToUpdates = { currentTab = MainTab.UPDATES },
                        onStartVeloIdLogin = onStartVeloIdLogin,
                        onGuestLogin = onGuestLogin,
                        onLogout = onLogout,
                        onConnectDevAuth = { showDevAuthDialog = true },
                        onRefreshSync = onRefreshCatalog,
                        onSaveCustomUrl = onUpdateCustomServer
                    )
                }
            }
        }
    }

    if (downloadState.app != null) {
        DownloadInstallDialog(
            repository = repository,
            state = downloadState,
            onTriggerInstall = onTriggerApkIntent,
            onDismiss = onDismissDownload
        )
    }

    if (showDevAuthDialog) {
        DevCookieSyncDialog(
            devBaseUrl = BuildConfig.DEV_BASE_URL,
            onCookieCaptured = { cookie ->
                showDevAuthDialog = false
                onSaveDevCookie(cookie)
            },
            onDismiss = { showDevAuthDialog = false }
        )
    }
}

@Composable
private fun ShenallTopBar(
    syncStatus: SyncStatus,
    isLoading: Boolean,
    userSession: UserSession?,
    onBrandClick: () -> Unit,
    onSearchClick: () -> Unit,
    onRefreshClick: () -> Unit,
    onProfileClick: () -> Unit
) {
    Surface(
        color = MaterialTheme.colorScheme.surface,
        shadowElevation = 0.dp,
        tonalElevation = 0.dp
    ) {
        Column {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(58.dp)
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
                            .size(30.dp)
                            .clip(RoundedCornerShape(9.dp))
                            .background(MaterialTheme.colorScheme.onBackground),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = "S",
                            color = MaterialTheme.colorScheme.background,
                            fontWeight = FontWeight.ExtraBold,
                            fontSize = 15.sp
                        )
                    }
                    Spacer(Modifier.width(9.dp))
                    Text(
                        text = "SHENALL",
                        fontWeight = FontWeight.ExtraBold,
                        fontSize = 18.sp,
                        letterSpacing = (-0.5).sp,
                        color = MaterialTheme.colorScheme.onBackground
                    )
                    Text(
                        text = ".",
                        fontWeight = FontWeight.ExtraBold,
                        fontSize = 20.sp,
                        color = MaterialTheme.colorScheme.primary
                    )
                    Spacer(Modifier.width(8.dp))
                    Box(
                        modifier = Modifier
                            .size(8.dp)
                            .clip(CircleShape)
                            .background(
                                when (syncStatus) {
                                    SyncStatus.LIVE_SYNCED -> ShenallColors.EmeraldLight
                                    SyncStatus.NEEDS_DEV_AUTH -> ShenallColors.AmberStar
                                    SyncStatus.CONNECTING -> Color(0xFF38BDF8)
                                    SyncStatus.OFFLINE_CACHE -> MaterialTheme.colorScheme.onSurfaceVariant
                                }
                            )
                    )
                }

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    IconButton(
                        onClick = onRefreshClick,
                        modifier = Modifier
                            .size(36.dp)
                            .clip(CircleShape)
                            .background(MaterialTheme.colorScheme.onBackground.copy(alpha = 0.05f))
                    ) {
                        if (isLoading) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(16.dp),
                                strokeWidth = 2.dp,
                                color = MaterialTheme.colorScheme.primary
                            )
                        } else {
                            Icon(
                                imageVector = Icons.Rounded.Refresh,
                                contentDescription = "ซิงก์ข้อมูล",
                                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.size(18.dp)
                            )
                        }
                    }

                    IconButton(
                        onClick = onSearchClick,
                        modifier = Modifier
                            .size(36.dp)
                            .clip(CircleShape)
                            .background(MaterialTheme.colorScheme.onBackground.copy(alpha = 0.05f))
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Search,
                            contentDescription = "ค้นหา",
                            tint = MaterialTheme.colorScheme.onBackground,
                            modifier = Modifier.size(18.dp)
                        )
                    }

                    Box(
                        modifier = Modifier
                            .size(36.dp)
                            .clip(CircleShape)
                            .background(MaterialTheme.colorScheme.primary)
                            .clickable { onProfileClick() },
                        contentAlignment = Alignment.Center
                    ) {
                        if (userSession != null) {
                            Text(
                                text = userSession.name.take(1).uppercase(),
                                color = Color.White,
                                fontWeight = FontWeight.Bold,
                                fontSize = 14.sp
                            )
                        } else {
                            Icon(
                                imageVector = Icons.Rounded.Person,
                                contentDescription = "บัญชี",
                                tint = Color.White,
                                modifier = Modifier.size(18.dp)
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
    Column {
        HorizontalDivider(thickness = 1.dp, color = MaterialTheme.colorScheme.outline)
        NavigationBar(
            containerColor = MaterialTheme.colorScheme.surface,
            tonalElevation = 0.dp
        ) {
            NavigationBarItem(
                selected = currentTab == MainTab.DISCOVER,
                onClick = { onSelectTab(MainTab.DISCOVER) },
                icon = { Icon(Icons.Rounded.Home, contentDescription = "หน้าแรก") },
                label = { Text("หน้าแรก", fontSize = 11.sp, fontWeight = FontWeight.SemiBold) },
                colors = NavigationBarItemDefaults.colors(
                    selectedIconColor = MaterialTheme.colorScheme.primary,
                    selectedTextColor = MaterialTheme.colorScheme.primary,
                    indicatorColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.12f)
                )
            )
            NavigationBarItem(
                selected = currentTab == MainTab.SEARCH,
                onClick = { onSelectTab(MainTab.SEARCH) },
                icon = { Icon(Icons.Rounded.Search, contentDescription = "ค้นหา") },
                label = { Text("ค้นหา", fontSize = 11.sp, fontWeight = FontWeight.SemiBold) },
                colors = NavigationBarItemDefaults.colors(
                    selectedIconColor = MaterialTheme.colorScheme.primary,
                    selectedTextColor = MaterialTheme.colorScheme.primary,
                    indicatorColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.12f)
                )
            )
            NavigationBarItem(
                selected = currentTab == MainTab.UPDATES,
                onClick = { onSelectTab(MainTab.UPDATES) },
                icon = {
                    Box {
                        Icon(Icons.Rounded.Download, contentDescription = "อัปเดต")
                        if (updatesCount > 0) {
                            Box(
                                modifier = Modifier
                                    .size(8.dp)
                                    .clip(CircleShape)
                                    .background(ShenallColors.RoseAlert)
                                    .align(Alignment.TopEnd)
                            )
                        }
                    }
                },
                label = { Text("อัปเดต", fontSize = 11.sp, fontWeight = FontWeight.SemiBold) },
                colors = NavigationBarItemDefaults.colors(
                    selectedIconColor = MaterialTheme.colorScheme.primary,
                    selectedTextColor = MaterialTheme.colorScheme.primary,
                    indicatorColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.12f)
                )
            )
            NavigationBarItem(
                selected = currentTab == MainTab.PROFILE,
                onClick = { onSelectTab(MainTab.PROFILE) },
                icon = { Icon(Icons.Rounded.Person, contentDescription = "บัญชี") },
                label = { Text("บัญชี", fontSize = 11.sp, fontWeight = FontWeight.SemiBold) },
                colors = NavigationBarItemDefaults.colors(
                    selectedIconColor = MaterialTheme.colorScheme.primary,
                    selectedTextColor = MaterialTheme.colorScheme.primary,
                    indicatorColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.12f)
                )
            )
        }
    }
}

@Composable
private fun DiscoverScreen(
    repository: StoreRepository,
    apps: List<StoreApp>,
    syncStatus: SyncStatus,
    selectedCategory: String,
    installedPackages: Map<String, String>,
    onSelectCategory: (String) -> Unit,
    onOpenApp: (StoreApp) -> Unit,
    onActionClick: (StoreApp) -> Unit,
    onConnectDevAuth: () -> Unit,
    onRetrySync: () -> Unit
) {
    val listState = rememberLazyListState()
    val scope = rememberCoroutineScope()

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
        if (syncStatus == SyncStatus.NEEDS_DEV_AUTH || syncStatus == SyncStatus.OFFLINE_CACHE) {
            item {
                Card(
                    shape = RoundedCornerShape(20.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(modifier = Modifier.weight(1f).padding(end = 10.dp)) {
                            Text(
                                text = if (syncStatus == SyncStatus.NEEDS_DEV_AUTH)
                                    "เชื่อมฐานข้อมูลสด AI Studio"
                                else
                                    "แสดงข้อมูลล่าสุดที่แคชไว้",
                                fontWeight = FontWeight.Bold,
                                fontSize = 13.sp,
                                color = MaterialTheme.colorScheme.onBackground
                            )
                            Text(
                                text = if (syncStatus == SyncStatus.NEEDS_DEV_AUTH)
                                    "ยืนยันสิทธิ์ครั้งเดียวเพื่อซิงก์ Firestore แบบเรียลไทม์"
                                else
                                    "แตะซิงก์อีกครั้งเมื่อเชื่อมต่ออินเทอร์เน็ต",
                                fontSize = 11.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        Button(
                            onClick = {
                                if (syncStatus == SyncStatus.NEEDS_DEV_AUTH) onConnectDevAuth() else onRetrySync()
                            },
                            shape = RoundedCornerShape(99.dp),
                            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary)
                        ) {
                            Text(
                                text = if (syncStatus == SyncStatus.NEEDS_DEV_AUTH) "เชื่อมต่อ" else "ซิงก์",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold
                            )
                        }
                    }
                }
            }
        }

        // Spotlight Hero Card (matching index.html Hero)
        item {
            Card(
                shape = RoundedCornerShape(28.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(248.dp)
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
                                        Color(0x3309090B),
                                        Color(0xAA09090B),
                                        Color(0xF209090B)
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
                                text = "แนะนำประจำวัน · SHENALL CURATED",
                                color = Color(0xFF6EE7B7),
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                                letterSpacing = 0.8.sp
                            )
                            Text(
                                text = "AI Verified",
                                color = Color.White.copy(alpha = 0.78f),
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Medium
                            )
                        }

                        Column {
                            Text(
                                text = featuredApp?.name ?: "คัดสรรแอปคุณภาพ ติดตั้งได้ทันที",
                                color = Color.White,
                                fontSize = 24.sp,
                                fontWeight = FontWeight.ExtraBold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Spacer(Modifier.height(4.dp))
                            Text(
                                text = featuredApp?.shortSummary
                                    ?: "รวมแอปพลิเคชัน เกม และเครื่องมือสำหรับ Android พร้อมใช้งานในสัมผัสเดียว",
                                color = Color(0xFFD4D4D8),
                                fontSize = 13.sp,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                                lineHeight = 18.sp
                            )
                            Spacer(Modifier.height(14.dp))
                            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                Button(
                                    onClick = {
                                        if (featuredApp != null) onOpenApp(featuredApp)
                                    },
                                    shape = RoundedCornerShape(99.dp),
                                    colors = ButtonDefaults.buttonColors(containerColor = ShenallColors.EmeraldPrimary),
                                    contentPadding = PaddingValues(horizontal = 18.dp, vertical = 10.dp)
                                ) {
                                    Text("สำรวจแอปเด่นวันนี้", fontSize = 13.sp, fontWeight = FontWeight.Bold)
                                }
                                if (featuredApp != null) {
                                    OutlinedButton(
                                        onClick = { onActionClick(featuredApp) },
                                        shape = RoundedCornerShape(99.dp),
                                        border = BorderStroke(1.dp, Color.White.copy(alpha = 0.35f)),
                                        colors = ButtonDefaults.outlinedButtonColors(contentColor = Color.White),
                                        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 10.dp)
                                    ) {
                                        Text("รับเลย", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // Atelier Shortcut Card
        item {
            Card(
                shape = RoundedCornerShape(24.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "SHENALL ATELIER",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.primary,
                            letterSpacing = 0.8.sp
                        )
                        Text(
                            text = "ทางลัดหมวดแนะนำ",
                            fontSize = 11.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    Spacer(Modifier.height(6.dp))
                    Text(
                        text = "เข้าถึงหมวดยอดนิยมในคลิกเดียว",
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.onBackground
                    )
                    Spacer(Modifier.height(12.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        ShortcutTile(
                            label = "ยอดฮิต",
                            modifier = Modifier.weight(1f),
                            onClick = {
                                onSelectCategory("all")
                                scope.launch { listState.animateScrollToItem(3) }
                            }
                        )
                        ShortcutTile(
                            label = "Top 10",
                            modifier = Modifier.weight(1f),
                            onClick = {
                                onSelectCategory("all")
                                scope.launch { listState.animateScrollToItem(5) }
                            }
                        )
                        ShortcutTile(
                            label = "ทั้งหมด (${apps.size})",
                            isDarkPill = true,
                            modifier = Modifier.weight(1f),
                            onClick = { onSelectCategory("all") }
                        )
                    }
                }
            }
        }

        // Floating iOS Segmented Category Bar
        item {
            val categories = listOf(
                "all" to "ทั้งหมด",
                "apps" to "แอปพลิเคชัน",
                "games" to "เกม",
                "tools" to "เครื่องมือ"
            )
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(18.dp))
                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.6f))
                    .border(1.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(18.dp))
                    .padding(4.dp)
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                categories.forEach { (key, label) ->
                    val active = selectedCategory == key
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = if (active) MaterialTheme.colorScheme.surface else Color.Transparent,
                        shadowElevation = if (active) 1.dp else 0.dp,
                        modifier = Modifier.clickable { onSelectCategory(key) }
                    ) {
                        Text(
                            text = label,
                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 10.dp),
                            fontSize = 13.sp,
                            fontWeight = if (active) FontWeight.Bold else FontWeight.Medium,
                            color = if (active) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }
        }

        if (selectedCategory == "all") {
            // Trending Section
            item {
                Column {
                    Text(
                        text = "🔥 ยอดฮิต",
                        fontSize = 19.sp,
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
                        text = "✨ ของใหม่ล่าสุด",
                        fontSize = 19.sp,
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
                    text = "🏆 Top ชาร์ตยอดนิยม",
                    fontSize = 19.sp,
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
                    "apps" -> "แอปพลิเคชันทั้งหมด"
                    "games" -> "เกมทั้งหมด"
                    else -> "เครื่องมือทั้งหมด"
                }
                Text(
                    text = "$catTitle (${filteredApps.size})",
                    fontSize = 19.sp,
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
                            text = "ยังไม่มีรายการในหมวดนี้",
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
                            onOpen = { onOpenApp(app) },
                            onAction = { onActionClick(app) }
                        )
                    }
                }
            }
        }

        item { Spacer(Modifier.height(12.dp)) }
    }
}

@Composable
private fun ShortcutTile(
    label: String,
    isDarkPill: Boolean = false,
    modifier: Modifier = Modifier,
    onClick: () -> Unit
) {
    Surface(
        shape = RoundedCornerShape(14.dp),
        color = if (isDarkPill) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.background,
        modifier = modifier
            .height(42.dp)
            .clickable { onClick() }
    ) {
        Box(contentAlignment = Alignment.Center) {
            Text(
                text = label,
                fontSize = 12.sp,
                fontWeight = FontWeight.Bold,
                color = if (isDarkPill) MaterialTheme.colorScheme.background else MaterialTheme.colorScheme.onBackground,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

@Composable
private fun HorizontalAppCard(
    repository: StoreRepository,
    app: StoreApp,
    installedVersion: String?,
    onOpen: () -> Unit,
    onAction: () -> Unit
) {
    val iconUrl = repository.resolveAssetUrl(app.iconUrl)
    val cookie = repository.cookieForUrl(iconUrl)

    Card(
        shape = RoundedCornerShape(24.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
        modifier = Modifier
            .width(172.dp)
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
                    size = 60.dp,
                    cornerRadius = 18.dp,
                    emojiFontSize = 26.sp
                )
                ActionCompactButton(
                    app = app,
                    installedVersion = installedVersion,
                    onClick = onAction
                )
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
                fontSize = 12.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Spacer(Modifier.height(8.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(
                    text = app.size,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Medium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Text(
                    text = "★ ${app.rating}",
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold,
                    color = ShenallColors.AmberStar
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
    onOpen: () -> Unit,
    onAction: () -> Unit
) {
    val iconUrl = repository.resolveAssetUrl(app.iconUrl)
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
                modifier = Modifier.width(26.dp)
            )
        }
        ShenallAppSquircle(
            iconUrl = iconUrl,
            emojiIcon = app.icon,
            appName = app.name,
            bgClass = app.bgClass,
            cookieHeader = cookie,
            size = 54.dp,
            cornerRadius = 16.dp,
            emojiFontSize = 24.sp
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
            onClick = onAction
        )
    }
}

@Composable
private fun ActionCompactButton(
    app: StoreApp,
    installedVersion: String?,
    onClick: () -> Unit
) {
    val needsUpdate = installedVersion != null && compareVersions(app.version, installedVersion) > 0
    val isInstalled = installedVersion != null

    val label = when {
        needsUpdate -> "อัปเดต"
        isInstalled -> "เปิด"
        else -> "รับ"
    }
    val bgColor = when {
        needsUpdate -> ShenallColors.AmberStar.copy(alpha = 0.16f)
        isInstalled -> MaterialTheme.colorScheme.onBackground.copy(alpha = 0.08f)
        else -> MaterialTheme.colorScheme.primary.copy(alpha = 0.14f)
    }
    val textColor = when {
        needsUpdate -> ShenallColors.AmberStar
        isInstalled -> MaterialTheme.colorScheme.onBackground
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
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 7.dp)
        )
    }
}

@Composable
private fun SearchScreen(
    repository: StoreRepository,
    apps: List<StoreApp>,
    installedPackages: Map<String, String>,
    onOpenApp: (StoreApp) -> Unit,
    onActionClick: (StoreApp) -> Unit
) {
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
            placeholder = { Text("ค้นหาแอป, เกม, ค่ายผู้พัฒนา...", fontSize = 14.sp) },
            leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null) },
            trailingIcon = {
                if (query.isNotEmpty()) {
                    IconButton(onClick = { query = "" }) {
                        Icon(Icons.Rounded.Close, contentDescription = "ล้าง")
                    }
                }
            },
            singleLine = true,
            shape = RoundedCornerShape(18.dp),
            modifier = Modifier.fillMaxWidth()
        )

        Spacer(Modifier.height(14.dp))
        Text(
            text = if (query.isBlank()) "แอปทั้งหมด (${results.size})" else "ผลลัพธ์ (${results.size})",
            fontSize = 14.sp,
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
            text = "จัดการแอปและอัปเดต",
            fontSize = 22.sp,
            fontWeight = FontWeight.ExtraBold,
            color = MaterialTheme.colorScheme.onBackground
        )
        Spacer(Modifier.height(12.dp))

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(16.dp))
                .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.6f))
                .padding(4.dp)
        ) {
            val tabs = listOf("installed" to "ติดตั้งแล้ว (${installedStoreApps.size})", "updates" to "อัปเดต (${updateApps.size})")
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
                        modifier = Modifier.size(38.dp)
                    )
                    Spacer(Modifier.height(10.dp))
                    Text(
                        text = if (tab == "updates") "แอปของคุณเป็นเวอร์ชันล่าสุดทั้งหมดแล้ว" else "ยังไม่มีแอปจาก Shenall Store ที่ติดตั้งบนเครื่องนี้",
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.onBackground
                    )
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = "ระบบตรวจสอบจากแพ็กเกจที่ติดตั้งจริงบน Android",
                        fontSize = 12.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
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
                                size = 54.dp,
                                cornerRadius = 16.dp
                            )
                            Spacer(Modifier.width(12.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(app.name, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = MaterialTheme.colorScheme.onBackground)
                                Text(
                                    text = if (hasUpdate) "ติดตั้งอยู่ v$instVer -> ใหม่ v${app.version}" else "เวอร์ชัน v$instVer (ล่าสุด)",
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
                                Text(if (hasUpdate) "อัปเดต" else "เปิดแอป", fontSize = 12.sp, fontWeight = FontWeight.Bold)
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
    syncStatus: SyncStatus,
    installedCount: Int,
    updatesCount: Int,
    darkMode: Boolean,
    onToggleDarkMode: (Boolean) -> Unit,
    onNavigateToUpdates: () -> Unit,
    onStartVeloIdLogin: () -> Unit,
    onGuestLogin: () -> Unit,
    onLogout: () -> Unit,
    onConnectDevAuth: () -> Unit,
    onRefreshSync: () -> Unit,
    onSaveCustomUrl: (String?) -> Unit
) {
    var notifications by remember { mutableStateOf(repository.isNotificationsEnabled()) }
    var customUrlInput by remember { mutableStateOf(repository.getCustomBaseUrl() ?: "") }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Text(
            text = "บัญชีและการตั้งค่า",
            fontSize = 22.sp,
            fontWeight = FontWeight.ExtraBold,
            color = MaterialTheme.colorScheme.onBackground
        )

        // Account Card
        Card(
            shape = RoundedCornerShape(26.dp),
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
                            .size(64.dp)
                            .clip(RoundedCornerShape(20.dp))
                            .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.12f)),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Person,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(32.dp)
                        )
                    }
                    Spacer(Modifier.height(12.dp))
                    Text(
                        text = "เข้าสู่ระบบ Shenall",
                        fontSize = 18.sp,
                        fontWeight = FontWeight.ExtraBold,
                        color = MaterialTheme.colorScheme.onBackground
                    )
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = "ซิงก์บัญชีผู้พัฒนาและรีวิวกับฐานข้อมูลเดียวกันผ่าน VeloID",
                        fontSize = 13.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Spacer(Modifier.height(16.dp))
                    Button(
                        onClick = onStartVeloIdLogin,
                        shape = RoundedCornerShape(16.dp),
                        modifier = Modifier.fillMaxWidth().height(48.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary)
                    ) {
                        Text("เข้าสู่ระบบด้วย VeloID", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    }
                    Spacer(Modifier.height(8.dp))
                    OutlinedButton(
                        onClick = onGuestLogin,
                        shape = RoundedCornerShape(16.dp),
                        modifier = Modifier.fillMaxWidth().height(46.dp)
                    ) {
                        Text("เข้าชมในฐานะผู้เยี่ยมชม", fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                    }
                } else {
                    Box(
                        modifier = Modifier
                            .size(72.dp)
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
                            fontSize = 28.sp,
                            fontWeight = FontWeight.ExtraBold
                        )
                    }
                    Spacer(Modifier.height(10.dp))
                    Text(
                        text = userSession.name,
                        fontSize = 18.sp,
                        fontWeight = FontWeight.ExtraBold,
                        color = MaterialTheme.colorScheme.onBackground
                    )
                    Text(
                        text = userSession.email,
                        fontSize = 13.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Spacer(Modifier.height(8.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(
                            imageVector = Icons.Rounded.VerifiedUser,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(Modifier.width(4.dp))
                        Text(
                            text = if (userSession.provider == "guest") "บัญชีผู้เยี่ยมชม" else "ยืนยันบัญชี VeloID แล้ว",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = MaterialTheme.colorScheme.primary
                        )
                    }
                    Spacer(Modifier.height(14.dp))
                    OutlinedButton(
                        onClick = onLogout,
                        shape = RoundedCornerShape(14.dp),
                        border = BorderStroke(1.dp, ShenallColors.RoseAlert.copy(alpha = 0.4f)),
                        colors = ButtonDefaults.outlinedButtonColors(contentColor = ShenallColors.RoseAlert),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text("ออกจากระบบ", fontWeight = FontWeight.Bold)
                    }
                }
            }
        }

        // Developer Profile Summary Card (from Firestore /api/developers/:email)
        if (developerProfile != null) {
            Card(
                shape = RoundedCornerShape(24.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.35f))
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(16.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Box(
                        modifier = Modifier
                            .size(48.dp)
                            .clip(RoundedCornerShape(14.dp))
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
                        Text("บัญชีผู้พัฒนา Shenall", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
                        Text(developerProfile.brandName, fontSize = 16.sp, fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.onBackground)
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
        Text("กิจกรรมของฉัน", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Card(
            shape = RoundedCornerShape(22.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
        ) {
            Column {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { onNavigateToUpdates() }
                        .padding(16.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(Icons.Rounded.Download, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                    Spacer(Modifier.width(12.dp))
                    Text("แอปและอัปเดตบนเครื่องนี้", modifier = Modifier.weight(1f), fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                    Text("$installedCount แอป ($updatesCount อัปเดต)", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Icon(Icons.Rounded.ChevronRight, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }

        // System Settings Section
        Text("การตั้งค่าระบบ", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Card(
            shape = RoundedCornerShape(22.dp),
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
                    Text("โหมดกลางคืน (Dark Mode)", modifier = Modifier.weight(1f), fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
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
                    Text("แจ้งเตือนอัปเดตสโตร์", modifier = Modifier.weight(1f), fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                    Switch(
                        checked = notifications,
                        onCheckedChange = {
                            notifications = it
                            repository.setNotificationsEnabled(it)
                        },
                        colors = SwitchDefaults.colors(checkedTrackColor = MaterialTheme.colorScheme.primary)
                    )
                }
            }
        }

        // Shared Database Connection Card
        Text("ฐานข้อมูลที่ใช้ร่วมกับเว็บ", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Card(
            shape = RoundedCornerShape(22.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(
                        imageVector = if (syncStatus == SyncStatus.LIVE_SYNCED) Icons.Rounded.CloudDone else Icons.Rounded.CloudOff,
                        contentDescription = null,
                        tint = if (syncStatus == SyncStatus.LIVE_SYNCED) ShenallColors.EmeraldLight else ShenallColors.AmberStar
                    )
                    Spacer(Modifier.width(10.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = when (syncStatus) {
                                SyncStatus.LIVE_SYNCED -> "เชื่อมต่อฐานข้อมูลสดแล้ว (Firestore)"
                                SyncStatus.NEEDS_DEV_AUTH -> "รอการยืนยันสิทธิ์เข้าถึงฐานข้อมูล Dev"
                                SyncStatus.CONNECTING -> "กำลังเชื่อมต่อฐานข้อมูล..."
                                SyncStatus.OFFLINE_CACHE -> "กำลังใช้ข้อมูลแคชล่าสุดในเครื่อง"
                            },
                            fontWeight = FontWeight.Bold,
                            fontSize = 13.sp,
                            color = MaterialTheme.colorScheme.onBackground
                        )
                        Text(
                            text = repository.activeBaseUrl,
                            fontSize = 11.sp,
                            fontFamily = FontFamily.Monospace,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = onRefreshSync,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.weight(1f),
                        colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary)
                    ) {
                        Text("ซิงก์ข้อมูลล่าสุด", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    }
                    OutlinedButton(
                        onClick = onConnectDevAuth,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("เชื่อม Dev DB", fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    }
                }

                OutlinedTextField(
                    value = customUrlInput,
                    onValueChange = { customUrlInput = it },
                    label = { Text("Custom Backend URL (ถ้ามีโดเมนจริง)", fontSize = 12.sp) },
                    placeholder = { Text("https://store.example.com", fontSize = 12.sp) },
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = { onSaveCustomUrl(customUrlInput.ifBlank { null }) },
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("บันทึกเซิร์ฟเวอร์", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    }
                    OutlinedButton(
                        onClick = {
                            customUrlInput = ""
                            onSaveCustomUrl(null)
                        },
                        shape = RoundedCornerShape(12.dp)
                    ) {
                        Text("รีเซ็ต", fontSize = 12.sp)
                    }
                }
            }
        }

        Spacer(Modifier.height(16.dp))
    }
}

@Composable
private fun AppDetailScreen(
    repository: StoreRepository,
    app: StoreApp,
    installedVersion: String?,
    userSession: UserSession?,
    snackbarHostState: SnackbarHostState,
    onBack: () -> Unit,
    onInstallClick: (StoreApp, String) -> Unit,
    onLaunchClick: (String) -> Unit
) {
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

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        // Top Header Bar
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
                    Icon(Icons.Rounded.ArrowBack, contentDescription = "กลับ", modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("กลับหน้าสโตร์", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                }
            }

            TextButton(onClick = { showReportDialog = true }) {
                Icon(Icons.Rounded.Flag, contentDescription = null, tint = ShenallColors.RoseAlert, modifier = Modifier.size(15.dp))
                Spacer(Modifier.width(4.dp))
                Text("แจ้งละเมิดกฎ", color = ShenallColors.RoseAlert, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            }
        }

        // Summary Card
        Card(
            shape = RoundedCornerShape(28.dp),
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
                        size = 82.dp,
                        cornerRadius = 22.dp,
                        emojiFontSize = 36.sp
                    )
                    Spacer(Modifier.width(16.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = app.name,
                            fontSize = 21.sp,
                            fontWeight = FontWeight.ExtraBold,
                            color = MaterialTheme.colorScheme.onBackground
                        )
                        Text(
                            text = app.developer,
                            fontSize = 14.sp,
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

                Spacer(Modifier.height(18.dp))
                HorizontalDivider(thickness = 1.dp, color = MaterialTheme.colorScheme.outline)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 12.dp),
                    horizontalArrangement = Arrangement.SpaceEvenly
                ) {
                    MetricItem(value = "$liveRating ★", label = "คะแนน")
                    MetricItem(value = app.primaryDownloadSize(selectedArch), label = "ขนาดไฟล์")
                    MetricItem(value = formatCompactCount(app.downloadCount), label = "ดาวน์โหลด")
                }
                HorizontalDivider(thickness = 1.dp, color = MaterialTheme.colorScheme.outline)

                if (app.archVariants.isNotEmpty()) {
                    Spacer(Modifier.height(14.dp))
                    Text("สถาปัตยกรรมไฟล์", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurfaceVariant)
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
                    shape = RoundedCornerShape(18.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = if (isInstalled && !hasUpdate) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.primary
                    ),
                    modifier = Modifier.fillMaxWidth().height(52.dp)
                ) {
                    Text(
                        text = when {
                            hasUpdate -> "อัปเดตเป็น v${app.version} (${app.primaryDownloadSize(selectedArch)})"
                            isInstalled -> "เปิดแอปพลิเคชัน (v$installedVersion)"
                            else -> "ติดตั้งแอปพลิเคชัน (${app.primaryDownloadSize(selectedArch)})"
                        },
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold
                    )
                }

                Spacer(Modifier.height(10.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(Icons.Rounded.VerifiedUser, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("ตรวจสอบความปลอดภัยด้วย Shenall AI", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.primary)
                }
            }
        }

        // Screenshots Gallery
        if (app.screenshotUrls.isNotEmpty()) {
            Card(
                shape = RoundedCornerShape(26.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
            ) {
                Column(modifier = Modifier.padding(18.dp)) {
                    Text("ตัวอย่างหน้าจอ", fontSize = 16.sp, fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.onBackground)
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
                                    .width(170.dp)
                                    .height(300.dp)
                                    .clip(RoundedCornerShape(18.dp))
                                    .border(1.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(18.dp))
                            )
                        }
                    }
                }
            }
        }

        // About Section
        Card(
            shape = RoundedCornerShape(26.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
        ) {
            Column(modifier = Modifier.padding(18.dp)) {
                Text("เกี่ยวกับแอปนี้", fontSize = 16.sp, fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.onBackground)
                Spacer(Modifier.height(8.dp))
                Text(
                    text = app.displayDescription,
                    fontSize = 14.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    lineHeight = 21.sp
                )
            }
        }

        // Technical Specs
        Card(
            shape = RoundedCornerShape(26.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
        ) {
            Column(modifier = Modifier.padding(18.dp)) {
                Text("ข้อมูลทางเทคนิค", fontSize = 16.sp, fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.onBackground)
                Spacer(Modifier.height(10.dp))
                TechSpecRow("เวอร์ชันล่าสุด", app.version)
                HorizontalDivider(thickness = 1.dp, color = MaterialTheme.colorScheme.outline)
                TechSpecRow("รองรับ Android", app.androidVersion)
                HorizontalDivider(thickness = 1.dp, color = MaterialTheme.colorScheme.outline)
                TechSpecRow("แพ็กเกจ", app.packageName, mono = true)
            }
        }

        // Ratings & Reviews
        Card(
            shape = RoundedCornerShape(26.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
        ) {
            Column(modifier = Modifier.padding(18.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("คะแนนและรีวิว", fontSize = 16.sp, fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.onBackground)
                    Button(
                        onClick = { showReviewDialog = true },
                        shape = RoundedCornerShape(99.dp),
                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.14f), contentColor = MaterialTheme.colorScheme.primary)
                    ) {
                        Text("เขียนรีวิว", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    }
                }
                Spacer(Modifier.height(12.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(liveRating, fontSize = 34.sp, fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.onBackground)
                    Spacer(Modifier.width(12.dp))
                    Column {
                        Text("★★★★★", color = ShenallColors.AmberStar, fontSize = 15.sp)
                        Text(
                            text = if (liveReviewCount > 0) "$liveReviewCount รีวิวจากผู้ใช้งาน" else "ยังไม่มีรีวิว",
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
            title = { Text("เขียนรีวิว ${app.name}", fontWeight = FontWeight.Bold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        for (i in 1..5) {
                            Icon(
                                imageVector = Icons.Rounded.Star,
                                contentDescription = "$i ดาว",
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
                        placeholder = { Text("บอกเล่าประสบการณ์การใช้งาน...") },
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
                            val author = userSession?.name ?: "ผู้ใช้งาน Android"
                            val res = withContext(Dispatchers.IO) {
                                repository.postReview(app.id, starCount, author, reviewText)
                            }
                            if (res != null) {
                                liveRating = res.first
                                liveReviewCount = res.second
                                reviews = listOf(AppReview("new", author, starCount, reviewText, "")) + reviews
                                snackbarHostState.showSnackbar("บันทึกรีวิวลงฐานข้อมูลแล้ว!")
                            } else {
                                snackbarHostState.showSnackbar("ส่งรีวิวไม่สำเร็จ กรุณาตรวจสอบการเชื่อมต่อ")
                            }
                        }
                    }
                ) {
                    Text("ส่งรีวิว")
                }
            },
            dismissButton = {
                TextButton(onClick = { showReviewDialog = false }) { Text("ยกเลิก") }
            }
        )
    }

    if (showReportDialog) {
        var reason by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showReportDialog = false },
            title = { Text("แจ้งละเมิดกฎ", fontWeight = FontWeight.Bold) },
            text = {
                OutlinedTextField(
                    value = reason,
                    onValueChange = { reason = it },
                    placeholder = { Text("ระบุปัญหาหรือการละเมิดกฎ...") },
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
                                    if (ok) "ส่งรายงานไปยังผู้ดูแลสโตร์เรียบร้อย" else "ส่งรายงานไม่สำเร็จ"
                                )
                            }
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = ShenallColors.RoseAlert)
                ) {
                    Text("ส่งรายงาน")
                }
            },
            dismissButton = {
                TextButton(onClick = { showReportDialog = false }) { Text("ยกเลิก") }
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
private fun DownloadInstallDialog(
    repository: StoreRepository,
    state: DownloadState,
    onTriggerInstall: (File) -> Unit,
    onDismiss: () -> Unit
) {
    val app = state.app ?: return
    val iconUrl = repository.resolveAssetUrl(app.iconUrl)

    Dialog(onDismissRequest = { if (state.stage != "downloading") onDismiss() }) {
        Card(
            shape = RoundedCornerShape(28.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(22.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Text("SHENALL.", fontWeight = FontWeight.ExtraBold, fontSize = 16.sp, color = MaterialTheme.colorScheme.onBackground)
                Spacer(Modifier.height(14.dp))

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(18.dp))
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
                        size = 48.dp,
                        cornerRadius = 14.dp
                    )
                    Spacer(Modifier.width(12.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(app.name, fontWeight = FontWeight.Bold, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text("APK · ${app.size}", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }

                Spacer(Modifier.height(16.dp))
                when (state.stage) {
                    "ready" -> {
                        Icon(Icons.Rounded.CheckCircle, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(44.dp))
                        Spacer(Modifier.height(8.dp))
                        Text("เตรียมไฟล์ติดตั้งสำเร็จ", fontWeight = FontWeight.ExtraBold, fontSize = 16.sp)
                        Text("กดปุ่มด้านล่างเพื่อติดตั้งลงบนเครื่อง", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Spacer(Modifier.height(14.dp))
                        Button(
                            onClick = { state.apkFile?.let(onTriggerInstall) },
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier.fillMaxWidth().height(48.dp)
                        ) {
                            Text("ดำเนินการติดตั้ง", fontWeight = FontWeight.Bold)
                        }
                    }

                    "error" -> {
                        Text(state.statusText, color = ShenallColors.RoseAlert, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
                        Spacer(Modifier.height(14.dp))
                        Button(onClick = onDismiss, shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
                            Text("ปิดหน้าต่าง")
                        }
                    }

                    else -> {
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text(state.statusText, fontSize = 12.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
                            Text("${state.percent}%", fontSize = 12.sp, fontWeight = FontWeight.ExtraBold)
                        }
                        Spacer(Modifier.height(8.dp))
                        LinearProgressIndicator(
                            progress = { (state.percent / 100f).coerceIn(0f, 1f) },
                            modifier = Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(99.dp)),
                            color = MaterialTheme.colorScheme.primary
                        )
                        Spacer(Modifier.height(10.dp))
                        Text("กำลังดาวน์โหลดแบบ Native APK...", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
        }
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
private fun DevCookieSyncDialog(
    devBaseUrl: String,
    onCookieCaptured: (String) -> Unit,
    onDismiss: () -> Unit
) {
    Dialog(onDismissRequest = onDismiss) {
        Card(
            shape = RoundedCornerShape(24.dp),
            modifier = Modifier
                .fillMaxWidth()
                .height(540.dp)
        ) {
            Column(modifier = Modifier.fillMaxSize()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text("ยืนยันสิทธิ์ฐานข้อมูล Dev", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    IconButton(onClick = onDismiss, modifier = Modifier.size(30.dp)) {
                        Icon(Icons.Rounded.Close, contentDescription = "ปิด")
                    }
                }
                HorizontalDivider(thickness = 1.dp, color = MaterialTheme.colorScheme.outline)
                AndroidView(
                    factory = { ctx ->
                        WebView(ctx).apply {
                            settings.javaScriptEnabled = true
                            settings.domStorageEnabled = true
                            settings.userAgentString = settings.userAgentString.replace("; wv", "")
                            CookieManager.getInstance().setAcceptCookie(true)
                            CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
                            webViewClient = object : WebViewClient() {
                                override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean = false

                                override fun onPageFinished(view: WebView?, url: String?) {
                                    super.onPageFinished(view, url)
                                    CookieManager.getInstance().flush()
                                    if (url != null && url.startsWith(devBaseUrl) && !url.contains("__cookie_check")) {
                                        val cookie = CookieManager.getInstance().getCookie(devBaseUrl) ?: ""
                                        if (cookie.isNotBlank()) {
                                            onCookieCaptured(cookie)
                                        }
                                    }
                                }
                            }
                            loadUrl("$devBaseUrl/api/health")
                        }
                    },
                    modifier = Modifier.fillMaxSize()
                )
            }
        }
    }
}
