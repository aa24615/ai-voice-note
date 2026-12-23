package app.tingji.audio

import android.annotation.SuppressLint
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Process
import java.util.concurrent.atomic.AtomicBoolean

internal class RecordingSession {
    private val stopping = AtomicBoolean()
    @Volatile private var recorder: AudioRecord? = null

    fun stop() {
        stopping.set(true)
        runCatching { recorder?.stop() }
    }

    // 麦克风授权由录音页申请，服务已进入前台后才在采集线程打开麦克风。
    @SuppressLint("MissingPermission")
    fun capture(parts: RecordingParts, onProgress: (Long) -> Unit) {
        Process.setThreadPriority(Process.THREAD_PRIORITY_AUDIO)
        val min = AudioRecord.getMinBufferSize(16000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        check(min > 0)
        val buffer = ByteArray(3200)
        val record = AudioRecord.Builder()
            .setAudioSource(MediaRecorder.AudioSource.MIC)
            .setAudioFormat(AudioFormat.Builder()
                .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                .setSampleRate(16000)
                .setChannelMask(AudioFormat.CHANNEL_IN_MONO)
                .build())
            .setBufferSizeInBytes(maxOf(min, 32000))
            .build()
        recorder = record
        try {
            if (stopping.get()) return
            record.startRecording()
            check(record.recordingState == AudioRecord.RECORDSTATE_RECORDING)
            onProgress(0L)
            var nextUpdate = 32000L
            while (!stopping.get()) {
                val count = record.read(buffer, 0, buffer.size)
                if (count <= 0 && stopping.get()) break
                check(count > 0)
                parts.write(buffer, count)
                if (parts.bytes >= nextUpdate) {
                    onProgress(parts.bytes / 32)
                    nextUpdate += 32000
                }
            }
        } finally {
            recorder = null
            record.release()
        }
    }
}
