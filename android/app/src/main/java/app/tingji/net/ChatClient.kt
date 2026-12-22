package app.tingji.net

import app.tingji.logic.ChatMessage
import app.tingji.logic.Copy
import app.tingji.logic.buildChatRequest
import app.tingji.logic.chatCompletionsUrl
import app.tingji.logic.extractChatContent
import app.tingji.logic.optionalOrganizationHeader
import app.tingji.logic.parseChatError
import app.tingji.logic.stringOrNull
import app.tingji.logic.stringify
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import java.io.IOException

class ChatException(message: String) : Exception(message)

class ChatClient {
    fun complete(openai: JsonObject, messages: List<ChatMessage>): String {
        val apiKey = openai["apiKey"].stringOrNull().orEmpty()
        val baseUrl = openai["baseUrl"].stringOrNull().orEmpty()
        val url = try {
            chatCompletionsUrl(baseUrl)
        } catch (error: Exception) {
            throw ChatException(error.message ?: Copy.CHAT_URL)
        }
        val headers = linkedMapOf(
            "Authorization" to "Bearer $apiKey",
            "Content-Type" to "application/json",
        )
        headers.putAll(optionalOrganizationHeader(openai))
        val body = stringify(buildChatRequest(messages, openai))
        val result = try {
            requestHttp(url, "POST", body, headers, 60_000, maxBytes = 4_000_000)
        } catch (_: IOException) {
            throw ChatException(Copy.CHAT_UNREACHABLE)
        }
        if (result.status !in 200..299) {
            throw ChatException(parseChatError(result.status, result.body, listOf(apiKey)))
        }
        return try {
            extractChatContent(Json.parseToJsonElement(result.body))
        } catch (error: ChatException) {
            throw error
        } catch (_: Exception) {
            throw ChatException(Copy.NO_SUMMARY_TEXT)
        }
    }
}
