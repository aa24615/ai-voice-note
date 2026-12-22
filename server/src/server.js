import { createServer } from "node:http";
import { realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.js";
import { loadEnvFile, readListenConfig } from "./env.js";
import { resolveJwtSecret } from "./secret.js";

export function startServer() {
  loadEnvFile(join(process.cwd(), ".env"));
  let listenConfig;
  try {
    listenConfig = readListenConfig(process.env);
  } catch (err) {
    console.error(err instanceof Error ? err.message : "PORT 必须是 0 到 65535 的整数");
    process.exit(1);
  }
  const jwtSecret = resolveJwtSecret(listenConfig.dataDir, process.env);
  const app = createApp({ dataDir: listenConfig.dataDir, jwtSecret });
  const server = createServer(app.handle);
  let shuttingDown = false;

  server.on("error", (err) => {
    const message = err && err.code === "EADDRINUSE"
      ? `端口 ${listenConfig.port} 已被占用`
      : `服务器启动失败 (${err && err.code ? err.code : "unknown"})`;
    console.error(message);
    try {
      app.close();
    } catch {
      // 数据库可能还没有打开完成。
    }
    process.exit(1);
  });

  server.listen(listenConfig.port, listenConfig.host);

  function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;
    server.close(() => {
      try {
        app.close();
      } catch {
        // 重复关闭时忽略。
      }
      process.exit(0);
    });
    server.closeAllConnections?.();
  }

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
  return { server, app };
}

function isDirectRun() {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isDirectRun() && !process.env.NODE_TEST_CONTEXT) {
  startServer();
}
