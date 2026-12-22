# AI声记发布证书

GitHub 源码不包含 `tingji-release.jks` 和 `keystore.properties`。GitHub Actions 发版时从 [Actions Secrets](../../docs/PACKAGING.md#android-签名) 读取，普通调试构建无需发布密钥。

维护原应用时，本机打包和 CNB 发版使用同一份证书，已经装过AI声记的手机才能直接覆盖升级。

证书丢失后，新的安装包不能覆盖旧版本，只能卸载重装。请另外备份这两个文件。

以上是现有私有构建的配置。请勿向公开仓库、分支或源码包提交签名材料。公开前先按[发布前检查清单](../../docs/PACKAGING.md#公开发布前检查)处理历史记录，改由受保护的发布任务读取原签名密钥，并验证旧版覆盖升级。

不要把密码写进说明、Issue 或构建日志。
