package app.tingji.audio

import java.nio.ByteBuffer
import java.nio.ByteOrder

class ImportFailure(message: String) : Exception(message)

internal const val MAX_IMPORT_MS = 60L * 60L * 1000L
internal const val TOO_LONG = "录音超过 60 分钟，请分段后再导入。"

// 每个输入帧占 16000 个时间单位，每个输出帧占 rate 个单位。
// 按相交时长加权，解码器分块时保留未满一帧的部分。
internal class ImportPcm(private val writer: WavWriter, private val maxMs: Long = MAX_IMPORT_MS) {
    private val output = ByteBuffer.allocate(16384).order(ByteOrder.LITTLE_ENDIAN)
    private var rate = 0
    private var weight = 0
    private var sum = 0.0
    private var frames = 0L

    fun accept(input: ByteBuffer, sampleRate: Int, channels: Int, floating: Boolean) {
        require(sampleRate in 8000..384000 && channels in 1..32)
        require(rate == 0 || rate == sampleRate)
        rate = sampleRate
        val frameBytes = channels * (if (floating) 4 else 2)
        require(input.remaining() % frameBytes == 0)
        input.order(ByteOrder.LITTLE_ENDIAN)
        while (input.hasRemaining()) {
            var mono = 0.0
            repeat(channels) {
                mono += if (floating) input.float.coerceIn(-1f, 1f) * 32768.0 else input.short.toDouble()
            }
            mono /= channels
            var remaining = 16000
            while (remaining > 0) {
                val count = minOf(remaining, rate - weight)
                sum += mono * count
                weight += count
                remaining -= count
                if (weight == rate) emit()
            }
        }
    }

    private fun emit() {
        if (++frames > maxMs * 16) throw ImportFailure(TOO_LONG)
        output.putShort((sum / weight).toInt().coerceIn(-32768, 32767).toShort())
        if (!output.hasRemaining()) flush()
        sum = 0.0
        weight = 0
    }

    private fun flush() {
        writer.write(output.array(), 0, output.position())
        output.clear()
    }

    fun finish(): Long {
        if (weight > 0) emit()
        if (frames == 0L) throw ImportFailure("没有可导入的音频。")
        flush()
        return ((frames + 8) / 16).coerceAtLeast(1)
    }
}
