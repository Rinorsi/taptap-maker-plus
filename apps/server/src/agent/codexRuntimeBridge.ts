import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execa } from "execa";
import { config, buildManagedRuntimeEnv } from "../lib/config.js";
import type { AgentMessageRecord, AgentContextSnapshot } from "../types.js";
import { serializeCompressedAgentContext, compressAgentContext } from "./contextCompressor.js";
import type { AgentProjectInstruction } from "./agentInstructionLoader.js";
import type { AgentReasoningEffort, AgentRuntimeEventSink, AgentRuntimeReply, CodexRuntimeStatus } from "./agentRuntimeTypes.js";
import { getAgentRuntimeSettings } from "./agentRuntimeSettings.js";
import type { AgentMessageSegmentSummary } from "./sessionRepository.js";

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
  sessionId?: string;
  context: AgentContextSnapshot;
  messages: AgentMessageRecord[];
  conversationSummaries: AgentMessageSegmentSummary[];
  instruction: AgentProjectInstruction;
}) {
  const recent = input.messages
    .filter((message) => message.role === "user" || message.role === "assistant")
    .slice(-10)
    .map((message) => `${message.role}: ${formatCodexPromptMessageContent(message)}`)
    .join("\n\n");
  return [
    "你是 TapTap Maker Plus 内置 Codex Agent。",
    "只在当前游戏项目 root 内进行默认读写和命令执行；不要默认访问整台电脑。",
    "回答使用中文。不要猜测字段、路径、工具 schema；需要证据时先读取文件。",
    `会话 ID: ${input.sessionId ?? "unknown"}`,
    "工具权限：workspace 为当前游戏项目 root；sandbox=workspace-write；approval=never 只用于 Codex runtime 自身。TapTap Maker Plus 通过 MAKER_AGENT_ACTIONS 接管软件侧动作：项目文件动作和 maker_build 会自动批准执行，maker_tool_call 等生成/外部工具仍保留人工预览确认。",
    "如果需要软件侧执行文件或 Maker MCP 动作，在回复末尾追加 MAKER_AGENT_ACTIONS JSON 块。支持 actionKind: file_list, file_read, file_search, file_create, file_edit, file_write, maker_tool_call, maker_build；字段必须使用 args。",
    "修改文件时必须使用 file_edit、file_write 或 file_create 动作；不要在正文里手写 markdown diff 当作修改结果，真实 diff 由前端根据执行结果展示。",
    "如果用户要求修改文件，本轮回复必须包含 MAKER_AGENT_ACTIONS 文件动作；不要只说“我会执行 file_edit”或“预期 diff”，这种回复会被判定为未执行。",
    input.instruction.agentsMdDetected && input.instruction.content ? `项目 AGENTS.md:\n${input.instruction.content}` : "项目未检测到 AGENTS.md。",
    `分层压缩上下文（含历史摘要和最近消息）:\n${serializeCompressedAgentContext(compressAgentContext(input.context, input.messages, input.conversationSummaries))}`,
    `最近对话:\n${recent}`,
    "请回复最新用户消息；如用户要求创建或修改文件，可在当前游戏项目 root 内直接操作。"
  ].join("\n\n");
}

function formatCodexPromptMessageContent(message: AgentMessageRecord) {
  const attachments = Array.isArray(message.metadata.attachments) ? message.metadata.attachments : [];
  const references = Array.isArray(message.metadata.references) ? message.metadata.references : [];
  const continueSection = formatCodexContinueSourceSection(message.metadata);
  if (!attachments.length && !references.length && !continueSection) return message.content;
  const attachmentLines = attachments.map((attachment, index) => {
    if (!attachment || typeof attachment !== "object") return undefined;
    const item = attachment as Record<string, unknown>;
    const id = typeof item.id === "string" ? item.id : "";
    const fileName = typeof item.fileName === "string" ? item.fileName : "";
    const mimeType = typeof item.mimeType === "string" ? item.mimeType : "";
    const sizeBytes = typeof item.sizeBytes === "number" ? item.sizeBytes : 0;
    const kind = typeof item.kind === "string" ? item.kind : "file";
    const url = typeof item.url === "string" ? item.url : "";
    const textPreview = typeof item.textPreview === "string" && item.textPreview.trim() ? item.textPreview.trim() : "";
    const textTruncated = item.textTruncated === true;
    return `${index + 1}. ${fileName || "未命名附件"} · id=${id || "-"} · ${kind} · ${mimeType || "application/octet-stream"} · ${sizeBytes} bytes${url ? ` · ${url}` : ""}${kind === "image" && id ? ` · Maker MCP 引用写法：agent-attachment://${id}` : ""}${textPreview ? `\n   文本预览${textTruncated ? "（已截断）" : ""}：\n${textPreview}` : ""}`;
  }).filter((line): line is string => Boolean(line));
  const referenceLines = references.map((reference, index) => {
    if (!reference || typeof reference !== "object") return undefined;
    const item = reference as Record<string, unknown>;
    const id = typeof item.id === "string" ? item.id : "";
    const kind = typeof item.kind === "string" ? item.kind : "";
    const label = typeof item.label === "string" ? item.label : "";
    const detail = typeof item.detail === "string" ? item.detail : "";
    const insertText = typeof item.insertText === "string" ? item.insertText : "";
    const payload = item.payload && typeof item.payload === "object" ? JSON.stringify(item.payload).slice(0, 2000) : "";
    return `${index + 1}. ${label || insertText || id || "未命名引用"} · id=${id || "-"} · kind=${kind || "-"}${detail ? ` · ${detail}` : ""}${payload ? `\n   payload: ${payload}` : ""}`;
  }).filter((line): line is string => Boolean(line));
  const sections = [
    continueSection,
    attachmentLines.length ? `[用户随消息附加了文件]\n${attachmentLines.join("\n")}` : "",
    referenceLines.length ? `[用户随消息引用了上下文]\n${referenceLines.join("\n")}` : ""
  ].filter(Boolean);
  if (!sections.length) return message.content;
  return `${message.content}\n\n${sections.join("\n\n")}`;
}

