import { performance } from "node:perf_hooks";
import type { AgentMessageRecord } from "../types.js";
import { compressAgentContext, serializeCompressedAgentContext } from "./contextCompressor.js";
import type { AgentProjectInstruction } from "./agentInstructionLoader.js";
import { getMissingOpenAiCompatibleFields, getOpenAiCompatibleConfig } from "./agentRuntimeSettings.js";
import type { AgentContextSnapshot } from "../types.js";
import type { AgentFirstByteTestResult, AgentModelListResult, AgentRuntimeApiProtocol, AgentRuntimeReply } from "./agentRuntimeTypes.js";
import type { AgentMessageSegmentSummary } from "./sessionRepository.js";

const REQUEST_TIMEOUT_MS = 60_000;
const FIRST_BYTE_TIMEOUT_MS = 45_000;
const RESPONSES_SUFFIX = "/responses";
const CHAT_COMPLETIONS_SUFFIX = "/chat/completions";
const MODELS_SUFFIX = "/models";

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

function normalizeBaseUrl(baseUrl: string) {
  let value = baseUrl.trim().replace(/\/+$/, "");
  if (value.endsWith(CHAT_COMPLETIONS_SUFFIX)) value = value.slice(0, -CHAT_COMPLETIONS_SUFFIX.length);
  if (value.endsWith(RESPONSES_SUFFIX)) value = value.slice(0, -RESPONSES_SUFFIX.length);
  return value;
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
  return `${status} ${statusText}: ${body.slice(0, 500)}`;
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

export async function listOpenAiCompatibleModels(): Promise<AgentModelListResult> {
  const cfg = getOpenAiCompatibleConfig();
  const checkedAt = new Date().toISOString();
  const missing = getMissingOpenAiCompatibleFields().filter((item) => !item.includes("模型 ID"));
  if (missing.length) {
    return { ok: false, models: [], baseUrl: cfg.baseUrl, checkedAt, error: `缺少配置：${missing.join("、")}` };
  }
  try {
    const response = await fetchWithTimeout(modelsUrl(cfg.baseUrl), { method: "GET", headers: authHeaders(cfg.apiKey) }, REQUEST_TIMEOUT_MS);
    const text = await response.text();
    if (!response.ok) {
      return { ok: false, models: [], baseUrl: cfg.baseUrl, checkedAt, error: responseErrorText(response.status, response.statusText, text) };
    }
    const parsed = JSON.parse(text) as { data?: Array<{ id?: unknown }>; models?: Array<{ id?: unknown }>; };
    const rows = Array.isArray(parsed.data) ? parsed.data : Array.isArray(parsed.models) ? parsed.models : [];
    const models = rows.map((item) => item.id).filter((id): id is string => typeof id === "string" && id.trim().length > 0);
    return { ok: true, models, baseUrl: cfg.baseUrl, checkedAt };
  } catch (error) {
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
    const response = await fetchWithTimeout(protocolUrl(cfg.baseUrl, cfg.apiProtocol), {
      method: "POST",
      headers: authHeaders(cfg.apiKey),
      body: JSON.stringify(buildFirstByteRequestBody(cfg.apiProtocol, cfg.modelId))
    }, FIRST_BYTE_TIMEOUT_MS);
    if (!response.ok) {
      const text = await response.text();
      return { ok: false, status: response.status, statusText: response.statusText, modelId: cfg.modelId, baseUrl: cfg.baseUrl, checkedAt, error: responseErrorText(response.status, response.statusText, text) };
    }
    if (!response.body) {
      return { ok: false, status: response.status, statusText: response.statusText, modelId: cfg.modelId, baseUrl: cfg.baseUrl, checkedAt, error: "响应没有可读 stream body" };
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

function buildSystemPrompt(input: {
  context: AgentContextSnapshot;
  messages: AgentMessageRecord[];
  conversationSummaries: AgentMessageSegmentSummary[];
  instruction: AgentProjectInstruction;
}) {
  const parts = [
    "你是 TapTap Maker Plus 内置 Agent。回答使用中文，代码标识符保持原文。",
    "当前阶段只做对话和项目内文件/代码协助，不做 canvas，不改 WebView 预览。",
    "不要猜测项目字段、路径、工具 schema；不确定时说明需要读取文件或日志。",
    "如果需要建议文件改动，优先限定在当前游戏项目 root 内。",
    input.instruction.rootPath ? `当前游戏项目 root: ${input.instruction.rootPath}` : "当前未选择游戏项目 root。",
    input.instruction.agentsMdDetected && input.instruction.content ? `\n当前游戏项目 AGENTS.md：\n${input.instruction.content}` : "\n当前游戏项目未检测到 AGENTS.md。",
    `\n当前 TapTap Maker Plus 分层压缩上下文：\n${serializeCompressedAgentContext(compressAgentContext(input.context, input.messages, input.conversationSummaries))}`
  ];
  return parts.join("\n\n");
}

function buildMessages(input: {
  context: AgentContextSnapshot;
  instruction: AgentProjectInstruction;
  messages: AgentMessageRecord[];
  conversationSummaries: AgentMessageSegmentSummary[];
}): ChatMessage[] {
  const result: ChatMessage[] = [{ role: "system", content: buildSystemPrompt(input) }];
  const recent = input.messages.filter((message) => message.role === "user" || message.role === "assistant").slice(-12);
  for (const message of recent) {
    result.push({ role: message.role, content: message.content });
  }
  return result;
}

function buildResponsesInput(input: {
  context: AgentContextSnapshot;
  instruction: AgentProjectInstruction;
  messages: AgentMessageRecord[];
  conversationSummaries: AgentMessageSegmentSummary[];
}) {
  return buildMessages(input).map((message) => ({
    role: message.role,
    content: message.content
  }));
}

function buildFirstByteRequestBody(apiProtocol: AgentRuntimeApiProtocol, modelId: string) {
  if (apiProtocol === "responses") {
    return {
      model: modelId,
      stream: true,
      max_output_tokens: 16,
      input: "ping"
    };
  }
  return {
    model: modelId,
    stream: true,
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
  context: AgentContextSnapshot;
  messages: AgentMessageRecord[];
  conversationSummaries: AgentMessageSegmentSummary[];
  instruction: AgentProjectInstruction;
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
  const response = await fetchWithTimeout(protocolUrl(cfg.baseUrl, cfg.apiProtocol), {
    method: "POST",
    headers: authHeaders(cfg.apiKey),
    body: JSON.stringify(cfg.apiProtocol === "responses" ? {
      model: cfg.modelId,
      stream: false,
      input: buildResponsesInput(input)
    } : {
      model: cfg.modelId,
      stream: false,
      messages: buildMessages(input),
      temperature: 0.2
    })
  }, REQUEST_TIMEOUT_MS);
  const text = await response.text();
  if (!response.ok) {
    throw new Error(responseErrorText(response.status, response.statusText, text));
  }
  const parsed = JSON.parse(text) as ChatCompletionResponse | ResponsesApiResponse;
  const content = cfg.apiProtocol === "responses" ? extractResponsesContent(parsed as ResponsesApiResponse) : extractChatCompletionsContent(parsed as ChatCompletionResponse);
  if (!content) throw new Error(cfg.apiProtocol === "responses" ? "模型响应中没有 output_text 或 output[].content[].text" : "模型响应中没有 choices[0].message.content");
  return {
    content,
    metadata: {
      runtime: "openai-compatible",
      apiProtocol: cfg.apiProtocol,
      modelId: cfg.modelId,
      baseUrl: normalizeBaseUrl(cfg.baseUrl),
      reasoningEffort: cfg.reasoningEffort,
      projectRoot: input.instruction.rootPath,
      agentsMdDetected: input.instruction.agentsMdDetected
    }
  };
}
