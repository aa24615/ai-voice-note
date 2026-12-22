package app.tingji.logic

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

fun stringify(element: JsonElement): String = buildString { writeJson(element) }

private fun StringBuilder.writeJson(element: JsonElement) {
    when (element) {
        is JsonNull -> append("null")
        is JsonArray -> {
            append('[')
            element.forEachIndexed { index, child ->
                if (index > 0) append(',')
                writeJson(child)
            }
            append(']')
        }
        is JsonObject -> {
            append('{')
            var index = 0
            for ((key, value) in element) {
                if (index++ > 0) append(',')
                append(quote(key))
                append(':')
                writeJson(value)
            }
            append('}')
        }
        is JsonPrimitive -> {
            if (element.isString) append(quote(element.content)) else append(element.content)
        }
    }
}

fun quote(value: String): String {
    val out = StringBuilder(value.length + 2)
    out.append('"')
    for (ch in value) {
        when (ch) {
            '"' -> out.append("\\\"")
            '\\' -> out.append("\\\\")
            '\b' -> out.append("\\b")
            '\u000C' -> out.append("\\f")
            '\n' -> out.append("\\n")
            '\r' -> out.append("\\r")
            '\t' -> out.append("\\t")
            else -> {
                val code = ch.code
                if (code < 0x20 || ch == '\u2028' || ch == '\u2029') {
                    out.append("\\u")
                    out.append(code.toString(16).padStart(4, '0'))
                } else {
                    out.append(ch)
                }
            }
        }
    }
    out.append('"')
    return out.toString()
}

fun JsonElement?.stringOrNull(): String? {
    val primitive = this as? JsonPrimitive ?: return null
    if (!primitive.isString) return null
    return primitive.content
}

fun JsonElement?.objectOrNull(): JsonObject? = this as? JsonObject
