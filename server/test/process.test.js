import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { Agent, createServer, request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const serverJs = fileURLToPath(new URL("../src/server.js", import.meta.url));
const agent = new Agent({ keepAlive: false });

test("process listens, answers health, and exits on SIGTERM", async () => {
  const dir = await mkdtemp(join(tmpdir(), "tingji-process-"));
  const port = await freePort();
  let stdout = "";
  let stderr = "";
  let child;
  try {
    await writeFile(join(dir, ".env"), `HOST=127.0.0.1\nPORT=${port}\nDATA_DIR=./data\nJWT_SECRET=process-test-secret\n`);
    const env = { ...process.env };
    for (const key of Object.keys(env)) {
      if (key.startsWith("NODE_TEST") || key.startsWith("NODE_CHANNEL")) delete env[key];
    }
    delete env.HOST;
    delete env.PORT;
    delete env.DATA_DIR;
    delete env.JWT_SECRET;
    child = spawn(process.execPath, [serverJs], {
      cwd: dir,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    const health = await waitForHealth(port, () => child, () => stderr);
    assert.equal(health.status, 200);
    assert.deepEqual(JSON.parse(health.body), {
      ok: true,
      service: "tingji-server",
      version: "0.1.0",
    });
    await delay(50);
    assert.match(stdout, /GET \/health 200/);
    assert.equal(existsSync(join(dir, "data", "tingji.sqlite")), true);
    assert.equal(existsSync(join(dir, "data", "jwt.secret")), false);
    assert.equal(stdout.includes("process-test-secret"), false);
  } catch (err) {
    throw new Error(`${err instanceof Error ? err.message : err}\nstdout: ${stdout}\nstderr: ${stderr}`, { cause: err });
  } finally {
    await stopChild(child);
    agent.destroy();
    await rm(dir, { recursive: true, force: true });
  }
});

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = address && typeof address !== "string" ? address.port : 0;
      server.close((err) => (err ? reject(err) : resolve(port)));
    });
    server.on("error", reject);
  });
}

function getHealth(port) {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      {
        hostname: "127.0.0.1",
        port,
        path: "/health",
        method: "GET",
        headers: { connection: "close" },
        agent,
      },
      (res) => {
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          resolve({
            status: res.statusCode,
            body: Buffer.concat(chunks).toString("utf8"),
          });
        });
      },
    );
    req.setTimeout(1000, () => req.destroy(new Error("健康检查超时")));
    req.on("error", reject);
    req.end();
  });
}

async function waitForHealth(port, child, stderr) {
  const deadline = Date.now() + 5000;
  let last = "没有响应";
  while (Date.now() < deadline) {
    if (child().exitCode !== null) {
      throw new Error(`服务进程已退出 ${child().exitCode}: ${stderr()}`);
    }
    try {
      return await getHealth(port);
    } catch (err) {
      last = err instanceof Error ? err.message : String(err);
      await delay(50);
    }
  }
  throw new Error(`健康检查失败: ${last}; ${stderr()}`);
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function stopChild(child) {
  if (!child || child.exitCode !== null) return;
  child.kill("SIGTERM");
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (child.exitCode === null) child.kill("SIGKILL");
    }, 2000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}
