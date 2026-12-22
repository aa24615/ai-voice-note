package app.tingji.logic

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

data class AiProfile(
    val id: String,
    val name: String,
    val baseUrl: String = "",
    val apiKey: String = "",
    val model: String = "",
    val temperature: String = "0.3",
    val additionalModels: List<String> = emptyList(),
    private val original: JsonObject = JsonObject(emptyMap()),
) {
    val models get() = listOf(model) + additionalModels

    fun withModels(values: List<String>): AiProfile {
        require(values.isNotEmpty())
        return copy(model = values.first(), additionalModels = values.drop(1))
    }

    private fun number() = temperature.trim().ifEmpty { "0.3" }.toDoubleOrNull()

    fun error(): String? = when {
        name.isBlank() -> "请填写接口名称"
        !Regex("""https?://[^\s/?#]+[^\s]*""", RegexOption.IGNORE_CASE).matches(baseUrl.trim()) -> "${name} 的接口地址无效"
        models.any { it.isBlank() } -> "${name} 的模型名称不能为空"
        models.map { it.trim() }.distinct().size != models.size -> "${name} 的模型名称不能重复"
        number()?.isFinite() != true -> "${name} 的温度需要是数字"
        else -> null
    }

    fun json() = buildJsonObject {
        original.forEach { (key, value) -> if (key != "additionalModels") put(key, value) }
        put("profileId", id)
        put("profileName", name.trim())
        put("baseUrl", baseUrl.trim())
        put("apiKey", apiKey.trim())
        put("model", model.trim())
        if (additionalModels.isNotEmpty()) {
            put("additionalModels", JsonArray(additionalModels.map { JsonPrimitive(it.trim()) }))
        }
        put("temperature", number()?.takeIf { it.isFinite() } ?: DEFAULT_TEMPERATURE)
    }

    override fun toString() = "AiProfile($id)"
}

fun JsonObject.aiProfiles(): List<AiProfile> {
    val others = this["aiAlternatives"] as? JsonArray ?: emptyList()
    val items = listOf(openaiObject()) + others
    return items.mapIndexedNotNull { index, element ->
        val item = element as? JsonObject ?: return@mapIndexedNotNull null
        val id = item["profileId"].stringOrNull().orEmpty().ifBlank {
            if (index == 0) "legacy" else return@mapIndexedNotNull null
        }
        val model = item["model"].stringOrNull().orEmpty()
        val extra = (item["additionalModels"] as? JsonArray).orEmpty()
            .mapNotNull { it.stringOrNull()?.trim() }
            .filter { it.isNotEmpty() && it != model }
            .distinct()
        AiProfile(
            id,
            item["profileName"].stringOrNull()?.trim().orEmpty().ifBlank { "接口 ${index + 1}" },
            item["baseUrl"].stringOrNull().orEmpty(),
            item["apiKey"].stringOrNull().orEmpty(),
            model,
            (item["temperature"] as? JsonPrimitive)?.content ?: "0.3",
            extra,
            item,
        )
    }.distinctBy { it.id }
}

fun JsonObject.withProfiles(profiles: List<AiProfile>): JsonObject {
    require(profiles.isNotEmpty() && profiles.all { it.error() == null && it.id.isNotBlank() })
    require(profiles.distinctBy { it.id }.size == profiles.size)
    return JsonObject(this + mapOf(
        "openai" to profiles.first().json(),
        "aiAlternatives" to JsonArray(profiles.drop(1).map { it.json() }),
    ))
}

data class SummaryChoice(val profileId: String, val model: String, val label: String)

fun JsonObject.summaryChoices(): List<SummaryChoice> = aiProfiles().flatMap { profile ->
    profile.models.map { model -> SummaryChoice(profile.id, model, "${profile.name} · $model") }
}

fun JsonObject.settingsForProfile(id: String?, model: String? = null): JsonObject? {
    if (id == null) return if (model == null) this else null
    val selected = aiProfiles().find { it.id == id } ?: return null
    if (model != null && model !in selected.models) return null
    val choice = selected.copy(model = model ?: selected.model)
    return JsonObject(this + ("openai" to choice.json()))
}
