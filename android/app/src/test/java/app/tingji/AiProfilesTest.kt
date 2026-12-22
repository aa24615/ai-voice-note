package app.tingji

import app.tingji.logic.AiProfile
import app.tingji.logic.aiProfiles
import app.tingji.logic.applySettings
import app.tingji.logic.createEmptyPayload
import app.tingji.logic.openaiObject
import app.tingji.logic.settingsForProfile
import app.tingji.logic.summaryChoices
import app.tingji.logic.stringOrNull
import app.tingji.logic.withProfiles
import kotlinx.serialization.json.Json
import org.junit.Assert.*
import org.junit.Test

class AiProfilesTest {
    @Test
    fun legacyDefaultAndOneTimeChoiceKeepCredentialsSeparate() {
        val old = applySettings(Json.parseToJsonElement(
            """{"openai":{"apiKey":"key-a","organization":"only-a"},"extra":1}"""
        ), null)
        val first = old.aiProfiles().single()
        assertEquals("legacy", first.id)
        val second = AiProfile("b", "公司", "https://example.com/v1", "key-b", "model-b", "0.6")
        val saved = old.withProfiles(listOf(first, second))
        val loaded = applySettings(Json.parseToJsonElement(saved.toString()), null)
        val selected = loaded.settingsForProfile("b")!!.openaiObject()
        assertEquals("key-b", selected["apiKey"].stringOrNull())
        assertEquals("model-b", selected["model"].stringOrNull())
        assertNull(selected["organization"])
        assertEquals("key-a", loaded.openaiObject()["apiKey"].stringOrNull())
        val swapped = loaded.withProfiles(loaded.aiProfiles().reversed())
        assertEquals("b", swapped.aiProfiles().first().id)
        assertNull(swapped.openaiObject()["organization"])
        assertEquals("only-a", swapped.settingsForProfile("legacy")!!.openaiObject()["organization"].stringOrNull())
        assertNotNull(swapped["extra"])
        assertNull(swapped.withProfiles(listOf(second)).settingsForProfile("legacy"))
    }

    @Test
    fun modelListsAreScopedToTheProfileAndKeepTheLegacyDefault() {
        val first = createEmptyPayload().aiProfiles().single()
        val second = AiProfile("b", "内网", "https://example.com/v1", "key-b", "fast")
            .withModels(listOf("fast", " gpt-4o-mini ", "provider/large:v2"))
        val saved = createEmptyPayload().withProfiles(listOf(first, second))
        val loaded = applySettings(Json.parseToJsonElement(saved.toString()), null)
        assertEquals(listOf("gpt-4o-mini", "fast", "gpt-4o-mini", "provider/large:v2"),
            loaded.summaryChoices().map { it.model })
        val selected = loaded.settingsForProfile("b", first.model)!!.openaiObject()
        assertEquals("key-b", selected["apiKey"].stringOrNull())
        assertEquals(first.model, selected["model"].stringOrNull())
        assertEquals("fast", loaded.aiProfiles()[1].model)
        assertNull(loaded.settingsForProfile("legacy", "fast"))
        assertNull(loaded.settingsForProfile("b", "deleted"))
        val removed = loaded.withProfiles(listOf(loaded.aiProfiles()[1].withModels(listOf("fast"))))
        assertNull(removed.openaiObject()["additionalModels"])
        assertNull(removed.settingsForProfile("b", first.model))
        assertNotNull(second.withModels(listOf("fast", " fast ")).error())
        assertNotNull(second.withModels(listOf("fast", "  ")).error())
    }

    @Test
    fun rejectInvalidChanges() {
        val settings = createEmptyPayload()
        val item = settings.aiProfiles().single()
        assertThrows(IllegalArgumentException::class.java) { settings.withProfiles(listOf(item, item)) }
        assertThrows(IllegalArgumentException::class.java) { settings.withProfiles(emptyList()) }
        assertNotNull(item.copy(temperature = "NaN").error())
        assertNotNull(item.copy(baseUrl = "").error())
    }
}
