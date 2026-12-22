package app.tingji.net

import app.tingji.logic.Copy
import app.tingji.logic.quote
import app.tingji.logic.stringOrNull
import app.tingji.sync.RemoteConfig
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import java.io.IOException

/**
 * AI声记服务器只接收账号和已经加密的配置。这里没有上传录音、转写或总结的方法。
 */
class TingjiApi(private val baseUrl: String) {
    fun register(username: String, password: String): AuthCall = auth("/api/v1/auth/register", username, password, 201)

    fun login(username: String, password: String): AuthCall = auth("/api/v1/auth/login", username, password, 200)

    fun getConfig(token: String): ConfigCall {
        val result = try {
            requestHttp(url("/api/v1/sync/config"), "GET", null, authHeader(token), 30_000)
        } catch (_: IOException) {
            return ConfigCall.Err(0, Copy.SERVER_UNREACHABLE)
        }
        if (result.status == 401) return ConfigCall.Unauthorized
        if (result.status !in 200..299) return ConfigCall.Err(result.status, errorMessage(result.status, result.body))
        val obj = parseObject(result.body) ?: return ConfigCall.Err(result.status, "请求失败（HTTP ${result.status}）")
        val revision = obj["revision"]?.jsonPrimitive?.longOrNull ?: 0L
        val payloadElement = obj["payload"]
        val payload = when (payloadElement) {
            null, is JsonNull -> null
            else -> payloadElement.stringOrNull()
        }
        val updatedAt = obj["updatedAt"].stringOrNull()
        return ConfigCall.Ok(revision, payload, updatedAt)
    }

    fun putConfig(token: String, revision: Long, payload: String): PutCall {
        val body = "{\"revision\":$revision,\"payload\":${quote(payload)}}"
        val headers = authHeader(token) + mapOf("Content-Type" to "application/json")
        val result = try {
            requestHttp(url("/api/v1/sync/config"), "PUT", body, headers, 30_000)
        } catch (_: IOException) {
            return PutCall.Err(0, Copy.SERVER_UNREACHABLE)
        }
        if (result.status == 401) return PutCall.Unauthorized
        if (result.status == 409) {
            val remote = parseRemote(result.body) ?: return PutCall.Err(409, Copy.CONFLICT_TITLE)
            return PutCall.Conflict(remote)
        }
        if (result.status !in 200..299) return PutCall.Err(result.status, errorMessage(result.status, result.body))
        val obj = parseObject(result.body) ?: return PutCall.Err(result.status, "请求失败（HTTP ${result.status}）")
        val nextRevision = obj["revision"]?.jsonPrimitive?.longOrNull
            ?: return PutCall.Err(result.status, "请求失败（HTTP ${result.status}）")
        val nextPayload = obj["payload"].stringOrNull().orEmpty()
        return PutCall.Ok(nextRevision, nextPayload, obj["updatedAt"].stringOrNull())
    }

    private fun auth(path: String, username: String, password: String, okStatus: Int): AuthCall {
        val body = "{\"username\":${quote(username)},\"password\":${quote(password)}}"
        val result = try {
            requestHttp(
                url(path),
                "POST",
                body,
                mapOf("Content-Type" to "application/json"),
                30_000,
            )
        } catch (_: IOException) {
            return AuthCall.Err(0, Copy.SERVER_UNREACHABLE)
        }
        if (result.status != okStatus) return AuthCall.Err(result.status, errorMessage(result.status, result.body))
        val obj = parseObject(result.body) ?: return AuthCall.Err(result.status, "请求失败（HTTP ${result.status}）")
        val user = obj["user"] as? JsonObject ?: return AuthCall.Err(result.status, "请求失败（HTTP ${result.status}）")
        val token = obj["token"].stringOrNull().orEmpty()
        val name = user["username"].stringOrNull().orEmpty()
        if (token.isEmpty() || name.isEmpty()) return AuthCall.Err(result.status, "请求失败（HTTP ${result.status}）")
        return AuthCall.Ok(
            id = user["id"].stringOrNull().orEmpty(),
            username = name,
            createdAt = user["createdAt"].stringOrNull().orEmpty(),
            token = token,
        )
    }

    private fun url(path: String): String = baseUrl.trim().trimEnd('/') + path

    private fun authHeader(token: String) = mapOf("Authorization" to "Bearer $token")

    private fun parseObject(body: String): JsonObject? = try {
        Json.parseToJsonElement(body) as? JsonObject
    } catch (_: Exception) {
        null
    }

    private fun parseRemote(body: String): RemoteConfig? {
        val obj = parseObject(body) ?: return null
        val config = obj["config"] as? JsonObject ?: return null
        val revision = config["revision"]?.jsonPrimitive?.longOrNull ?: return null
        val payload = config["payload"].stringOrNull() ?: return null
        return RemoteConfig(revision, payload, config["updatedAt"].stringOrNull())
    }
}

sealed class AuthCall {
    data class Ok(val id: String, val username: String, val createdAt: String, val token: String) : AuthCall() {
        override fun toString(): String = "AuthCall.Ok(username=$username)"
    }
    data class Err(val status: Int, val message: String) : AuthCall()
}

sealed class ConfigCall {
    data class Ok(val revision: Long, val payload: String?, val updatedAt: String?) : ConfigCall() {
        override fun toString(): String = "ConfigCall.Ok(revision=$revision, hasPayload=${payload != null})"
    }
    data object Unauthorized : ConfigCall()
    data class Err(val status: Int, val message: String) : ConfigCall()
}

sealed class PutCall {
    data class Ok(val revision: Long, val payload: String, val updatedAt: String?) : PutCall() {
        override fun toString(): String = "PutCall.Ok(revision=$revision)"
    }
    data class Conflict(val remote: RemoteConfig) : PutCall()
    data object Unauthorized : PutCall()
    data class Err(val status: Int, val message: String) : PutCall()
}
