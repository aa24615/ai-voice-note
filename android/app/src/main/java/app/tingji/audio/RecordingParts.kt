package app.tingji.audio

import app.tingji.logic.createId
import java.io.Closeable
import java.io.File
import java.io.RandomAccessFile
import java.time.Instant

private const val BYTES_PER_MS = 32
private val partialName = Regex("""\.partial-([a-f0-9-]{36})\.wav""")

// 切文件只改变写入目标，不停止或重建 AudioRecord。
internal class RecordingParts(
    private val directory: File,
    private val partBytes: Int = 30 * 60 * 32000,
) : Closeable {
    val files = mutableListOf<File>()
    private var writer: WavWriter? = null
    private var used = 0
    var bytes = 0L
        private set

    init { require(partBytes > 0 && partBytes % 2 == 0) }

    fun write(buffer: ByteArray, count: Int) {
        require(count in 0..buffer.size && count % 2 == 0)
        var offset = 0
        while (offset < count) {
            if (writer == null) {
                val file = File(directory, ".partial-${createId()}.wav")
                writer = WavWriter(file)
                files += file
                used = 0
            }
            val size = minOf(count - offset, partBytes - used)
            writer!!.write(buffer, offset, size)
            used += size
            bytes += size
            offset += size
            if (used == partBytes) close()
        }
    }

    override fun close() {
        val current = writer
        writer = null
        current?.close()
    }
}

// 进程意外退出时头部的长度可能还是 0，以实际落盘的完整采样为准。
internal fun commitPart(file: File, save: (String, Long, String) -> Unit): String? {
    val id = partialName.matchEntire(file.name)?.groupValues?.get(1) ?: return null
    if (!file.isFile) return null
    val bytes = (file.length() - 44) / 2 * 2
    if (bytes <= 0) {
        file.delete()
        return null
    }
    val duration = maxOf(1L, bytes / BYTES_PER_MS)
    val createdAt = Instant.ofEpochMilli(file.lastModified() - duration).toString()
    require(bytes <= Int.MAX_VALUE - 36)
    RandomAccessFile(file, "rw").use {
        it.setLength(44 + bytes)
        it.seek(4)
        it.writeInt(Integer.reverseBytes(36 + bytes.toInt()))
        it.seek(40)
        it.writeInt(Integer.reverseBytes(bytes.toInt()))
    }
    val target = File(file.parentFile, "$id.wav")
    check(!target.exists() && file.renameTo(target))
    try {
        save(id, duration, createdAt)
    } catch (error: Exception) {
        target.renameTo(file)
        throw error
    }
    return id
}
