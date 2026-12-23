@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package app.tingji.ui

import android.app.DatePickerDialog
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.LaunchedEffect
import app.tingji.RecordingImport
import android.content.DialogInterface
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.tingji.AppRepository
import app.tingji.R
import app.tingji.data.Note
import kotlinx.coroutines.launch
import app.tingji.logic.Copy
import app.tingji.logic.RecordingPeriod
import java.time.LocalDate
import java.time.ZoneId
import app.tingji.logic.formatDuration
import app.tingji.logic.formatLocalDateTime

@Composable
fun NotesScreen(
    repository: AppRepository,
    onOpen: (String) -> Unit,
    onRecord: () -> Unit,
    onImported: (String) -> Unit,
    onSettings: () -> Unit,
) {
    val capture by app.tingji.audio.RecordingService.state.collectAsState()
    val notes by repository.notes.collectAsState()
    var query by rememberSaveable { mutableStateOf("") }
    var period by rememberSaveable { mutableStateOf(RecordingPeriod.All) }
    var start by rememberSaveable { mutableStateOf<LocalDate?>(null) }
    var end by rememberSaveable { mutableStateOf<LocalDate?>(null) }
    var menu by remember { mutableStateOf(false) }
    val context = LocalContext.current.applicationContext
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) repository.importAudio(context, uri)
    }
    val state by repository.recordingImport.collectAsState()
    when (val current = state) {
        RecordingImport.Idle -> Unit
        RecordingImport.Converting -> AlertDialog(
            onDismissRequest = {}, confirmButton = {},
            title = { Text("正在导入录音") }, text = { Text("正在本机转换音频，完成后自动转写。") },
        )
        is RecordingImport.Failed -> {
            val close = { repository.recordingImport.value = RecordingImport.Idle }
            AlertDialog(
                onDismissRequest = close, title = { Text("导入失败") }, text = { Text(current.message) },
                confirmButton = { TextButton(onClick = close) { Text("知道了") } },
            )
        }
        is RecordingImport.Saved -> LaunchedEffect(current.id) {
            query = ""
            period = RecordingPeriod.All
            start = null
            end = null
            repository.recordingImport.value = RecordingImport.Idle
            onImported(current.id)
        }
    }
    val zone = ZoneId.systemDefault()
    val range = period.range(LocalDate.now(zone), start, end)
    val matches = remember(notes, query, zone, range) { range.filter(notes, query, zone) }
    val filtering = query.isNotBlank() || period != RecordingPeriod.All
    var editingId by rememberSaveable { mutableStateOf<String?>(null) }
    notes.firstOrNull { it.id == editingId }?.let { note ->
        RecordingInfoDialog(note, repository) { editingId = null }
    }
    Scaffold(
        containerColor = Paper,
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text(stringResource(R.string.app_name), color = Ink, fontWeight = FontWeight.SemiBold)
                        Text(stringResource(R.string.app_slogan), color = Muted, fontSize = 12.sp, lineHeight = 16.sp)
                    }
                },
                actions = {
                    TextButton(onClick = onSettings) { Text("设置", color = Accent) }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = Paper, titleContentColor = Ink),
            )
        },
        bottomBar = {
            Row(Modifier.fillMaxWidth().navigationBarsPadding().padding(16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                OutlinedButton(
                    enabled = !capture.active,
                    onClick = { picker.launch(arrayOf("audio/*")) },
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(12.dp),
                ) { Text("导入录音", color = Accent, fontSize = 16.sp) }
                Button(
                    onClick = onRecord,
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = RecordRed, contentColor = AccentInk),
                ) { Text(if (capture.active) "返回录音" else "开始录音", fontSize = 16.sp) }
            }
        },
    ) { padding ->
        Column(Modifier.fillMaxSize().padding(padding)) {
            Column(Modifier.padding(horizontal = 16.dp)) {
                if (capture.active) {
                    Text(if (capture.saving) "正在保存…" else "正在录音 · ${formatDuration(capture.elapsed)}", color = RecordRed)
                } else capture.error?.let { Text(it, color = Danger) }
                OutlinedTextField(
                    value = query, onValueChange = { query = it }, singleLine = true,
                    modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(12.dp),
                    placeholder = { Text("搜索录音名称") },
                    trailingIcon = {
                        if (query.isNotEmpty()) TextButton(onClick = { query = "" }) { Text("清空") }
                    },
                )
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Box {
                        TextButton(onClick = { menu = true }) { Text(period.label + " ▾") }
                        DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                            for (item in RecordingPeriod.entries) {
                                DropdownMenuItem(text = { Text(item.label) }, onClick = {
                                    period = item
                                    menu = false
                                })
                            }
                        }
                    }
                    Text("共 ${matches.size} 条", modifier = Modifier.weight(1f), fontSize = 13.sp, color = Muted)
                    if (filtering || query.isNotEmpty()) TextButton(onClick = {
                        query = ""
                        period = RecordingPeriod.All
                        start = null
                        end = null
                    }) { Text("重置") }
                }
                if (period == RecordingPeriod.Custom) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        DateField("开始日期", start, Modifier.weight(1f)) { start = it }
                        DateField("结束日期", end, Modifier.weight(1f)) { end = it }
                    }
                }
            }
            if (matches.isEmpty()) {
                Box(Modifier.fillMaxSize().padding(24.dp), contentAlignment = Alignment.Center) {
                    val message = when {
                        range.invalid -> "开始日期不能晚于结束日期"
                        filtering -> "没有匹配的录音"
                        else -> Copy.EMPTY_NOTES
                    }
                    Text(message, color = if (range.invalid) Danger else Muted, lineHeight = 24.sp)
                }
            } else {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    items(matches, key = { it.id }) { note ->
                        Surface(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { onOpen(note.id) },
                            color = CardWhite,
                            shape = RoundedCornerShape(Radius),
                            border = BorderStroke(1.dp, Line),
                        ) {
                            Row(Modifier.padding(start = 16.dp, end = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f).padding(vertical = 14.dp)) {
                                    Text(note.title.ifBlank { "录音" }, color = Ink, fontWeight = FontWeight.SemiBold,
                                        maxLines = 2, overflow = TextOverflow.Ellipsis)
                                    if (note.remark.isNotBlank()) {
                                        Text(note.remark, color = Muted, fontSize = 14.sp, maxLines = 2,
                                            overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 4.dp))
                                    }
                                    Text(
                                        "${formatLocalDateTime(note.createdAt)}  ${formatDuration(note.durationMs)}",
                                        color = Muted, fontSize = 13.sp,
                                        modifier = Modifier.padding(top = 6.dp),
                                    )
                                }
                                TextButton(onClick = { editingId = note.id }) { Text("编辑", color = Accent) }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun DateField(label: String, date: LocalDate?, modifier: Modifier, change: (LocalDate?) -> Unit) {
    val context = LocalContext.current
    OutlinedButton(modifier = modifier, onClick = {
        val initial = date ?: LocalDate.now()
        val dialog = DatePickerDialog(context, { _, year, month, day ->
            change(LocalDate.of(year, month + 1, day))
        }, initial.year, initial.monthValue - 1, initial.dayOfMonth)
        dialog.setTitle(label)
        dialog.setButton(DialogInterface.BUTTON_NEUTRAL, "清空") { _, _ -> change(null) }
        dialog.show()
    }) { Text(date?.toString() ?: label, maxLines = 1) }
}

@Composable
internal fun RecordingInfoDialog(note: Note, repository: AppRepository, close: () -> Unit) {
    val original by rememberSaveable(note.id) { mutableStateOf(note.title) }
    var name by rememberSaveable(note.id) { mutableStateOf(note.title) }
    var remark by rememberSaveable(note.id) { mutableStateOf(note.remark) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    AlertDialog(
        onDismissRequest = { if (!saving) close() },
        title = { Text("编辑录音") },
        containerColor = CardWhite,
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(
                    value = name, onValueChange = { if (it.length <= 120) name = it },
                    label = { Text("名称") }, singleLine = true, enabled = !saving,
                    supportingText = { Text("清空名称可恢复自动命名") },
                )
                OutlinedTextField(
                    value = remark, onValueChange = { if (it.length <= 2000) remark = it },
                    label = { Text("备注") }, minLines = 3, maxLines = 6, enabled = !saving,
                    supportingText = { Text("${remark.length} / 2000") },
                )
                Text("仅保存在本机，不发送给 AI", color = Muted)
                if (error.isNotEmpty()) Text(error, color = Danger)
            }
        },
        dismissButton = { TextButton(onClick = close, enabled = !saving) { Text("取消", color = Muted) } },
        confirmButton = {
            TextButton(enabled = !saving, onClick = {
                saving = true
                scope.launch {
                    try {
                        val changed = name.trim().takeUnless { it == original }
                        if (repository.saveRecordingInfo(note.id, changed, remark)) close()
                        else error = "找不到这条录音"
                    } catch (_: java.io.IOException) {
                        error = "保存失败，请检查存储空间后重试"
                    } finally {
                        saving = false
                    }
                }
            }) { Text("保存", color = Accent) }
        },
    )
}
