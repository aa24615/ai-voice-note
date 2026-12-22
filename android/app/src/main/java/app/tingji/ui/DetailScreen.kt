@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package app.tingji.ui

import android.media.MediaPlayer
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewmodel.compose.viewModel
import app.tingji.AppRepository
import app.tingji.R
import app.tingji.TingjiApp
import app.tingji.data.ModelPhase
import app.tingji.logic.summaryChoices
import app.tingji.data.Note
import app.tingji.logic.Copy
import app.tingji.logic.formatDuration
import app.tingji.logic.formatLocalDateTime

class DetailViewModel(app: android.app.Application) : AndroidViewModel(app) {
    private val repo = (app as TingjiApp).repository
    var draft by mutableStateOf<String?>(null)
    var dirty by mutableStateOf(false)
    private val started = mutableSetOf<String>()

    fun text(note: Note?): String {
        if (dirty && draft != null) return draft.orEmpty()
        return note?.transcript.orEmpty()
    }

    fun edit(value: String) {
        draft = value
        dirty = true
    }

    fun save(noteId: String, shown: String) {
        repo.saveTranscript(noteId, shown)
        draft = shown
        dirty = false
    }

    fun retranscribe(noteId: String) {
        dirty = false
        draft = null
        repo.transcribe(noteId)
    }

    fun maybeTranscribe(noteId: String, auto: Boolean) {
        if (auto && started.add(noteId)) repo.transcribe(noteId)
    }
}

