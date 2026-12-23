package app.tingji

import app.tingji.audio.RecordingParts
import app.tingji.audio.commitPart
import app.tingji.audio.readWavInfo
import app.tingji.audio.streamPcm
import java.io.File
import java.io.RandomAccessFile
import java.io.IOException
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class RecordingPartsTest {
    @get:Rule val temp = TemporaryFolder()

    @Test fun continuousCapturePastOneHour() {
        val parts = RecordingParts(temp.root)
        val buffer = ByteArray(32000)
        parts.use {
            repeat(3601) { i ->
                buffer[0] = (i / 1800).toByte()
                it.write(buffer, buffer.size)
            }
        }
        assertEquals(3601000L * 32, parts.bytes)
        assertEquals(3, parts.files.size)
        parts.files.forEachIndexed { i, file ->
            val id = commitPart(file) { _, duration, _ ->
                assertEquals(if (i == 2) 1000L else 1800000L, duration)
            }
            val wav = File(temp.root, "$id.wav")
            assertEquals(wav.length() - 44, readWavInfo(wav).dataBytes)
            RandomAccessFile(wav, "r").use { it.seek(44); assertEquals(i, it.read()) }
        }
    }

    @Test fun splitInMiddleOfBufferPreservesAllSamples() {
        val parts = RecordingParts(temp.root, 8)
        val pcm = ByteArray(24) { it.toByte() }
        parts.use {
            it.write(pcm, 6)
            it.write(pcm.copyOfRange(6, 24), 18)
        }
        assertEquals(3, parts.files.size)
        val result = java.io.ByteArrayOutputStream()
        parts.files.forEach { file -> streamPcm(file) { data, size -> result.write(data, 0, size) } }
        assertArrayEquals(pcm, result.toByteArray())
    }

    @Test fun unfinishedAudioCanBeRecoveredEvenAfterAnIndexFailure() {
        val parts = RecordingParts(temp.root)
        parts.use { it.write(ByteArray(3200) { 10 }, 3200) }
        val file = parts.files.single()
        var originalId = ""
        assertThrows(IOException::class.java) {
            commitPart(file) { id, _, _ -> originalId = id; throw IOException() }
        }
        assertTrue(file.exists())
        RandomAccessFile(file, "rw").use {
            it.seek(40)
            it.writeInt(0)
            it.setLength(3245L)
        }
        val id = commitPart(file) { _, duration, _ -> assertEquals(100L, duration) }
        assertEquals(originalId, id)
        assertEquals(3200L, readWavInfo(File(temp.root, "$id.wav")).dataBytes)
        assertNull(commitPart(file) { _, _, _ -> fail() })
    }
}
