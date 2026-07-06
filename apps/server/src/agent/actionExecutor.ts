import fs from "node:fs";
import path from "node:path";
import { getProject, getTool } from "../lib/db.js";
import { createAgentActionPreview, getAgentActionPreview, listAgentMessages, updateAgentActionPreviewStatus } from "./sessionRepository.js";
import { createDiagnosticBundle } from "../services/diagnosticBundle.js";
import { getMcpPackageUpdateStatus } from "../services/mcpPackageManager.js";
import { runtimeManager } from "../services/mcpRuntime.js";
import { probeAgentBrowserUrl } from "./browserProbe.js";
import { runAgentTerminalSnapshot, type AgentTerminalSnapshotCommandId } from "./terminalSnapshot.js";
import type { AgentActionPreviewRecord } from "../types.js";
import { executeToolCall } from "../services/toolExecution.js";
import { getProjectBuildLogs } from "../services/projectLogs.js";
import {
  applyProjectFileChange,
  listProjectTextFiles,
  previewProjectFileCreate,
  previewProjectFileEdit,
  previewProjectFileWrite,
  readProjectTextFile,
  searchProjectText
} from "./projectFileActions.js";
import { config } from "../lib/config.js";

export type AgentActionKind =
  | "refresh_tools"
  | "create_diagnostic_bundle"
  | "mcp_package_status"
  | "terminal_snapshot"
  | "browser_probe"
  | "file_list"
  | "file_read"
  | "file_search"
  | "file_create"
  | "file_edit"
  | "file_write"
  | "maker_tool_call"
  | "maker_build";

export type AgentActionExecutionResult = {
  preview: AgentActionPreviewRecord;
  outputText: string;
  data: Record<string, unknown>;
};

export function createAgentSessionActionPreview(input: {
  sessionId: string;
  projectId?: string;
  actionKind: AgentActionKind;
  args?: Record<string, unknown>;
}) {
  const details = describeAction(input.actionKind, input.args ?? {});
  const raw = {
    createdBy: "agent-command-panel",
    ...enrichActionPreviewRaw(input.actionKind, input.projectId, input.args ?? {})
  };
  return createAgentActionPreview({
    sessionId: input.sessionId,
    projectId: input.projectId,
    actionKind: input.actionKind,
    toolName: details.toolName,
    title: details.title,
    summary: details.summary,
    args: input.args,
    affectedPaths: details.affectedPaths,
    riskLevel: details.riskLevel,
    expectedCostText: details.expectedCostText,
    expectedDurationText: details.expectedDurationText,
    raw
  });
}

export async function executeAgentSessionActionPreview(input: {
  sessionId: string;
  previewId: string;
}): Promise<AgentActionExecutionResult | undefined> {
  const preview = getAgentActionPreview(input.previewId);
  if (!preview || preview.sessionId !== input.sessionId) return undefined;
  if (preview.status !== "approved") {
    throw new Error(`Agent action must be approved before execution: ${preview.status}`);
  }
  const startedAt = new Date().toISOString();
  try {
    const result = await executeApprovedAction(preview);
    const updated = updateAgentActionPreviewStatus({
      id: preview.id,
      status: "executed",
      raw: { executedAt: new Date().toISOString(), startedAt, result: result.data }
    });
    return { preview: updated ?? preview, outputText: result.outputText, data: result.data };
  } catch (error) {
    updateAgentActionPreviewStatus({
      id: preview.id,
      status: "approved",
      raw: {
        lastExecutionFailedAt: new Date().toISOString(),
        lastExecutionError: error instanceof Error ? error.message : String(error)
      }
    });
    throw error;
  }
}

