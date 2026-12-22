package app.tingji.audio

import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import app.tingji.logic.Copy
import java.io.File
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

const val MAX_RECORDING_MS = 60L * 60L * 1000L

class RecordingSession(
    private val file: File,
    private val maxMs: Long = MAX_RECORDING_MS,
    private val onMaxReached: () -> Unit,
) {
    private val running = AtomicBoolean(false)
    private var thread: Thread? = null
    private var recorder: AudioRecord? = null
    private var writer: WavWriter? = null
    private val dataBytes = AtomicLong(0)
    private val startedAt = AtomicLong(0)

    @Volatile
    var error: String? = null

    fun start(): Boolean {
        val min = AudioRecord.getMinBufferSize(
            16000,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT,
        )
        if (min <= 0) {
            error = "无法打开麦克风"
            return false
        }
        val bufferSize = maxOf(min, 3200) * 2
        val record = try {
            AudioRecord.Builder()
                .setAudioSource(MediaRecorder.AudioSource.MIC)
                .setAudioFormat(
                    AudioFormat.Builder()
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setSampleRate(16000)
                        .setChannelMask(AudioFormat.CHANNEL_IN_MONO)
                        .build(),
                )
                .setBufferSizeInBytes(bufferSize)
                .build()
        } catch (_: SecurityException) {
            error = Copy.NO_MIC
            return false
        } catch (_: Exception) {
            error = "无法打开麦克风"
            return false
        }
        if (record.state != AudioRecord.STATE_INITIALIZED) {
            record.release()
            error = "无法打开麦克风"
            return false
        }
        val wav = WavWriter(file)
        writer = wav
        recorder = record
        try {
            record.startRecording()
        } catch (_: SecurityException) {
            releaseQuietly(record, wav)
            error = Copy.NO_MIC
            return false
        }
        if (record.recordingState != AudioRecord.RECORDSTATE_RECORDING) {
            releaseQuietly(record, wav)
            error = Copy.NO_MIC
            return false
        }
        running.set(true)
        startedAt.set(SystemClock.elapsedRealtime())
        thread = Thread({
            val buffer = ByteArray(bufferSize)
            try {
                while (running.get()) {
                    if (SystemClock.elapsedRealtime() - startedAt.get() >= maxMs) {
                        running.set(false)
                        Handler(Looper.getMainLooper()).post { onMaxReached() }
                        break
                    }
                    val count = record.read(buffer, 0, buffer.size)
                    if (count > 0) {
                        wav.write(buffer, 0, count)
                        dataBytes.addAndGet(count.toLong())
                    } else if (count < 0) {
                        break
                    }
                }
            } catch (_: Exception) {
                error = "录音失败"
            }
        }, "tingji-record")
        thread?.start()
        return true
    }

    fun elapsedMs(): Long {
        val start = startedAt.get()
        if (start == 0L) return 0L
        return SystemClock.elapsedRealtime() - start
    }

    fun stop(): Long {
        running.set(false)
        try {
            thread?.join(8_000)
        } catch (_: InterruptedException) {
        }
        try {
            recorder?.stop()
        } catch (_: Exception) {
        }
        recorder?.release()
        recorder = null
        try {
            writer?.close()
        } catch (_: Exception) {
        }
        writer = null
        return dataBytes.get() * 1000L / 32000L
    }

    private fun releaseQuietly(record: AudioRecord, wav: WavWriter) {
        try {
            record.release()
        } catch (_: Exception) {
        }
        try {
            wav.close()
        } catch (_: Exception) {
        }
        recorder = null
        writer = null
    }
}
