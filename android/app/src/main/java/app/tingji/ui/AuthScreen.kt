@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package app.tingji.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import app.tingji.AppRepository
import app.tingji.logic.Copy
import app.tingji.logic.showsInsecureHttpWarning

@Composable
fun AuthScreen(
    repository: AppRepository,
    registering: Boolean,
    onBack: () -> Unit,
    onSwitch: () -> Unit,
) {
    val account by repository.account.collectAsState()
    val busy by repository.busy.collectAsState()
    val action = if (registering) "注册" else "登录"
    var username by remember { mutableStateOf(if (registering) "" else account.username) }
    var password by remember { mutableStateOf("") }
    var confirm by remember { mutableStateOf("") }
    var submitted by remember { mutableStateOf(false) }
    fun submit() {
        if (busy) return
        submitted = true
        if (registering) repository.register(username, password, confirm)
        else repository.login(username, password)
    }

    BackHandler(enabled = busy) {}
    LaunchedEffect(account.loggedIn, busy) {
        if (account.loggedIn && !busy) onBack()
    }
    Scaffold(
        containerColor = Paper,
        topBar = {
            TopAppBar(
                title = { Text(action, color = Ink) },
                navigationIcon = {
                    TextButton(onClick = onBack, enabled = !busy) { Text("返回") }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = Paper),
            )
        },
    ) { padding ->
        Column(
            modifier = Modifier.fillMaxSize().padding(padding).imePadding()
                .verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            SectionCard(if (registering) "创建 AI声记账号" else "登录 AI声记") {
                Text(if (registering) "用户名支持 3–32 位字母、数字和下划线，密码为 8–128 个字符。"
                    else "登录后可在多台设备间同步 AI 接口和提示词。", color = Muted)
                OutlinedTextField(
                    value = username,
                    onValueChange = { username = it; submitted = false },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("用户名") },
                    singleLine = true,
                    enabled = !busy,
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Next),
                )
                @Composable
                fun passwordField(label: String, value: String, last: Boolean, update: (String) -> Unit) {
                    OutlinedTextField(
                        value = value,
                        onValueChange = { update(it); submitted = false },
                        modifier = Modifier.fillMaxWidth(),
                        label = { Text(label) },
                        singleLine = true,
                        enabled = !busy,
                        visualTransformation = PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Password,
                            imeAction = if (last) ImeAction.Done else ImeAction.Next,
                        ),
                        keyboardActions = KeyboardActions(onDone = { submit() }),
                    )
                }
                passwordField("密码", password, !registering) { password = it }
                if (registering) passwordField("确认密码", confirm, true) { confirm = it }
                if (submitted && !busy && !account.loggedIn && account.message.isNotBlank()) {
                    Text(account.message, color = Danger)
                }
                Text("服务器：${account.serverField}", color = Muted)
                if (showsInsecureHttpWarning(account.serverField)) Text(Copy.INSECURE, color = Danger)
                PrimaryButton(if (busy) "请稍候…" else action, enabled = !busy, onClick = ::submit)
                TextButton(onClick = onSwitch, enabled = !busy, modifier = Modifier.fillMaxWidth()) {
                    Text(if (registering) "已有账号？去登录" else "还没有账号？去注册")
                }
            }
        }
    }
}