function describeAction(actionKind: AgentActionKind, args: Record<string, unknown>) {
  if (actionKind === "file_list" || actionKind === "file_read" || actionKind === "file_search") {
    return {
      title: describeFileReadTitle(actionKind, args),
      summary: "读取当前 Maker 项目内的文本文件证据；路径会限制在项目 root 内，并跳过大目录。",
      toolName: `agent.${actionKind}`,
      affectedPaths: readAffectedPath(args),
      riskLevel: "low" as const,
      expectedDurationText: "数秒"
    };
  }
  if (actionKind === "file_create" || actionKind === "file_edit" || actionKind === "file_write") {
    return {
      title: describeFileWriteTitle(actionKind, args),
      summary: "修改当前 Maker 项目内的文本文件。执行前预览 diff；路径会限制在项目 root 内。",
      toolName: `agent.${actionKind}`,
      affectedPaths: readAffectedPath(args),
      riskLevel: "medium" as const,
      expectedDurationText: "数秒"
    };
  }
  if (actionKind === "maker_tool_call" || actionKind === "maker_build") {
    const toolName = actionKind === "maker_build" ? "maker_build_current_directory" : readStringFromRecord(args, "toolName") ?? "";
    return {
      title: actionKind === "maker_build" ? "运行 Maker 构建" : `调用 Maker MCP：${toolName}`,
      summary: "从当前项目工具 schema 校验工具存在性后调用 Maker MCP；生成类工具可能消耗额度或产生资产。",
      toolName: toolName || "maker.tool",
      affectedPaths: [],
      riskLevel: actionKind === "maker_build" ? "medium" as const : "high" as const,
      expectedCostText: toolName && isGenerationToolName(toolName) ? "可能消耗 Maker 生成额度，具体以工具返回为准" : undefined,
      expectedDurationText: actionKind === "maker_build" ? "数十秒到数分钟" : "取决于 Maker MCP 工具和任务队列"
    };
  }
  if (actionKind === "refresh_tools") {
    return {
      title: "刷新 MCP 工具列表",
      summary: "调用现有 runtimeManager.refreshTools，同步当前项目的 MCP 工具清单。",
      toolName: "tools.refresh",
      affectedPaths: [],
      riskLevel: "low" as const,
      expectedDurationText: "数秒到一分钟，取决于 MCP runtime 状态"
    };
  }
  if (actionKind === "create_diagnostic_bundle") {
    return {
      title: "导出诊断包",
      summary: "收集桌面端资源状态、MCP 包状态、日志和项目配置，生成本地 zip 诊断包。",
      toolName: "developer.diagnostics",
      affectedPaths: [],
      riskLevel: "low" as const,
      expectedDurationText: "数秒"
    };
  }
  if (actionKind === "mcp_package_status") {
    return {
      title: "检查 MCP 包状态",
      summary: "读取 MCP 包、本地缓存、registry 版本和更新日志状态。",
      toolName: "mcp.package.status",
      affectedPaths: [],
      riskLevel: "low" as const,
      expectedDurationText: "数秒到半分钟"
    };
  }
  if (actionKind === "terminal_snapshot") {
    return {
      title: `运行终端快照：${String(args.commandId ?? "")}`,
      summary: "执行白名单诊断命令并记录输出，不开放任意 shell 输入。",
      toolName: "agent.terminal_snapshot",
      affectedPaths: [],
      riskLevel: "low" as const,
      expectedDurationText: "数秒"
    };
  }
  return {
    title: "检查浏览器 URL",
    summary: "通过后端 fetch 探测 URL 状态、最终地址、content-type 和页面标题。",
    toolName: "agent.browser_probe",
    affectedPaths: [],
    riskLevel: "low" as const,
    expectedDurationText: "数秒"
  };
}

