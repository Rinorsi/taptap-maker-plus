import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execa } from "execa";
import { config, buildManagedRuntimeEnv } from "../lib/config.js";
import type { AgentMessageRecord, AgentContextSnapshot } from "../types.js";
import { serializeCompressedAgentContext, compressAgentContext } from "./contextCompressor.js";
import type { AgentProjectInstruction } from "./agentInstructionLoader.js";
import type { AgentRuntimeReply, CodexRuntimeStatus } from "./agentRuntimeTypes.js";

const CODEX_PACKAGE = "@openai/codex";
const CODEX_TIMEOUT_MS = 180_000;

type CodexLaunchMode = "configured-path" | "bundled-npm-cache" | "system-path";

type CodexCommand = {
  executable: string;
  argsPrefix: string[];
  displayCommand: string;
  launchMode: CodexLaunchMode;
  nodeRuntimeDir?: string;
  npmCacheDir?: string;
};

function commandNames() {
  return process.platform === "win32" ? ["codex.cmd", "codex.exe", "codex"] : ["codex"];
}

function pathEntries() {
  return (process.env.PATH ?? process.env.Path ?? "").split(path.delimiter).filter(Boolean);
}

function findCodexOnPath(): CodexCommand | undefined {
  for (const entry of pathEntries()) {
    for (const name of commandNames()) {
      const fullPath = path.join(entry, name);
      if (fs.existsSync(fullPath)) {
        return {
          executable: fullPath,
          argsPrefix: [],
          displayCommand: fullPath,
          launchMode: "system-path"
        };
      }
    }
  }
  return undefined;
}

function configuredCodexCommand(): CodexCommand | undefined {
  const value = process.env.TAPTAP_CODEX_CLI_PATH?.trim();
  if (!value || !fs.existsSync(value)) return undefined;
  return {
    executable: value,
    argsPrefix: [],
    displayCommand: value,
    launchMode: "configured-path"
  };
}

function bundledCodexCommand(): CodexCommand | undefined {
  const candidates = [
    {
      nodeRuntimeDir: config.nodeRuntimeDir,
      npmCommand: config.nodeRuntimeDir ? config.npmCommand : undefined,
      npmCacheDir: config.makerNpmCacheDir
    },
    {
      nodeRuntimeDir: path.join(config.workspaceRoot, "desktop-dist", "node-runtime"),
      npmCommand: path.join(config.workspaceRoot, "desktop-dist", "node-runtime", process.platform === "win32" ? "npm.cmd" : "npm"),
      npmCacheDir: path.join(config.workspaceRoot, "desktop-dist", "data", "npm-cache")
    }
  ];
  const found = candidates.find((candidate) =>
    candidate.nodeRuntimeDir &&
    candidate.npmCommand &&
    fs.existsSync(candidate.npmCommand) &&
    fs.existsSync(candidate.npmCacheDir)
  );
  if (!found?.nodeRuntimeDir || !found.npmCommand) return undefined;
  return {
    executable: found.npmCommand,
    argsPrefix: ["exec", "--offline", "--yes", "--package", CODEX_PACKAGE, "--", "codex"],
    displayCommand: `${found.npmCommand} exec --offline --yes --package ${CODEX_PACKAGE} -- codex`,
    launchMode: "bundled-npm-cache",
    nodeRuntimeDir: found.nodeRuntimeDir,
    npmCacheDir: found.npmCacheDir
  };
}

function codexHome() {
  return process.env.CODEX_HOME || path.join(os.homedir(), ".codex");
}

function authDetected() {
  const home = codexHome();
  return ["auth.json", ".cockpit_codex_auth.json"].some((name) => fs.existsSync(path.join(home, name)));
}

async function runVersion(command: CodexCommand) {
  const result = await execa(command.executable, [...command.argsPrefix, "--version"], {
    reject: false,
    timeout: 20_000,
    env: buildCodexRuntimeEnv(command)
  });
  if (result.exitCode !== 0) {
    const detail = `${result.stderr || result.stdout || ""}`.trim();
    return { ok: false, error: detail || `exit ${result.exitCode}` };
  }
  return { ok: true, version: result.stdout.trim() || result.stderr.trim() };
}

function buildCodexRuntimeEnv(command: CodexCommand) {
  const env = buildManagedRuntimeEnv();
  if (command.npmCacheDir) {
    env.npm_config_cache = command.npmCacheDir;
    env.NPM_CONFIG_CACHE = command.npmCacheDir;
  }
  if (command.nodeRuntimeDir) {
    env.PATH = prependPathEntry(command.nodeRuntimeDir, env.PATH);
    env.Path = prependPathEntry(command.nodeRuntimeDir, env.Path);
  }
  return env;
}

function prependPathEntry(entry: string, currentValue?: string) {
  if (!currentValue) return entry;
  const parts = currentValue.split(path.delimiter).filter(Boolean);
  const normalizedEntry = path.resolve(entry).toLowerCase();
  const alreadyPresent = parts.some((item) => path.resolve(item).toLowerCase() === normalizedEntry);
  return alreadyPresent ? currentValue : [entry, currentValue].join(path.delimiter);
}

