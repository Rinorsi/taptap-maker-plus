import { performance } from "node:perf_hooks";
import type { AgentMessageRecord } from "../types.js";
import { getAppSetting, setAppSetting } from "../lib/db.js";
import { compressAgentContext, serializeCompressedAgentContext } from "./contextCompressor.js";
import type { AgentProjectInstruction } from "./agentInstructionLoader.js";
import { getMissingOpenAiCompatibleFields, getOpenAiCompatibleConfig } from "./agentRuntimeSettings.js";
import { normalizeOpenAiCompatibleBaseUrl } from "./agentRuntimeUrl.js";
import type { AgentContextSnapshot } from "../types.js";
import type { AgentFirstByteTestResult, AgentModelListResult, AgentReasoningEffort, AgentRuntimeApiProtocol, AgentRuntimeEventSink, AgentRuntimeReply } from "./agentRuntimeTypes.js";
import type { AgentMessageSegmentSummary } from "./sessionRepository.js";

const REQUEST_TIMEOUT_MS = 60_000;
const FIRST_BYTE_TIMEOUT_MS = 45_000;
const MODEL_LIST_TIMEOUT_MS = 10_000;
const RESPONSES_SUFFIX = "/responses";
const CHAT_COMPLETIONS_SUFFIX = "/chat/completions";
const MODELS_SUFFIX = "/models";
const MODEL_LIST_CACHE_SETTING = "taptap.agent.model.modelListCache";

type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

type ChatCompletionChoice = {
  message?: { content?: unknown };
  delta?: { content?: unknown };
};

type ChatCompletionResponse = {
  choices?: ChatCompletionChoice[];
  error?: { message?: unknown };
};

type ResponsesApiResponse = {
  output_text?: unknown;
  output?: Array<{
    type?: unknown;
    content?: Array<{
      type?: unknown;
      text?: unknown;
    }>;
  }>;
  error?: { message?: unknown };
};

type OpenAiStreamChunk = {
  type?: unknown;
  delta?: unknown;
  output_text?: unknown;
  choices?: ChatCompletionChoice[];
  error?: { message?: unknown };
};

type CachedModelList = {
  baseUrl: string;
  models: string[];
  checkedAt: string;
};

function normalizeBaseUrl(baseUrl: string) {
  return normalizeOpenAiCompatibleBaseUrl(baseUrl);
}

function protocolUrl(baseUrl: string, apiProtocol: AgentRuntimeApiProtocol) {
  return `${normalizeBaseUrl(baseUrl)}${apiProtocol === "responses" ? RESPONSES_SUFFIX : CHAT_COMPLETIONS_SUFFIX}`;
}

function modelsUrl(baseUrl: string) {
  return `${normalizeBaseUrl(baseUrl)}${MODELS_SUFFIX}`;
}

function authHeaders(apiKey: string) {
  return {
    "Authorization": `Bearer ${apiKey}`,
    "Content-Type": "application/json"
  };
}

function responseErrorText(status: number, statusText: string, body: string) {
  if (!body) return `${status} ${statusText}`.trim();
  try {
    const parsed = JSON.parse(body) as ChatCompletionResponse;
    const message = parsed.error?.message;
    if (typeof message === "string" && message.trim()) return message.trim();
  } catch {
    // keep raw body below
  }
  const htmlTitle = extractHtmlTitle(body);
  if (htmlTitle) return `${status} ${statusText}: ${htmlTitle}`;
  return `${status} ${statusText}: ${body.slice(0, 500)}`;
}

function htmlResponseText(status: number, statusText: string, body: string, requestUrl: string) {
  const title = extractHtmlTitle(body) || "HTML response";
  return `${status} ${statusText}: 服务返回了网页 HTML（${title}）。当前请求地址：${requestUrl}。请检查 Base URL 是否填写到 OpenAI-compatible API 根路径，通常应以 /v1 结尾；如果服务不支持 Responses，请切到 Chat。`;
}

function extractHtmlTitle(body: string) {
  if (!/^\s*(?:<!doctype\s+html|<html[\s>])/i.test(body)) return "";
  const match = body.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return match?.[1]?.replace(/\s+/g, " ").trim().slice(0, 240) ?? "HTML error response";
}

function isHtmlResponse(body: string, contentType?: string | null) {
  return Boolean(contentType?.toLowerCase().includes("text/html")) || /^\s*(?:<!doctype\s+html|<html[\s>])/i.test(body);
}

