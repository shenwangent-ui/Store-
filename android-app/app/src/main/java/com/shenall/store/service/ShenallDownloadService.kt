package com.shenall.store.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.shenall.store.MainActivity
import com.shenall.store.data.StoreRepository
import com.shenall.store.model.BackgroundDownloadTask
import com.shenall.store.model.StoreApp
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.io.File
import java.util.concurrent.CancellationException
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

class ShenallDownloadService : Service() {

    companion object {
        const val ACTION_START = "com.shenall.store.action.START_DOWNLOAD"
        const val ACTION_CANCEL = "com.shenall.store.action.CANCEL_DOWNLOAD"
        const val EXTRA_TASK_ID = "extra_task_id"
        const val EXTRA_INSTALL_APK_PATH = "extra_install_apk_path"

        private const val CHANNEL_PROGRESS = "shenall_bg_download_progress"
        private const val CHANNEL_DONE = "shenall_bg_download_done"
        private const val FOREGROUND_NOTIF_ID = 7001

        private val _tasks = MutableStateFlow<List<BackgroundDownloadTask>>(emptyList())
        val tasks: StateFlow<List<BackgroundDownloadTask>> = _tasks.asStateFlow()

        private val pendingPayloads = ConcurrentHashMap<String, Triple<StoreApp, String, String>>()
        private val cancelledTaskIds = ConcurrentHashMap.newKeySet<String>()

        fun findActiveTaskForApp(app: StoreApp): BackgroundDownloadTask? {
            return _tasks.value.firstOrNull {
                it.stage == "downloading" &&
                    (it.app.id == app.id || (app.packageName.isNotBlank() && it.app.packageName == app.packageName))
            }
        }

        fun enqueue(context: Context, app: StoreApp, downloadUrl: String, arch: String = "arm64"): String {
            findActiveTaskForApp(app)?.let { return it.id }

            val taskId = "dl_${System.currentTimeMillis()}_${app.id.take(8)}"
            cancelledTaskIds.remove(taskId)
            pendingPayloads[taskId] = Triple(app, downloadUrl, arch)

            val initialTask = BackgroundDownloadTask(
                id = taskId,
                app = app,
                downloadUrl = downloadUrl,
                arch = arch,
                percent = 3,
                statusText = "กำลังเชื่อมต่อ...",
                stage = "downloading"
            )
            upsertTask(initialTask)

            val intent = Intent(context, ShenallDownloadService::class.java).apply {
                action = ACTION_START
                putExtra(EXTRA_TASK_ID, taskId)
            }
            ContextCompat.startForegroundService(context, intent)
            return taskId
        }

        fun cancel(context: Context, taskId: String) {
            cancelledTaskIds.add(taskId)
            updateTask(taskId) {
                it.copy(stage = "cancelled", statusText = "ยกเลิกการดาวน์โหลดแล้ว")
            }
            val intent = Intent(context, ShenallDownloadService::class.java).apply {
                action = ACTION_CANCEL
                putExtra(EXTRA_TASK_ID, taskId)
            }
            try {
                context.startService(intent)
            } catch (_: Exception) {
                // Service may already be stopped
            }
        }

        fun dismissCompleted() {
            _tasks.value = _tasks.value.filter { it.stage == "downloading" }
        }

        fun dismissTask(taskId: String) {
            _tasks.value = _tasks.value.filterNot { it.id == taskId && it.stage != "downloading" }
        }

        private fun upsertTask(task: BackgroundDownloadTask) {
            synchronized(_tasks) {
                val filtered = _tasks.value.filterNot {
                    it.id == task.id || (it.stage != "downloading" && it.app.id == task.app.id)
                }
                _tasks.value = listOf(task) + filtered
            }
        }

        private fun updateTask(taskId: String, transform: (BackgroundDownloadTask) -> BackgroundDownloadTask) {
            synchronized(_tasks) {
                _tasks.value = _tasks.value.map { if (it.id == taskId) transform(it) else it }
            }
        }
    }

    private lateinit var repository: StoreRepository
    private lateinit var notificationManager: NotificationManager
    private val executor = Executors.newFixedThreadPool(2)
    private val activeTaskIds = ConcurrentHashMap.newKeySet<String>()