async function resolveCodexCommand() {
  const checks = [configuredCodexCommand(), bundledCodexCommand(), findCodexOnPath()].filter((item): item is CodexCommand => Boolean(item));
  const errors: string[] = [];
  for (const command of checks) {
    const version = await runVersion(command);
    if (version.ok) return { command, version: version.version, errors };
    errors.push(`${command.launchMode}: ${version.error}`);
  }
  return { command: undefined, version: undefined, errors };
}

export async function getCodexRuntimeStatus(): Promise<CodexRuntimeStatus> {
  const resolved = await resolveCodexCommand();
  if (!resolved.command) {
    return {
      cliAvailable: false,
      authDetected: authDetected(),
      setupRequired: true,
      lastError: resolved.errors.length ? resolved.errors.join("；") : "未找到随包 Codex runtime"
    };
  }
  return {
    cliAvailable: true,
    authDetected: authDetected(),
    command: resolved.command.displayCommand,
    version: resolved.version,
    setupRequired: false,
    lastError: resolved.command.launchMode === "system-path" ? "当前使用开发机 PATH 中的 Codex；正式桌面包会优先使用随包 Codex runtime。" : undefined
  };
}

export async function setupBundledCodexCli() {
  const bundled = bundledCodexCommand();
  if (!bundled) {
    return {
      ok: false,
      command: "bundled Codex runtime",
      stdout: "",
      stderr: "未检测到随包 Node runtime；开发环境会回退到 PATH，正式桌面包必须由 desktop-dist/node-runtime 提供。",
      exitCode: 1
    };
  }
  const result = await execa(bundled.executable, [...bundled.argsPrefix, "--version"], {
    reject: false,
    timeout: 60_000,
    cwd: config.dataDir,
    env: buildCodexRuntimeEnv(bundled)
  });
  return {
    ok: result.exitCode === 0,
    command: `${bundled.displayCommand} --version`,
    stdout: result.stdout,
    stderr: result.stderr,
    exitCode: result.exitCode
  };
}

function buildCodexPrompt(input: {
  context: AgentContextSnapshot;
  messages: AgentMessageRecord[];
  instruction: AgentProjectInstruction;
}) {
  const recent = input.messages
    .filter((message) => message.role === "user" || message.role === "assistant")
    .slice(-10)
    .map((message) => `${message.role}: ${message.content}`)
    .join("\n\n");
  return [
    "你是 TapTap Maker Plus 内置 Codex Agent。",
    "只在当前游戏项目 root 内进行默认读写和命令执行；不要默认访问整台电脑。",
    "回答使用中文。不要猜测字段、路径、工具 schema；需要证据时先读取文件。",
    input.instruction.agentsMdDetected && input.instruction.content ? `项目 AGENTS.md:\n${input.instruction.content}` : "项目未检测到 AGENTS.md。",
    `压缩项目上下文:\n${serializeCompressedAgentContext(compressAgentContext(input.context))}`,
    `最近对话:\n${recent}`,
    "请回复最新用户消息；如用户要求创建或修改文件，可在当前游戏项目 root 内直接操作。"
  ].join("\n\n");
}

export async function runCodexCliChat(input: {
  context: AgentContextSnapshot;
  messages: AgentMessageRecord[];
  instruction: AgentProjectInstruction;
}): Promise<AgentRuntimeReply> {
  const resolved = await resolveCodexCommand();
  if (!resolved.command) {
    return {
      content: [
        "内置 Codex runtime 还不可用，当前不能走 Codex coding-agent provider。",
        resolved.errors.length ? `检测结果：${resolved.errors.join("；")}` : "检测结果：未找到随包 Codex runtime。",
        "正式桌面包需要在打包阶段写入 desktop-dist/data/npm-cache 中的 @openai/codex 离线缓存；当前仍可先用第三方 API 完成对话测试。"
      ].join("\n"),
      metadata: { runtime: "codex-cli", ready: false, codexErrors: resolved.errors }
    };
  }
  if (!input.instruction.rootPath) {
    return {
      content: "当前未选择游戏项目，Codex cwd 无法定位。请先选择一个 TapTap Maker 游戏项目。",
      metadata: { runtime: "codex-cli", ready: false, codexCommand: resolved.command.displayCommand }
    };
  }
  const args = [
    ...resolved.command.argsPrefix,
    "exec",
    "--cd", input.instruction.rootPath,
    "--sandbox", "workspace-write",
    "--ask-for-approval", "never",
    buildCodexPrompt(input)
  ];
  const result = await execa(resolved.command.executable, args, {
    reject: false,
    timeout: CODEX_TIMEOUT_MS,
    cwd: input.instruction.rootPath,
    env: buildCodexRuntimeEnv(resolved.command)
  });
  const content = (result.stdout || result.stderr || "").trim();
  if (result.exitCode !== 0) {
    throw new Error(content || `codex exec failed with exit ${result.exitCode}`);
  }
  return {
    content: content || "Codex CLI 已完成，但没有返回文本输出。",
    metadata: {
      runtime: "codex-cli",
      codexCommand: resolved.command.displayCommand,
      codexLaunchMode: resolved.command.launchMode,
      codexVersion: resolved.version,
      projectRoot: input.instruction.rootPath,
      agentsMdDetected: input.instruction.agentsMdDetected,
      sandbox: "workspace-write",
      approvalPolicy: "never"
    }
  };
}
