package app.tingji

import app.tingji.audio.ImportFailure
import app.tingji.audio.ImportPcm
import app.tingji.audio.WavWriter
import app.tingji.audio.readWavInfo
import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder

class ImportPcmTest {
    @Test
    fun stereoChunksProduceMono16kWithCorrectDuration() {
        val file = File.createTempFile("audio-import", ".wav")
        try {
            WavWriter(file).use {
                val pcm = ImportPcm(it)
                for (length in listOf(39, 3000, 41061)) {
                    val input = ByteBuffer.allocate(length * 4).order(ByteOrder.LITTLE_ENDIAN)
                    repeat(length) { input.putShort(12000).putShort(-4000) }
                    input.flip()
                    pcm.accept(input, 44100, 2, false)
                }
                assertEquals(1000L, pcm.finish())
            }
            val info = readWavInfo(file)
            assertEquals(16000, info.sampleRate)
            assertEquals(1, info.channels)
            assertEquals(32000L, info.dataBytes)
            val data = ByteBuffer.wrap(file.readBytes()).order(ByteOrder.LITTLE_ENDIAN)
            data.position(44)
            while (data.hasRemaining()) assertEquals(4000, data.short.toInt())
        } finally {
            file.delete()
        }
    }

    @Test
    fun rejectEmptyIncompleteAndOverlongAudio() {
        val file = File.createTempFile("audio-import", ".wav")
        try {
            WavWriter(file).use {
                val pcm = ImportPcm(it, maxMs = 1)
                assertThrows(ImportFailure::class.java) { pcm.finish() }
                assertThrows(IllegalArgumentException::class.java) { pcm.accept(ByteBuffer.allocate(3), 8000, 1, false) }
                assertThrows(ImportFailure::class.java) { pcm.accept(ByteBuffer.allocate(9 * 4), 8000, 1, true) }
            }
        } finally {
            file.delete()
        }
    }
}