async function executeApprovedAction(preview: AgentActionPreviewRecord): Promise<{ outputText: string; data: Record<string, unknown> }> {
  if (preview.actionKind.startsWith("file_")) {
    const project = readPreviewProject(preview);
    if (preview.actionKind === "file_list") {
      const result = listProjectTextFiles(project.rootPath, {
        directory: readStringArg(preview, "directory"),
        maxEntries: readNumberArg(preview, "maxEntries")
      });
      return { outputText: JSON.stringify(result, null, 2), data: { result } };
    }
    if (preview.actionKind === "file_read") {
      const targetPath = readRequiredStringArg(preview, "path");
      const result = readProjectTextFile(project.rootPath, { path: targetPath, maxBytes: readNumberArg(preview, "maxBytes") });
      return { outputText: result.content, data: { result } };
    }
    if (preview.actionKind === "file_search") {
      const result = searchProjectText(project.rootPath, {
        query: readRequiredStringArg(preview, "query"),
        directory: readStringArg(preview, "directory"),
        maxResults: readNumberArg(preview, "maxResults")
      });
      return { outputText: JSON.stringify(result, null, 2), data: { result } };
    }
    if (preview.actionKind === "file_create" || preview.actionKind === "file_write" || preview.actionKind === "file_edit") {
      const change = applyProjectFileChange(project.rootPath, preview.actionKind, preview.args);
      return {
        outputText: `${change.summary}\n\n${change.diff}`,
        data: { change }
      };
    }
  }
  if (preview.actionKind === "maker_tool_call" || preview.actionKind === "maker_build") {
    const project = readPreviewProject(preview);
    const toolName = preview.actionKind === "maker_build" ? "maker_build_current_directory" : readRequiredStringArg(preview, "toolName");
    ensureAllowedMakerTool(toolName);
    const tool = getTool(project.id, toolName) ?? readToolFromToolsJson(toolName);
    if (!tool) throw new Error(`Tool not found: ${toolName}`);
    const rawArgs = preview.actionKind === "maker_build"
      ? readRecordArg(preview, "arguments")
      : readRecordArg(preview, "arguments");
    const args = resolveMakerToolReferenceArguments(preview.sessionId, rawArgs);
    const response = await executeToolCall(project, tool, args);
    const logs = toolName === "maker_build_current_directory" ? getProjectBuildLogs(project) : undefined;
    return {
      outputText: [
        `工具：${toolName}`,
        `任务：${response.task.taskId} · ${response.task.status}`,
        response.text,
        logs ? `构建日志文件：${logs.buildLogs.map((entry) => entry.file.relativePath).join(", ") || "无"}` : ""
      ].filter(Boolean).join("\n"),
      data: { ...response, buildLogs: logs }
    };
  }
  if (preview.actionKind === "refresh_tools") {
    const projectId = readStringArg(preview, "projectId") ?? preview.projectId;
    if (!projectId) throw new Error("刷新 MCP 工具列表需要 projectId。");
    const project = getProject(projectId);
    if (!project) throw new Error(`Project not found: ${projectId}`);
    const tools = await runtimeManager.refreshTools(project);
    return {
      outputText: `已刷新 MCP 工具：${tools.length} 个。`,
      data: { toolCount: tools.length, projectId }
    };
  }
  if (preview.actionKind === "create_diagnostic_bundle") {
    const result = await createDiagnosticBundle(readStringArg(preview, "projectId") ?? preview.projectId);
    return {
      outputText: `诊断包已生成：${result.fileName}\n路径：${result.zipPath}`,
      data: result as unknown as Record<string, unknown>
    };
  }
  if (preview.actionKind === "mcp_package_status") {
    const status = await getMcpPackageUpdateStatus({ checkRegistry: readBooleanArg(preview, "checkRegistry") ?? true });
    return {
      outputText: [
        `包：${status.packageSpec}`,
        `本地版本：${status.currentVersion ?? "-"}`,
        `最新版本：${status.latestVersion ?? "-"}`,
        `本地缓存：${status.cacheExists ? status.cachePath : "不存在"}`,
        status.registryError ? `registry 错误：${status.registryError}` : ""
      ].filter(Boolean).join("\n"),
      data: status as unknown as Record<string, unknown>
    };
  }
  if (preview.actionKind === "terminal_snapshot") {
    const commandId = readTerminalCommandId(preview);
    const snapshot = await runAgentTerminalSnapshot({ commandId, projectId: readStringArg(preview, "projectId") ?? preview.projectId });
    const commandText = `${snapshot.displayCommand ?? snapshot.command} ${(snapshot.displayArgs ?? snapshot.args).join(" ")}`.trim();
    return {
      outputText: [
        `$ ${commandText}`,
        `cwd: ${snapshot.cwd}`,
        `exit: ${snapshot.exitCode ?? "-"} · ${snapshot.durationMs}ms`,
        snapshot.stdout || "<stdout empty>",
        snapshot.stderr ? `[stderr]\n${snapshot.stderr}` : ""
      ].filter(Boolean).join("\n"),
      data: snapshot as unknown as Record<string, unknown>
    };
  }
  if (preview.actionKind === "browser_probe") {
    const url = readStringArg(preview, "url");
    if (!url) throw new Error("浏览器探测需要 url。");
    const probe = await probeAgentBrowserUrl(url);
    return {
      outputText: [
        `URL：${probe.finalUrl ?? probe.requestedUrl}`,
        `状态：${probe.status ? `${probe.status} ${probe.statusText ?? ""}` : probe.ok ? "OK" : "失败"}`,
        `标题：${probe.title ?? "-"}`,
        `类型：${probe.contentType ?? "-"}`,
        probe.error ? `错误：${probe.error}` : ""
      ].filter(Boolean).join("\n"),
      data: probe as unknown as Record<string, unknown>
    };
  }
  throw new Error(`Unsupported agent action kind: ${preview.actionKind}`);
}

