@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package app.tingji.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.widget.Toast
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.ui.Alignment
import androidx.compose.material3.HorizontalDivider
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import app.tingji.AppRepository
import app.tingji.R
import app.tingji.BuildConfig
import app.tingji.TingjiApp
import app.tingji.logic.Copy
import app.tingji.logic.DEFAULT_SYSTEM_PROMPT
import app.tingji.logic.AiProfile
import app.tingji.logic.aiProfiles
import app.tingji.logic.createId
import app.tingji.logic.showsInsecureHttpWarning
import app.tingji.logic.stringOrNull
import app.tingji.logic.summaryObject
import kotlinx.coroutines.launch

class SettingsViewModel(app: android.app.Application) : AndroidViewModel(app) {
    private val repo = (app as TingjiApp).repository
    var serverUrl by androidx.compose.runtime.mutableStateOf("")
    var serverDirty by androidx.compose.runtime.mutableStateOf(false)
    var profiles by androidx.compose.runtime.mutableStateOf(repo.settings.value.aiProfiles())
        private set
    var editing by androidx.compose.runtime.mutableStateOf(0)
        private set
    val profile get() = profiles[editing]

    fun edit(item: AiProfile) {
        profiles = profiles.toMutableList().also { it[editing] = item }
    }

    fun updateModels(change: MutableList<String>.() -> Unit) {
        edit(profile.withModels(profile.models.toMutableList().apply(change)))
    }

    fun select(index: Int) {
        editing = index
        revealKey = false
    }

    fun addProfile() {
        profiles = profiles + AiProfile(createId(), "接口 ${profiles.size + 1}")
        select(profiles.lastIndex)
    }

    fun makeDefault() {
        profiles = listOf(profile) + profiles.filterIndexed { index, _ -> index != editing }
        select(0)
    }

    fun removeProfile() {
        if (profiles.size <= 1) return
        profiles = profiles.filterIndexed { index, _ -> index != editing }
        select(0)
    }

    var prompt by androidx.compose.runtime.mutableStateOf("")
    var revealKey by androidx.compose.runtime.mutableStateOf(false)
    var passwordPrompt by androidx.compose.runtime.mutableStateOf("")
    private var loadedEpoch = -1

    init {
        viewModelScope.launch {
            repo.formEpoch.collect { epoch ->
                if (epoch != loadedEpoch) {
                    loadedEpoch = epoch
                    load()
                }
            }
        }
    }

    private fun load() {
        val account = repo.account.value
        if (!serverDirty) serverUrl = account.serverField
        val settings = repo.settings.value
        val previous = profile.id
        profiles = settings.aiProfiles()
        select(profiles.indexOfFirst { it.id == previous }.coerceAtLeast(0))
        prompt = settings.summaryObject()["systemPrompt"].stringOrNull() ?: DEFAULT_SYSTEM_PROMPT
    }

    fun onServerChange(value: String) {
        serverUrl = value
        serverDirty = true
    }

    fun saveAll() {
        serverDirty = false
        repo.saveSettings(serverUrl, profiles, prompt)
    }

    fun restoreOfficial() {
        serverDirty = false
        repo.restoreOfficial()
    }

    fun saveServer() {
        serverDirty = false
        repo.saveServerUrl(serverUrl)
    }
}

