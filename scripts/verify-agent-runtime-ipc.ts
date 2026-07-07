import { strict as assert } from "node:assert";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const IPC_PREFIX = "TAPTAP_AGENT_RUNTIME_IPC ";
const requestId = "verify-agent-runtime-ipc-spawn";
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "taptap-agent-runtime-ipc-"));
const serverPort = String(19087 + Math.floor(Math.random() * 2000));

const child = spawnServer();
let stdoutBuffer = "";
let stderrBuffer = "";
let completed = false;

const timeout = setTimeout(() => {
  finish(new Error(`Timed out waiting for Agent runtime IPC response.\nstderr:\n${stderrBuffer.trim()}`));
}, 20_000);

child.stdout.setEncoding("utf8");
child.stderr.setEncoding("utf8");

child.stdout.on("data", (chunk: string) => {
  stdoutBuffer += chunk;
  for (;;) {
    const newlineIndex = stdoutBuffer.indexOf("\n");
    if (newlineIndex < 0) break;
    const line = stdoutBuffer.slice(0, newlineIndex).replace(/\r$/, "");
    stdoutBuffer = stdoutBuffer.slice(newlineIndex + 1);
    handleStdoutLine(line);
  }
});

child.stderr.on("data", (chunk: string) => {
  stderrBuffer += chunk;
});

child.on("exit", (code, signal) => {
  if (!completed) {
    finish(new Error(`Agent runtime IPC server exited before response: code=${code} signal=${signal}\nstderr:\n${stderrBuffer.trim()}`));
  }
});

setTimeout(() => {
  child.stdin.write(JSON.stringify({
    type: "agent_runtime_request",
    id: requestId,
    method: "spawn",
    input: { title: "Agent runtime IPC verification" }
  }) + "\n");
}, 1_200);

function spawnServer(): ChildProcessWithoutNullStreams {
  const command = process.platform === "win32" ? "cmd.exe" : "npx";
  const args = process.platform === "win32"
    ? ["/d", "/s", "/c", "npx.cmd", "tsx", "apps/server/src/index.ts"]
    : ["tsx", "apps/server/src/index.ts"];
  return spawn(command, args, {
    cwd: process.cwd(),
    env: {
      ...process.env,
      TAPTAP_AGENT_RUNTIME_IPC: "1",
      TAPTAP_DATA_DIR: dataDir,
      TAPTAP_SERVER_PORT: serverPort,
      TAPTAP_SERVER_HOST: "127.0.0.1",
      TAPTAP_WORKSPACE_ROOT: process.cwd(),
      TAPTAP_MCP_ENV: "production"
    },
    stdio: ["pipe", "pipe", "pipe"]
  });
}

function handleStdoutLine(line: string) {
  if (!line.startsWith(IPC_PREFIX)) return;
  const payload = JSON.parse(line.slice(IPC_PREFIX.length)) as {
    type?: string;
    id?: string;
    ok?: boolean;
    result?: {
      runtimeSessionId?: string;
      session?: { id?: string; title?: string };
      detail?: { session?: { id?: string }; messages?: unknown[] };
    };
    error?: string;
  };
  if (payload.type !== "agent_runtime_response" || payload.id !== requestId) return;
  try {
    assert.equal(payload.ok, true, payload.error);
    assert.equal(typeof payload.result?.runtimeSessionId, "string");
    assert.equal(payload.result?.session?.id, payload.result?.runtimeSessionId);
    assert.equal(payload.result?.session?.title, "Agent runtime IPC verification");
    assert.equal(payload.result?.detail?.session?.id, payload.result?.runtimeSessionId);
    assert.ok(Array.isArray(payload.result?.detail?.messages));
    finish();
  } catch (error) {
    finish(error instanceof Error ? error : new Error(String(error)));
  }
}

function finish(error?: Error) {
  if (completed) return;
  completed = true;
  clearTimeout(timeout);
  if (error) {
    console.error(error.message);
    terminateChild(child);
    fs.rmSync(dataDir, { recursive: true, force: true });
    process.exitCode = 1;
    return;
  }
  console.log("Agent runtime IPC verification passed.");
  terminateChild(child);
  fs.rmSync(dataDir, { recursive: true, force: true });
}

function terminateChild(processToKill: ChildProcessWithoutNullStreams) {
  if (processToKill.killed) return;
  if (process.platform === "win32" && processToKill.pid) {
    spawn("taskkill.exe", ["/PID", String(processToKill.pid), "/T", "/F"], {
      stdio: "ignore"
    });
    return;
  }
  processToKill.kill();
}
