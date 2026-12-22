package app.tingji

import app.tingji.logic.Copy
import app.tingji.logic.SummaryException
import app.tingji.logic.buildMergeMessages
import app.tingji.logic.chatCompletionsUrl
import app.tingji.logic.extractChatContent
import app.tingji.logic.parseChatError
import app.tingji.logic.planSummary
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.fail
import org.junit.Test
import java.io.File

class SummaryFixtureTest {
    @Test
    fun fixturesMatchSharedSummary() {
        val file = File("../docs/summary-fixtures.json")
        val root = Json.parseToJsonElement(file.readText(Charsets.UTF_8)).jsonObject
        val system = root["systemPrompt"]!!.jsonPrimitive.content
        for (element in root["cases"]!!.jsonArray) {
            val item = element.jsonObject
            val name = item["name"]!!.jsonPrimitive.content
            val plan = planSummary(item["transcript"]!!.jsonPrimitive.content, system)
            val expected = item["plan"]!!.jsonObject
            assertEquals(name, expected["mode"]!!.jsonPrimitive.content, plan.mode)
            val calls = expected["calls"]!!.jsonArray
            assertEquals(calls.size, plan.calls.size)
            calls.forEachIndexed { index, call ->
                assertMessages(name, call.jsonArray, plan.calls[index])
            }
            if (item.containsKey("mergeMessages")) {
                val inputs = item["mergeInput"]!!.jsonArray.map { it.jsonPrimitive.content }
                val actual = buildMergeMessages(inputs, system)
                assertMessages(name, item["mergeMessages"]!!.jsonArray, actual)
            }
        }
        for (element in root["responses"]!!.jsonArray) {
            val item = element.jsonObject
            assertEquals(item["expect"]!!.jsonPrimitive.content, extractChatContent(item["body"]!!))
        }
        for (element in root["urls"]!!.jsonArray) {
            val pair = element.jsonArray
            assertEquals(pair[1].jsonPrimitive.content, chatCompletionsUrl(pair[0].jsonPrimitive.content))
        }
    }

    @Test
    fun emptyTranscriptAndChatErrors() {
        try {
            planSummary("  \n", "SYS")
            fail("空白转写应当失败")
        } catch (error: SummaryException) {
            assertEquals(Copy.EMPTY_TRANSCRIPT, error.message)
        }
        assertEquals(
            "总结失败（HTTP 401）：bad ***",
            parseChatError(401, """{"error":{"message":"bad sk-secret-value"}}""", listOf("sk-secret-value")),
        )
        assertEquals("总结失败（HTTP 500）：not-json", parseChatError(500, "not-json", emptyList()))
        assertEquals("总结失败（HTTP 400）：仅消息", parseChatError(400, """{"message":"仅消息"}""", emptyList()))
    }

    private fun assertMessages(name: String, expected: JsonArray, actual: List<app.tingji.logic.ChatMessage>) {
        assertEquals(expected.size, actual.size)
        expected.forEachIndexed { index, element ->
            val obj = element.jsonObject
            val want = obj["content"]!!.jsonPrimitive.content
            val got = actual[index].content
            assertEquals(obj["role"]!!.jsonPrimitive.content, actual[index].role)
            if (want != got) {
                fail("$name 第 $index 条不一致，长度 ${want.length}/${got.length}，开头「${want.take(40)}」/「${got.take(40)}」")
            }
        }
    }
}
