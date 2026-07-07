import type { AgentMessageRecord } from "../types.js";
import { getMissingOpenAiCompatibleFields, getOpenAiCompatibleConfig } from "./agentRuntimeSettings.js";
import type { AgentProjectInstruction } from "./agentInstructionLoader.js";
import type { AgentContextSnapshot } from "../types.js";
import type { AgentFirstByteTestResult, AgentModelListResult, AgentRuntimeEventSink, AgentRuntimeReply } from "./agentRuntimeTypes.js";
import type { AgentMessageSegmentSummary } from "./sessionRepository.js";
import { buildAgentRuntimeMessages, buildAgentRuntimeSystemPrompt } from "./openaiCompatibleProvider.js";

const REQUEST_TIMEOUT_MS = 60_000;
const FIRST_BYTE_TIMEOUT_MS = 45_000;
const MODEL_LIST_TIMEOUT_MS = 10_000;
const ANTHROPIC_VERSION = "2023-06-01";
const MESSAGES_SUFFIX = "/messages";
const MODELS_SUFFIX = "/models";

type AnthropicMessage = {
  role: "user" | "assistant";
  content: string;
};

type AnthropicMessageResponse = {
  content?: Array<{ type?: unknown; text?: unknown }>;
  error?: { message?: unknown };
};

function normalizeAnthropicBaseUrl(baseUrl: string) {
  let value = baseUrl.trim().replace(/\/+$/, "");
  if (value.endsWith(MESSAGES_SUFFIX)) value = value.slice(0, -MESSAGES_SUFFIX.length);
  if (value.endsWith(MODELS_SUFFIX)) value = value.slice(0, -MODELS_SUFFIX.length);
  if (!value) return "https://api.anthropic.com/v1";
  if (!value.endsWith("/v1")) value = `${value}/v1`;
  return value;
}

function anthropicUrl(baseUrl: string, suffix: string) {
  return `${normalizeAnthropicBaseUrl(baseUrl)}${suffix}`;
}