function parseJsonResponse<T>(body: string, status: number, statusText: string, requestUrl: string, contentType?: string | null): T {
  if (isHtmlResponse(body, contentType)) {
    throw new Error(htmlResponseText(status, statusText, body, requestUrl));
  }
  try {
    return JSON.parse(body) as T;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`${status} ${statusText}: 服务没有返回有效 JSON（${message}）。当前请求地址：${requestUrl}`);
  }
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number, signal?: AbortSignal) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const abortFromCaller = () => controller.abort(signal?.reason);
  if (signal?.aborted) abortFromCaller();
  else signal?.addEventListener("abort", abortFromCaller, { once: true });
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abortFromCaller);
  }
}

function readModelListCache(baseUrl: string): CachedModelList | undefined {
  const raw = getAppSetting(MODEL_LIST_CACHE_SETTING);
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as Partial<CachedModelList>;
    const normalizedBaseUrl = normalizeBaseUrl(baseUrl);
    if (parsed.baseUrl !== normalizedBaseUrl) return undefined;
    if (!Array.isArray(parsed.models) || !parsed.models.every((model) => typeof model === "string")) return undefined;
    if (typeof parsed.checkedAt !== "string") return undefined;
    return { baseUrl: parsed.baseUrl, models: parsed.models, checkedAt: parsed.checkedAt };
  } catch {
    return undefined;
  }
}

function writeModelListCache(cache: CachedModelList) {
  setAppSetting(MODEL_LIST_CACHE_SETTING, JSON.stringify(cache));
}

