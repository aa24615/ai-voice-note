package app.tingji

import app.tingji.logic.Copy
import app.tingji.logic.SYNC_AAD
import app.tingji.logic.SYNC_DK_LEN
import app.tingji.logic.SYNC_ITERATIONS
import app.tingji.logic.SYNC_SALT_PREFIX
import app.tingji.logic.SyncCryptoException
import app.tingji.logic.decryptAesGcm
import app.tingji.logic.decryptSyncPayload
import app.tingji.logic.deriveSyncKey
import app.tingji.logic.encryptPlaintext
import app.tingji.logic.hexToBytes
import app.tingji.logic.toHex
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.io.File

class CryptoVectorTest {
    @Test
    fun vectorsMatchWireFormat() {
        val file = File("../docs/crypto-test-vectors.json")
        assertTrue("缺少 ${file.absolutePath}，当前目录 ${File(".").absolutePath}", file.isFile)
        val root = Json.parseToJsonElement(file.readText(Charsets.UTF_8)).jsonObject
        assertEquals(SYNC_ITERATIONS, root["iterations"]!!.jsonPrimitive.content.toInt())
        assertEquals(SYNC_DK_LEN, root["dkLen"]!!.jsonPrimitive.content.toInt())
        assertEquals(SYNC_AAD, root["aad"]!!.jsonPrimitive.content)
        assertEquals(SYNC_SALT_PREFIX, root["saltPrefix"]!!.jsonPrimitive.content)
        val cases = root["cases"]!!.jsonArray
        assertTrue(cases.size >= 2)
        for (element in cases) {
            val item = element.jsonObject
            val username = item["username"]!!.jsonPrimitive.content
            val password = item["password"]!!.jsonPrimitive.content
            val plaintext = item["plaintext"]!!.jsonPrimitive.content
            val iv = hexToBytes(item["ivHex"]!!.jsonPrimitive.content)
            val key = deriveSyncKey(username, password)
            assertEquals(item["saltUtf8"]!!.jsonPrimitive.content, SYNC_SALT_PREFIX + username)
            assertEquals(item["keyHex"]!!.jsonPrimitive.content, key.toHex())
            val encrypted = encryptPlaintext(username, password, plaintext, iv)
            assertEquals(item["payloadBase64"]!!.jsonPrimitive.content, encrypted)
            val decrypted = decryptAesGcm(key, encrypted).toString(Charsets.UTF_8)
            assertEquals(plaintext, decrypted)
            val parsed = decryptSyncPayload(username, password, encrypted)
            assertEquals(plaintext, app.tingji.logic.stringify(parsed))
            try {
                decryptSyncPayload(username, password + "x", encrypted)
                fail("错误密码应当解密失败")
            } catch (error: SyncCryptoException) {
                assertEquals(Copy.DECRYPT, error.message)
            }
        }
    }
}
