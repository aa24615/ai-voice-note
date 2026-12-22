# 参与AI声记

AI声记按端分目录。改服务端时不要顺手改客户端，反过来也一样。

1. 先读 `docs/DEVELOPMENT.md`，再读与你改动相关的契约。
2. 不要提交 `.env`、令牌、API Key、录音、真实会议纪要、模型权重、签名密钥、密码配置和 `local.properties`。提交问题时，请用虚构内容替换截图和日志中的个人信息。
3. 用户能看到的新文案使用简体中文。
4. 配置加密、总结分段和接口字段已经有共享测试与夹具。改这些行为时先改 `docs/` 和 `shared/`，再运行 `node scripts/copy-shared.js`，并更新 Android 侧的对应实现。
5. 每个端的自动测试需要通过。根目录还要通过 `node --test shared/contract.test.js scripts/official-files.test.js scripts/apply-client-version.test.mjs` 和 `sh scripts/test-next-version.sh`。

## 贡献许可

贡献默认按项目的 [MIT 许可证](LICENSE) 提供。请确认你有权提交相关内容。新增第三方代码、图标或模型时，请在变更说明中列出来源、版本、许可证和随包声明的位置。具体示例见[开源与使用说明](docs/OPEN_SOURCE.md)。
