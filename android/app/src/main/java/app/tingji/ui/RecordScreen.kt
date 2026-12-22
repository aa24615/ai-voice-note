@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package app.tingji.ui

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import app.tingji.TingjiApp
import app.tingji.audio.RecordingService
import app.tingji.audio.RecordingSession
import app.tingji.logic.Copy
import app.tingji.logic.createId
import app.tingji.logic.formatDuration
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.io.File
import java.util.concurrent.atomic.AtomicBoolean

class RecordViewModel(app: android.app.Application) : AndroidViewModel(app) {
    private val application = app
    private val repo = (app as TingjiApp).repository
    private var session: RecordingSession? = null
    private var noteId: String? = null
    private var partial: File? = null
    private val saving = AtomicBoolean(false)

    var savedId: String? = null
        private set
    var recording by mutableStateOf(false)
        private set
    var elapsed by mutableStateOf(0L)
        private set
    var error by mutableStateOf<String?>(null)
        private set
    var navigateToId by mutableStateOf<String?>(null)
        private set

    init {
        viewModelScope.launch {
            while (isActive) {
                if (recording) elapsed = session?.elapsedMs() ?: elapsed
                delay(200)
            }
        }
    }

    fun start() {
        if (recording || saving.get()) return
        val id = createId()
        val file = File(repo.root, "recordings/.partial-$id.wav")
        file.parentFile?.mkdirs()
        val created = RecordingSession(file) { stopAndSave() }
        if (!created.start()) {
            error = created.error ?: "无法打开麦克风"
            file.delete()
            return
        }
        noteId = id
        partial = file
        session = created
        recording = true
        error = null
        elapsed = 0
        try {
            ContextCompat.startForegroundService(application, Intent(application, RecordingService::class.java))
        } catch (_: Exception) {
        }
    }

    fun stopAndSave(): String? {
        if (savedId != null) return savedId
        if (!saving.compareAndSet(false, true)) return savedId
        val current = session
        val id = noteId
        val file = partial
        if (current == null || id == null || file == null) {
            saving.set(false)
            return null
        }
        val duration = current.stop()
        session = null
        recording = false
        val dest = File(repo.root, "recordings/$id.wav")
        dest.parentFile?.mkdirs()
        if (file.absolutePath != dest.absolutePath && !file.renameTo(dest)) {
            file.copyTo(dest, overwrite = true)
            file.delete()
        }
        stopService()
        if (!dest.isFile) {
            error = "录音保存失败"
            saving.set(false)
            return null
        }
        repo.addRecording(id, duration)
        repo.transcribe(id)
        savedId = id
        navigateToId = id
        partial = null
        return id
    }

    private fun stopService() {
        application.stopService(Intent(application, RecordingService::class.java))
    }

    override fun onCleared() {
        stopAndSave()
        stopService()
        super.onCleared()
    }
}

@Composable
fun RecordScreen(onDone: (String) -> Unit, onBack: () -> Unit) {
    val viewModel: RecordViewModel = viewModel()
    val context = LocalContext.current
    var denied by remember { mutableStateOf(false) }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) {
            denied = false
            viewModel.start()
        } else {
            denied = true
        }
    }
    LaunchedEffect(viewModel.navigateToId) {
        val id = viewModel.navigateToId ?: return@LaunchedEffect
        onDone(id)
    }
    BackHandler {
        val id = viewModel.stopAndSave()
        if (id == null) onBack()
    }
    Scaffold(
        containerColor = Paper,
        topBar = {
            TopAppBar(
                title = { Text("录音", color = Ink) },
                navigationIcon = {
                    TextButton(onClick = {
                        val id = viewModel.stopAndSave()
                        if (id == null) onBack()
                    }) { Text("返回", color = Ink) }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = Paper),
            )
        },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(24.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(formatDuration(viewModel.elapsed), color = Ink, fontSize = 56.sp, fontWeight = FontWeight.Medium)
            Text(
                if (viewModel.recording) "正在录音" else "准备录音",
                color = Muted,
                modifier = Modifier.padding(top = 8.dp, bottom = 28.dp),
            )
            Button(
                onClick = {
                    if (viewModel.recording) {
                        viewModel.stopAndSave()
                    } else if (
                        ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) ==
                        PackageManager.PERMISSION_GRANTED
                    ) {
                        denied = false
                        viewModel.start()
                    } else {
                        permission.launch(Manifest.permission.RECORD_AUDIO)
                    }
                },
                modifier = Modifier.padding(8.dp),
                shape = CircleShape,
                colors = ButtonDefaults.buttonColors(containerColor = RecordRed, contentColor = AccentInk),
            ) {
                Text(if (viewModel.recording) "停止" else "开始", fontSize = 22.sp, modifier = Modifier.padding(28.dp))
            }
            Text(
                "录音只保存在这台设备。离开此页或满 60 分钟会停止并保存。",
                color = Muted,
                modifier = Modifier.padding(top = 28.dp),
            )
            if (denied || viewModel.error == Copy.NO_MIC) {
                Text(Copy.NO_MIC, color = Danger, modifier = Modifier.padding(top = 16.dp))
            } else if (viewModel.error != null) {
                Text(viewModel.error.orEmpty(), color = Danger, modifier = Modifier.padding(top = 16.dp))
            }
        }
    }
}
