package app.tingji

import app.tingji.BuildConfig
import app.tingji.audio.WavWriter
import app.tingji.audio.readWavInfo
import app.tingji.audio.streamPcm
import app.tingji.data.NoteStore
import app.tingji.data.SessionStore
import app.tingji.data.installModelZip
import app.tingji.data.isModelReady
import app.tingji.data.modelDir
import app.tingji.data.newRecordingNote
import app.tingji.data.withTranscriptEdit
import app.tingji.logic.Copy
import app.tingji.logic.DEFAULT_SYSTEM_PROMPT
import app.tingji.logic.applySettings
import app.tingji.logic.createEmptyPayload
import app.tingji.logic.createId
import app.tingji.logic.encodeURIComponent
import app.tingji.logic.formatDuration
import app.tingji.logic.showsInsecureHttpWarning
import app.tingji.logic.stringOrNull
import app.tingji.logic.stringify
import app.tingji.logic.summaryTitle
import app.tingji.logic.validatePassword
import app.tingji.logic.validateSettings
import app.tingji.logic.validateUsername
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.put
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.io.FileOutputStream
import java.nio.file.Files
import java.util.Properties
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

class StorageAndLogicTest {
    @Test
    fun officialServerUrlComesFromProperties() {
        val props = Properties()
        File("official.properties").reader(Charsets.UTF_8).use { props.load(it) }
        assertEquals(props.getProperty("official.server.url"), BuildConfig.OFFICIAL_SERVER_URL)
        val text = File("official.properties").readText(Charsets.UTF_8)
        assertTrue(text.contains("TINGJI_OFFICIAL_SERVER_URL"))
        assertTrue(text.contains("official.server.url="))
        val versions = Properties()
        File("version.properties").reader(Charsets.UTF_8).use { versions.load(it) }
        assertEquals(versions.getProperty("VERSION_NAME"), BuildConfig.VERSION_NAME)
    }

    @Test
    fun formatAndSettingsMatchSharedRules() {
        assertEquals("00010203-0405-4607-8809-0a0b0c0d0e0f", createId(ByteArray(16) { it.toByte() }))
        assertEquals("00:00", formatDuration(0))
        assertEquals("00:01", formatDuration(1000))
        assertEquals("00:13", formatDuration(12500))
        assertEquals("01:00", formatDuration(60000))
        assertEquals("1:00:00", formatDuration(3_600_000))
        assertEquals("1:01:01", formatDuration(3_661_000))
        assertEquals("00:00", formatDuration(-5000))
        assertEquals("开会纪要", summaryTitle("# 开会纪要\n正文", "2026-12-11T13:30:00.000Z"))
        assertEquals("录音", summaryTitle("", "not-a-date"))
        assertEquals("甲".repeat(24), summaryTitle("甲".repeat(30), "2026-12-11T13:30:00.000Z"))
        assertEquals("%E5%B0%8F%E6%80%9D", encodeURIComponent("小思"))
        assertEquals("alice", encodeURIComponent("alice"))
        assertNull(validateUsername("abc"))
        assertEquals(Copy.USERNAME_RULE, validateUsername("ab"))
        assertEquals(Copy.USERNAME_RULE, validateUsername("a b"))
        assertNull(validatePassword("12345678"))
        assertEquals(Copy.PASSWORD_RULE, validatePassword("1234567"))
        assertEquals(Copy.PASSWORD_RULE, validatePassword("a".repeat(129)))
        assertFalse(showsInsecureHttpWarning("https://api.example.com"))
        assertFalse(showsInsecureHttpWarning("http://127.0.0.1:8787"))
        assertFalse(showsInsecureHttpWarning("http://localhost:8787"))
        assertFalse(showsInsecureHttpWarning("http://10.0.2.2:8787"))
        assertTrue(showsInsecureHttpWarning("http://192.168.1.8:8787"))
        val withExtra = Json.parseToJsonElement(stringify(createEmptyPayload())).jsonObject.toMutableMap()
        withExtra["extra"] = kotlinx.serialization.json.JsonPrimitive("keep")
        val openai = (withExtra["openai"] as JsonObject).toMutableMap()
        openai["organization"] = kotlinx.serialization.json.JsonPrimitive("org_1")
        withExtra["openai"] = JsonObject(openai)
        val applied = applySettings(
            JsonObject(withExtra),
            buildJsonObject { put("openai", buildJsonObject { put("apiKey", "sk-1") }) },
        )
        assertEquals(listOf("version", "openai", "summary", "extra"), applied.keys.toList())
        assertEquals("org_1", (applied["openai"] as JsonObject)["organization"].stringOrNull())
        assertEquals("sk-1", (applied["openai"] as JsonObject)["apiKey"].stringOrNull())
        assertTrue(validateSettings(applied).ok)
        assertEquals(Copy.BASE_URL, validateSettings(buildJsonObject {
            put("openai", buildJsonObject {
                put("baseUrl", "ftp://x")
                put("apiKey", "k")
                put("model", "m")
            })
        }).message)
        assertTrue(stringify(createEmptyPayload()).contains(DEFAULT_SYSTEM_PROMPT.take(12)))
        assertTrue(stringify(createEmptyPayload()).contains("\"temperature\":0.3"))
    }