    override fun onCreate() {
        super.onCreate()
        repository = StoreRepository(this)
        notificationManager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        ensureNotificationChannels()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val action = intent?.action
        val taskId = intent?.getStringExtra(EXTRA_TASK_ID) ?: ""

        if (action == ACTION_CANCEL) {
            if (taskId.isNotBlank()) {
                cancelledTaskIds.add(taskId)
                activeTaskIds.remove(taskId)
            }
            refreshForegroundOrStop()
            return START_NOT_STICKY
        }

        val payload = pendingPayloads.remove(taskId)
        if (payload == null) {
            refreshForegroundOrStop()
            return START_NOT_STICKY
        }

        val (app, downloadUrl, arch) = payload
        activeTaskIds.add(taskId)
        startForegroundSafe(buildSummaryNotification(app.name, 3, "กำลังเชื่อมต่อ...", taskId))

        executor.execute {
            try {
                repository.trackDownload(app.id)
                val result = repository.downloadApk(
                    rawUrl = downloadUrl,
                    appTitle = app.name,
                    packageName = app.packageName,
                    isCancelled = { cancelledTaskIds.contains(taskId) }
                ) { pct, msg ->
                    if (!cancelledTaskIds.contains(taskId)) {
                        updateTask(taskId) {
                            it.copy(percent = pct, statusText = msg, stage = "downloading")
                        }
                        notificationManager.notify(
                            FOREGROUND_NOTIF_ID,
                            buildSummaryNotification(app.name, pct, msg, taskId)
                        )
                    }
                }

                result.onSuccess { file ->
                    if (cancelledTaskIds.contains(taskId)) {
                        file.delete()
                    } else {
                        updateTask(taskId) {
                            it.copy(
                                percent = 100,
                                statusText = "ดาวน์โหลดเสร็จสิ้น พร้อมติดตั้ง!",
                                stage = "ready",
                                apkFile = file
                            )
                        }
                        postFinishedNotification(app, file, taskId.hashCode())
                    }
                }.onFailure { err ->
                    if (err is CancellationException || cancelledTaskIds.contains(taskId)) {
                        updateTask(taskId) {
                            it.copy(stage = "cancelled", statusText = "ยกเลิกการดาวน์โหลดแล้ว")
                        }
                    } else {
                        val msg = err.message ?: "ดาวน์โหลดไฟล์ไม่สำเร็จ"
                        updateTask(taskId) {
                            it.copy(stage = "error", statusText = msg)
                        }
                        postErrorNotification(app, msg, taskId.hashCode())
                    }
                }
            } finally {
                activeTaskIds.remove(taskId)
                refreshForegroundOrStop()
            }
        }

        return START_NOT_STICKY
    }

    private fun refreshForegroundOrStop() {
        val nextActive = _tasks.value.firstOrNull { it.stage == "downloading" && activeTaskIds.contains(it.id) }
        if (nextActive != null) {
            notificationManager.notify(
                FOREGROUND_NOTIF_ID,
                buildSummaryNotification(nextActive.app.name, nextActive.percent, nextActive.statusText, nextActive.id)
            )
        } else {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE)
            } else {
                @Suppress("DEPRECATION")
                stopForeground(true)
            }
            stopSelf()
        }
    }

    private fun startForegroundSafe(notification: Notification) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                FOREGROUND_NOTIF_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
            )
        } else {
            startForeground(FOREGROUND_NOTIF_ID, notification)
        }
    }

    private fun ensureNotificationChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val progressChannel = NotificationChannel(
                CHANNEL_PROGRESS,
                "ดาวน์โหลดแอปในพื้นหลัง",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "แสดงความคืบหน้าการดาวน์โหลดไฟล์ APK ในพื้นหลัง"
                setShowBadge(false)
            }
            val doneChannel = NotificationChannel(
                CHANNEL_DONE,
                "ดาวน์โหลดเสร็จสิ้น",
                NotificationManager.IMPORTANCE_DEFAULT
            ).apply {
                description = "แจ้งเตือนเมื่อดาวน์โหลดไฟล์แอปพลิเคชันเสร็จพร้อมติดตั้ง"
            }
            notificationManager.createNotificationChannel(progressChannel)
            notificationManager.createNotificationChannel(doneChannel)
        }
    }

    private fun buildSummaryNotification(appName: String, percent: Int, statusText: String, taskId: String): Notification {
        val activeCount = activeTaskIds.size.coerceAtLeast(1)
        val title = if (activeCount > 1) {
            "กำลังดาวน์โหลด $appName (+อีก ${activeCount - 1} คิว)"
        } else {
            "กำลังดาวน์โหลด $appName"
        }

        val openIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val openPending = PendingIntent.getActivity(
            this,
            100,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val cancelIntent = Intent(this, ShenallDownloadService::class.java).apply {
            action = ACTION_CANCEL
            putExtra(EXTRA_TASK_ID, taskId)
        }
        val cancelPending = PendingIntent.getService(
            this,
            taskId.hashCode(),
            cancelIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        return NotificationCompat.Builder(this, CHANNEL_PROGRESS)
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .setContentTitle(title)
            .setContentText(statusText)
            .setProgress(100, percent.coerceIn(0, 100), percent <= 5)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(openPending)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "ยกเลิก", cancelPending)
            .build()
    }

    private fun postFinishedNotification(app: StoreApp, file: File, notifId: Int) {
        if (!repository.isNotificationsEnabled()) return
        val installIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(EXTRA_INSTALL_APK_PATH, file.absolutePath)
        }
        val pending = PendingIntent.getActivity(
            this,
            notifId,
            installIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val notification = NotificationCompat.Builder(this, CHANNEL_DONE)
            .setSmallIcon(android.R.drawable.stat_sys_download_done)
            .setContentTitle("ดาวน์โหลด ${app.name} เสร็จสิ้น")
            .setContentText("แตะเพื่อติดตั้งแอปพลิเคชันลงบนเครื่อง")
            .setAutoCancel(true)
            .setContentIntent(pending)
            .build()
        notificationManager.notify(notifId, notification)
    }

    private fun postErrorNotification(app: StoreApp, message: String, notifId: Int) {
        if (!repository.isNotificationsEnabled()) return
        val openIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pending = PendingIntent.getActivity(
            this,
            notifId,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val notification = NotificationCompat.Builder(this, CHANNEL_DONE)
            .setSmallIcon(android.R.drawable.stat_notify_error)
            .setContentTitle("ดาวน์โหลด ${app.name} ไม่สำเร็จ")
            .setContentText(message)
            .setAutoCancel(true)
            .setContentIntent(pending)
            .build()
        notificationManager.notify(notifId, notification)
    }

    override fun onDestroy() {
        executor.shutdownNow()
        super.onDestroy()
    }
}
