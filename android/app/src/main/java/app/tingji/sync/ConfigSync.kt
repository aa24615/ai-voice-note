package app.tingji.sync

import app.tingji.data.Session
import app.tingji.data.SessionStore
import app.tingji.data.SettingsStore
import app.tingji.logic.Copy
import app.tingji.logic.applySettings
import app.tingji.logic.createEmptyPayload
import app.tingji.logic.decryptSyncPayload
import app.tingji.logic.encryptSyncPayload
import app.tingji.logic.normalizeServerUrl
import app.tingji.logic.validatePassword
import app.tingji.logic.validateServerUrl
import app.tingji.logic.validateUsername
import app.tingji.net.AuthCall
import app.tingji.net.ConfigCall
import app.tingji.net.PutCall
import app.tingji.net.TingjiApi
import kotlinx.serialization.json.JsonObject

data class RemoteConfig(
    val revision: Long,
    val payload: String,
    val updatedAt: String?,
) {
    override fun toString(): String = "RemoteConfig(revision=$revision)"
}

sealed class SyncReport {
    data class Synced(val message: String = Copy.SYNCED) : SyncReport()
    data class Conflict(val remote: RemoteConfig) : SyncReport()
    data class Failed(val message: String) : SyncReport()
    data object NeedLogin : SyncReport()
    data object Unauthorized : SyncReport()
}

class ConfigSync(
    val sessionStore: SessionStore,
    val settingsStore: SettingsStore,
    private val officialServerUrl: String,
    private val apiFactory: (String) -> TingjiApi = { base -> TingjiApi(base) },
) {
    fun effectiveServerUrl(): String {
        val custom = sessionStore.load().serverUrl.trim()
        return custom.ifEmpty { officialServerUrl }
    }

    fun register(username: String, password: String, confirm: String): SyncReport {
        validateUsername(username)?.let { return SyncReport.Failed(it) }
        validatePassword(password)?.let { return SyncReport.Failed(it) }
        if (password != confirm) return SyncReport.Failed(Copy.PASSWORD_MISMATCH)
        return when (val result = api().register(username.trim(), password)) {
            is AuthCall.Err -> SyncReport.Failed(result.message)
            is AuthCall.Ok -> afterAuth(result, password)
        }
    }

    fun login(username: String, password: String): SyncReport {
        validateUsername(username)?.let { return SyncReport.Failed(it) }
        validatePassword(password)?.let { return SyncReport.Failed(it) }
        return when (val result = api().login(username.trim(), password)) {
            is AuthCall.Err -> SyncReport.Failed(result.message)
            is AuthCall.Ok -> afterAuth(result, password)
        }
    }

    fun logout() {
        val session = sessionStore.load()
        sessionStore.save(session.copy(token = ""))
    }

    fun upload(password: String): SyncReport {
        val session = sessionStore.load()
        if (session.token.isEmpty() || session.username.isEmpty()) return SyncReport.NeedLogin
        return uploadWith(session.username, password, session.token, session.revision)
    }

    fun download(password: String): SyncReport {
        val session = sessionStore.load()
        if (session.token.isEmpty() || session.username.isEmpty()) return SyncReport.NeedLogin
        return pull(session.username, password, session.token)
    }

    fun applyRemote(password: String, remote: RemoteConfig): SyncReport {
        val session = sessionStore.load()
        if (session.token.isEmpty() || session.username.isEmpty()) return SyncReport.NeedLogin
        return try {
            val decoded = decryptSyncPayload(session.username, password, remote.payload)
            settingsStore.save(session.username, applySettings(decoded, null))
            sessionStore.save(session.copy(revision = remote.revision))
            SyncReport.Synced()
        } catch (_: Exception) {
            SyncReport.Failed(Copy.CLOUD_DECRYPT)
        }
    }

    fun overwriteWithLocal(password: String, remoteRevision: Long): SyncReport {
        val session = sessionStore.load()
        if (session.token.isEmpty() || session.username.isEmpty()) return SyncReport.NeedLogin
        return uploadWith(session.username, password, session.token, remoteRevision)
    }

    fun updateServerUrl(raw: String): SyncReport {
        validateServerUrl(raw, officialServerUrl)?.let { return SyncReport.Failed(it) }
        val stored = normalizeServerUrl(raw, officialServerUrl)
        val session = sessionStore.load()
        val changed = session.serverUrl != stored
        val hadToken = session.token.isNotEmpty()
        sessionStore.save(
            if (changed) session.copy(serverUrl = stored, token = "") else session.copy(serverUrl = stored),
        )
        return if (changed && hadToken) {
            SyncReport.Synced("服务器地址已更新，请重新登录")
        } else {
            SyncReport.Synced("已保存")
        }
    }

    private fun afterAuth(result: AuthCall.Ok, password: String): SyncReport {
        val session = sessionStore.load()
        sessionStore.save(session.copy(token = result.token, username = result.username))
        adoptDeviceSettings(result.username)
        return pull(result.username, password, result.token)
    }

    private fun adoptDeviceSettings(username: String) {
        if (username.isEmpty() || settingsStore.exists(username) || !settingsStore.exists("")) return
        val device = try {
            settingsStore.load("")
        } catch (_: Exception) {
            null
        } ?: return
        settingsStore.save(username, device)
    }

    private fun pull(username: String, password: String, token: String): SyncReport {
        return when (val remote = api().getConfig(token)) {
            is ConfigCall.Unauthorized -> {
                clearToken()
                SyncReport.Unauthorized
            }
            is ConfigCall.Err -> SyncReport.Failed(remote.message)
            is ConfigCall.Ok -> absorb(username, password, token, remote.revision, remote.payload)
        }
    }

    private fun absorb(
        username: String,
        password: String,
        token: String,
        revision: Long,
        payload: String?,
    ): SyncReport {
        if (payload == null) {
            if (settingsStore.exists(username)) {
                return uploadWith(username, password, token, 0)
            }
            settingsStore.save(username, createEmptyPayload())
            val session = sessionStore.load()
            sessionStore.save(session.copy(revision = revision))
            return SyncReport.Synced()
        }
        return try {
            val decoded = decryptSyncPayload(username, password, payload)
            settingsStore.save(username, applySettings(decoded, null))
            val session = sessionStore.load()
            sessionStore.save(session.copy(revision = revision))
            SyncReport.Synced()
        } catch (_: Exception) {
            SyncReport.Failed(Copy.CLOUD_DECRYPT)
        }
    }

    private fun uploadWith(username: String, password: String, token: String, revision: Long): SyncReport {
        val settings = try {
            settingsStore.load(username) ?: createEmptyPayload()
        } catch (_: Exception) {
            return SyncReport.Failed(Copy.SETTINGS_UNREADABLE)
        }
        val payload = try {
            encryptSyncPayload(username, password, settings)
        } catch (_: Exception) {
            return SyncReport.Failed("配置无法加密")
        }
        return when (val result = api().putConfig(token, revision, payload)) {
            is PutCall.Ok -> {
                val session = sessionStore.load()
                sessionStore.save(session.copy(revision = result.revision))
                SyncReport.Synced()
            }
            is PutCall.Conflict -> SyncReport.Conflict(result.remote)
            PutCall.Unauthorized -> {
                clearToken()
                SyncReport.Unauthorized
            }
            is PutCall.Err -> SyncReport.Failed(result.message)
        }
    }

    private fun clearToken() {
        val session = sessionStore.load()
        sessionStore.save(session.copy(token = ""))
    }

    private fun api(): TingjiApi = apiFactory(effectiveServerUrl())

    fun currentSession(): Session = sessionStore.load()
}