function anthropicHeaders(apiKey: string) {
  return {
    "x-api-key": apiKey,
    "anthropic-version": ANTHROPIC_VERSION,
    "Content-Type": "application/json"
  };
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

function responseErrorText(status: number, statusText: string, body: string) {
  if (!body) return `${status} ${statusText}`.trim();
  if (isHtmlResponse(body)) return `${status} ${statusText}: 服务返回了网页 HTML，请检查 Base URL 是否应填写到 Anthropic 兼容接口根路径，例如 https://example.com/v1。`;
  try {
    const parsed = JSON.parse(body) as AnthropicMessageResponse;
    const message = parsed.error?.message;
    if (typeof message === "string" && message.trim()) return message.trim();
  } catch {
    // keep raw body below
  }
  return `${status} ${statusText}: ${body.slice(0, 500)}`;
}

function isHtmlResponse(body: string) {
  return /^\s*(?:<!doctype\s+html|<html[\s>])/i.test(body);
}

function parseJsonResponse<T>(body: string, baseUrl: string): T {
  if (isHtmlResponse(body)) {
    throw new Error(`服务返回了网页 HTML，当前请求地址由 ${normalizeAnthropicBaseUrl(baseUrl)} 拼接而来；请把 Base URL 改成中转站的 Anthropic API 根路径，通常应以 /v1 结尾。`);
  }
  return JSON.parse(body) as T;
}

function extractAnthropicContent(parsed: AnthropicMessageResponse) {
  return parsed.content
    ?.map((part) => part.text)
    .filter((text): text is string => typeof text === "string" && text.trim().length > 0)
    .join("\n")
    .trim() ?? "";
}

function buildAnthropicMessages(input: {
  sessionId?: string;
  context: AgentContextSnapshot;
  instruction: AgentProjectInstruction;
  messages: AgentMessageRecord[];
  conversationSummaries: AgentMessageSegmentSummary[];
}): AnthropicMessage[] {
  return buildAgentRuntimeMessages(input)
    .filter((message): message is AnthropicMessage => message.role === "user" || message.role === "assistant")
    .map((message) => ({ role: message.role, content: message.content }));
}

function buildAnthropicRequestBody(input: {
  sessionId?: string;
  context: AgentContextSnapshot;
  instruction: AgentProjectInstruction;
  messages: AgentMessageRecord[];
  conversationSummaries: AgentMessageSegmentSummary[];
}) {
  const cfg = getOpenAiCompatibleConfig();
  return {
    model: cfg.modelId,
    max_tokens: 2048,
    temperature: 0.2,
    system: buildAgentRuntimeSystemPrompt(input),
    messages: buildAnthropicMessages(input)
  };
}

export async function listAnthropicModels(input: { forceRefresh?: boolean } = {}): Promise<AgentModelListResult> {
  void input;
  const cfg = getOpenAiCompatibleConfig();
  const checkedAt = new Date().toISOString();
  const missing = getMissingOpenAiCompatibleFields().filter((item) => !item.includes("模型 ID"));
  if (missing.length) {
    return { ok: false, models: [], baseUrl: cfg.baseUrl, checkedAt, error: `缺少配置：${missing.join("、")}` };
  }
  try {
    const response = await fetchWithTimeout(anthropicUrl(cfg.baseUrl, MODELS_SUFFIX), {
      method: "GET",
      headers: anthropicHeaders(cfg.apiKey)
    }, MODEL_LIST_TIMEOUT_MS);
    const text = await response.text();
    if (!response.ok) {
      return { ok: false, models: [], baseUrl: cfg.baseUrl, checkedAt, error: responseErrorText(response.status, response.statusText, text) };
    }
    const parsed = parseJsonResponse<{ data?: Array<{ id?: unknown }> }>(text, cfg.baseUrl);
    const models = (parsed.data ?? [])
      .map((item) => item.id)
      .filter((id): id is string => typeof id === "string" && id.trim().length > 0);
    return { ok: true, models, baseUrl: cfg.baseUrl, checkedAt };
  } catch (error) {
    return { ok: false, models: [], baseUrl: cfg.baseUrl, checkedAt, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function testAnthropicFirstByte(): Promise<AgentFirstByteTestResult> {
  const cfg = getOpenAiCompatibleConfig();
  const checkedAt = new Date().toISOString();
  const missing = getMissingOpenAiCompatibleFields();
  if (missing.length) {
    return { ok: false, modelId: cfg.modelId, baseUrl: cfg.baseUrl, checkedAt, error: `缺少配置：${missing.join("、")}` };
  }
  const started = performance.now();
  try {
    const response = await fetchWithTimeout(anthropicUrl(cfg.baseUrl, MESSAGES_SUFFIX), {
      method: "POST",
      headers: anthropicHeaders(cfg.apiKey),
      body: JSON.stringify({
        model: cfg.modelId,
        max_tokens: 16,
        messages: [{ role: "user", content: "ping" }]
      })
    }, FIRST_BYTE_TIMEOUT_MS);
    const firstByteMs = Math.round(performance.now() - started);
    const text = await response.text();
    if (!response.ok) {
      return { ok: false, status: response.status, statusText: response.statusText, modelId: cfg.modelId, baseUrl: cfg.baseUrl, checkedAt, error: responseErrorText(response.status, response.statusText, text) };
    }
    return { ok: true, firstByteMs, status: response.status, statusText: response.statusText, modelId: cfg.modelId, baseUrl: cfg.baseUrl, checkedAt };
  } catch (error) {
    return { ok: false, modelId: cfg.modelId, baseUrl: cfg.baseUrl, checkedAt, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function runAnthropicChat(input: {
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
        "Anthropic 模型还没有配置完整，暂时无法调用真实模型。",
        "缺少：" + missing.join("、"),
        "请到 设置 -> 接入模型 填入 Anthropic Base URL、API Key、模型 ID，然后先测试模型列表/首字节。"
      ].join("\n"),
      metadata: { runtime: "anthropic", ready: false, missing }
    };
  }
  input.onEvent?.({ type: "status", state: "thinking", verb: "Thinking" });
  const response = await fetchWithTimeout(anthropicUrl(cfg.baseUrl, MESSAGES_SUFFIX), {
    method: "POST",
    headers: anthropicHeaders(cfg.apiKey),
    body: JSON.stringify(buildAnthropicRequestBody(input))
  }, REQUEST_TIMEOUT_MS, input.signal);
  const text = await response.text();
  if (!response.ok) {
    throw new Error(responseErrorText(response.status, response.statusText, text));
  }
  const parsed = parseJsonResponse<AnthropicMessageResponse>(text, cfg.baseUrl);
  const content = extractAnthropicContent(parsed);
  if (!content) throw new Error("Anthropic 响应中没有 content[].text");
  return {
    content,
    metadata: {
      runtime: "anthropic",
      sessionId: input.sessionId,
      modelId: cfg.modelId,
      baseUrl: normalizeAnthropicBaseUrl(cfg.baseUrl),
      reasoningEffort: cfg.reasoningEffort,
      projectRoot: input.instruction.rootPath,
      agentsMdDetected: input.instruction.agentsMdDetected
    }
  };
}