export function enrichActionPreviewRaw(actionKind: AgentActionKind, projectId: string | undefined, args: Record<string, unknown>) {
  const project = projectId ? getProject(projectId) : undefined;
  if (!project) return {};
  try {
    if (actionKind === "file_create") return { preview: previewProjectFileCreate(project.rootPath, readCreateWriteInput(args)) };
    if (actionKind === "file_write") return { preview: previewProjectFileWrite(project.rootPath, readCreateWriteInput(args)) };
    if (actionKind === "file_edit") return { preview: previewProjectFileEdit(project.rootPath, readEditInput(args)) };
    if (actionKind === "maker_tool_call" || actionKind === "maker_build") {
      const toolName = actionKind === "maker_build" ? "maker_build_current_directory" : readStringFromRecord(args, "toolName");
      const tool = toolName ? getTool(project.id, toolName) ?? readToolFromToolsJson(toolName) : undefined;
      const toolArguments = readRecordFromArgs(args, "arguments");
      const attachmentRefs = collectMakerAttachmentReferences(toolArguments);
      return tool ? { toolSchema: { name: tool.name, category: tool.category, required: tool.required, inputSchema: tool.inputSchema }, attachmentRefs } : { attachmentRefs };
    }
  } catch (error) {
    return { previewError: error instanceof Error ? error.message : String(error) };
  }
  return {};
}

export function getAllowedMakerToolSchema(projectId: string, toolName: string) {
  ensureAllowedMakerTool(toolName);
  const project = getProject(projectId);
  if (!project) throw new Error(`Project not found: ${projectId}`);
  const tool = getTool(project.id, toolName) ?? readToolFromToolsJson(toolName);
  if (!tool) return undefined;
  return { name: tool.name, category: tool.category, required: tool.required, inputSchema: tool.inputSchema };
}

export function resolveMakerToolReferenceArguments(sessionId: string, args: Record<string, unknown>): Record<string, unknown> {
  const attachments = readSessionAttachmentMap(sessionId);
  return transformMakerToolArgumentRefs(args, (attachmentId) => {
    const attachment = attachments.get(attachmentId);
    if (!attachment) throw new Error(`Agent attachment not found: ${attachmentId}`);
    if (attachment.kind !== "image") throw new Error(`Agent attachment is not an image: ${attachmentId}`);
    const filePath = attachmentFilePath(sessionId, attachment.url);
    const buffer = fs.readFileSync(filePath);
    return `data:${attachment.mimeType};base64,${buffer.toString("base64")}`;
  }) as Record<string, unknown>;
}

