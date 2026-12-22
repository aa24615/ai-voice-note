package app.tingji.data

import app.tingji.logic.encodeURIComponent
import app.tingji.logic.stringOrNull
import app.tingji.logic.stringify
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import java.io.File

data class Session(
    val serverUrl: String = "",
    val token: String = "",
    val username: String = "",
    val revision: Long = 0,
) {
    override fun toString(): String {
        return "Session(serverUrl=$serverUrl, username=$username, revision=$revision, hasToken=${token.isNotEmpty()})"
    }
}

class SessionStore(private val root: File) {
    private val file = File(root, "session.json")
    private val lock = Any()

    fun load(): Session = synchronized(lock) {
        if (!file.isFile) return Session()
        val text = try {
            file.readText(Charsets.UTF_8)
        } catch (_: Exception) {
            return Session()
        }
        val obj = try {
            Json.parseToJsonElement(text) as? JsonObject
        } catch (_: Exception) {
            return Session()
        } ?: return Session()
        Session(
            serverUrl = obj["serverUrl"].stringOrNull().orEmpty(),
            token = obj["token"].stringOrNull().orEmpty(),
            username = obj["username"].stringOrNull().orEmpty(),
            revision = obj["revision"]?.jsonPrimitive?.longOrNull ?: 0L,
        )
    }

    fun save(session: Session) = synchronized(lock) {
        val obj = buildJsonObject {
            put("serverUrl", session.serverUrl)
            put("token", session.token)
            put("username", session.username)
            put("revision", session.revision)
        }
        atomicWrite(file, stringify(obj).toByteArray(Charsets.UTF_8))
    }
}

class SettingsStore(private val root: File) {
    private val lock = Any()

    fun fileFor(username: String): File {
        if (username.isEmpty()) return File(root, "settings.json")
        return File(root, "profiles/${encodeURIComponent(username)}/settings.json")
    }

    fun exists(username: String): Boolean = synchronized(lock) { fileFor(username).isFile }

    fun load(username: String): JsonObject? = synchronized(lock) {
        val file = fileFor(username)
        if (!file.isFile) return null
        val text = file.readText(Charsets.UTF_8)
        val element = Json.parseToJsonElement(text)
        if (element !is JsonObject) throw IllegalStateException("本机配置无法读取")
        return app.tingji.logic.applySettings(element, null)
    }

    fun save(username: String, payload: JsonObject) = synchronized(lock) {
        val normalized = app.tingji.logic.applySettings(payload, null)
        atomicWrite(fileFor(username), stringify(normalized).toByteArray(Charsets.UTF_8))
    }
}
