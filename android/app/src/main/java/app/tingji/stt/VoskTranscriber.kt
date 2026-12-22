package app.tingji.stt

import app.tingji.audio.streamPcm
import app.tingji.logic.stringOrNull
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import org.vosk.LibVosk
import org.vosk.LogLevel
import org.vosk.Model
import org.vosk.Recognizer
import java.io.File

object VoskTranscriber {
    private val lock = Any()
    private var model: Model? = null
    private var loadedPath: String? = null

    fun transcribe(modelDir: File, wav: File): String {
        synchronized(lock) {
            LibVosk.setLogLevel(LogLevel.WARNINGS)
            val current = openModel(modelDir)
            val recognizer = Recognizer(current, 16000f)
            try {
                val parts = mutableListOf<String>()
                streamPcm(wav) { bytes, len ->
                    val chunk = bytes.copyOf(len)
                    if (recognizer.acceptWaveForm(chunk, chunk.size)) {
                        val text = voskText(recognizer.result)
                        if (text.isNotEmpty()) parts.add(text)
                    }
                }
                val tail = voskText(recognizer.finalResult)
                if (tail.isNotEmpty()) parts.add(tail)
                return parts.joinToString(" ")
            } finally {
                recognizer.close()
            }
        }
    }

    private fun openModel(modelDir: File): Model {
        if (loadedPath == modelDir.absolutePath && model != null) {
            return model!!
        }
        model?.close()
        model = null
        loadedPath = null
        val created = Model(modelDir.absolutePath)
        model = created
        loadedPath = modelDir.absolutePath
        return created
    }

    private fun voskText(json: String?): String {
        if (json.isNullOrBlank()) return ""
        return try {
            val obj = Json.parseToJsonElement(json) as? JsonObject ?: return ""
            obj["text"].stringOrNull()?.trim().orEmpty()
        } catch (_: Exception) {
            ""
        }
    }
}
