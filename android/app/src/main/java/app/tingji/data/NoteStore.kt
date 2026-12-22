package app.tingji.data

import app.tingji.logic.isoNow
import app.tingji.logic.stringOrNull
import app.tingji.logic.stringify
import app.tingji.logic.summaryTitle
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import java.io.File

data class Note(
    val id: String,
    val title: String,
    val createdAt: String,
    val updatedAt: String,
    val durationMs: Long,
    val audioFile: String,
    val transcript: String,
    val transcriptStatus: String,
    val transcriptError: String,
    val summary: String,
    val summaryStatus: String,
    val summaryError: String,
    val summaryModel: String,
    val titleEdited: Boolean = false,
    val remark: String = "",
) {
    override fun toString(): String = "Note(id=$id, transcriptStatus=$transcriptStatus, summaryStatus=$summaryStatus)"
}

fun newRecordingNote(id: String, durationMs: Long, now: String = isoNow()): Note {
    return Note(
        id = id,
        title = app.tingji.logic.recordingTitle(now),
        createdAt = now,
        updatedAt = now,
        durationMs = durationMs,
        audioFile = "recordings/$id.wav",
        transcript = "",
        transcriptStatus = "empty",
        transcriptError = "",
        summary = "",
        summaryStatus = "empty",
        summaryError = "",
        summaryModel = "",
    )
}

fun Note.withRecordingInfo(name: String?, remark: String, now: String = isoNow()): Note {
    val cleaned = name?.replace(Regex("[\\r\\n]+"), " ")?.trim()
    val memo = remark.replace("\r\n", "\n").replace('\r', '\n').trim()
    require((cleaned?.length ?: 0) <= 120 && memo.length <= 2000)
    return copy(
        title = cleaned?.ifEmpty { summaryTitle(summary, createdAt) } ?: title,
        titleEdited = cleaned?.isNotEmpty() ?: titleEdited,
        remark = memo,
        updatedAt = now,
    )
}

fun Note.withTranscriptEdit(text: String, now: String = isoNow()): Note {
    val nonEmpty = text.isNotEmpty()
    return copy(
        transcript = text,
        transcriptStatus = if (nonEmpty) "done" else "empty",
        transcriptError = if (nonEmpty) "" else "",
        updatedAt = now,
    )
}

fun Note.withSummarySuccess(text: String, model: String, now: String = isoNow()): Note {
    return copy(
        summary = text,
        summaryStatus = "done",
        summaryError = "",
        summaryModel = model,
        title = if (titleEdited) title else summaryTitle(text, createdAt),
        updatedAt = now,
    )
}

fun Note.withSummaryFailure(message: String, now: String = isoNow()): Note {
    return copy(
        summaryStatus = "error",
        summaryError = message,
        updatedAt = now,
    )
}

fun Note.toJson(): JsonObject = buildJsonObject {
    put("id", id)
    put("title", title)
    put("titleEdited", titleEdited)
    put("remark", remark)
    put("createdAt", createdAt)
    put("updatedAt", updatedAt)
    put("durationMs", durationMs)
    put("audioFile", audioFile)
    put("transcript", transcript)
    put("transcriptStatus", transcriptStatus)
    put("transcriptError", transcriptError)
    put("summary", summary)
    put("summaryStatus", summaryStatus)
    put("summaryError", summaryError)
    put("summaryModel", summaryModel)
}

fun noteFromJson(obj: JsonObject): Note {
    return Note(
        id = obj["id"].stringOrNull().orEmpty(),
        title = obj["title"].stringOrNull().orEmpty(),
        titleEdited = (obj["titleEdited"] as? JsonPrimitive)?.booleanOrNull == true,
        remark = obj["remark"].stringOrNull().orEmpty(),
        createdAt = obj["createdAt"].stringOrNull().orEmpty(),
        updatedAt = obj["updatedAt"].stringOrNull().orEmpty(),
        durationMs = obj["durationMs"]?.jsonPrimitive?.longOrNull ?: 0L,
        audioFile = obj["audioFile"].stringOrNull().orEmpty(),
        transcript = obj["transcript"].stringOrNull().orEmpty(),
        transcriptStatus = obj["transcriptStatus"].stringOrNull().orEmpty().ifEmpty { "empty" },
        transcriptError = obj["transcriptError"].stringOrNull().orEmpty(),
        summary = obj["summary"].stringOrNull().orEmpty(),
        summaryStatus = obj["summaryStatus"].stringOrNull().orEmpty().ifEmpty { "empty" },
        summaryError = obj["summaryError"].stringOrNull().orEmpty(),
        summaryModel = obj["summaryModel"].stringOrNull().orEmpty(),
    )
}

class NoteStore(private val root: File) {
    private val lock = Any()
    private val file = File(root, "notes.json")

    fun list(): List<Note> = synchronized(lock) {
        read().sortedWith(compareByDescending<Note> { it.createdAt }.thenByDescending { it.id })
    }

    fun get(id: String): Note? = synchronized(lock) {
        read().find { it.id == id }
    }

    fun upsert(note: Note) = synchronized(lock) {
        val notes = read().filter { it.id != note.id } + note
        write(notes)
    }

    fun update(id: String, block: (Note) -> Note): Note? = synchronized(lock) {
        val notes = read()
        val note = notes.find { it.id == id } ?: return null
        val next = block(note)
        write(notes.map { if (it.id == id) next else it })
        next
    }

    fun delete(id: String) = synchronized(lock) {
        val notes = read()
        val note = notes.find { it.id == id } ?: return
        write(notes.filter { it.id != id })
        deleteAudio(note)
    }

    private fun deleteAudio(note: Note) {
        if (note.audioFile.isBlank()) return
        val audio = try {
            resolveInside(root, note.audioFile)
        } catch (_: Exception) {
            return
        }
        if (audio.isFile) audio.delete()
    }

    private fun read(): List<Note> {
        if (!file.isFile) return emptyList()
        val text = try {
            file.readText(Charsets.UTF_8)
        } catch (_: Exception) {
            return emptyList()
        }
        val parsed = try {
            Json.parseToJsonElement(text)
        } catch (_: Exception) {
            quarantine()
            return emptyList()
        }
        val array = parsed as? JsonArray
        if (array == null) {
            quarantine()
            return emptyList()
        }
        return array.mapNotNull { element ->
            (element as? JsonObject)?.let { noteFromJson(it) }
        }
    }

    private fun quarantine() {
        val broken = File(file.parentFile, "notes.json.broken")
        val target = if (!broken.exists()) {
            broken
        } else {
            File(file.parentFile, "notes.json.broken.${System.currentTimeMillis()}")
        }
        file.renameTo(target)
    }

    private fun write(notes: List<Note>) {
        val array = buildJsonArray { notes.forEach { add(it.toJson()) } }
        atomicWrite(file, stringify(array).toByteArray(Charsets.UTF_8))
    }
}
