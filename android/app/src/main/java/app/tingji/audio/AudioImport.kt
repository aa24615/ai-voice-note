package app.tingji.audio

import android.content.Context
import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import android.provider.OpenableColumns
import app.tingji.data.Note
import app.tingji.data.newRecordingNote
import app.tingji.data.withRecordingInfo
import java.io.File
import java.nio.ByteBuffer
import java.util.UUID
import kotlinx.coroutines.ensureActive
import kotlin.coroutines.coroutineContext

internal suspend fun importRecording(context: Context, uri: Uri, root: File, save: (Note) -> Unit): String {
    require(uri.scheme == "content")
    val name = runCatching {
        context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
            if (it.moveToFirst()) it.getString(0) else null
        }
    }.getOrNull().orEmpty()
    val title = name.substringAfterLast('/').substringAfterLast('\\').substringBeforeLast('.')
        .replace(Regex("[\\x00-\\x1f]+"), " ").trim().take(120).dropLastWhile { it.isHighSurrogate() }
    val id = UUID.randomUUID().toString()
    val temp = File(root, "recordings/.partial-$id")
    val target = File(root, "recordings/$id.wav")
    val extractor = MediaExtractor()
    try {
        extractor.setDataSource(context, uri, null)
        val track = (0 until extractor.trackCount).firstOrNull {
            extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true
        } ?: throw ImportFailure("文件中没有可读取的音轨。")
        extractor.selectTrack(track)
        val format = extractor.getTrackFormat(track)
        if (format.containsKey(MediaFormat.KEY_DURATION) &&
            format.getLong(MediaFormat.KEY_DURATION) > MAX_RECORDING_MS * 1000) throw ImportFailure(TOO_LONG)
        val duration = WavWriter(temp).use { writer ->
            val pcm = ImportPcm(writer)
            decode(extractor, format, pcm)
            pcm.finish()
        }
        coroutineContext.ensureActive()
        val note = newRecordingNote(id, duration).withRecordingInfo(title, "")
        if (!temp.renameTo(target)) throw ImportFailure("无法保存录音，请检查剩余空间。")
        try {
            save(note)
        } catch (error: Exception) {
            target.delete()
            throw error
        }
        return id
    } finally {
        extractor.release()
        temp.delete()
    }
}

private fun ImportPcm.consume(bytes: ByteBuffer, format: MediaFormat) {
    val encoding = if (format.containsKey(MediaFormat.KEY_PCM_ENCODING)) {
        format.getInteger(MediaFormat.KEY_PCM_ENCODING)
    } else AudioFormat.ENCODING_PCM_16BIT
    require(encoding == AudioFormat.ENCODING_PCM_16BIT || encoding == AudioFormat.ENCODING_PCM_FLOAT)
    accept(bytes, format.getInteger(MediaFormat.KEY_SAMPLE_RATE), format.getInteger(MediaFormat.KEY_CHANNEL_COUNT),
        encoding == AudioFormat.ENCODING_PCM_FLOAT)
}

private suspend fun decode(source: MediaExtractor, format: MediaFormat, pcm: ImportPcm) {
    val mime = requireNotNull(format.getString(MediaFormat.KEY_MIME))
    if (mime == MediaFormat.MIMETYPE_AUDIO_RAW) {
        val buffer = ByteBuffer.allocateDirect(256 * 1024)
        while (true) {
            coroutineContext.ensureActive()
            buffer.clear()
            val size = source.readSampleData(buffer, 0)
            if (size < 0) break
            buffer.position(0)
            buffer.limit(size)
            pcm.consume(buffer, format)
            if (!source.advance()) break
        }
        return
    }
    val codec = MediaCodec.createDecoderByType(mime)
    try {
        codec.configure(format, null, null, 0)
        codec.start()
        val info = MediaCodec.BufferInfo()
        var ended = false
        var idle = 0
        while (true) {
            coroutineContext.ensureActive()
            if (++idle > 1000) throw ImportFailure("音频解码超时，请更换文件。")
            if (!ended) {
                val index = codec.dequeueInputBuffer(10000)
                if (index >= 0) {
                    idle = 0
                    val input = requireNotNull(codec.getInputBuffer(index))
                    val size = source.readSampleData(input, 0)
                    if (size < 0) {
                        ended = true
                        codec.queueInputBuffer(index, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                    } else {
                        codec.queueInputBuffer(index, 0, size, source.sampleTime, 0)
                        source.advance()
                    }
                }
            }
            val out = codec.dequeueOutputBuffer(info, 10000)
            if (out < 0) continue
            idle = 0
            try {
                if (info.size > 0 && info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG == 0) {
                    val bytes = requireNotNull(codec.getOutputBuffer(out))
                    bytes.limit(info.offset + info.size)
                    bytes.position(info.offset)
                    pcm.consume(bytes, codec.getOutputFormat(out))
                }
            } finally {
                codec.releaseOutputBuffer(out, false)
            }
            if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) break
        }
    } finally {
        codec.release()
    }
}
