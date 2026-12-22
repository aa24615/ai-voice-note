package app.tingji.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import app.tingji.AppRepository
import app.tingji.stt.DialogueChoice

@Composable
internal fun <T> Picker(value: T, options: Collection<T>, enabled: Boolean, label: (T) -> String, select: (T) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        QuietButton(label(value), enabled) { open = true }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            for (item in options) {
                DropdownMenuItem(text = { Text(label(item)) }, onClick = {
                    open = false
                    select(item)
                })
            }
        }
    }
}

@Composable
fun DialogueSettings(repository: AppRepository) {
    val active by repository.dialogue.collectAsState()
    val progress by repository.dialogueProgress.collectAsState()
    val message by repository.dialogueMessage.collectAsState()
    val plans = repository.dialogueModels.plans
    var plan by remember { mutableStateOf(active?.plan ?: plans.first()) }
    var source by remember { mutableStateOf(active?.source ?: plan.sources.keys.first()) }
    var count by remember { mutableStateOf(active?.count ?: -1) }
    val enabled = progress == null
    val countLabel = { n: Int -> if (n == -1) "自动识别" else "$n 人" }
    SectionCard("语音转写 · 多人对话") {
        Text(active?.let { "使用中 · ${it.plan.name} · ${countLabel(it.count)}" } ?: "当前使用普通转写 · Vosk", color = Accent)
        Text("按首次发言顺序标为 A、B、C。重叠发言可能分错，可手动修改。已有录音需重新转写。", color = Muted)
        Text("推荐组合", color = Ink)
        Picker(plan, plans, enabled, { item ->
            "${item.name} · ${item.sizeMiB} MiB" + if (item.ready()) " · 已下载" else ""
        }) {
            plan = it
            if (source !in it.sources) source = it.sources.keys.first()
        }
        Text("下载源", color = Ink)
        Picker(source, plan.sources.keys, enabled, { plan.sources.getValue(it) }) { source = it }
        Text("说话人数", color = Ink)
        Picker(count, listOf(-1) + (2..10), enabled, countLabel) { count = it }
        progress?.let {
            LinearProgressIndicator(progress = { it / 100f }, color = Accent, trackColor = Line)
            Text("正在下载并校验 $it%", color = Accent)
        }
        if (message.isNotBlank()) Text(message, color = Muted)
        PrimaryButton(if (plan.ready()) "启用此组合" else "下载并启用", enabled) {
            repository.activateDialogue(DialogueChoice(plan, source, count))
        }
        if (active != null) QuietButton("切回普通转写", enabled) { repository.activateDialogue(null) }
    }
}
