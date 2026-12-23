package app.tingji.audio

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import androidx.core.content.ContextCompat
import app.tingji.MainActivity
import app.tingji.R
import app.tingji.TingjiApp
import app.tingji.logic.Copy
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import java.io.File
import java.io.IOException

data class CaptureState(
    val active: Boolean = false,
    val starting: Boolean = false,
    val saving: Boolean = false,
    val elapsed: Long = 0,
    val savedId: String? = null,
    val error: String? = null,
)

class RecordingService : Service() {
    companion object {
        private const val STOP = "app.tingji.STOP_RECORDING"
        private val current = MutableStateFlow(CaptureState())
        val state = current.asStateFlow()

        fun start(context: Context) {
            if (state.value.active) return
            current.value = CaptureState(active = true, starting = true)
            try {
                ContextCompat.startForegroundService(context, Intent(context, RecordingService::class.java))
            } catch (_: Exception) {
                current.value = CaptureState(error = "无法启动录音，请在应用前台重试。")
            }
        }

        fun stop(context: Context) {
            if (state.value.active) context.startService(Intent(context, RecordingService::class.java).setAction(STOP))
        }
    }

    private var session: RecordingSession? = null
    private var wakeLock: PowerManager.WakeLock? = null
    override fun onBind(intent: Intent?): IBinder? = null

    @SuppressLint("WakelockTimeout") // 用户控制录音时长，结束、失败和服务销毁时均释放。
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == STOP) {
            if (session == null) stopSelf() else {
                current.update { it.copy(saving = true) }
                session?.stop()
            }
            return START_NOT_STICKY
        }
        if (session != null) return START_NOT_STICKY
        try {
            startInForeground()
            wakeLock = getSystemService(PowerManager::class.java)
                .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "AIShengji:Recording")
            wakeLock!!.acquire()
            val capture = RecordingSession()
            session = capture
            Thread({ record(capture) }, "tingji-record").start()
        } catch (_: Exception) {
            finish(CaptureState(error = "无法启动后台录音，请检查麦克风权限后重试。"))
        }
        return START_NOT_STICKY
    }

    private fun record(capture: RecordingSession) {
        val repo = (application as TingjiApp).repository
        val parts = RecordingParts(File(repo.root, "recordings"))
        var error: String? = null
        try {
            parts.use {
                capture.capture(it) { ms -> current.update { old -> old.copy(starting = false, elapsed = ms) } }
            }
        } catch (_: SecurityException) {
            error = Copy.NO_MIC
        } catch (_: IOException) {
            error = "写入录音失败，请检查剩余存储空间。"
        } catch (_: Exception) {
            error = "麦克风不可用或录音已中断。"
        }
        val saved = mutableListOf<String>()
        for (file in parts.files) {
            try {
                commitPart(file, repo::addRecording)?.let { saved.add(it) }
            } catch (_: Exception) {
                error = "部分录音保存失败，请检查存储空间后重新打开应用。"
            }
        }
        if (saved.isEmpty() && error == null) error = "录音时间太短，请重新录制。"
        if (error != null && saved.isNotEmpty()) error += "已保存的片段可在录音列表查看。"
        val result = CaptureState(savedId = saved.lastOrNull(), error = error)
        Handler(Looper.getMainLooper()).post {
            finish(result)
            saved.forEach { repo.transcribe(it, onlyIfEmpty = true) }
        }
    }

    private fun releaseLock() {
        wakeLock?.let { if (it.isHeld) it.release() }
        wakeLock = null
    }

    private fun finish(result: CaptureState) {
        session = null
        releaseLock()
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
        current.value = result
    }

    override fun onDestroy() {
        session?.stop()
        releaseLock()
        super.onDestroy()
    }

    private fun startInForeground() {
        val channelId = "recording"
        val channel = NotificationChannel(channelId, "录音", NotificationManager.IMPORTANCE_LOW)
        getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        val flags = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP), flags)
        val stop = PendingIntent.getService(this, 1, Intent(this, RecordingService::class.java).setAction(STOP), flags)
        val notification = Notification.Builder(this, channelId)
            .setContentTitle("AI声记正在录音")
            .setContentText("锁屏后继续录音，音频只保存在本机")
            .setContentIntent(open)
            .setUsesChronometer(true)
            .setSmallIcon(R.drawable.ic_stat_mic)
            .setOngoing(true)
            .addAction(Notification.Action.Builder(null, "停止并保存", stop).build())
            .build()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            startForeground(1001, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
        } else {
            startForeground(1001, notification)
        }
    }
}
