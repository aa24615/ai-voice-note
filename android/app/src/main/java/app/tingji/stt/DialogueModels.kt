package app.tingji.stt

import app.tingji.data.atomicWrite

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import kotlinx.serialization.json.put
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

private fun JsonObject.text(key: String) = getValue(key).jsonPrimitive.content

data class DialoguePart(val file: File, val bytes: Long, val hash: String, val urls: Map<String, String>) {
    fun ready() = file.isFile && file.length() == bytes

    fun install(source: String, progress: (Long) -> Unit) {
        val temp = File(file.parentFile, file.name + ".part")
        val connection = URL(urls.getValue(source)).openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = 30_000
            connection.readTimeout = 120_000
            check(connection.responseCode == 200 && connection.url.protocol == "https")
            val digest = MessageDigest.getInstance("SHA-256")
            var received = 0L
            connection.inputStream.use { input ->
                temp.outputStream().use { output ->
                    val buffer = ByteArray(65536)
                    while (true) {
                        val n = input.read(buffer)
                        if (n < 0) break
                        received += n
                        check(received <= bytes)
                        digest.update(buffer, 0, n)
                        output.write(buffer, 0, n)
                        progress(received)
                    }
                }
            }
            check(received == bytes && digest.digest().joinToString("") { "%02x".format(it) } == hash)
            check(temp.renameTo(file))
        } finally {
            connection.disconnect()
            temp.delete()
        }
    }
}

data class DialoguePlan(
    val id: String,
    val name: String,
    val engine: String,
    val parts: Map<String, DialoguePart>,
    val sources: Map<String, String>,
) {
    val sizeMiB = (parts.values.sumOf { it.bytes } + 1048575) / 1048576
    fun ready() = parts.values.all { it.ready() }
    fun path(role: String) = parts.getValue(role).file.absolutePath
}

data class DialogueChoice(val plan: DialoguePlan, val source: String, val count: Int) {
    init {
        require(source in plan.sources && (count == -1 || count in 2..10))
    }
}

class DialogueModels(root: File, catalog: String) {
    private val directory = File(root, "models/dialogue")
    private val preference = File(root, "dialogue.json")
    val plans: List<DialoguePlan>

    init {
        val data = Json.parseToJsonElement(catalog).jsonObject
        val files = data.getValue("files").jsonObject
        val sources = data.getValue("sources").jsonArray.map { it.jsonObject }
        plans = data.getValue("plans").jsonArray.map { element ->
            val plan = element.jsonObject
            val parts = plan.getValue("files").jsonObject.mapValues { (role, key) ->
                val file = files.getValue(key.jsonPrimitive.content).jsonObject
                val hash = file.text("sha256")
                val urls = file.getValue("urls").jsonObject
                val mirrors = sources.mapNotNull { source ->
                    val host = source.text(if (role == "embedding") "voice" else "model")
                    urls[host]?.let { source.text("id") to it.jsonPrimitive.content }
                }.toMap()
                val suffix = if (role == "tokens") ".txt" else ".onnx"
                DialoguePart(File(directory, hash + suffix), file.getValue("bytes").jsonPrimitive.long, hash, mirrors)
            }
            val available = sources.filter { source -> parts.values.all { source.text("id") in it.urls } }
            DialoguePlan(plan.text("id"), plan.text("name"), plan.text("engine"), parts,
                available.associate { it.text("id") to it.text("name") })
        }
    }

    fun current(): DialogueChoice? = runCatching {
        val data = Json.parseToJsonElement(preference.readText()).jsonObject
        val plan = plans.first { it.id == data.text("id") }
        DialogueChoice(plan, data.text("source"), data.getValue("count").jsonPrimitive.int)
    }.getOrNull()

    fun activate(choice: DialogueChoice?, progress: (Int) -> Unit) {
        if (choice == null) {
            check(!preference.exists() || preference.delete())
            return
        }
        directory.mkdirs()
        val missing = choice.plan.parts.values.filterNot { it.ready() }
        val total = missing.sumOf { it.bytes }
        var done = 0L
        for (part in missing) {
            part.install(choice.source) { progress(((done + it) * 100 / total).toInt()) }
            done += part.bytes
        }
        val data = buildJsonObject {
            put("id", choice.plan.id)
            put("source", choice.source)
            put("count", choice.count)
        }
        atomicWrite(preference, data.toString().toByteArray())
    }
}
