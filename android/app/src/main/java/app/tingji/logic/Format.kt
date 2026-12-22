package app.tingji.logic

import java.security.SecureRandom
import java.time.Instant
import java.time.ZoneId

fun createId(randomBytes: ByteArray? = null): String {
    val bytes = if (randomBytes != null) {
        if (randomBytes.size != 16) {
            throw IllegalArgumentException("编号随机数必须是 16 字节")
        }
        randomBytes.copyOf()
    } else {
        ByteArray(16).also { SecureRandom().nextBytes(it) }
    }
    bytes[6] = ((bytes[6].toInt() and 0x0f) or 0x40).toByte()
    bytes[8] = ((bytes[8].toInt() and 0x3f) or 0x80).toByte()
    val hex = bytes.joinToString("") { "%02x".format(it.toInt() and 0xff) }
    return "${hex.substring(0, 8)}-${hex.substring(8, 12)}-${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20)}"
}

fun formatDuration(durationMs: Double): String {
    val seconds = durationMs / 1000.0
    val rounded = if (seconds.isNaN()) 0L else java.lang.Math.round(seconds)
    val total = maxOf(0L, rounded)
    val hours = total / 3600
    val minutes = (total % 3600) / 60
    val secs = total % 60
    fun pad(value: Long) = value.toString().padStart(2, '0')
    return if (hours > 0) {
        "$hours:${pad(minutes)}:${pad(secs)}"
    } else {
        "${pad(minutes)}:${pad(secs)}"
    }
}

fun formatDuration(durationMs: Long): String = formatDuration(durationMs.toDouble())

fun summaryTitle(summary: String?, createdAt: String?): String {
    val lines = (summary ?: "").split("\n")
    for (line in lines) {
        val cleaned = line.replace(Regex("^#+\\s*"), "").replace(Regex("^\\*+\\s*"), "").trim()
        if (cleaned.isEmpty()) continue
        val count = cleaned.codePointCount(0, cleaned.length)
        if (count > 24) {
            return cleaned.substring(0, cleaned.offsetByCodePoints(0, 24))
        }
        return cleaned
    }
    return recordingTitle(createdAt)
}

fun recordingTitle(createdAt: String?): String {
    val stamp = localStamp(createdAt) ?: return "录音"
    return "录音 $stamp"
}

fun formatLocalDateTime(createdAt: String?): String {
    return localStamp(createdAt) ?: (createdAt ?: "")
}

private fun localStamp(createdAt: String?): String? {
    if (createdAt.isNullOrBlank()) return null
    val instant = try {
        Instant.parse(createdAt)
    } catch (_: Exception) {
        return null
    }
    val zoned = instant.atZone(ZoneId.systemDefault())
    return "%04d-%02d-%02d %02d:%02d".format(
        zoned.year,
        zoned.monthValue,
        zoned.dayOfMonth,
        zoned.hour,
        zoned.minute,
    )
}

fun isoNow(now: Instant = Instant.now()): String {
    val utc = now.atZone(java.time.ZoneOffset.UTC)
    return "%04d-%02d-%02dT%02d:%02d:%02d.%03dZ".format(
        utc.year,
        utc.monthValue,
        utc.dayOfMonth,
        utc.hour,
        utc.minute,
        utc.second,
        utc.nano / 1_000_000,
    )
}