@Composable
fun SettingsScreen(
    repository: AppRepository,
    onBack: () -> Unit,
    onLogin: () -> Unit,
    onRegister: () -> Unit,
) {
    val viewModel: SettingsViewModel = viewModel()
    val account by repository.account.collectAsState()
    val busy by repository.busy.collectAsState()
    val serverChanged = viewModel.serverUrl != account.serverField
    val askPassword by repository.askPassword.collectAsState()
    val conflict by repository.conflict.collectAsState()
    Scaffold(
        containerColor = Paper,
        topBar = {
            TopAppBar(
                title = { Text("设置", color = Ink) },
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
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            DialogueSettings(repository)
            SectionCard("服务器") {
                OutlinedTextField(
                    value = viewModel.serverUrl,
                    onValueChange = viewModel::onServerChange,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 12.dp),
                    label = { Text("服务器地址") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
                )
                if (showsInsecureHttpWarning(viewModel.serverUrl)) {
                    Text(Copy.INSECURE, color = Danger, modifier = Modifier.padding(top = 8.dp))
                }
                if (serverChanged) {
                    PrimaryButton("保存地址", enabled = !busy) { viewModel.saveServer() }
                }
                QuietButton("恢复官方地址", enabled = !busy) { viewModel.restoreOfficial() }
            }
            SectionCard("账号") {
                Text(
                    "同步状态：${account.syncStatus}",
                    color = Ink,
                    fontWeight = FontWeight.Medium,
                    modifier = Modifier.padding(top = 12.dp),
                )
                if (account.loggedIn) {
                    Text("已登录 ${account.username}", color = Muted, modifier = Modifier.padding(top = 4.dp))
                }
                if (account.message.isNotEmpty()) {
                    Text(account.message, color = Muted, modifier = Modifier.padding(top = 4.dp))
                }
                if (account.loggedIn) {
                    QuietButton("退出登录", enabled = !busy) { repository.logout() }
                } else {
                    Text("登录后可同步 AI 接口和提示词。录音和笔记只保存在本机。", color = Muted)
                    if (serverChanged) Text("请先保存服务器地址。", color = Muted)
                    PrimaryButton("登录", enabled = !busy && !serverChanged, onClick = onLogin)
                    QuietButton("注册", enabled = !busy && !serverChanged, onClick = onRegister)
                }
                QuietButton("上传配置", enabled = !busy) { repository.upload() }
                QuietButton("下载配置", enabled = !busy) { repository.download() }
            }
            SectionCard("AI 总结接口") {
                Text("每条接口可添加多个模型。修改后请点「保存设置」。", color = Muted)
                viewModel.profiles.forEachIndexed { index, item ->
                    HorizontalDivider(color = Line)
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                item.name.ifBlank { "未命名" } + if (index == 0) " · 默认接口" else "",
                                fontWeight = FontWeight.SemiBold,
                                color = if (index == viewModel.editing) Accent else Ink,
                            )
                            Text(item.models.mapIndexed { i, model ->
                                (if (i == 0) "✓ " else "") + model.ifBlank { "未填模型" }
                            }.joinToString("  ·  "), color = Muted)
                        }
                        TextButton(onClick = { viewModel.select(index) }, enabled = !busy && index != viewModel.editing) {
                            Text(if (index == viewModel.editing) "编辑中" else "编辑")
                        }
                    }
                }
                QuietButton("＋ 新增接口", enabled = !busy) { viewModel.addProfile() }
                HorizontalDivider(color = Line)
                Text("编辑接口 · ${viewModel.profile.name}", fontWeight = FontWeight.SemiBold)
                if (viewModel.editing != 0) {
                    QuietButton("设为默认", enabled = !busy) { viewModel.makeDefault() }
                }
                var confirmRemove by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(false) }
                if (viewModel.profiles.size > 1) {
                    TextButton(onClick = { confirmRemove = true }, enabled = !busy) { Text("删除接口", color = Danger) }
                }
                if (confirmRemove) {
                    AlertDialog(
                        onDismissRequest = { confirmRemove = false },
                        title = { Text("删除此接口？") },
                        text = { Text("保存设置后生效。删除默认接口时，下一项会成为默认接口。") },
                        confirmButton = { TextButton(onClick = { viewModel.removeProfile(); confirmRemove = false }) { Text("删除") } },
                        dismissButton = { TextButton(onClick = { confirmRemove = false }) { Text("取消") } },
                    )
                }
                OutlinedTextField(
                    value = viewModel.profile.name,
                    onValueChange = { viewModel.edit(viewModel.profile.copy(name = it)) },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("接口名称") },
                    singleLine = true,
                )
                OutlinedTextField(
                    value = viewModel.profile.baseUrl,
                    onValueChange = { viewModel.edit(viewModel.profile.copy(baseUrl = it)) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 12.dp),
                    label = { Text("接口地址") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
                )
                OutlinedTextField(
                    value = viewModel.profile.apiKey,
                    onValueChange = { viewModel.edit(viewModel.profile.copy(apiKey = it)) },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("API Key") },
                    singleLine = true,
                    visualTransformation = if (viewModel.revealKey) {
                        VisualTransformation.None
                    } else {
                        PasswordVisualTransformation()
                    },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                    trailingIcon = {
                        TextButton(onClick = { viewModel.revealKey = !viewModel.revealKey }) {
                            Text(if (viewModel.revealKey) "隐藏" else "显示")
                        }
                    },
                )
                Text("模型列表", fontWeight = FontWeight.SemiBold)
                val models = viewModel.profile.models
                models.forEachIndexed { index, model ->
                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
                        OutlinedTextField(
                            value = model,
                            onValueChange = { value -> viewModel.updateModels { this[index] = value } },
                            modifier = Modifier.weight(1f),
                            label = { Text(if (index == 0) "默认模型" else "模型 ${index + 1}") },
                            singleLine = true,
                            enabled = !busy,
                        )
                        if (index != 0) {
                            TextButton(enabled = !busy, onClick = {
                                viewModel.updateModels { add(0, removeAt(index)) }
                            }) { Text("设为默认") }
                        }
                        if (models.size > 1) {
                            TextButton(enabled = !busy, onClick = {
                                viewModel.updateModels { removeAt(index) }
                            }) { Text("移除", color = Danger) }
                        }
                    }
                }
                QuietButton("＋ 添加模型", enabled = !busy) { viewModel.updateModels { add("") } }
                OutlinedTextField(
                    value = viewModel.profile.temperature,
                    onValueChange = { viewModel.edit(viewModel.profile.copy(temperature = it)) },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("温度") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                )
                OutlinedTextField(
                    value = viewModel.prompt,
                    onValueChange = { viewModel.prompt = it },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("总结提示词（所有接口共用）") },
                    minLines = 6,
                )
                QuietButton("恢复默认提示词", enabled = !busy) {
                    viewModel.prompt = DEFAULT_SYSTEM_PROMPT
                }
                val profileError = viewModel.profiles.firstNotNullOfOrNull { it.error() }
                if (profileError != null) Text(profileError, color = Danger)
                PrimaryButton("保存设置", enabled = !busy && profileError == null) { viewModel.saveAll() }
            }
            SectionCard("关于" + stringResource(R.string.app_name)) {
                val context = LocalContext.current
                val uriHandler = LocalUriHandler.current
                val repositoryUrl = "https://github.com/aa24615/ai-voice-note"
                Text(stringResource(R.string.app_slogan), color = Accent, modifier = Modifier.padding(top = 12.dp))
                Text(
                    "版本 ${BuildConfig.VERSION_NAME}",
                    color = Ink,
                    modifier = Modifier.padding(top = 12.dp),
                )
                QuietButton("GitHub · aa24615/ai-voice-note ↗") {
                    try {
                        uriHandler.openUri(repositoryUrl)
                    } catch (_: IllegalArgumentException) {
                        Toast.makeText(context, "无法打开浏览器，请复制 GitHub 地址", Toast.LENGTH_SHORT).show()
                    }
                }
                TextButton(onClick = {
                    val clipboard = context.getSystemService(ClipboardManager::class.java)
                    clipboard?.setPrimaryClip(ClipData.newPlainText("GitHub", "$repositoryUrl.git"))
                    if (clipboard == null || android.os.Build.VERSION.SDK_INT < 33) {
                        Toast.makeText(context, if (clipboard == null) "复制失败" else "已复制 Git 克隆地址", Toast.LENGTH_SHORT).show()
                    }
                }) { Text("复制 Git 克隆地址") }
                Text(
                    "录音和笔记只在本机。总结发往你填写的接口。配置同步是加密的。",
                    color = Muted,
                    modifier = Modifier.padding(top = 8.dp),
                )
            }
        }
    }
    if (askPassword) {
        AlertDialog(
            onDismissRequest = { repository.dismissPasswordPrompt() },
            title = { Text("当前密码") },
            text = {
                Column {
                    Text(Copy.NEED_PASSWORD)
                    OutlinedTextField(
                        value = viewModel.passwordPrompt,
                        onValueChange = { viewModel.passwordPrompt = it },
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(top = 8.dp),
                        label = { Text("密码") },
                        singleLine = true,
                        visualTransformation = PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                    )
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    val typed = viewModel.passwordPrompt
                    viewModel.passwordPrompt = ""
                    repository.providePassword(typed)
                }) { Text("确定", color = Accent) }
            },
            dismissButton = {
                TextButton(onClick = { repository.dismissPasswordPrompt() }) { Text("取消") }
            },
        )
    } else if (conflict != null) {
        AlertDialog(
            onDismissRequest = { },
            title = { Text(Copy.CONFLICT_TITLE) },
            text = { Text(Copy.CONFLICT_BODY) },
            confirmButton = {
                TextButton(onClick = { repository.resolveConflict(useRemote = false) }) {
                    Text("用本机覆盖", color = Accent)
                }
            },
            dismissButton = {
                TextButton(onClick = { repository.resolveConflict(useRemote = true) }) {
                    Text("使用云端", color = Accent)
                }
            },
            properties = androidx.compose.ui.window.DialogProperties(
                dismissOnBackPress = false,
                dismissOnClickOutside = false,
            ),
        )
    }
}
