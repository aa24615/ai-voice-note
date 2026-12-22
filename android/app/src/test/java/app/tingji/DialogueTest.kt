package app.tingji

import app.tingji.stt.DialogueChoice
import app.tingji.stt.DialogueModels
import app.tingji.stt.DialogueTranscriber
import com.k2fsa.sherpa.onnx.OfflineSpeakerDiarizationSegment
import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.io.RandomAccessFile
import java.nio.file.Files

class DialogueTest {
    @Test
    fun firstAudibleTurnDefinesLabelAndLongTurnsKeepOneLabel() {
        val turns = listOf(
            OfflineSpeakerDiarizationSegment(62f, 90f, 8),
            OfflineSpeakerDiarizationSegment(0f, 1f, 7),
            OfflineSpeakerDiarizationSegment(7f, 9f, 2),
            OfflineSpeakerDiarizationSegment(2.9f, 5f, 8),
        )
        val result = DialogueTranscriber.format(turns) { start, end ->
            assertTrue(end - start <= 25f)
            if (start == 0f) " " else start.toInt().toString()
        }
        assertEquals("[00:02] A：2\n[00:07] B：7\n[01:02] A：62 87", result)
    }

    @Test
    fun cachedChoiceIsLocalAndOnlyCompleteSourcesAreOffered() {
        val root = Files.createTempDirectory("dialogue").toFile()
        try {
            val catalog = File("../desktop/lib/dialogue-data/dialogue.json").readText()
            val models = DialogueModels(root, catalog)
            assertNull(models.current())
            assertEquals(6, models.plans.size)
            assertTrue(models.plans.all { it.sources.size >= 2 && !it.ready() })
            val plan = models.plans.first()
            assertThrows(IllegalArgumentException::class.java) { DialogueChoice(plan, "ms", 1) }
            assertThrows(IllegalArgumentException::class.java) { DialogueChoice(plan, "other", -1) }
            val multi = models.plans.first { it.engine == "senseVoice" }
            assertFalse(multi.sources.containsKey("ms"))
            for (part in plan.parts.values) {
                part.file.parentFile!!.mkdirs()
                RandomAccessFile(part.file, "rw").use { it.setLength(part.bytes) }
            }
            val choice = DialogueChoice(plan, "ms", 3)
            models.activate(choice) { fail("不应下载") }
            assertEquals(choice, DialogueModels(root, catalog).current())
            models.activate(null) {}
            assertNull(models.current())
            assertTrue(plan.ready())
        } finally {
            root.deleteRecursively()
        }
    }
}
