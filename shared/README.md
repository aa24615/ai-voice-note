# 共享逻辑

这里的文件是小程序、桌面端和 Android 对齐行为的依据。

- `sync-payload.js`、`summary.js`、`format.js` 可以手写修改。
- `sync-crypto.js` 是打包结果，不要手改。源文件是 `sync-crypto.entry.mjs`，打包进了 `@noble/ciphers` 2.5.0 和 `@noble/hashes` 2.5.0，两份库都是 MIT。

更新加密实现时，在装有这两个依赖的目录里重新打包：

```bash
npx esbuild shared/sync-crypto.entry.mjs --bundle --format=cjs --platform=browser --target=es2020 --outfile=shared/sync-crypto.js
node scripts/copy-shared.js
node --test shared/contract.test.js
```

`docs/crypto-test-vectors.json` 必须继续与 Node.js 内置的 PBKDF2 和 AES-256-GCM 一致。
