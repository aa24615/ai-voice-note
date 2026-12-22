package app.tingji.data

import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.nio.file.Files
import java.util.ArrayDeque
import java.util.zip.ZipEntry
import java.util.zip.ZipException
import java.util.zip.ZipFile

sealed class ModelPhase {
    data object Idle : ModelPhase()
    data class Downloading(val fraction: Float?) : ModelPhase()
    data object Extracting : ModelPhase()
    data class Failed(val message: String) : ModelPhase()
}

fun downloadToFile(url: String, dest: File, onProgress: (Float?) -> Unit) {
    val connection = (URL(url).openConnection() as HttpURLConnection)
    try {
        connection.instanceFollowRedirects = true
        connection.connectTimeout = 30_000
        connection.readTimeout = 120_000
        connection.connect()
        val code = connection.responseCode
        if (code !in 200..299) throw IOException("语音模型下载失败（HTTP $code）")
        val total = connection.contentLengthLong
        dest.parentFile?.mkdirs()
        connection.inputStream.use { input ->
            FileOutputStream(dest).use { output ->
                val buffer = ByteArray(64 * 1024)
                var read = 0L
                while (true) {
                    val n = input.read(buffer)
                    if (n < 0) break
                    output.write(buffer, 0, n)
                    read += n
                    val fraction = if (total > 0) (read.toFloat() / total.toFloat()).coerceIn(0f, 1f) else null
                    onProgress(fraction)
                }
            }
        }
    } finally {
        connection.disconnect()
    }
}

const val VOSK_MODEL_DIR_NAME = "vosk-model-small-cn-0.22"
const val VOSK_MODEL_URL = "https://alphacephei.com/vosk/models/vosk-model-small-cn-0.22.zip"

fun modelDir(root: File): File = File(root, "models/$VOSK_MODEL_DIR_NAME")

fun isModelReady(dir: File): Boolean {
    return File(dir, "am/final.mdl").isFile && File(dir, "graph/HCLG.fst").isFile
}

fun installModelZip(zip: File, destinationDir: File) {
    val temp = Files.createTempDirectory("tingji-vosk").toFile()
    try {
        try {
            unzipSafe(zip, temp)
        } catch (_: ZipException) {
            throw IOException("模型压缩包无法解压")
        }
        val found = findReadyDir(temp) ?: throw IOException("模型压缩包缺少必要文件")
        val parent = destinationDir.parentFile ?: throw IOException("无法写入模型目录")
        parent.mkdirs()
        val staging = File(parent, destinationDir.name + ".staging")
        if (staging.exists()) staging.deleteRecursively()
        found.copyRecursively(staging, overwrite = true)
        if (destinationDir.exists()) destinationDir.deleteRecursively()
        if (!staging.renameTo(destinationDir)) {
            staging.copyRecursively(destinationDir, overwrite = true)
            staging.deleteRecursively()
        }
        if (!isModelReady(destinationDir)) {
            throw IOException("模型压缩包缺少必要文件")
        }
    } finally {
        temp.deleteRecursively()
    }
}

fun findReadyDir(root: File): File? {
    val queue = ArrayDeque<File>()
    queue.add(root)
    while (queue.isNotEmpty()) {
        val dir = queue.removeFirst()
        if (isModelReady(dir)) return dir
        dir.listFiles()?.forEach { child ->
            if (child.isDirectory) queue.add(child)
        }
    }
    return null
}

fun unzipSafe(zip: File, target: File) {
    ZipFile(zip).use { archive ->
        val entries = archive.entries()
        val base = target.canonicalFile
        while (entries.hasMoreElements()) {
            val entry = entries.nextElement()
            if (!isSafeZipEntry(entry)) continue
            val dest = File(base, entry.name.replace('\\', '/')).canonicalFile
            val prefix = base.path + File.separator
            if (dest != base && !dest.path.startsWith(prefix)) continue
            if (entry.isDirectory) {
                dest.mkdirs()
            } else {
                dest.parentFile?.mkdirs()
                archive.getInputStream(entry).use { input ->
                    FileOutputStream(dest).use { output -> input.copyTo(output) }
                }
            }
        }
    }
}

private fun isSafeZipEntry(entry: ZipEntry): Boolean {
    val name = entry.name.replace('\\', '/')
    if (name.startsWith("/") || name.contains(":")) return false
    return name.split('/').none { it == ".." }
}