    @Test
    fun notesAreAtomicNewestFirstAndDeleteAudio() {
        val root = Files.createTempDirectory("tingji-notes").toFile()
        val store = NoteStore(root)
        val older = newRecordingNote("older", 1000, "2026-12-10T01:00:00.000Z")
        val newer = newRecordingNote("newer", 12500, "2026-12-11T13:30:00.000Z")
        assertEquals("recordings/newer.wav", newer.audioFile)
        val audio = File(root, newer.audioFile)
        audio.parentFile?.mkdirs()
        audio.writeBytes(byteArrayOf(1, 2, 3))
        store.upsert(older)
        store.upsert(newer)
        assertEquals(listOf("newer", "older"), store.list().map { it.id })
        val edited = newer.withTranscriptEdit("手动转写")
        assertEquals("done", edited.transcriptStatus)
        assertEquals("empty", newer.withTranscriptEdit("").transcriptStatus)
        store.upsert(edited)
        assertEquals("手动转写", store.get("newer")!!.transcript)
        store.delete("newer")
        assertNull(store.get("newer"))
        assertFalse(audio.exists())
        assertTrue(store.list().none { it.id == "newer" })
        val leftovers = root.walkTopDown().filter { it.name.contains(".tmp") }.toList()
        assertTrue(leftovers.isEmpty())
        val text = File(root, "notes.json").readText(Charsets.UTF_8)
        assertTrue(text.startsWith("["))
        SessionStore(root).save(app.tingji.data.Session(serverUrl = "", token = "tok", username = "Alice", revision = 2))
        val sessionText = File(root, "session.json").readText(Charsets.UTF_8)
        assertFalse(sessionText.contains("password"))
        assertTrue(sessionText.contains("\"token\":\"tok\""))
    }

    @Test
    fun wavHeaderAndModelZip() {
        val root = Files.createTempDirectory("tingji-wav").toFile()
        val wav = File(root, "a.wav")
        WavWriter(wav).use { writer ->
            writer.write(ByteArray(32000), 0, 32000)
        }
        val info = readWavInfo(wav)
        assertEquals(16000, info.sampleRate)
        assertEquals(1, info.channels)
        assertEquals(16, info.bits)
        assertEquals(32000L, info.dataBytes)
        var pcm = 0
        streamPcm(wav) { _, len -> pcm += len }
        assertEquals(32000, pcm)

        val zip = File(root, "model.zip")
        ZipOutputStream(FileOutputStream(zip)).use { output ->
            output.putNextEntry(ZipEntry("../evil.txt"))
            output.write(byteArrayOf(9))
            output.closeEntry()
            output.putNextEntry(ZipEntry("vosk-model-small-cn-0.22/am/final.mdl"))
            output.write(byteArrayOf(1, 2, 3))
            output.closeEntry()
            output.putNextEntry(ZipEntry("vosk-model-small-cn-0.22/graph/HCLG.fst"))
            output.write(byteArrayOf(4))
            output.closeEntry()
        }
        val dest = modelDir(root)
        installModelZip(zip, dest)
        assertTrue(isModelReady(dest))
        assertFalse(File(root.parentFile, "evil.txt").exists())
        assertFalse(File(root, "evil.txt").exists())

        val bad = File(root, "bad.zip")
        ZipOutputStream(FileOutputStream(bad)).use { output ->
            output.putNextEntry(ZipEntry("am/final.mdl"))
            output.write(byteArrayOf(1))
            output.closeEntry()
        }
        val missing = modelDir(Files.createTempDirectory("tingji-missing").toFile())
        try {
            installModelZip(bad, missing)
            org.junit.Assert.fail("缺少标记文件时不应就绪")
        } catch (_: Exception) {
        }
        assertFalse(missing.exists() && isModelReady(missing))
    }
}
