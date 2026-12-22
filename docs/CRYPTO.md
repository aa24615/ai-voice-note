# 配置同步加密

三端必须能解密彼此上传的配置。JavaScript 实现是 `shared/sync-crypto.js`。Android 按本节移植，并用 `docs/crypto-test-vectors.json` 做测试。服务端不实现本节，它只存储密文字符串。

## 密钥

- KDF：PBKDF2-HMAC-SHA256
- 迭代：100000
- 输出：32 字节
- 盐：UTF-8 字符串 `tingji-sync-v1:` 加上服务端返回的原始用户名
- 密码：UTF-8 字节，不去掉首尾空白

用户名不要在派生前改成小写。登录接口返回的 `user.username` 才是盐的一部分。

## 密文

1. 明文是 `JSON.stringify(payload)` 的 UTF-8 字节。
2. 使用 AES-256-GCM，IV 12 字节，认证标签 16 字节。
3. AAD 是 UTF-8 字符串 `tingji-sync-v1`。
4. 线上格式是标准 Base64，内容为 `IV || ciphertext || tag`。
5. GCM 输出本身就是 `ciphertext || tag` 时，再把 IV 放在最前面。

解密失败时抛出或显示：「配置无法解密，请确认密码是否正确」。不要把底层加密库的英文错误直接给用户。

解密成功后解析 JSON。JavaScript 客户端随后用 `shared/sync-payload.js` 的 `applySettings` 补上缺省字段，并保留未知字段，避免一个端把另一个端写入的扩展字段删掉。

## 测试向量

`docs/crypto-test-vectors.json` 里的 `plaintext` 是精确明文字符串。测试时加密这串 UTF-8 字节，不要重新序列化对象。`ivHex` 固定为 `00112233445566778899aabb`。至少覆盖文件中的 ASCII 用户和中文密码两个用例。错误密码必须解密失败。

## Android 参考

密码和盐都先转成 UTF-8 字节。不要用会把字符截成低 8 位的 `PBEKeySpec` 路径，除非它能通过中文密码那条向量。

```kotlin
fun pbkdf2HmacSha256(password: ByteArray, salt: ByteArray, iterations: Int, dkLen: Int): ByteArray {
    val mac = javax.crypto.Mac.getInstance("HmacSHA256")
    mac.init(javax.crypto.spec.SecretKeySpec(password, "HmacSHA256"))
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
```

AES-GCM 使用 `AES/GCM/NoPadding` 和 `GCMParameterSpec(128, iv)`，加密前 `updateAAD`。`Cipher.doFinal` 的结果已经是 `ciphertext || tag`。把 12 字节 IV 放在前面，再做标准 Base64，就得到上传字符串。

单元测试的工作目录设为 Gradle 根项目 `android/`，读取 `../docs/crypto-test-vectors.json`。
