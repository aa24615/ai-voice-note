package app.tingji.audio

import java.io.Closeable
import java.io.File
import java.io.RandomAccessFile

class WavWriter(file: File) : Closeable {
    private val raf: RandomAccessFile
    private var dataBytes: Int = 0
    private var closed = false

    init {
        file.parentFile?.mkdirs()
        raf = RandomAccessFile(file, "rw")
        try {
            raf.setLength(0)
            writeHeader(0)
        } catch (error: Exception) {
            raf.close()
            throw error
        }
    }

    fun write(buf: ByteArray, offset: Int, len: Int) {
        if (len <= 0) return
        raf.write(buf, offset, len)
        val next = dataBytes.toLong() + len
        if (next > Int.MAX_VALUE) throw IllegalStateException("录音过长")
        dataBytes = next.toInt()
    }

    override fun close() {
        if (closed) return
        closed = true
        try {
            writeHeader(dataBytes)
        } finally {
            raf.close()
        }
    }

    private fun writeHeader(dataSize: Int) {
        raf.seek(0)
        raf.writeBytes("RIFF")
        writeInt(36 + dataSize)
        raf.writeBytes("WAVE")
        raf.writeBytes("fmt ")
        writeInt(16)
        writeShort(1)
        writeShort(1)
        writeInt(16000)
        writeInt(32000)
        writeShort(2)
        writeShort(16)
        raf.writeBytes("data")
        writeInt(dataSize)
    }

    private fun writeInt(value: Int) {
        raf.write(value and 0xff)
        raf.write((value ushr 8) and 0xff)
        raf.write((value ushr 16) and 0xff)
        raf.write((value ushr 24) and 0xff)
    }

    private fun writeShort(value: Int) {
        raf.write(value and 0xff)
        raf.write((value ushr 8) and 0xff)
    }
}

data class WavInfo(
    val sampleRate: Int,
    val channels: Int,
    val bits: Int,
    val dataBytes: Long,
)

fun readWavInfo(file: File): WavInfo {
    RandomAccessFile(file, "r").use { raf ->
        val riff = ByteArray(12)
        require(raf.read(riff) == 12 && String(riff, 0, 4) == "RIFF" && String(riff, 8, 4) == "WAVE")
        var sampleRate = 0
        var channels = 0
        var bits = 0
        var dataBytes = 0L
        while (true) {
            val idBytes = ByteArray(4)
            val sizeBytes = ByteArray(4)
            if (raf.read(idBytes) != 4 || raf.read(sizeBytes) != 4) break
            val id = String(idBytes)
            val size = le32(sizeBytes)
            if (id == "fmt ") {
                val fmt = ByteArray(size.toInt())
                raf.readFully(fmt)
                channels = le16(fmt, 2)
                sampleRate = le32(fmt, 4).toInt()
                bits = le16(fmt, 14)
            } else if (id == "data") {
                dataBytes = size
                break
            } else {
                raf.seek(raf.filePointer + size + (size and 1L))
            }
        }
        return WavInfo(sampleRate, channels, bits, dataBytes)
    }
}

fun streamPcm(wav: File, chunkBytes: Int = 8000, consumer: (ByteArray, Int) -> Unit) {
    RandomAccessFile(wav, "r").use { raf ->
        val head = ByteArray(12)
        val headRead = raf.read(head)
        var remaining = raf.length()
        var positioned = false
        if (headRead == 12 && String(head, 0, 4) == "RIFF" && String(head, 8, 4) == "WAVE") {
            var guard = 0
            while (guard++ < 64) {
                val idBytes = ByteArray(4)
                val sizeBytes = ByteArray(4)
                if (raf.read(idBytes) != 4 || raf.read(sizeBytes) != 4) break
                val id = String(idBytes)
                val size = le32(sizeBytes)
                if (id == "data") {
                    remaining = size
                    positioned = true
                    break
                }
                raf.seek(raf.filePointer + size + (size and 1L))
            }
        }
        if (!positioned) {
            raf.seek(0)
            remaining = raf.length()
        }
        val buf = ByteArray(chunkBytes)
        var left = remaining
        while (left > 0) {
            val n = raf.read(buf, 0, minOf(buf.size.toLong(), left).toInt())
            if (n <= 0) break
            consumer(buf, n)
            left -= n
        }
    }
}

private fun le32(bytes: ByteArray, offset: Int = 0): Long {
    return (bytes[offset].toLong() and 0xff) or
        ((bytes[offset + 1].toLong() and 0xff) shl 8) or
        ((bytes[offset + 2].toLong() and 0xff) shl 16) or
        ((bytes[offset + 3].toLong() and 0xff) shl 24)
}

private fun le16(bytes: ByteArray, offset: Int): Int {
    return (bytes[offset].toInt() and 0xff) or ((bytes[offset + 1].toInt() and 0xff) shl 8)
}