function formatCodexContinueSourceSection(metadata: Record<string, unknown>) {
  const sourceMessageId = typeof metadata.continueSourceMessageId === "string" ? metadata.continueSourceMessageId : "";
  if (!sourceMessageId) return "";
  const sourceCreatedAt = typeof metadata.continueSourceCreatedAt === "string" ? metadata.continueSourceCreatedAt : "";
  const sourceContent = typeof metadata.continueSourceContent === "string" ? metadata.continueSourceContent.trim() : "";
  const truncated = metadata.continueSourceContentTruncated === true;
  const canceled = metadata.continueSourceRuntimeCanceled === true;
  return [
    "[继续生成请求]",
    `来源 assistant message id: ${sourceMessageId}`,
    sourceCreatedAt ? `来源时间: ${sourceCreatedAt}` : "",
    canceled ? "来源状态: 用户停止生成或运行被取消" : "",
    "要求：直接从来源内容末尾继续，不要重复已经生成的内容；如果来源内容不足以继续，请说明需要用户补充。",
    sourceContent ? `来源已生成内容${truncated ? "（已截断）" : ""}：\n${sourceContent}` : "来源已生成内容为空。"
  ].filter(Boolean).join("\n");
}

function buildCodexRunArgs(input: {
  rootPath: string;
  prompt: string;
  modelId?: string;
  reasoningEffort: AgentReasoningEffort;
}) {
  const args = [
    "exec",
    "--cd", input.rootPath,
    "--sandbox", "workspace-write",
    "--ask-for-approval", "never",
    "--config", `model_reasoning_effort="${input.reasoningEffort}"`
  ];
  if (input.modelId?.trim()) {
    args.splice(1, 0, "--model", input.modelId.trim());
  }
  args.push(input.prompt);
  return args;
}

export async function runCodexCliChat(input: {
  sessionId: string;
  context: AgentContextSnapshot;
  messages: AgentMessageRecord[];
  conversationSummaries: AgentMessageSegmentSummary[];
  instruction: AgentProjectInstruction;
  signal?: AbortSignal;
  onEvent?: AgentRuntimeEventSink;
}): Promise<AgentRuntimeReply> {
  input.onEvent?.({ type: "status", state: "thinking", verb: "Codex CLI" });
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
  const settings = getAgentRuntimeSettings();
  const args = [
    ...resolved.command.argsPrefix,
    ...buildCodexRunArgs({
      rootPath: input.instruction.rootPath,
      prompt: buildCodexPrompt(input),
      modelId: settings.modelId,
      reasoningEffort: settings.reasoningEffort
    })
  ];
  const result = await execa(resolved.command.executable, args, {
    reject: false,
    timeout: CODEX_TIMEOUT_MS,
    cwd: input.instruction.rootPath,
    env: buildCodexRuntimeEnv(resolved.command),
    cancelSignal: input.signal,
    forceKillAfterDelay: 3000
  });
  const content = (result.stdout || result.stderr || "").trim();
  if (result.exitCode !== 0) {
    const failureReason = result.timedOut
      ? `codex exec timed out after ${CODEX_TIMEOUT_MS}ms`
      : result.signal
        ? `codex exec stopped by signal ${result.signal}`
        : typeof result.exitCode === "number"
          ? `codex exec failed with exit ${result.exitCode}`
          : "codex exec failed before returning an exit code";
    throw new Error(content ? `${failureReason}: ${content}` : failureReason);
  }
  return {
    content: content || "Codex CLI 已完成，但没有返回文本输出。",
    metadata: {
      runtime: "codex-cli",
      sessionId: input.sessionId,
      codexCommand: resolved.command.displayCommand,
      codexLaunchMode: resolved.command.launchMode,
      codexVersion: resolved.version,
      modelId: settings.modelId || undefined,
      reasoningEffort: settings.reasoningEffort,
      projectRoot: input.instruction.rootPath,
      agentsMdDetected: input.instruction.agentsMdDetected,
      sandbox: "workspace-write",
      approvalPolicy: "never"
    }
  };
}
