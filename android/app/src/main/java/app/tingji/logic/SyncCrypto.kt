package app.tingji.logic

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import java.security.SecureRandom
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

const val SYNC_AAD = "tingji-sync-v1"
const val SYNC_SALT_PREFIX = "tingji-sync-v1:"
const val SYNC_ITERATIONS = 100_000
const val SYNC_DK_LEN = 32

class SyncCryptoException(message: String) : Exception(message)

fun pbkdf2HmacSha256(password: ByteArray, salt: ByteArray, iterations: Int, dkLen: Int): ByteArray {
    val mac = Mac.getInstance("HmacSHA256")
    mac.init(SecretKeySpec(password, "HmacSHA256"))
    val hLen = 32
    val blocks = (dkLen + hLen - 1) / hLen
    val out = ByteArray(blocks * hLen)
    val block = ByteArray(salt.size + 4)
    System.arraycopy(salt, 0, block, 0, salt.size)
    for (i in 1..blocks) {
        block[salt.size] = (i ushr 24).toByte()
        block[salt.size + 1] = (i ushr 16).toByte()
        block[salt.size + 2] = (i ushr 8).toByte()
        block[salt.size + 3] = i.toByte()
        var u = mac.doFinal(block)
        val t = u.copyOf()
        for (round in 2..iterations) {
            u = mac.doFinal(u)
            for (k in t.indices) t[k] = (t[k].toInt() xor u[k].toInt()).toByte()
        }
        System.arraycopy(t, 0, out, (i - 1) * hLen, hLen)
    }
    return out.copyOf(dkLen)
}

fun deriveSyncKey(username: String, password: String): ByteArray {
    val salt = (SYNC_SALT_PREFIX + username).toByteArray(Charsets.UTF_8)
    val pass = password.toByteArray(Charsets.UTF_8)
    return pbkdf2HmacSha256(pass, salt, SYNC_ITERATIONS, SYNC_DK_LEN)
}

fun randomIv(): ByteArray = ByteArray(12).also { SecureRandom().nextBytes(it) }

fun encryptAesGcm(key: ByteArray, iv: ByteArray, plaintext: ByteArray, aad: String = SYNC_AAD): String {
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, iv))
    cipher.updateAAD(aad.toByteArray(Charsets.UTF_8))
    val cipherAndTag = cipher.doFinal(plaintext)
    val out = ByteArray(iv.size + cipherAndTag.size)
    System.arraycopy(iv, 0, out, 0, iv.size)
    System.arraycopy(cipherAndTag, 0, out, iv.size, cipherAndTag.size)
    return Base64.getEncoder().encodeToString(out)
}

fun decryptAesGcm(key: ByteArray, payloadBase64: String, aad: String = SYNC_AAD): ByteArray {
    try {
        val cleaned = payloadBase64.replace(Regex("\\s+"), "")
        val raw = Base64.getDecoder().decode(cleaned)
        if (raw.size < 12 + 16) throw IllegalArgumentException("short")
        val iv = raw.copyOfRange(0, 12)
        val cipherAndTag = raw.copyOfRange(12, raw.size)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, iv))
        cipher.updateAAD(aad.toByteArray(Charsets.UTF_8))
        return cipher.doFinal(cipherAndTag)
    } catch (error: SyncCryptoException) {
        throw error
    } catch (_: Exception) {
        throw SyncCryptoException(Copy.DECRYPT)
    }
}

fun encryptPlaintext(username: String, password: String, plaintext: String, iv: ByteArray): String {
    return encryptAesGcm(
        deriveSyncKey(username, password),
        iv,
        plaintext.toByteArray(Charsets.UTF_8),
    )
}

fun encryptSyncPayload(username: String, password: String, settings: JsonObject, iv: ByteArray = randomIv()): String {
    return encryptPlaintext(username, password, stringify(settings), iv)
}

fun decryptSyncPayload(username: String, password: String, payload: String): JsonObject {
    try {
        val plain = decryptAesGcm(deriveSyncKey(username, password), payload)
        val text = plain.toString(Charsets.UTF_8)
        val element = Json.parseToJsonElement(text)
        if (element !is JsonObject) throw SyncCryptoException(Copy.DECRYPT)
        return element
    } catch (error: SyncCryptoException) {
        throw error
    } catch (_: Exception) {
        throw SyncCryptoException(Copy.DECRYPT)
    }
}

fun ByteArray.toHex(): String = joinToString("") { "%02x".format(it.toInt() and 0xff) }

fun hexToBytes(hex: String): ByteArray {
    val out = ByteArray(hex.length / 2)
    for (index in out.indices) {
        out[index] = hex.substring(index * 2, index * 2 + 2).toInt(16).toByte()
    }
    return out
}
