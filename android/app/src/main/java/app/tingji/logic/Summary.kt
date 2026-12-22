package app.tingji.logic

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

const val CHUNK_LIMIT = 8000
const val SINGLE_LIMIT = 12000

data class ChatMessage(val role: String, val content: String) {
    fun toJson(): JsonObject = buildJsonObject {
        put("role", role)
        put("content", content)
    }
}

data class SummaryPlan(val mode: String, val calls: List<List<ChatMessage>>)

class SummaryException(message: String) : IllegalArgumentException(message)

fun normalizeTranscript(transcript: String?): String {
    return (transcript ?: "").replace("\r\n", "\n").trim()
}

fun splitTranscript(transcript: String?): List<String> {
    val text = normalizeTranscript(transcript)
    if (text.length <= SINGLE_LIMIT) return listOf(text)
    val chunks = mutableListOf<String>()
    var current = ""
    for (line in text.split("\n")) {
        if (line.length > CHUNK_LIMIT) {
            if (current.isNotEmpty()) {
                chunks.add(current)
                current = ""
            }
            splitLongLine(line, chunks)
            continue
        }
        val next = if (current.isEmpty()) line else "$current\n$line"
        if (next.length > CHUNK_LIMIT) {
            if (current.isNotEmpty()) chunks.add(current)
            current = line
        } else {
            current = next
        }
    }
    if (current.isNotEmpty()) chunks.add(current)
    return chunks
}

private fun splitLongLine(line: String, chunks: MutableList<String>) {
    var index = 0
    while (index < line.length) {
        val end = minOf(index + CHUNK_LIMIT, line.length)
        chunks.add(line.substring(index, end))
        index += CHUNK_LIMIT
    }
}

fun buildSingleMessages(transcript: String, systemPrompt: String): List<ChatMessage> {
    return listOf(
        ChatMessage("system", systemPrompt),
        ChatMessage("user", transcript),
    )
}

fun buildChunkMessages(chunk: String, index: Int, total: Int, systemPrompt: String): List<ChatMessage> {
    return listOf(
        ChatMessage("system", systemPrompt),
        ChatMessage(
            "user",
            "下面是同一场录音转写的第 $index/$total 段。只整理这一段的要点，用条目列出，不要写总标题，不要编造。\n\n$chunk",
        ),
    )
}

fun buildMergeMessages(chunkSummaries: List<String>, systemPrompt: String): List<ChatMessage> {
    val body = chunkSummaries.mapIndexed { index, item -> "## 第 ${index + 1} 段\n$item" }.joinToString("\n\n")
    return listOf(
        ChatMessage("system", systemPrompt),
        ChatMessage(
            "user",
            "下面是同一场录音分段整理出的要点，请合并成一份完整纪要，去掉重复，按你被要求的结构输出。\n\n$body",
        ),
    )
}

fun planSummary(transcript: String?, systemPrompt: String): SummaryPlan {
    val text = normalizeTranscript(transcript)
    if (text.isEmpty()) {
        throw SummaryException(Copy.EMPTY_TRANSCRIPT)
    }
    val parts = splitTranscript(text)
    if (parts.size == 1) {
        return SummaryPlan("single", listOf(buildSingleMessages(parts[0], systemPrompt)))
    }
    return SummaryPlan(
        "chunked",
        parts.mapIndexed { index, chunk -> buildChunkMessages(chunk, index + 1, parts.size, systemPrompt) },
    )
}

fun chatCompletionsUrl(baseUrl: String?): String {
    val trimmed = (baseUrl ?: "").trim().replace(Regex("/+$"), "")
    if (!Regex("^https?://", RegexOption.IGNORE_CASE).containsMatchIn(trimmed)) {
        throw IllegalArgumentException(Copy.CHAT_URL)
    }
    return "$trimmed/chat/completions"
}