@Composable
fun DetailScreen(
    repository: AppRepository,
    noteId: String,
    autoTranscribe: Boolean,
    onBack: () -> Unit,
) {
    val viewModel: DetailViewModel = viewModel()
    val notes by repository.notes.collectAsState()
    val progress by repository.noteProgress.collectAsState()
    val modelReady by repository.modelReady.collectAsState()
    val dialogue by repository.dialogue.collectAsState()
    val modelPhase by repository.modelPhase.collectAsState()
    val note = notes.find { it.id == noteId }
    var confirmDelete by remember { mutableStateOf(false) }
    var editInfo by rememberSaveable(noteId) { mutableStateOf(false) }
    if (editInfo && note != null) RecordingInfoDialog(note, repository) { editInfo = false }
    var confirmRetranscribe by remember { mutableStateOf(false) }
    var playError by remember { mutableStateOf("") }
    var playing by remember { mutableStateOf(false) }
    val player = remember { MediaPlayer() }
    DisposableEffect(Unit) {
        player.setOnCompletionListener { playing = false }
        onDispose { player.release() }
    }
    LaunchedEffect(noteId, autoTranscribe) {
        viewModel.maybeTranscribe(noteId, autoTranscribe)
    }
    val shown = viewModel.text(note)
    Scaffold(
        containerColor = Paper,
        topBar = {
            TopAppBar(
                title = { Text(note?.title ?: stringResource(R.string.app_name), color = Ink, maxLines = 1) },
                actions = {
                    if (note != null) TextButton(onClick = { editInfo = true }) { Text("编辑", color = Accent) }
                },
                navigationIcon = {
                    TextButton(onClick = onBack) { Text("返回", color = Ink) }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = Paper),
            )
        },
    ) { padding ->
        if (note == null) {
            Column(modifier = Modifier.padding(padding).padding(24.dp)) {
                Text("这条录音已经删除", color = Muted)
            }
            return@Scaffold
        }
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                "${formatLocalDateTime(note.createdAt)}  ${formatDuration(note.durationMs)}",
                color = Muted,
            )
            if (note.remark.isNotBlank()) Text(note.remark, color = Ink)
            val audio = repository.existingAudio(note)
            if (audio == null) {
                Text("找不到录音文件", color = Danger)
            } else {
                PrimaryButton(if (playing) "停止播放" else "播放录音") {
                    if (playing) {
                        player.pause()
                        playing = false
                    } else {
                        try {
                            player.reset()
                            player.setDataSource(audio.absolutePath)
                            player.prepare()
                            player.start()
                            playing = true
                            playError = ""
                        } catch (_: Exception) {
                            playError = "无法播放录音"
                            playing = false
                        }
                    }
                }
            }
            if (playError.isNotEmpty()) Text(playError, color = Danger)
            val runningText = progress[note.id]
            if (runningText != null) {
                Text(runningText, color = Accent, fontWeight = FontWeight.Medium)
                LinearProgressIndicator(modifier = Modifier.fillMaxWidth(), color = Accent, trackColor = Line)
            }
            if (note.transcriptError.isNotEmpty()) Text(note.transcriptError, color = Danger)
            if (dialogue != null) {
                Text("多人对话 · ${dialogue?.plan?.name}", color = Accent)
            } else if (!modelReady) {
                Text("需要区分说话人？在设置中下载多人对话模型。", color = Muted)
                Text(if (note.transcriptError.isEmpty()) Copy.MODEL_NOT_READY else "可以先在下面修改或粘贴文字，再生成总结。", color = Muted)
                ModelDownload(modelPhase) { repository.downloadModel() }
            } else if (modelPhase !is ModelPhase.Idle) {
                ModelDownload(modelPhase) { repository.downloadModel() }
            } else {
                Text("离线语音模型已就绪", color = Muted)
            }
            OutlinedTextField(
                value = shown,
                onValueChange = viewModel::edit,
                modifier = Modifier.fillMaxWidth(),
                minLines = 6,
                label = { Text("转写") },
            )
            PrimaryButton("保存转写") { viewModel.save(note.id, shown) }
            QuietButton("重新转写") {
                if (shown.isNotEmpty() || note.transcript.isNotEmpty()) confirmRetranscribe = true
                else viewModel.retranscribe(note.id)
            }
            val settings by repository.settings.collectAsState()
            val choices = remember(settings) { settings.summaryChoices() }
            var selected by remember(note.id, choices) { mutableStateOf(0) }
            Text("本次总结", color = Muted)
            Picker(selected, choices.indices.toList(), runningText == null, { index ->
                choices[index].label + if (index == 0) "（默认）" else ""
            }) { selected = it }
            PrimaryButton("生成总结", enabled = runningText == null) {
                val choice = choices[selected]
                repository.summarize(note.id, choice.profileId, choice.model)
            }
            if (note.summaryError.isNotEmpty()) Text(note.summaryError, color = Danger)
            if (note.summary.isNotEmpty()) {
                SectionCard("总结") {
                    if (note.summaryModel.isNotEmpty()) {
                        Text(note.summaryModel, color = Muted, modifier = Modifier.padding(top = 8.dp))
                    }
                    Text(note.summary, color = Ink, modifier = Modifier.padding(top = 8.dp))
                }
            }
            DangerButton("删除") { confirmDelete = true }
        }
    }
    if (confirmDelete) {
        AlertDialog(
            onDismissRequest = { confirmDelete = false },
            title = { Text("删除录音") },
            text = { Text(Copy.DELETE) },
            confirmButton = {
                TextButton(onClick = {
                    confirmDelete = false
                    if (playing) player.pause()
                    repository.deleteNote(noteId)
                    onBack()
                }) { Text("删除", color = Danger) }
            },
            dismissButton = {
                TextButton(onClick = { confirmDelete = false }) { Text("取消") }
            },
        )
    }
    if (confirmRetranscribe) {
        AlertDialog(
            onDismissRequest = { confirmRetranscribe = false },
            title = { Text("重新转写") },
            text = { Text(Copy.RETRANSCRIBE) },
            confirmButton = {
                TextButton(onClick = {
                    confirmRetranscribe = false
                    viewModel.retranscribe(noteId)
                }) { Text("继续", color = Accent) }
            },
            dismissButton = {
                TextButton(onClick = { confirmRetranscribe = false }) { Text("取消") }
            },
        )
    }
}

@Composable
private fun ModelDownload(phase: ModelPhase, onDownload: () -> Unit) {
    when (phase) {
        ModelPhase.Idle -> QuietButton("下载语音模型", onClick = onDownload)
        is ModelPhase.Downloading -> {
            val fraction = phase.fraction
            Text(if (fraction == null) "正在下载…" else "正在下载 ${(fraction * 100).toInt().coerceIn(0, 100)}%")
            if (fraction == null) {
                LinearProgressIndicator(modifier = Modifier.fillMaxWidth(), color = Accent, trackColor = Line)
            } else {
                LinearProgressIndicator(
                    progress = { fraction },
                    modifier = Modifier.fillMaxWidth(),
                    color = Accent,
                    trackColor = Line,
                )
            }
        }
        ModelPhase.Extracting -> {
            Text("正在解压模型")
            LinearProgressIndicator(modifier = Modifier.fillMaxWidth(), color = Accent, trackColor = Line)
        }
        is ModelPhase.Failed -> {
            Text(phase.message, color = Danger)
            QuietButton("下载语音模型", onClick = onDownload)
        }
    }
}