export async function listOpenAiCompatibleModels(input: { forceRefresh?: boolean } = {}): Promise<AgentModelListResult> {
  const cfg = getOpenAiCompatibleConfig();
  const checkedAt = new Date().toISOString();
  const normalizedBaseUrl = normalizeBaseUrl(cfg.baseUrl);
  const cached = readModelListCache(cfg.baseUrl);
  if (cached && !input.forceRefresh) {
    return { ok: true, models: cached.models, baseUrl: cfg.baseUrl, checkedAt, cached: true, cacheUpdatedAt: cached.checkedAt };
  }
  const missing = getMissingOpenAiCompatibleFields().filter((item) => !item.includes("模型 ID"));
  if (missing.length) {
    if (cached) return { ok: true, models: cached.models, baseUrl: cfg.baseUrl, checkedAt, cached: true, stale: true, cacheUpdatedAt: cached.checkedAt, error: `缺少配置：${missing.join("、")}` };
    return { ok: false, models: [], baseUrl: cfg.baseUrl, checkedAt, error: `缺少配置：${missing.join("、")}` };
  }
  try {
    const url = modelsUrl(cfg.baseUrl);
    const response = await fetchWithTimeout(url, { method: "GET", headers: authHeaders(cfg.apiKey) }, MODEL_LIST_TIMEOUT_MS);
    const text = await response.text();
    if (!response.ok) {
      if (cached) return { ok: true, models: cached.models, baseUrl: cfg.baseUrl, checkedAt, cached: true, stale: true, cacheUpdatedAt: cached.checkedAt, error: responseErrorText(response.status, response.statusText, text) };
      return { ok: false, models: [], baseUrl: cfg.baseUrl, checkedAt, error: responseErrorText(response.status, response.statusText, text) };
    }
    const parsed = parseJsonResponse<{ data?: Array<{ id?: unknown }>; models?: Array<{ id?: unknown }>; }>(text, response.status, response.statusText, url, response.headers.get("content-type"));
    const rows = Array.isArray(parsed.data) ? parsed.data : Array.isArray(parsed.models) ? parsed.models : [];
    const models = rows.map((item) => item.id).filter((id): id is string => typeof id === "string" && id.trim().length > 0);
    writeModelListCache({ baseUrl: normalizedBaseUrl, models, checkedAt });
    return { ok: true, models, baseUrl: cfg.baseUrl, checkedAt };
  } catch (error) {
    if (cached) return { ok: true, models: cached.models, baseUrl: cfg.baseUrl, checkedAt, cached: true, stale: true, cacheUpdatedAt: cached.checkedAt, error: error instanceof Error ? error.message : String(error) };
    return { ok: false, models: [], baseUrl: cfg.baseUrl, checkedAt, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function testOpenAiCompatibleFirstByte(): Promise<AgentFirstByteTestResult> {
  const cfg = getOpenAiCompatibleConfig();
  const checkedAt = new Date().toISOString();
  const missing = getMissingOpenAiCompatibleFields();
  if (missing.length) {
    return { ok: false, modelId: cfg.modelId, baseUrl: cfg.baseUrl, checkedAt, error: `缺少配置：${missing.join("、")}` };
  }
  const started = performance.now();
  try {
    const url = protocolUrl(cfg.baseUrl, cfg.apiProtocol);
    const response = await fetchWithTimeout(url, {
      method: "POST",
      headers: authHeaders(cfg.apiKey),
      body: JSON.stringify(buildFirstByteRequestBody(cfg.apiProtocol, cfg.modelId, cfg.reasoningEffort))
    }, FIRST_BYTE_TIMEOUT_MS);
    if (!response.ok) {
      const text = await response.text();
      return { ok: false, status: response.status, statusText: response.statusText, modelId: cfg.modelId, baseUrl: cfg.baseUrl, checkedAt, error: responseErrorText(response.status, response.statusText, text) };
    }
    if (!response.body) {
      return { ok: false, status: response.status, statusText: response.statusText, modelId: cfg.modelId, baseUrl: cfg.baseUrl, checkedAt, error: "响应没有可读 stream body" };
    }
    if (response.headers.get("content-type")?.toLowerCase().includes("text/html")) {
      const text = await response.text();
      return { ok: false, status: response.status, statusText: response.statusText, modelId: cfg.modelId, baseUrl: cfg.baseUrl, checkedAt, error: htmlResponseText(response.status, response.statusText, text, url) };
    }
    const reader = response.body.getReader();
    const first = await reader.read();
    reader.cancel().catch(() => undefined);
    const firstByteMs = Math.round(performance.now() - started);
    return { ok: !first.done, firstByteMs, status: response.status, statusText: response.statusText, modelId: cfg.modelId, baseUrl: cfg.baseUrl, checkedAt };
  } catch (error) {
    return { ok: false, modelId: cfg.modelId, baseUrl: cfg.baseUrl, checkedAt, error: error instanceof Error ? error.message : String(error) };
  }
}

export function buildAgentRuntimeSystemPrompt(input: {
  sessionId?: string;
  context: AgentContextSnapshot;
  messages: AgentMessageRecord[];
  conversationSummaries: AgentMessageSegmentSummary[];
  instruction: AgentProjectInstruction;
}) {
  const parts = [
    "你是 TapTap Maker Plus 内置 Agent。回答使用中文，代码标识符保持原文。",
    "当前阶段执行聊天 Agent 最小闭环：选择项目/文件/图片上下文 -> 读证据 -> 动作预览 -> 文件或 Maker MCP 执行 -> 构建日志证据 -> 最终报告。",
    "不要猜测项目字段、路径、工具 schema；不确定时说明需要读取文件或日志。",
    "如果需要新增、修改、读取或搜索文件，只能限定在当前游戏项目 root 内。",
    "副作用动作不能直接假装已执行。需要软件执行时，在回复末尾追加 MAKER_AGENT_ACTIONS JSON 块；后端会自动执行项目文件动作和 maker_build，仅 maker_tool_call 等生成/外部工具保留人工预览确认。",
    "修改文件时必须使用 file_edit、file_write 或 file_create 动作；不要在正文里手写 markdown diff 当作修改结果，真实 diff 由前端根据执行结果展示。",
    "如果用户要求修改文件，本轮回复必须包含 MAKER_AGENT_ACTIONS 文件动作；不要只说“我会执行 file_edit”或“预期 diff”，这种回复会被判定为未执行。",
    "MAKER_AGENT_ACTIONS 支持 actionKind: file_list, file_read, file_search, file_create, file_edit, file_write, maker_tool_call, maker_build。字段必须使用 args，Maker 工具参数必须放在 args.arguments。",
    "示例：MAKER_AGENT_ACTIONS```json\n{\"actions\":[{\"actionKind\":\"file_read\",\"args\":{\"path\":\"src/main.lua\"}}]}\n```",
    `会话 ID: ${input.sessionId ?? "unknown"}`,
    "工具权限：文件读写限制在项目 root；Maker MCP 只允许 tools.json/项目工具表中的白名单工具；构建使用 maker_build_current_directory；联网默认关闭。",
    input.instruction.rootPath ? `当前游戏项目 root: ${input.instruction.rootPath}` : "当前未选择游戏项目 root。",
    input.instruction.agentsMdDetected && input.instruction.content ? `\n当前游戏项目 AGENTS.md：\n${input.instruction.content}` : "\n当前游戏项目未检测到 AGENTS.md。",
    `\n当前 TapTap Maker Plus 分层压缩上下文：\n${serializeCompressedAgentContext(compressAgentContext(input.context, input.messages, input.conversationSummaries))}`
  ];
  return parts.join("\n\n");
}

export function buildAgentRuntimeMessages(input: {
  sessionId?: string;
  context: AgentContextSnapshot;
  instruction: AgentProjectInstruction;
  messages: AgentMessageRecord[];
  conversationSummaries: AgentMessageSegmentSummary[];
}): ChatMessage[] {
  const result: ChatMessage[] = [{ role: "system", content: buildAgentRuntimeSystemPrompt(input) }];
  const recent = input.messages.filter((message) => message.role === "user" || message.role === "assistant").slice(-12);
  for (const message of recent) {
    result.push({ role: message.role, content: formatAgentRuntimeMessageContent(message) });
  }
  return result;
}

function formatAgentRuntimeMessageContent(message: AgentMessageRecord) {
  const attachments = Array.isArray(message.metadata.attachments) ? message.metadata.attachments : [];
  const references = Array.isArray(message.metadata.references) ? message.metadata.references : [];
  const continueSection = formatContinueSourceSection(message.metadata);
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

function formatContinueSourceSection(metadata: Record<string, unknown>) {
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

function buildResponsesInput(input: {
  sessionId?: string;
  context: AgentContextSnapshot;
  instruction: AgentProjectInstruction;
  messages: AgentMessageRecord[];
  conversationSummaries: AgentMessageSegmentSummary[];
}) {
  return buildAgentRuntimeMessages(input).map((message) => ({
    role: message.role,
    content: message.content
  }));
}

function buildFirstByteRequestBody(apiProtocol: AgentRuntimeApiProtocol, modelId: string, reasoningEffort: AgentReasoningEffort) {
  if (apiProtocol === "responses") {
    return {
      model: modelId,
      stream: true,
      max_output_tokens: 16,
      reasoning: { effort: reasoningEffort },
      input: "ping"
    };
  }
  return {
    model: modelId,
    stream: true,
    reasoning_effort: reasoningEffort,
    max_tokens: 16,
    messages: [
      { role: "system", content: "Reply with a short health check." },
      { role: "user", content: "ping" }
    ]
  };
}

function extractResponsesContent(parsed: ResponsesApiResponse) {
  if (typeof parsed.output_text === "string" && parsed.output_text.trim()) return parsed.output_text.trim();
  const parts: string[] = [];
  for (const output of parsed.output ?? []) {
    for (const content of output.content ?? []) {
      if (typeof content.text === "string" && content.text.trim()) parts.push(content.text.trim());
    }
  }
  return parts.join("\n").trim();
}

function extractChatCompletionsContent(parsed: ChatCompletionResponse) {
  return parsed.choices?.map((choice) => choice.message?.content).find((value): value is string => typeof value === "string" && value.trim().length > 0)?.trim() ?? "";
}

export async function runOpenAiCompatibleChat(input: {
  sessionId: string;
  context: AgentContextSnapshot;
  messages: AgentMessageRecord[];
  conversationSummaries: AgentMessageSegmentSummary[];
  instruction: AgentProjectInstruction;
  signal?: AbortSignal;
  onEvent?: AgentRuntimeEventSink;
}): Promise<AgentRuntimeReply> {
  const cfg = getOpenAiCompatibleConfig();
  const missing = getMissingOpenAiCompatibleFields();
  if (missing.length) {
    return {
      content: [
        "Agent 模型还没有配置完整，暂时无法调用真实模型。",
        "缺少：" + missing.join("、"),
        "请到 设置 -> 运行时 -> AI 智能助手 填入 API Base URL、API Key、模型 ID，并选择 /v1/responses 或 /v1/chat/completions，然后先测试模型列表/首字节。"
      ].join("\n"),
      metadata: { runtime: "openai-compatible", ready: false, missing }
    };
  }
  const url = protocolUrl(cfg.baseUrl, cfg.apiProtocol);
  input.onEvent?.({ type: "status", state: "thinking", verb: "Thinking" });
  const body = cfg.apiProtocol === "responses" ? {
    model: cfg.modelId,
    stream: Boolean(input.onEvent),
    reasoning: { effort: cfg.reasoningEffort },
    input: buildResponsesInput(input)
  } : {
    model: cfg.modelId,
    stream: Boolean(input.onEvent),
    reasoning_effort: cfg.reasoningEffort,
    messages: buildAgentRuntimeMessages(input),
    temperature: 0.2
  };
  const response = await fetchWithTimeout(url, {
    method: "POST",
    headers: authHeaders(cfg.apiKey),
    body: JSON.stringify(body)
  }, REQUEST_TIMEOUT_MS, input.signal);
  if (!response.ok) {
    const text = await response.text();
    throw new Error(responseErrorText(response.status, response.statusText, text));
  }
  if (input.onEvent && response.body && !isHtmlResponse("", response.headers.get("content-type"))) {
    const content = await readOpenAiCompatibleStream(response.body, input.onEvent);
    if (content.trim()) {
      return {
        content: content.trim(),
        metadata: openAiCompatibleRuntimeMetadata(input, cfg)
      };
    }
    throw new Error("模型 stream 没有返回文本 delta。");
  }
  const text = await response.text();
  const parsed = parseJsonResponse<ChatCompletionResponse | ResponsesApiResponse>(text, response.status, response.statusText, url, response.headers.get("content-type"));
  const content = cfg.apiProtocol === "responses" ? extractResponsesContent(parsed as ResponsesApiResponse) : extractChatCompletionsContent(parsed as ChatCompletionResponse);
  if (!content) throw new Error(cfg.apiProtocol === "responses" ? "模型响应中没有 output_text 或 output[].content[].text" : "模型响应中没有 choices[0].message.content");
  return {
    content,
    metadata: openAiCompatibleRuntimeMetadata(input, cfg)
  };
}

async function readOpenAiCompatibleStream(body: ReadableStream<Uint8Array>, onEvent: AgentRuntimeEventSink) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let content = "";
  await onEvent({ type: "status", state: "streaming" });
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split(/\r?\n\r?\n/);
    buffer = parts.pop() ?? "";
    for (const part of parts) {
      for (const data of readSseDataLines(part)) {
        if (data === "[DONE]") continue;
        const delta = parseOpenAiCompatibleStreamDelta(data);
        if (!delta) continue;
        content += delta;
        await onEvent({ type: "content_delta", text: delta });
      }
    }
  }
  if (buffer.trim()) {
    for (const data of readSseDataLines(buffer)) {
      if (data === "[DONE]") continue;
      const delta = parseOpenAiCompatibleStreamDelta(data);
      if (!delta) continue;
      content += delta;
      await onEvent({ type: "content_delta", text: delta });
    }
  }
  await onEvent({ type: "status", state: "idle" });
  return content;
}

function readSseDataLines(chunk: string) {
  return chunk
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice("data:".length).trim())
    .filter(Boolean);
}

function parseOpenAiCompatibleStreamDelta(data: string) {
  let parsed: OpenAiStreamChunk;
  try {
    parsed = JSON.parse(data) as OpenAiStreamChunk;
  } catch {
    return "";
  }
  const errorMessage = parsed.error?.message;
  if (typeof errorMessage === "string" && errorMessage.trim()) throw new Error(errorMessage.trim());
  if (typeof parsed.delta === "string") return parsed.delta;
  if (typeof parsed.output_text === "string") return parsed.output_text;
  const eventType = typeof parsed.type === "string" ? parsed.type : "";
  if (eventType.endsWith(".delta") && typeof parsed.delta === "string") return parsed.delta;
  const choiceDelta = parsed.choices?.map((choice) => choice.delta?.content).find((value): value is string => typeof value === "string");
  return choiceDelta ?? "";
}

function openAiCompatibleRuntimeMetadata(input: {
  sessionId: string;
  instruction: AgentProjectInstruction;
}, cfg: ReturnType<typeof getOpenAiCompatibleConfig>) {
  return {
    runtime: "openai-compatible",
    sessionId: input.sessionId,
    apiProtocol: cfg.apiProtocol,
    modelId: cfg.modelId,
    baseUrl: normalizeBaseUrl(cfg.baseUrl),
    reasoningEffort: cfg.reasoningEffort,
    projectRoot: input.instruction.rootPath,
    agentsMdDetected: input.instruction.agentsMdDetected
  };
}