fun buildChatRequest(messages: List<ChatMessage>, settings: JsonObject): JsonObject {
    val temperatureElement = settings["temperature"]
    val temperature = if (temperatureElement is JsonPrimitive && !temperatureElement.isString) {
        val number = temperatureElement.content.toDoubleOrNull()
        if (number == null || number.isNaN()) 0.3 else number
    } else {
        0.3
    }
    val model = settings["model"]?.stringOrNull() ?: (settings["model"] as? JsonPrimitive)?.content ?: ""
    return buildJsonObject {
        put("model", model)
        put("temperature", temperature)
        put("messages", buildJsonArray { messages.forEach { add(it.toJson()) } })
    }
}

fun redactSecrets(text: String?, secrets: List<String>?): String {
    var out = text ?: ""
    for (secret in secrets.orEmpty()) {
        if (secret.length >= 4) {
            out = out.replace(secret, "***")
        }
    }
    return out
}

fun extractChatContent(data: JsonElement): String {
    val choice = ((data as? JsonObject)?.get("choices") as? JsonArray)?.firstOrNull() as? JsonObject
    val message = choice?.get("message") as? JsonObject
    val content = message?.get("content")
    val text = when (content) {
        is JsonArray -> content.joinToString("") { part ->
            when (part) {
                is JsonPrimitive -> if (part.isString) part.content else ""
                is JsonObject -> part["text"].stringOrNull() ?: ""
                else -> ""
            }
        }
        is JsonPrimitive -> if (content.isString) content.content else ""
        else -> ""
    }
    if (text.isBlank()) {
        throw IllegalArgumentException(Copy.NO_SUMMARY_TEXT)
    }
    return text.trim()
}

fun extractChatContent(body: String): String {
    return extractChatContent(Json.parseToJsonElement(body))
}

fun parseChatError(status: Int, bodyText: String?, secrets: List<String>? = emptyList()): String {
    val text = bodyText ?: ""
    val trimmed = text.trim()
    val message = try {
        val data = Json.parseToJsonElement(trimmed)
        if (data is JsonObject) {
            val raw = errorRaw(data)
            if (raw is JsonPrimitive && raw.isString) raw.content else stringify(raw)
        } else if (isStrictJsonLiteral(trimmed)) {
            ""
        } else {
            text
        }
    } catch (_: Exception) {
        text
    }
    val redacted = redactSecrets(message, secrets).let { value ->
        if (value.length > 400) value.substring(0, 400) else value
    }
    return if (redacted.isNotEmpty()) {
        "总结失败（HTTP $status）：$redacted"
    } else {
        "总结失败（HTTP $status）"
    }
}

private fun isStrictJsonLiteral(text: String): Boolean {
    if (text == "null" || text == "true" || text == "false") return true
    if (text.length >= 2 && text.first() == '"' && text.last() == '"') return true
    if (text.startsWith("[")) return true
    return text.matches(Regex("-?(?:0|[1-9]\\d*)(?:\\.\\d+)?(?:[eE][+-]?\\d+)?"))
}

private fun errorRaw(data: JsonElement): JsonElement {
    val obj = data as? JsonObject ?: return JsonPrimitive("")
    val error = obj["error"]
    if (error != null && error !is kotlinx.serialization.json.JsonNull && !isJsFalsy(error)) {
        val nested = (error as? JsonObject)?.get("message")
        if (nested != null && !isJsFalsy(nested)) return nested
        return error
    }
    val top = obj["message"]
    if (top != null && !isJsFalsy(top)) return top
    return JsonPrimitive("")
}

private fun isJsFalsy(element: JsonElement): Boolean {
    if (element is kotlinx.serialization.json.JsonNull) return true
    if (element is JsonPrimitive && element.isString) return element.content.isEmpty()
    if (element is JsonPrimitive && !element.isString) {
        if (element.content == "false") return true
        val number = element.content.toDoubleOrNull()
        if (number != null && number == 0.0) return true
    }
    return false
}

fun optionalOrganizationHeader(settings: JsonObject): Map<String, String> {
    val organization = settings["organization"].stringOrNull()?.trim().orEmpty()
    if (organization.isEmpty()) return emptyMap()
    return mapOf("OpenAI-Organization" to organization)
}
