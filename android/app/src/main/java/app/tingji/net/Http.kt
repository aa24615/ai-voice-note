package app.tingji.net

import app.tingji.logic.stringOrNull
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL

data class HttpText(val status: Int, val body: String)

fun requestHttp(
    url: String,
    method: String,
    body: String?,
    headers: Map<String, String>,
    timeoutMs: Int,
    maxBytes: Int = 1_000_000,
): HttpText {
    val connection = (URL(url).openConnection() as HttpURLConnection)
    try {
        connection.requestMethod = method
        connection.connectTimeout = timeoutMs
        connection.readTimeout = timeoutMs
        connection.instanceFollowRedirects = true
        connection.useCaches = false
        connection.doInput = true
        for ((key, value) in headers) {
            connection.setRequestProperty(key, value)
        }
        if (body != null) {
            connection.doOutput = true
            if (connection.getRequestProperty("Content-Type") == null) {
                connection.setRequestProperty("Content-Type", "application/json")
            }
            connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
        }
        val status = connection.responseCode
        val stream = if (status in 200..299) connection.inputStream else connection.errorStream
        return HttpText(status, readLimited(stream, maxBytes))
    } finally {
        connection.disconnect()
    }
}

fun errorMessage(status: Int, body: String): String {
    try {
        val obj = Json.parseToJsonElement(body) as? JsonObject ?: return "请求失败（HTTP $status）"
        val nested = (obj["error"] as? JsonObject)?.get("message").stringOrNull()
        if (!nested.isNullOrBlank()) return nested
        val top = obj["message"].stringOrNull()
        if (!top.isNullOrBlank()) return top
    } catch (_: Exception) {
    }
    return "请求失败（HTTP $status）"
}

private fun readLimited(stream: InputStream?, max: Int): String {
    if (stream == null) return ""
    return stream.use { input ->
        val out = ByteArrayOutputStream()
        val buf = ByteArray(8192)
        var total = 0
        while (total < max) {
            val n = input.read(buf, 0, minOf(buf.size, max - total))
            if (n < 0) break
            out.write(buf, 0, n)
            total += n
        }
        out.toByteArray().toString(Charsets.UTF_8)
    }
}
