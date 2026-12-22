package app.tingji.logic

import java.net.URI
import java.net.URLEncoder
import java.util.Locale

private val USERNAME_PATTERN = Regex("^[\\p{L}\\p{N}_]+$")

fun codePointLength(text: String): Int = text.codePointCount(0, text.length)

fun validateUsername(raw: String): String? {
    val name = raw.trim()
    val length = codePointLength(name)
    if (length < 3 || length > 32 || !USERNAME_PATTERN.matches(name)) {
        return Copy.USERNAME_RULE
    }
    return null
}

fun validatePassword(password: String): String? {
    val length = codePointLength(password)
    if (length < 8 || length > 128) return Copy.PASSWORD_RULE
    return null
}

fun encodeURIComponent(value: String): String {
    return URLEncoder.encode(value, "UTF-8")
        .replace("+", "%20")
        .replace("%21", "!")
        .replace("%27", "'")
        .replace("%28", "(")
        .replace("%29", ")")
        .replace("%7E", "~")
}

fun showsInsecureHttpWarning(url: String): Boolean {
    val uri = try {
        URI(url.trim())
    } catch (_: Exception) {
        return false
    }
    if (!uri.scheme.equals("http", ignoreCase = true)) return false
    val host = uri.host?.lowercase(Locale.ROOT) ?: return false
    return host != "localhost" && host != "127.0.0.1" && host != "10.0.2.2"
}

fun normalizeServerUrl(raw: String, officialServerUrl: String): String {
    val trimmed = raw.trim()
    if (trimmed.isEmpty() || trimmed == officialServerUrl) return ""
    return trimmed.trimEnd('/')
}

fun validateServerUrl(raw: String, officialServerUrl: String): String? {
    val trimmed = raw.trim()
    if (trimmed.isEmpty() || trimmed == officialServerUrl) return null
    val uri = try {
        URI(trimmed)
    } catch (_: Exception) {
        null
    }
    val scheme = uri?.scheme?.lowercase(Locale.ROOT)
    if (uri == null || (scheme != "http" && scheme != "https") || uri.host.isNullOrBlank()) {
        return Copy.SERVER_URL
    }
    if (!uri.userInfo.isNullOrEmpty()) return Copy.SERVER_USERINFO
    return null
}
