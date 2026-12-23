@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package app.tingji.ui

import android.Manifest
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
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.saveable.rememberSaveable
import android.os.Build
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
import app.tingji.audio.RecordingService
import app.tingji.logic.Copy
import app.tingji.logic.formatDuration

@Composable
fun RecordScreen(onDone: (String) -> Unit, onBack: () -> Unit) {
    val state by RecordingService.state.collectAsState()
    val context = LocalContext.current
    var denied by remember { mutableStateOf(false) }
    var wasActive by rememberSaveable { mutableStateOf(state.active) }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        denied = ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED
        if (!denied) RecordingService.start(context)
    }
    LaunchedEffect(state.active, state.savedId) {
        if (state.active) wasActive = true
        else if (wasActive && state.error == null) state.savedId?.let(onDone)
    }
    BackHandler { onBack() }
    Scaffold(
        containerColor = Paper,
        topBar = {
            TopAppBar(
                title = { Text("录音", color = Ink) },
                navigationIcon = {
                    TextButton(onClick = onBack) { Text("返回", color = Ink) }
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
            Text(formatDuration(state.elapsed), color = Ink, fontSize = 56.sp, fontWeight = FontWeight.Medium)
            Text(
                when {
                    state.saving -> "正在保存…"
                    state.starting -> "正在启动…"
                    state.active -> "正在录音"
                    else -> "准备录音"
                },
                color = Muted,
                modifier = Modifier.padding(top = 8.dp, bottom = 28.dp),
            )
            Button(
                enabled = !state.starting && !state.saving,
                onClick = {
                    if (state.active) {
                        RecordingService.stop(context)
                    } else {
                        denied = false
                        val missing = buildList {
                            add(Manifest.permission.RECORD_AUDIO)
                            if (Build.VERSION.SDK_INT >= 33) add(Manifest.permission.POST_NOTIFICATIONS)
                        }.filter { ContextCompat.checkSelfPermission(context, it) != PackageManager.PERMISSION_GRANTED }
                        if (missing.isEmpty()) RecordingService.start(context)
                        else permission.launch(missing.toTypedArray())
                    }
                },
                modifier = Modifier.padding(8.dp),
                shape = CircleShape,
                colors = ButtonDefaults.buttonColors(containerColor = RecordRed, contentColor = AccentInk),
            ) {
                Text(if (state.active) "停止" else "开始", fontSize = 22.sp, modifier = Modifier.padding(28.dp))
            }
            Text(
                "锁屏、切换应用或返回列表后继续录音。每 30 分钟自动分段，点停止后保存并转写。",
                color = Muted,
                modifier = Modifier.padding(top = 28.dp),
            )
            if (denied || state.error == Copy.NO_MIC) {
                Text(Copy.NO_MIC, color = Danger, modifier = Modifier.padding(top = 16.dp))
            } else if (state.error != null) {
                Text(state.error.orEmpty(), color = Danger, modifier = Modifier.padding(top = 16.dp))
            }
        }
    }
}
