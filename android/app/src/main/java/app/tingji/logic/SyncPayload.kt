package app.tingji.logic

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

const val DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1"
const val DEFAULT_OPENAI_MODEL = "gpt-4o-mini"
const val DEFAULT_TEMPERATURE = 0.3

val DEFAULT_SYSTEM_PROMPT: String = listOf(
    "你是「AI声记」助手。用户会给你一段由语音转写来的文字，可能有错别字和口语。请只根据这段文字整理纪要，不要补充原文里没有的事实、数字或决定。",
    "",
    "输出使用简体中文，结构固定为：",
    "",
    "# 标题",
    "用一句短标题概括主题",
    "",
    "## 摘要",
    "用 3 到 6 句话说明这段话在说什么",
    "",
    "## 要点",
    "- 列出关键信息",
    "",
    "## 待办",
    "- 列出需要某人去做的事；如果没有，只写「无」",
).joinToString("\n")

data class Validation(val ok: Boolean, val message: String)

fun createEmptyPayload(): JsonObject = buildJsonObject {
    put("version", 1)
    put(
        "openai",
        buildJsonObject {
            put("baseUrl", DEFAULT_OPENAI_BASE_URL)
            put("apiKey", "")
            put("model", DEFAULT_OPENAI_MODEL)
            put("temperature", DEFAULT_TEMPERATURE)
        },
    )
    put(
        "summary",
        buildJsonObject {
            put("systemPrompt", DEFAULT_SYSTEM_PROMPT)
        },
    )
}

fun applySettings(existing: JsonElement?, patch: JsonElement?): JsonObject {
    val base = LinkedHashMap<String, JsonElement>()
    if (existing is JsonObject) {
        base.putAll(existing)
    } else {
        base.putAll(createEmptyPayload())
    }
    val patchObject = patch as? JsonObject
    val openaiPatch = patchObject?.get("openai") as? JsonObject ?: JsonObject(emptyMap())
    val summaryPatch = patchObject?.get("summary") as? JsonObject ?: JsonObject(emptyMap())

    val openai = LinkedHashMap<String, JsonElement>()
    val existingOpenai = base["openai"] as? JsonObject
    if (existingOpenai != null) openai.putAll(existingOpenai)
    openai.putAll(openaiPatch)

    val summary = LinkedHashMap<String, JsonElement>()
    val existingSummary = base["summary"] as? JsonObject
    if (existingSummary != null) summary.putAll(existingSummary)
    summary.putAll(summaryPatch)

    base["version"] = JsonPrimitive(1)
    base["openai"] = JsonObject(openai)
    base["summary"] = JsonObject(summary)

    val openaiFixed = LinkedHashMap(base["openai"] as JsonObject)
    val baseUrl = openaiFixed["baseUrl"].stringOrNull()
    if (baseUrl == null || baseUrl.trim().isEmpty()) {
        openaiFixed["baseUrl"] = JsonPrimitive(DEFAULT_OPENAI_BASE_URL)
    }
    val model = openaiFixed["model"].stringOrNull()
    if (model == null || model.trim().isEmpty()) {
        openaiFixed["model"] = JsonPrimitive(DEFAULT_OPENAI_MODEL)
    }
    if (openaiFixed["apiKey"].stringOrNull() == null) {
        openaiFixed["apiKey"] = JsonPrimitive("")
    }
    if (!isJsonNumber(openaiFixed["temperature"])) {
        openaiFixed["temperature"] = JsonPrimitive(DEFAULT_TEMPERATURE)
    }
    val summaryFixed = LinkedHashMap(base["summary"] as JsonObject)
    val prompt = summaryFixed["systemPrompt"].stringOrNull()
    if (prompt == null || prompt.trim().isEmpty()) {
        summaryFixed["systemPrompt"] = JsonPrimitive(DEFAULT_SYSTEM_PROMPT)
    }
    base["openai"] = JsonObject(openaiFixed)
    base["summary"] = JsonObject(summaryFixed)
    return JsonObject(base)
}

private fun isJsonNumber(element: JsonElement?): Boolean {
    val primitive = element as? JsonPrimitive ?: return false
    if (primitive is JsonNull || primitive.isString) return false
    val number = primitive.content.toDoubleOrNull() ?: return false
    return !number.isNaN()
}

fun validateSettings(payload: JsonElement?): Validation {
    val openai = (payload as? JsonObject)?.get("openai") as? JsonObject
    val baseUrl = openai?.get("baseUrl").stringOrNull()
    if (openai == null || baseUrl == null || !Regex("^https?://", RegexOption.IGNORE_CASE).containsMatchIn(baseUrl.trim())) {
        return Validation(false, Copy.BASE_URL)
    }
    val apiKey = openai["apiKey"].stringOrNull()
    if (apiKey == null || apiKey.trim().isEmpty()) {
        return Validation(false, Copy.API_KEY)
    }
    val model = openai["model"].stringOrNull()
    if (model == null || model.trim().isEmpty()) {
        return Validation(false, Copy.MODEL_NAME)
    }
    return Validation(true, "")
}

fun JsonObject.openaiObject(): JsonObject = this["openai"] as? JsonObject ?: JsonObject(emptyMap())

fun JsonObject.summaryObject(): JsonObject = this["summary"] as? JsonObject ?: JsonObject(emptyMap())