function collectMakerAttachmentReferences(value: unknown): Array<{ attachmentId: string }> {
  const refs: Array<{ attachmentId: string }> = [];
  transformMakerToolArgumentRefs(value, (attachmentId) => {
    refs.push({ attachmentId });
    return `agent-attachment://${attachmentId}`;
  });
  return refs;
}

function transformMakerToolArgumentRefs(value: unknown, resolve: (attachmentId: string) => string): unknown {
  if (typeof value === "string") {
    const attachmentId = readAttachmentReferenceId(value);
    return attachmentId ? resolve(attachmentId) : value;
  }
  if (Array.isArray(value)) return value.map((item) => transformMakerToolArgumentRefs(item, resolve));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, transformMakerToolArgumentRefs(item, resolve)]));
  }
  return value;
}

function readAttachmentReferenceId(value: string) {
  const prefix = "agent-attachment://";
  if (!value.startsWith(prefix)) return undefined;
  const attachmentId = value.slice(prefix.length).trim();
  if (!/^[0-9a-fA-F-]{36}$/.test(attachmentId)) throw new Error(`Invalid agent attachment reference: ${value}`);
  return attachmentId;
}

function readSessionAttachmentMap(sessionId: string) {
  const attachments = new Map<string, { id: string; kind: string; mimeType: string; url: string }>();
  for (const message of listAgentMessages(sessionId)) {
    const value = message.metadata.attachments;
    if (!Array.isArray(value)) continue;
    for (const item of value) {
      if (!item || typeof item !== "object") continue;
      const record = item as Record<string, unknown>;
      const id = typeof record.id === "string" ? record.id : "";
      const kind = typeof record.kind === "string" ? record.kind : "";
      const mimeType = typeof record.mimeType === "string" ? record.mimeType : "";
      const url = typeof record.url === "string" ? record.url : "";
      if (id && kind && mimeType && url) attachments.set(id, { id, kind, mimeType, url });
    }
  }
  return attachments;
}

function attachmentFilePath(sessionId: string, url: string) {
  const marker = `/api/agent/sessions/${encodeURIComponent(sessionId)}/attachments/`;
  if (!url.startsWith(marker)) throw new Error(`Unsupported agent attachment URL: ${url}`);
  const diskName = decodeURIComponent(url.slice(marker.length));
  const baseDir = path.resolve(config.dataDir, "agent-attachments", sessionId);
  const resolved = path.resolve(baseDir, diskName);
  if (resolved !== baseDir && resolved.startsWith(`${baseDir}${path.sep}`) && fs.existsSync(resolved)) return resolved;
  throw new Error(`Agent attachment file not found: ${diskName}`);
}

