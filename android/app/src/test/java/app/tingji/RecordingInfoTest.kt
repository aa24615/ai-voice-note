package app.tingji

import app.tingji.data.NoteStore
import app.tingji.data.newRecordingNote
import app.tingji.data.noteFromJson
import app.tingji.data.toJson
import app.tingji.data.withRecordingInfo
import app.tingji.data.withSummarySuccess
import app.tingji.data.withTranscriptEdit
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.*
import org.junit.Test
import java.nio.file.Files

class RecordingInfoTest {
    @Test
    fun manualTitleAndRemarkSurviveUpdatesAndCanBeCleared() {
        val root = Files.createTempDirectory("recording-info").toFile()
        try {
            val store = NoteStore(root)
            val old = newRecordingNote("meeting", 3500)
            val legacy = noteFromJson(JsonObject(old.toJson() - "titleEdited" - "remark"))
            assertFalse(legacy.titleEdited)
            assertEquals("", legacy.remark)
            store.upsert(legacy.withRecordingInfo(null, "北京").withSummarySuccess("# 自动标题", "a"))
            assertEquals("自动标题", store.get(old.id)!!.title)
            store.update(old.id) { it.withRecordingInfo("  周会  ", " 北京\r\n研发 ") }
            store.update(old.id) { it.withTranscriptEdit("转写").withSummarySuccess("# 新总结", "b") }
            val after = NoteStore(root).get(old.id)!!
            assertEquals("周会", after.title)
            assertEquals("北京\n研发", after.remark)
            assertEquals(old.audioFile, after.audioFile)
            assertEquals(old.createdAt, after.createdAt)
            assertTrue(after.titleEdited)
            val cleared = after.withRecordingInfo(" ", "")
            assertFalse(cleared.titleEdited)
            assertEquals("新总结", cleared.title)
            assertEquals("", cleared.remark)
            assertEquals("转写", cleared.transcript)
            assertThrows(IllegalArgumentException::class.java) { after.withRecordingInfo("名".repeat(121), "") }
            assertThrows(IllegalArgumentException::class.java) { after.withRecordingInfo(null, "字".repeat(2001)) }
        } finally {
            root.deleteRecursively()
        }
    }
}
