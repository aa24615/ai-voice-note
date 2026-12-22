package app.tingji.data

import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.nio.file.AtomicMoveNotSupportedException
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.util.UUID

fun atomicWrite(target: File, bytes: ByteArray) {
    val parent = target.parentFile ?: throw IOException("无法写入 ${target.path}")
    parent.mkdirs()
    val tmp = File(parent, "${target.name}.${UUID.randomUUID()}.tmp")
    try {
        FileOutputStream(tmp).use { output ->
            output.write(bytes)
            try {
                output.fd.sync()
            } catch (_: IOException) {
            }
        }
        try {
            Files.move(
                tmp.toPath(),
                target.toPath(),
                StandardCopyOption.REPLACE_EXISTING,
                StandardCopyOption.ATOMIC_MOVE,
            )
        } catch (_: AtomicMoveNotSupportedException) {
            Files.move(tmp.toPath(), target.toPath(), StandardCopyOption.REPLACE_EXISTING)
        }
    } catch (error: Exception) {
        tmp.delete()
        throw error
    }
}

fun resolveInside(root: File, relative: String): File {
    val clean = relative.replace('\\', '/').trimStart('/')
    if (clean.isEmpty() || clean.split('/').any { it == ".." || it.isEmpty() }) {
        throw IllegalArgumentException("路径超出应用目录")
    }
    val base = root.canonicalFile
    val file = File(base, clean).canonicalFile
    val prefix = base.path + File.separator
    if (file.path != base.path && !file.path.startsWith(prefix)) {
        throw IllegalArgumentException("路径超出应用目录")
    }
    return file
}