function readStringArg(preview: AgentActionPreviewRecord, key: string) {
  const value = preview.args[key];
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function readBooleanArg(preview: AgentActionPreviewRecord, key: string) {
  const value = preview.args[key];
  return typeof value === "boolean" ? value : undefined;
}

function readNumberArg(preview: AgentActionPreviewRecord, key: string) {
  const value = preview.args[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function readRequiredStringArg(preview: AgentActionPreviewRecord, key: string) {
  const value = readStringArg(preview, key);
  if (!value) throw new Error(`${preview.actionKind} requires ${key}`);
  return value;
}

function readRecordArg(preview: AgentActionPreviewRecord, key: string): Record<string, unknown> {
  const value = preview.args[key];
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function readRecordFromArgs(args: Record<string, unknown>, key: string): Record<string, unknown> {
  const value = args[key];
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function readPreviewProject(preview: AgentActionPreviewRecord) {
  if (!preview.projectId) throw new Error(`${preview.actionKind} requires projectId`);
  const project = getProject(preview.projectId);
  if (!project) throw new Error(`Project not found: ${preview.projectId}`);
  return project;
}

function readAffectedPath(args: Record<string, unknown>) {
  const targetPath = readStringFromRecord(args, "path") ?? readStringFromRecord(args, "directory");
  return targetPath ? [targetPath] : [];
}

function describeFileReadTitle(actionKind: AgentActionKind, args: Record<string, unknown>) {
  if (actionKind === "file_list") return `列出文件：${readStringFromRecord(args, "directory") ?? "."}`;
  if (actionKind === "file_search") return `搜索文件：${readStringFromRecord(args, "query") ?? ""}`;
  return `读取文件：${readStringFromRecord(args, "path") ?? ""}`;
}

function describeFileWriteTitle(actionKind: AgentActionKind, args: Record<string, unknown>) {
  const targetPath = readStringFromRecord(args, "path") ?? "";
  if (actionKind === "file_create") return `新建文件：${targetPath}`;
  if (actionKind === "file_write") return `写入文件：${targetPath}`;
  return `编辑文件：${targetPath}`;
}

function readStringFromRecord(args: Record<string, unknown>, key: string) {
  const value = args[key];
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function readCreateWriteInput(args: Record<string, unknown>) {
  const targetPath = readStringFromRecord(args, "path") ?? "";
  const content = typeof args.content === "string" ? args.content : "";
  return { path: targetPath, content };
}

function readEditInput(args: Record<string, unknown>) {
  const targetPath = readStringFromRecord(args, "path") ?? "";
  const oldText = typeof args.oldText === "string" ? args.oldText : "";
  const newText = typeof args.newText === "string" ? args.newText : "";
  return { path: targetPath, oldText, newText, replaceAll: args.replaceAll === true };
}

function isGenerationToolName(toolName: string) {
  return ["generate_image", "batch_generate_images", "edit_image", "create_video_task", "text_to_music", "create_3d_model_task"].includes(toolName);
}

function ensureAllowedMakerTool(toolName: string) {
  const allowed = new Set([
    "maker_status_lite",
    "maker_build_current_directory",
    "generate_image",
    "batch_generate_images",
    "edit_image",
    "create_video_task",
    "query_video_task",
    "text_to_music",
    "create_3d_model_task",
    "query_3d_model_task"
  ]);
  if (!allowed.has(toolName)) throw new Error(`Maker tool is not allowed for Agent P0: ${toolName}`);
}

function readToolFromToolsJson(toolName: string) {
  const toolsPath = path.join(config.workspaceRoot, "tools.json");
  if (!fs.existsSync(toolsPath)) return undefined;
  const buffer = fs.readFileSync(toolsPath);
  const raw = buffer.toString("utf16le").replace(/^\uFEFF/, "");
  const parsed = JSON.parse(raw) as { tools?: Array<{ name?: unknown; category?: unknown; required?: unknown; inputSchema?: unknown; description?: unknown }> };
  const found = parsed.tools?.find((tool) => tool.name === toolName);
  if (!found || typeof found.name !== "string") return undefined;
  return {
    name: found.name,
    category: typeof found.category === "string" ? found.category as never : "other" as const,
    required: Array.isArray(found.required) ? found.required.filter((item): item is string => typeof item === "string") : [],
    inputSchema: found.inputSchema && typeof found.inputSchema === "object" && !Array.isArray(found.inputSchema) ? found.inputSchema as Record<string, unknown> : { type: "object", properties: {} },
    description: typeof found.description === "string" ? found.description : undefined
  };
}

function readTerminalCommandId(preview: AgentActionPreviewRecord): AgentTerminalSnapshotCommandId {
  const value = readStringArg(preview, "commandId");
  if (value === "workspace_status" || value === "node_version" || value === "npm_version" || value === "git_status" || value === "where_node_npm_npx" || value === "npm_cache_config") return value;
  throw new Error(`Unsupported terminal snapshot commandId: ${String(value)}`);
}
