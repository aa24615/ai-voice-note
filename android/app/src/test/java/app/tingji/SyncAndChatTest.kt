package app.tingji

import app.tingji.data.SessionStore
import app.tingji.data.SettingsStore
import app.tingji.logic.Copy
import app.tingji.logic.applySettings
import app.tingji.logic.openaiObject
import app.tingji.logic.stringOrNull
import app.tingji.net.ChatClient
import app.tingji.sync.ConfigSync
import app.tingji.sync.SyncReport
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.nio.file.Files

class SyncAndChatTest {
    @Test
    fun authReturnsToNewAccountEvenWhenFirstSyncFails() = runBlocking {
        val root = Files.createTempDirectory("tingji-auth").toFile()
        try {
            FakeTingjiServer().use { server ->
                val password = "test12345"
                val catalog = File("../desktop/lib/dialogue-data/dialogue.json").readText()
                val repo = AppRepository(root, server.baseUrl, catalog)
                suspend fun awaitIdle() = withTimeout(5000) { repo.busy.first { !it } }
                repo.register("Alice", password, "different")
                awaitIdle()
                assertFalse(repo.account.value.loggedIn)
                assertEquals(Copy.PASSWORD_MISMATCH, repo.account.value.message)
                repo.register("Alice", password, password)
                awaitIdle()
                assertTrue(repo.account.value.loggedIn)
                val saved = applySettings(null, buildJsonObject {
                    put("openai", buildJsonObject { put("apiKey", "only-alice") })
                })
                SettingsStore(root).save("Alice", saved)
                repo.logout()
                assertEquals("only-alice", repo.settings.value.openaiObject()["apiKey"].stringOrNull())

                server.failDownload = true
                repo.register("Bobby", password, password)
                awaitIdle()
                assertTrue(repo.account.value.loggedIn)
                assertEquals("Bobby", repo.account.value.username)
                assertEquals(Copy.SYNC_FAILED, repo.account.value.syncStatus)
                assertTrue(repo.settings.value.openaiObject()["apiKey"].stringOrNull().isNullOrEmpty())
                repo.logout()
                repo.login("alice", password)
                awaitIdle()
                assertEquals("Alice", repo.account.value.username)
                assertEquals("only-alice", repo.settings.value.openaiObject()["apiKey"].stringOrNull())
            }
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun syncRoundTripConflictAndCaseSensitiveUsername() {
        FakeTingjiServer().use { server ->
            val password = "pw-听记-991122"
            val firstRoot = Files.createTempDirectory("tingji-a").toFile()
            val secondRoot = Files.createTempDirectory("tingji-b").toFile()
            val first = sync(firstRoot, server.baseUrl)
            val adopted = applySettings(
                null,
                buildJsonObject {
                    put("openai", buildJsonObject { put("apiKey", "sk-from-phone-42") })
                },
            )
            SettingsStore(firstRoot).save("", adopted)
            val registered = first.register("Alice", password, password)
            assertTrue(registered is SyncReport.Synced)
            assertEquals("Alice", first.currentSession().username)
            val saved = SettingsStore(firstRoot).load("Alice")!!
            assertEquals("sk-from-phone-42", saved.openaiObject()["apiKey"].stringOrNull())
            assertFalse(File(firstRoot, "session.json").readText(Charsets.UTF_8).contains(password))

            val second = sync(secondRoot, server.baseUrl)
            val loggedIn = second.login("alice", password)
            assertTrue(loggedIn.toString(), loggedIn is SyncReport.Synced)
            assertEquals("Alice", second.currentSession().username)
            assertEquals(
                "sk-from-phone-42",
                SettingsStore(secondRoot).load("Alice")!!.openaiObject()["apiKey"].stringOrNull(),
            )

            SettingsStore(secondRoot).save(
                "Alice",
                applySettings(SettingsStore(secondRoot).load("Alice"), buildJsonObject {
                    put("openai", buildJsonObject { put("apiKey", "sk-from-device-b") })
                }),
            )
            assertTrue(second.upload(password) is SyncReport.Synced)
            SettingsStore(firstRoot).save(
                "Alice",
                applySettings(SettingsStore(firstRoot).load("Alice"), buildJsonObject {
                    put("openai", buildJsonObject { put("apiKey", "sk-from-device-a") })
                }),
            )
            val conflict = first.upload(password)
            assertTrue(conflict is SyncReport.Conflict)
            val remote = (conflict as SyncReport.Conflict).remote
            val applied = first.applyRemote(password, remote)
            assertTrue(applied is SyncReport.Synced)
            assertEquals(
                "sk-from-device-b",
                SettingsStore(firstRoot).load("Alice")!!.openaiObject()["apiKey"].stringOrNull(),
            )

            SettingsStore(secondRoot).save(
                "Alice",
                applySettings(SettingsStore(secondRoot).load("Alice"), buildJsonObject {
                    put("openai", buildJsonObject { put("apiKey", "sk-from-device-b2") })
                }),
            )
            assertTrue(second.upload(password) is SyncReport.Synced)
            SettingsStore(firstRoot).save(
                "Alice",
                applySettings(null, buildJsonObject {
                    put("openai", buildJsonObject { put("apiKey", "sk-overwrite") })
                }),
            )
            val again = first.upload(password)
            assertTrue(again is SyncReport.Conflict)
            val overwritten = first.overwriteWithLocal(password, (again as SyncReport.Conflict).remote.revision)
            assertTrue(overwritten is SyncReport.Synced)
            assertTrue(second.download(password) is SyncReport.Synced)
            assertEquals(
                "sk-overwrite",
                SettingsStore(secondRoot).load("Alice")!!.openaiObject()["apiKey"].stringOrNull(),
            )

            server.revoke()
            val expired = first.download(password)
            assertTrue(expired is SyncReport.Unauthorized)
            assertEquals("", first.currentSession().token)
        }
    }

    @Test
    fun chatClientParsesAndRedacts() {
        var seenBody = ""
        var seenAuth = ""
        var seenOrg = ""
        val server = MiniHttp { request ->
            seenBody = request.body
            seenAuth = request.headers["authorization"].orEmpty()
            seenOrg = request.headers["openai-organization"].orEmpty()
            val accepted = seenAuth == "Bearer secret-key"
            val response = if (accepted) {
                """{"choices":[{"message":{"content":"  纪要  "}}]}"""
            } else {
                """{"error":{"message":"bad $seenAuth"}}"""
            }
            (if (accepted) 200 else 401) to response
        }
        try {
            val base = "http://127.0.0.1:${server.port}/v1"
            val client = ChatClient()
            val ok = client.complete(
                buildJsonObject {
                    put("baseUrl", base)
                    put("apiKey", "secret-key")
                    put("model", "gpt-4o-mini")
                    put("temperature", 0.3)
                    put("organization", "org-test")
                },
                listOf(app.tingji.logic.ChatMessage("user", "你好")),
            )
            assertEquals("纪要", ok)
            assertEquals("Bearer secret-key", seenAuth)
            assertEquals("org-test", seenOrg)
            assertTrue(seenBody.contains("\"temperature\":0.3"))
            assertTrue(seenBody.contains("你好"))
            assertFalse(seenBody.contains("secret-key"))
            try {
                client.complete(
                    buildJsonObject {
                        put("baseUrl", base)
                        put("apiKey", "other-secret-key")
                        put("model", "gpt-4o-mini")
                        put("temperature", 0.3)
                    },
                    listOf(app.tingji.logic.ChatMessage("user", "你好")),
                )
                org.junit.Assert.fail("错误响应应当失败")
            } catch (error: app.tingji.net.ChatException) {
                assertTrue(error.message ?: "", error.message!!.contains("***"))
                assertFalse(error.message!!.contains("other-secret-key"))
            }
        } finally {
            server.close()
        }
    }

    private fun sync(root: java.io.File, baseUrl: String): ConfigSync {
        val config = ConfigSync(SessionStore(root), SettingsStore(root), "https://api.example.com")
        config.updateServerUrl(baseUrl)
        return config
    }
}

private class FakeTingjiServer : AutoCloseable {
    @Volatile var failDownload = false
    private val users = linkedMapOf<String, Pair<String, String>>()
    private val tokens = linkedMapOf<String, String>()
    private val configs = linkedMapOf<String, Pair<Long, String>>()
    private val server = MiniHttp { request -> handle(request) }
    val baseUrl: String = server.baseUrl

    fun revoke() {
        tokens.clear()
    }

    override fun close() {
        server.close()
    }

    private fun handle(request: MiniRequest): Pair<Int, String> {
        val path = request.path
        val method = request.method
        val body = request.body
        return when {
            method == "POST" && path == "/api/v1/auth/register" -> register(request, body, 201)
            method == "POST" && path == "/api/v1/auth/login" -> register(request, body, 200)
            method == "GET" && path == "/api/v1/sync/config" -> getConfig(request)
            method == "PUT" && path == "/api/v1/sync/config" -> putConfig(request, body)
            else -> 404 to """{"error":{"code":"NOT_FOUND","message":"没有这个接口"}}"""
        }
    }

    private fun register(request: MiniRequest, body: String, ok: Int): Pair<Int, String> {
        val obj = Json.parseToJsonElement(body).jsonObject
        val username = obj["username"]!!.jsonPrimitive.content
        val password = obj["password"]!!.jsonPrimitive.content
        synchronized(this) {
            val key = username.lowercase()
            val existing = users[key]
            if (ok == 201) {
                if (existing != null) {
                    return 409 to """{"error":{"code":"USERNAME_TAKEN","message":"用户名已存在"}}"""
                }
                users[key] = username to password
            } else {
                if (existing == null || existing.second != password) {
                    return 401 to """{"error":{"code":"INVALID_CREDENTIALS","message":"账号或密码不正确"}}"""
                }
            }
            val storedName = users[key]!!.first
            val token = "tok-" + java.util.UUID.randomUUID()
            tokens[token] = storedName
            return ok to app.tingji.logic.stringify(
                buildJsonObject {
                    put(
                        "user",
                        buildJsonObject {
                            put("id", "user-1")
                            put("username", storedName)
                            put("createdAt", "2026-12-11T00:00:00.000Z")
                        },
                    )
                    put("token", token)
                },
            )
        }
    }

    private fun getConfig(request: MiniRequest): Pair<Int, String> {
        if (failDownload) return 503 to "{}"
        val name = user(request) ?: return 401 to """{"error":{"code":"UNAUTHORIZED","message":"登录已失效"}}"""
        val config = configs[name]
        if (config == null) {
            return 200 to """{"revision":0,"payload":null,"updatedAt":null}"""
        }
        return 200 to app.tingji.logic.stringify(
            buildJsonObject {
                put("revision", config.first)
                put("payload", config.second)
                put("updatedAt", "2026-12-11T00:00:00.000Z")
            },
        )
    }

    private fun putConfig(request: MiniRequest, body: String): Pair<Int, String> {
        val name = user(request) ?: return 401 to """{"error":{"code":"UNAUTHORIZED","message":"登录已失效"}}"""
        val obj = Json.parseToJsonElement(body).jsonObject
        val revision = obj["revision"]!!.jsonPrimitive.content.toLong()
        val payload = obj["payload"]!!.jsonPrimitive.content
        synchronized(this) {
            val current = configs[name]
            if (current == null) {
                if (revision != 0L) return 409 to conflictBody(0, "")
                configs[name] = 1L to payload
                return 200 to configBody(1, payload)
            }
            if (current.first == revision) {
                val next = revision + 1
                configs[name] = next to payload
                return 200 to configBody(next, payload)
            }
            return 409 to conflictBody(current.first, current.second)
        }
    }

    private fun user(request: MiniRequest): String? {
        val header = request.headers["authorization"] ?: return null
        if (!header.startsWith("Bearer ")) return null
        return tokens[header.substring("Bearer ".length)]
    }

    private fun configBody(revision: Long, payload: String): String {
        return app.tingji.logic.stringify(
            buildJsonObject {
                put("revision", revision)
                put("payload", payload)
                put("updatedAt", "2026-12-11T00:00:00.000Z")
            },
        )
    }

    private fun conflictBody(revision: Long, payload: String): String {
        return app.tingji.logic.stringify(
            buildJsonObject {
                put(
                    "error",
                    buildJsonObject {
                        put("code", "REVISION_CONFLICT")
                        put("message", "云端配置已更新")
                    },
                )
                put(
                    "config",
                    buildJsonObject {
                        put("revision", revision)
                        put("payload", payload)
                        put("updatedAt", "2026-12-11T00:00:00.000Z")
                    },
                )
            },
        )
    }

}

private data class MiniRequest(
    val method: String,
    val path: String,
    val headers: Map<String, String>,
    val body: String,
)

private class MiniHttp(private val handler: (MiniRequest) -> Pair<Int, String>) : AutoCloseable {
    private val server = ServerSocket()
    val port: Int
    val baseUrl: String
    private val thread: Thread

    init {
        server.bind(InetSocketAddress("127.0.0.1", 0))
        port = server.localPort
        baseUrl = "http://127.0.0.1:$port"
        thread = Thread {
            while (!server.isClosed) {
                val socket = try {
                    server.accept()
                } catch (_: Exception) {
                    break
                }
                try {
                    serve(socket)
                } catch (_: Exception) {
                } finally {
                    try {
                        socket.close()
                    } catch (_: Exception) {
                    }
                }
            }
        }
        thread.isDaemon = true
        thread.start()
    }

    override fun close() {
        try {
            server.close()
        } catch (_: Exception) {
        }
        thread.join(1000)
    }

    private fun serve(socket: Socket) {
        socket.soTimeout = 8_000
        val input = socket.getInputStream()
        val requestLine = readLine(input)
        if (requestLine.isEmpty()) return
        val parts = requestLine.split(" ")
        val method = parts.getOrElse(0) { "" }
        val path = parts.getOrElse(1) { "/" }.substringBefore("?")
        val headers = linkedMapOf<String, String>()
        while (true) {
            val line = readLine(input)
            if (line.isEmpty()) break
            val colon = line.indexOf(':')
            if (colon > 0) {
                headers[line.substring(0, colon).trim().lowercase()] = line.substring(colon + 1).trim()
            }
        }
        val length = headers["content-length"]?.toIntOrNull() ?: 0
        val bodyBytes = ByteArray(length)
        var offset = 0
        while (offset < length) {
            val count = input.read(bodyBytes, offset, length - offset)
            if (count < 0) break
            offset += count
        }
        val (status, responseBody) = handler(
            MiniRequest(method, path, headers, bodyBytes.toString(Charsets.UTF_8)),
        )
        val payload = responseBody.toByteArray(Charsets.UTF_8)
        val reason = when (status) {
            200 -> "OK"
            201 -> "Created"
            401 -> "Unauthorized"
            404 -> "Not Found"
            409 -> "Conflict"
            else -> "Error"
        }
        val head = "HTTP/1.1 $status $reason\r\nContent-Type: application/json\r\nContent-Length: ${payload.size}\r\nConnection: close\r\n\r\n"
        val output = socket.getOutputStream()
        output.write(head.toByteArray(Charsets.US_ASCII))
        output.write(payload)
        output.flush()
    }

    private fun readLine(input: java.io.InputStream): String {
        val out = ByteArrayOutputStream()
        while (true) {
            val value = input.read()
            if (value < 0 || value == '\n'.code) break
            if (value != '\r'.code) out.write(value)
        }
        return out.toString(Charsets.UTF_8)
    }
}
