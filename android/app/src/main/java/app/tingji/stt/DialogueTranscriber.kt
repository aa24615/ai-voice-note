package app.tingji.stt

import app.tingji.audio.readWavInfo
import app.tingji.audio.streamPcm
import com.k2fsa.sherpa.onnx.FastClusteringConfig
import com.k2fsa.sherpa.onnx.OfflineModelConfig
import com.k2fsa.sherpa.onnx.OfflineParaformerModelConfig
import com.k2fsa.sherpa.onnx.OfflineRecognizer
import com.k2fsa.sherpa.onnx.OfflineRecognizerConfig
import com.k2fsa.sherpa.onnx.OfflineSenseVoiceModelConfig
import com.k2fsa.sherpa.onnx.OfflineSpeakerDiarization
import com.k2fsa.sherpa.onnx.OfflineSpeakerDiarizationConfig
import com.k2fsa.sherpa.onnx.OfflineSpeakerDiarizationSegment
import com.k2fsa.sherpa.onnx.OfflineSpeakerSegmentationModelConfig
import com.k2fsa.sherpa.onnx.OfflineSpeakerSegmentationPyannoteModelConfig
import com.k2fsa.sherpa.onnx.OfflineZipformerCtcModelConfig
import com.k2fsa.sherpa.onnx.SpeakerEmbeddingExtractorConfig
import java.io.File
import java.util.Locale
import kotlin.math.roundToInt

class DialogueMemoryException : Exception()

object DialogueTranscriber {
    private const val RATE = 16000

    private fun samples(wav: File): FloatArray {
        val info = readWavInfo(wav)
        require(info.sampleRate == RATE && info.bits == 16 && info.channels == 1)
        require(info.dataBytes in 2..wav.length())
        val runtime = Runtime.getRuntime()
        val available = runtime.maxMemory() - runtime.totalMemory() + runtime.freeMemory()
        // 分角色需要整段音频，给 JNI、识别片段和界面预留内存。
        if (info.dataBytes * 2 > available / 2) throw DialogueMemoryException()
        val audio = FloatArray((info.dataBytes / 2).toInt())
        var offset = 0
        streamPcm(wav) { bytes, size ->
            for (i in 0 until size - 1 step 2) {
                audio[offset++] = ((bytes[i].toInt() and 255) or (bytes[i + 1].toInt() shl 8)) / 32768f
            }
        }
        require(offset == audio.size)
        return audio
    }

    @Synchronized
    fun transcribe(choice: DialogueChoice, wav: File): String {
        val plan = choice.plan
        check(plan.ready())
        val audio = samples(wav)
        val config = OfflineSpeakerDiarizationConfig(
            segmentation = OfflineSpeakerSegmentationModelConfig(
                pyannote = OfflineSpeakerSegmentationPyannoteModelConfig(model = plan.path("segmentation")),
            ),
            embedding = SpeakerEmbeddingExtractorConfig(model = plan.path("embedding")),
            clustering = FastClusteringConfig(numClusters = choice.count, threshold = 0.5f),
            minDurationOn = 0.2f,
            minDurationOff = 0.5f,
        )
        val diarizer = OfflineSpeakerDiarization(config = config)
        val segments = try {
            diarizer.process(audio)
        } finally {
            diarizer.release()
        }
        val model = OfflineModelConfig(tokens = plan.path("tokens"), numThreads = 2)
        val path = plan.path("asr")
        when (plan.engine) {
            "zipformerCtc" -> model.zipformerCtc = OfflineZipformerCtcModelConfig(model = path)
            "paraformer" -> model.paraformer = OfflineParaformerModelConfig(model = path)
            "senseVoice" -> model.senseVoice = OfflineSenseVoiceModelConfig(model = path, language = "auto", useInverseTextNormalization = true)
            else -> error("未知转写模型")
        }
        val recognizer = OfflineRecognizer(config = OfflineRecognizerConfig(modelConfig = model))
        try {
            return format(segments.toList()) { start, end ->
                val from = (start * RATE).roundToInt().coerceIn(0, audio.size)
                val to = (end * RATE).roundToInt().coerceIn(from, audio.size)
                if (from == to) return@format ""
                val stream = recognizer.createStream()
                try {
                    stream.acceptWaveform(audio.copyOfRange(from, to), RATE)
                    recognizer.decode(stream)
                    recognizer.getResult(stream).text
                } finally {
                    stream.release()
                }
            }
        } finally {
            recognizer.release()
        }
    }

    internal fun format(segments: List<OfflineSpeakerDiarizationSegment>, decode: (Float, Float) -> String): String {
        val speakers = mutableMapOf<Int, String>()
        return segments.sortedBy { it.start }.mapNotNull { segment ->
            val parts = mutableListOf<String>()
            var t = segment.start
            while (t < segment.end) {
                val text = decode(t, minOf(segment.end, t + 25f)).trim()
                if (text.isNotEmpty()) parts += text
                t += 25f
            }
            if (parts.isEmpty()) return@mapNotNull null
            val label = speakers.getOrPut(segment.speaker) {
                if (speakers.size < 26) ('A' + speakers.size).toString() else (speakers.size + 1).toString()
            }
            val seconds = segment.start.toInt()
            val time = String.format(Locale.ROOT, "%02d:%02d", seconds / 60, seconds % 60)
            "[$time] $label：${parts.joinToString(" ")}"
        }.joinToString("\n")
    }
}
