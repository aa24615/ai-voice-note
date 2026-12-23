package app.tingji

import app.tingji.audio.commitPart
import android.content.Context
import android.net.Uri
import app.tingji.audio.ImportFailure
import app.tingji.audio.importRecording
import app.tingji.data.ModelPhase
import app.tingji.stt.DialogueChoice
import app.tingji.stt.DialogueModels
import app.tingji.stt.DialogueMemoryException
import app.tingji.stt.DialogueTranscriber
import app.tingji.data.Note
import app.tingji.data.NoteStore
import app.tingji.data.SessionStore
import app.tingji.data.SettingsStore
import app.tingji.data.VOSK_MODEL_URL
import app.tingji.data.downloadToFile
import app.tingji.data.installModelZip
import app.tingji.data.isModelReady
import app.tingji.data.modelDir
import app.tingji.data.newRecordingNote
import app.tingji.data.resolveInside
import app.tingji.data.withSummaryFailure
import app.tingji.data.withSummarySuccess
import app.tingji.data.withTranscriptEdit
import app.tingji.data.withRecordingInfo
import app.tingji.logic.Copy
import app.tingji.logic.AiProfile
import app.tingji.logic.withProfiles
import app.tingji.logic.settingsForProfile
import app.tingji.logic.DEFAULT_OPENAI_MODEL
import app.tingji.logic.DEFAULT_SYSTEM_PROMPT
import app.tingji.logic.applySettings
import app.tingji.logic.buildMergeMessages
import app.tingji.logic.createEmptyPayload
import app.tingji.logic.isoNow
import app.tingji.logic.openaiObject
import app.tingji.logic.planSummary
import app.tingji.logic.stringOrNull
import app.tingji.logic.summaryObject
import app.tingji.logic.validateSettings
import app.tingji.net.ChatClient
import app.tingji.stt.VoskTranscriber
import app.tingji.sync.ConfigSync
import app.tingji.sync.RemoteConfig
import app.tingji.sync.SyncReport
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.io.File
import java.util.concurrent.atomic.AtomicBoolean

data class AccountSnapshot(
    val serverField: String = "",
    val username: String = "",
    val loggedIn: Boolean = false,
    val syncStatus: String = Copy.LOGGED_OUT,
    val message: String = "",
    val revision: Long = 0,
)

class MemoryPassword {
    @Volatile private var value: String? = null
    fun get(): String? = value
    fun set(password: String) { value = password }
    fun clear() { value = null }
    override fun toString(): String = "MemoryPassword"
}

private sealed class Pending {
    data object Upload : Pending()
    data object Download : Pending()
    data class UseRemote(val remote: RemoteConfig) : Pending()
    data class Overwrite(val remote: RemoteConfig) : Pending()
}

sealed interface RecordingImport {
    data object Idle : RecordingImport
    data object Converting : RecordingImport
    data class Saved(val id: String) : RecordingImport
    data class Failed(val message: String) : RecordingImport
}

class AppRepository(
    val root: File,
    val officialServerUrl: String,
    catalog: String,
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val noteStore = NoteStore(root)
    private val sessionStore = SessionStore(root)
    private val settingsStore = SettingsStore(root)
    private val sync = ConfigSync(sessionStore, settingsStore, officialServerUrl)
    private val memoryPassword = MemoryPassword()
    private val busyFlag = AtomicBoolean(false)
    private val downloadGate = AtomicBoolean(false)
    private val transcriptionDispatcher = Dispatchers.IO.limitedParallelism(1)
    private val runningTranscripts = mutableSetOf<String>()
    private val runningSummaries = mutableSetOf<String>()
    private var pending: Pending? = null
    private var loginExpired = false

    val notes = MutableStateFlow<List<Note>>(emptyList())
    val account = MutableStateFlow(AccountSnapshot())
    val settings = MutableStateFlow(createEmptyPayload())
    val formEpoch = MutableStateFlow(0)
    val busy = MutableStateFlow(false)
    val askPassword = MutableStateFlow(false)
    val conflict = MutableStateFlow<RemoteConfig?>(null)
    val modelReady = MutableStateFlow(false)
    val modelPhase = MutableStateFlow<ModelPhase>(ModelPhase.Idle)
    val dialogueModels = DialogueModels(root, catalog)
    val dialogue = MutableStateFlow(dialogueModels.current())
    val dialogueProgress = MutableStateFlow<Int?>(null)
    val dialogueMessage = MutableStateFlow("")
    val noteProgress = MutableStateFlow<Map<String, String>>(emptyMap())

    init {
        File(root, "recordings").mkdirs()
        File(root, "models").mkdirs()
        recoverRecordings()
        modelReady.value = isModelReady(modelDir(root))
        publishNotes()
        val session = sessionStore.load()
        publish(if (session.token.isNotEmpty()) Copy.SYNCED else Copy.LOGGED_OUT, "")
        reloadSettings()
    }

    fun register(username: String, password: String, confirm: String) {
        authenticate(password) { sync.register(username, password, confirm) }
    }

    fun login(username: String, password: String) {
        authenticate(password) { sync.login(username, password) }
    }

    private fun authenticate(password: String, request: () -> SyncReport) {
        launchBusy {
            val before = sessionStore.load().token
            val report = request()
            val token = sessionStore.load().token
            if (token.isNotEmpty() && token != before) {
                memoryPassword.set(password)
                loginExpired = false
                // 账号已切换，首次同步失败或冲突时也必须切换本地配置。
                if (report !is SyncReport.Synced) reloadSettings()
            }
            apply(report)
        }
    }

    fun logout() {
        sync.logout()
        memoryPassword.clear()
        loginExpired = false
        pending = null
        askPassword.value = false
        conflict.value = null
        publish(Copy.LOGGED_OUT, "")
        reloadSettings()
    }

    fun saveServerUrl(raw: String) {
        launchBusy {
            val hadToken = sessionStore.load().token.isNotEmpty()
            val report = sync.updateServerUrl(raw)
            if (sessionStore.load().token.isEmpty() && hadToken) memoryPassword.clear()
            apply(report)
        }
    }

    fun restoreOfficial() {
        saveServerUrl("")
    }

    fun saveSettings(
        serverRaw: String,
        profiles: List<AiProfile>,
        prompt: String,
    ) {
        launchBusy {
            profiles.firstNotNullOfOrNull { it.error() }?.let {
                publish(account.value.syncStatus, it)
                return@launchBusy
            }
            val urlReport = sync.updateServerUrl(serverRaw)
            if (urlReport is SyncReport.Failed) {
                apply(urlReport)
                return@launchBusy
            }
            if (sessionStore.load().token.isEmpty()) memoryPassword.clear()
            val username = sessionStore.load().username
            val existing = try {
                settingsStore.load(username)
            } catch (_: Exception) {
                publish(account.value.syncStatus, Copy.SETTINGS_UNREADABLE)
                return@launchBusy
            }
            val merged = applySettings(
                (existing ?: createEmptyPayload()).withProfiles(profiles),
                buildJsonObject {
                    put(
                        "summary",
                        buildJsonObject {
                            put("systemPrompt", prompt)
                        },
                    )
                },
            )
            settingsStore.save(username, merged)
            reloadSettings()
            if (sessionStore.load().token.isEmpty()) {
                val message = if (urlReport is SyncReport.Synced && urlReport.message.contains("重新登录")) {
                    urlReport.message
                } else {
                    Copy.SAVED_LOCAL
                }
                publish(if (loginExpired) Copy.LOGIN_EXPIRED else Copy.LOGGED_OUT, message)
                return@launchBusy
            }
            val password = memoryPassword.get()
            if (password == null) {
                pending = Pending.Upload
                askPassword.value = true
                publish(Copy.SYNCED, Copy.NEED_PASSWORD)
                return@launchBusy
            }
            apply(sync.upload(password))
        }
    }

    fun upload() {
        launchBusy { startUpload() }
    }

    fun download() {
        launchBusy { startDownload() }
    }

    fun providePassword(password: String) {
        if (!beginBusy()) return
        memoryPassword.set(password)
        askPassword.value = false
        val action = pending
        pending = null
        scope.launch {
            try {
                when (action) {
                    Pending.Upload -> apply(sync.upload(password))
                    Pending.Download -> apply(sync.download(password))
                    is Pending.UseRemote -> finishConflict(sync.applyRemote(password, action.remote))
                    is Pending.Overwrite -> finishConflict(sync.overwriteWithLocal(password, action.remote.revision))
                    null -> Unit
                }
            } finally {
                endBusy()
            }
        }
    }

    fun dismissPasswordPrompt() {
        askPassword.value = false
        pending = null
    }

    fun resolveConflict(useRemote: Boolean) {
        val remote = conflict.value ?: return
        val password = memoryPassword.get()
        if (password == null) {
            pending = if (useRemote) Pending.UseRemote(remote) else Pending.Overwrite(remote)
            askPassword.value = true
            return
        }
        launchBusy {
            val report = if (useRemote) {
                sync.applyRemote(password, remote)
            } else {
                sync.overwriteWithLocal(password, remote.revision)
            }
            finishConflict(report)
        }
    }

    fun transcribe(id: String, onlyIfEmpty: Boolean = false) {
        synchronized(runningTranscripts) {
            if (!runningTranscripts.add(id)) return
        }
        scope.launch(transcriptionDispatcher) {
            try {
                val note = noteStore.get(id) ?: return@launch
                if (onlyIfEmpty && note.transcriptStatus != "empty") return@launch
                val audio = existingAudio(note)
                if (audio == null) {
                    markTranscript(id) {
                        it.copy(transcriptStatus = "error", transcriptError = "找不到录音文件", updatedAt = isoNow())
                    }
                    return@launch
                }
                val choice = dialogue.value
                if (choice == null && !isModelReady(modelDir(root))) {
                    modelReady.value = false
                    markTranscript(id) {
                        it.copy(
                            transcriptStatus = "error",
                            transcriptError = Copy.MODEL_NOT_READY,
                            updatedAt = isoNow(),
                        )
                    }
                    return@launch
                }
                setProgress(id, if (choice == null) "正在转写" else "正在区分说话人并转写")
                markTranscript(id) {
                    it.copy(transcriptStatus = "running", transcriptError = "", updatedAt = isoNow())
                }
                val text = try {
                    if (choice == null) VoskTranscriber.transcribe(modelDir(root), audio)
                    else DialogueTranscriber.transcribe(choice, audio)
                } catch (error: Exception) {
                    val reason = when {
                        error is DialogueMemoryException -> "录音较长，当前内存不足以区分说话人。请在设置中切回普通转写。"
                        choice != null -> "多人转写失败，请在设置中检查模型或切回普通转写。"
                        else -> "转写失败"
                    }
                    markTranscript(id) { current ->
                        if (current.transcriptStatus != "running") current
                        else current.copy(transcriptStatus = "error", transcriptError = reason, updatedAt = isoNow())
                    }
                    return@launch
                }
                markTranscript(id) { current ->
                    if (current.transcriptStatus != "running") current
                    else if (text.isEmpty()) {
                        current.copy(
                            transcriptStatus = "error",
                            transcriptError = "没有识别到文字",
                            updatedAt = isoNow(),
                        )
                    } else {
                        current.copy(
                            transcript = text,
                            transcriptStatus = "done",
                            transcriptError = "",
                            updatedAt = isoNow(),
                        )
                    }
                }
            } finally {
                clearProgress(id)
                synchronized(runningTranscripts) { runningTranscripts.remove(id) }
            }
        }
    }

    fun summarize(id: String, profileId: String? = null, model: String? = null) {
        val currentSettings = settings.value.settingsForProfile(profileId, model)
        synchronized(runningSummaries) {
            if (!runningSummaries.add(id)) return
        }
        scope.launch {
            try {
                val note = noteStore.get(id) ?: return@launch
                if (currentSettings == null) {
                    markSummary(id) { it.withSummaryFailure("接口或模型已变更，请重新选择") }
                    return@launch
                }
                val validation = validateSettings(currentSettings)
                if (!validation.ok) {
                    markSummary(id) { it.withSummaryFailure(validation.message) }
                    return@launch
                }
                val openai = currentSettings.openaiObject()
                val prompt = currentSettings.summaryObject()["systemPrompt"].stringOrNull() ?: DEFAULT_SYSTEM_PROMPT
                val plan = try {
                    planSummary(note.transcript, prompt)
                } catch (error: Exception) {
                    markSummary(id) { it.withSummaryFailure(error.message ?: Copy.EMPTY_TRANSCRIPT) }
                    return@launch
                }
                markSummary(id) {
                    it.copy(summaryStatus = "running", summaryError = "", updatedAt = isoNow())
                }
                val client = ChatClient()
                val finalText = try {
                    if (plan.mode == "single") {
                        setProgress(id, "正在总结")
                        client.complete(openai, plan.calls[0])
                    } else {
                        val parts = mutableListOf<String>()
                        plan.calls.forEachIndexed { index, messages ->
                            setProgress(id, "正在总结 ${index + 1}/${plan.calls.size}")
                            parts += client.complete(openai, messages)
                        }
                        setProgress(id, "正在合并总结")
                        client.complete(openai, buildMergeMessages(parts, prompt))
                    }
                } catch (error: Exception) {
                    markSummary(id) { current ->
                        if (current.summaryStatus != "running") current
                        else current.withSummaryFailure(error.message ?: "总结失败")
                    }
                    return@launch
                }
                val model = openai["model"].stringOrNull() ?: DEFAULT_OPENAI_MODEL
                markSummary(id) { current ->
                    if (current.summaryStatus != "running") current
                    else current.withSummarySuccess(finalText, model)
                }
            } finally {
                clearProgress(id)
                synchronized(runningSummaries) { runningSummaries.remove(id) }
            }
        }
    }

    suspend fun saveRecordingInfo(id: String, name: String?, remark: String) = withContext(Dispatchers.IO) {
        val saved = noteStore.update(id) { it.withRecordingInfo(name, remark) }
        publishNotes()
        saved != null
    }

    fun saveTranscript(id: String, text: String) {
        noteStore.update(id) { it.withTranscriptEdit(text) }
        publishNotes()
    }

    fun deleteNote(id: String) {
        noteStore.delete(id)
        publishNotes()
    }

    val recordingImport = MutableStateFlow<RecordingImport>(RecordingImport.Idle)

    fun importAudio(context: Context, uri: Uri) {
        if (!recordingImport.compareAndSet(RecordingImport.Idle, RecordingImport.Converting)) return
        scope.launch {
            recordingImport.value = try {
                val id = importRecording(context, uri, root) { noteStore.upsert(it) }
                publishNotes()
                RecordingImport.Saved(id)
            } catch (error: ImportFailure) {
                RecordingImport.Failed(error.message.orEmpty())
            } catch (_: Exception) {
                RecordingImport.Failed("无法导入，请检查文件和存储空间，或将音频转为 MP3、WAV 后重试。")
            }
        }
    }

    fun addRecording(id: String, durationMs: Long, createdAt: String = isoNow()) {
        noteStore.upsert(newRecordingNote(id, durationMs, createdAt))
        publishNotes()
    }

    fun existingAudio(note: Note): File? {
        val file = try {
            resolveInside(root, note.audioFile)
        } catch (_: Exception) {
            return null
        }
        return file.takeIf { it.isFile }
    }

    fun activateDialogue(choice: DialogueChoice?) {
        if (!dialogueProgress.compareAndSet(null, 0)) return
        dialogueMessage.value = ""
        scope.launch {
            try {
                dialogueModels.activate(choice) { dialogueProgress.value = it }
                dialogue.value = choice
                dialogueMessage.value = if (choice == null) "已切回普通转写" else "已启用多人对话"
            } catch (_: Exception) {
                dialogueMessage.value = "下载或校验失败，请检查存储空间或换源重试。原设置已保留。"
            } finally {
                dialogueProgress.value = null
            }
        }
    }

    fun downloadModel() {
        val transcribing = synchronized(runningTranscripts) { runningTranscripts.isNotEmpty() }
        if (transcribing) {
            modelPhase.value = ModelPhase.Failed("请等转写结束后再下载模型")
            return
        }
        if (!downloadGate.compareAndSet(false, true)) return
        scope.launch {
            val part = File(root, "models/vosk-model-small-cn-0.22.zip.part")
            try {
                modelPhase.value = ModelPhase.Downloading(null)
                downloadToFile(VOSK_MODEL_URL, part) { fraction ->
                    modelPhase.value = ModelPhase.Downloading(fraction)
                }
                modelPhase.value = ModelPhase.Extracting
                installModelZip(part, modelDir(root))
                modelReady.value = isModelReady(modelDir(root))
                modelPhase.value = ModelPhase.Idle
            } catch (error: Exception) {
                val message = error.message?.takeIf { it.contains("模型") } ?: "语音模型下载失败"
                modelPhase.value = ModelPhase.Failed(message)
                modelReady.value = isModelReady(modelDir(root))
            } finally {
                part.delete()
                downloadGate.set(false)
            }
        }
    }

    private fun startUpload() {
        val session = sessionStore.load()
        if (session.token.isEmpty()) {
            apply(SyncReport.NeedLogin)
            return
        }
        val password = memoryPassword.get()
        if (password == null) {
            pending = Pending.Upload
            askPassword.value = true
            publish(account.value.syncStatus, Copy.NEED_PASSWORD)
            return
        }
        apply(sync.upload(password))
    }

    private fun startDownload() {
        val session = sessionStore.load()
        if (session.token.isEmpty()) {
            apply(SyncReport.NeedLogin)
            return
        }
        val password = memoryPassword.get()
        if (password == null) {
            pending = Pending.Download
            askPassword.value = true
            publish(account.value.syncStatus, Copy.NEED_PASSWORD)
            return
        }
        apply(sync.download(password))
    }

    private fun finishConflict(report: SyncReport) {
        if (report !is SyncReport.Conflict) conflict.value = null
        apply(report)
    }

    private fun apply(report: SyncReport) {
        when (report) {
            is SyncReport.Synced -> {
                if (sessionStore.load().token.isEmpty()) memoryPassword.clear()
                loginExpired = false
                val status = if (sessionStore.load().token.isNotEmpty()) Copy.SYNCED else Copy.LOGGED_OUT
                publish(status, report.message)
                reloadSettings()
            }
            is SyncReport.Conflict -> {
                conflict.value = report.remote
                publish(Copy.SYNC_FAILED, Copy.CONFLICT_TITLE)
            }
            is SyncReport.Failed -> {
                val status = when {
                    sessionStore.load().token.isNotEmpty() -> Copy.SYNC_FAILED
                    loginExpired -> Copy.LOGIN_EXPIRED
                    else -> Copy.LOGGED_OUT
                }
                publish(status, report.message)
            }
            SyncReport.NeedLogin -> {
                publish(if (loginExpired) Copy.LOGIN_EXPIRED else Copy.LOGGED_OUT, Copy.LOGIN_FIRST)
            }
            SyncReport.Unauthorized -> {
                memoryPassword.clear()
                loginExpired = true
                conflict.value = null
                publish(Copy.LOGIN_EXPIRED, Copy.LOGIN_EXPIRED)
                reloadSettings()
            }
        }
    }

    private fun reloadSettings() {
        val username = sessionStore.load().username
        try {
            settings.value = settingsStore.load(username) ?: createEmptyPayload()
        } catch (_: Exception) {
            settings.value = createEmptyPayload()
            account.value = account.value.copy(message = Copy.SETTINGS_UNREADABLE)
        }
        formEpoch.value = formEpoch.value + 1
    }

    private fun publish(status: String, message: String) {
        val session = sessionStore.load()
        account.value = AccountSnapshot(
            serverField = sync.effectiveServerUrl(),
            username = session.username,
            loggedIn = session.token.isNotEmpty(),
            syncStatus = status,
            message = message,
            revision = session.revision,
        )
    }

    private fun publishNotes() {
        notes.value = noteStore.list()
    }

    private fun markTranscript(id: String, block: (Note) -> Note) {
        noteStore.update(id, block)
        publishNotes()
    }

    private fun markSummary(id: String, block: (Note) -> Note) {
        noteStore.update(id, block)
        publishNotes()
    }

    private fun setProgress(id: String, text: String) {
        noteProgress.value = noteProgress.value + (id to text)
    }

    private fun clearProgress(id: String) {
        noteProgress.value = noteProgress.value - id
    }

    private fun launchBusy(block: () -> Unit) {
        if (!beginBusy()) return
        scope.launch {
            try {
                block()
            } finally {
                endBusy()
            }
        }
    }

    private fun beginBusy(): Boolean {
        if (!busyFlag.compareAndSet(false, true)) return false
        busy.value = true
        return true
    }

    private fun endBusy() {
        busyFlag.set(false)
        busy.value = false
    }

    private fun recoverRecordings() {
        File(root, "recordings").listFiles()?.forEach { file ->
            if (file.name.startsWith(".partial-")) {
                if (file.extension == "wav") {
                    runCatching { commitPart(file) { id, duration, time ->
                        noteStore.upsert(newRecordingNote(id, duration, time))
                    } }
                } else file.delete() // 未完成的文件导入
            }
        }
    }

}
