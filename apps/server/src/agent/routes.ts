import type { FastifyInstance } from "fastify";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { config } from "../lib/config.js";
import { buildAgentContext } from "./contextBuilder.js";
import { probeAgentBrowserUrl } from "./browserProbe.js";
import { readAgentGitDiffSnapshot } from "./gitDiffSnapshot.js";
import {
  appendUserAgentMessage,
  createAgentSessionAction,
  decideAgentSessionActionPreview,
  executeAgentSessionAction,
  getAgentControlSurface,
  readAgentSession,
  readCompressedAgentContext,
  removeAgentSession,
  reviseAgentSession,
  startAgentSession
} from "./sessionStore.js";
import { runAgentTerminalSnapshot } from "./terminalSnapshot.js";
import { getAgentRuntimeSettings, saveAgentRuntimeSettings } from "./agentRuntimeSettings.js";
import { getAgentRuntimeStatus } from "./agentRuntimeStatus.js";
import { listAnthropicModels, testAnthropicFirstByte } from "./anthropicProvider.js";
import { listOpenAiCompatibleModels, testOpenAiCompatibleFirstByte } from "./openaiCompatibleProvider.js";
import { setupBundledCodexCli } from "./codexRuntimeBridge.js";
import { getAgentSession as getAgentSessionRecord, listAgentMessageIndex, listAgentMessagesPage } from "./sessionRepository.js";
import { createAgentTeam, deleteAgentTeam, getAgentTeam, listAgentTeams } from "./teamStore.js";
import { subscribeAgentSessionEvents } from "./sessionEvents.js";
import { agentRuntimeSessionManager } from "./agentRuntimeSessionManager.js";

const agentContextQuerySchema = z.object({
  projectId: z.string().min(1).optional(),
  activeTab: z.enum(["status", "tools", "gameLogs", "logs", "errors"]).optional(),
  selectionType: z.enum(["project", "tool", "task", "asset"]).optional(),
  projectSelectionId: z.string().min(1).optional(),
  toolName: z.string().min(1).optional(),
  taskId: z.string().min(1).optional(),
  assetRelativePath: z.string().min(1).optional()
});

const agentModeSchema = z.enum(["observe", "draft", "execute"]);

const agentSessionCreateSchema = z.object({
  title: z.string().min(1).max(120).optional(),
  mode: agentModeSchema.default("observe"),
  projectId: z.string().min(1).optional()
});

const agentSessionUpdateSchema = z.object({
  title: z.string().min(1).max(120).optional(),
  mode: agentModeSchema.optional(),
  projectId: z.string().min(1).nullable().optional()
});

const agentMessageAttachmentSchema = z.object({
  fileName: z.string().min(1).max(180),
  mimeType: z.string().max(120).default("application/octet-stream"),
  sizeBytes: z.number().int().min(0).max(64 * 1024 * 1024).default(0),
  dataUrl: z.string().min(1).optional(),
  path: z.string().min(1).max(2000).optional()
}).refine((attachment) => Boolean(attachment.dataUrl || attachment.path), {
  message: "attachment must include dataUrl or path",
  path: ["dataUrl"]
});

const agentMessageReferencePayloadSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("project"), projectId: z.string().min(1), name: z.string().min(1), rootPath: z.string().min(1) }),
  z.object({ kind: z.literal("tool"), toolName: z.string().min(1), category: z.string().min(1), required: z.array(z.string()) }),
  z.object({ kind: z.literal("asset"), assetId: z.string().min(1), projectId: z.string().min(1), relativePath: z.string().min(1), absolutePath: z.string().min(1), assetType: z.string().min(1) }),
  z.object({ kind: z.literal("task"), taskId: z.string().min(1), projectId: z.string().min(1), toolName: z.string().min(1), status: z.string().min(1) }),
  z.object({ kind: z.literal("build-log"), projectId: z.string().min(1), relativePath: z.string().min(1), name: z.string().min(1) }),
  z.object({ kind: z.literal("runtime-log"), projectId: z.string().min(1), relativePath: z.string().min(1), name: z.string().min(1) }),
  z.object({ kind: z.literal("preview"), projectId: z.string().min(1).optional(), active: z.boolean(), hidden: z.boolean(), muted: z.boolean() }),
  z.object({ kind: z.literal("knowledge"), docId: z.string().min(1), title: z.string().min(1), relativePath: z.string().min(1), category: z.string().min(1), summary: z.string().max(1000), referenceOnly: z.literal(true) })
]);

const agentMessageReferenceSchema = z.object({
  id: z.string().min(1).max(240),
  kind: z.enum(["project", "tool", "asset", "task", "build-log", "runtime-log", "preview", "knowledge"]),
  label: z.string().min(1).max(240),
  detail: z.string().max(1000),
  insertText: z.string().min(1).max(500),
  payload: agentMessageReferencePayloadSchema
}).refine((reference) => reference.kind === reference.payload.kind, {
  message: "reference kind must match payload kind",
  path: ["payload", "kind"]
});

const agentMessageCreateSchema = z.object({
  content: z.string().min(1).max(20000),
  projectId: z.string().min(1).optional(),
  attachments: z.array(agentMessageAttachmentSchema).max(8).optional(),
  attachmentSourceMessageId: z.string().min(1).optional(),
  continueSourceMessageId: z.string().min(1).optional(),
  replaceFromMessageId: z.string().min(1).optional(),
  references: z.array(agentMessageReferenceSchema).max(24).optional(),
  page: z.object({
    activeTab: z.enum(["status", "tools", "gameLogs", "logs", "errors"]).optional(),
    selection: z.union([
      z.object({ type: z.literal("project"), projectId: z.string().min(1) }),
      z.object({ type: z.literal("tool"), toolName: z.string().min(1) }),
      z.object({ type: z.literal("task"), taskId: z.string().min(1) }),
      z.object({ type: z.literal("asset"), relativePath: z.string().min(1) })
    ]).optional(),
    preview: z.object({
      active: z.boolean(),
      hidden: z.boolean(),
      muted: z.boolean(),
      projectId: z.string().min(1).optional()
    }).optional()
  }).optional()
});

const agentMessagesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(500).optional(),
  beforeCreatedAt: z.string().min(1).optional(),
  beforeId: z.string().min(1).optional(),
  afterCreatedAt: z.string().min(1).optional(),
  afterId: z.string().min(1).optional(),
  anchorMessageId: z.string().min(1).optional(),
  turnIndex: z.coerce.number().int().min(1).optional()
});

const agentMessageIndexQuerySchema = z.object({
  maxEntries: z.coerce.number().int().min(20).max(500).optional()
});

const agentTerminalSnapshotSchema = z.object({
  commandId: z.enum(["workspace_status", "node_version", "npm_version", "git_status", "where_node_npm_npx", "npm_cache_config"]),
  projectId: z.string().min(1).optional()
});

const agentBrowserProbeSchema = z.object({
  url: z.string().url()
});

const agentGitDiffQuerySchema = z.object({
  scope: z.enum(["workspace", "project"]).optional(),
  projectId: z.string().min(1).optional()
});

const agentActionDecisionSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  reason: z.string().max(1000).optional()
});

const agentActionCreateSchema = z.object({
  actionKind: z.enum([
    "refresh_tools",
    "create_diagnostic_bundle",
    "mcp_package_status",
    "terminal_snapshot",
    "browser_probe",
    "file_list",
    "file_read",
    "file_search",
    "file_create",
    "file_edit",
    "file_write",
    "maker_tool_call",
    "maker_build"
  ]),
  projectId: z.string().min(1).optional(),
  args: z.record(z.string(), z.unknown()).optional()
});
const agentRuntimeSettingsSchema = z.object({
  provider: z.enum(["openai-compatible", "anthropic", "codex-cli"]).optional(),
  apiProtocol: z.enum(["responses", "chat-completions"]).optional(),
  baseUrl: z.string().max(1000).optional(),
  modelId: z.string().max(240).optional(),
  reasoningEffort: z.enum(["low", "medium", "high", "xhigh"]).optional(),
  apiKey: z.string().max(4000).optional(),
  clearApiKey: z.boolean().optional()
});

const agentRuntimeProjectSchema = z.object({
  projectId: z.string().min(1).optional()
});

const agentRuntimeModelsSchema = z.object({
  forceRefresh: z.boolean().optional()
});

const agentTeamCreateSchema = z.object({
  teamName: z.string().min(1).max(120),
  description: z.string().max(1000).optional(),
  agentType: z.string().min(1).max(120).optional(),
  leadSessionId: z.string().min(1).max(240).optional()
});

const agentRuntimeSessionSpawnSchema = z.object({
  sessionId: z.string().min(1).optional(),
  title: z.string().min(1).max(120).optional(),
  mode: agentModeSchema.optional(),
  projectId: z.string().min(1).optional()
});

const agentRuntimeSessionInputSchema = z.object({
  content: z.string().min(1).max(20000),
  projectId: z.string().min(1).optional(),
  attachments: z.array(agentMessageAttachmentSchema).max(8).optional(),
  references: z.array(agentMessageReferenceSchema).max(24).optional(),
  page: agentMessageCreateSchema.shape.page.optional()
});

const agentRuntimeControlResponseSchema = z.object({
  requestId: z.string().min(1),
  allow: z.boolean(),
  input: z.record(z.string(), z.unknown()).optional(),
  messageId: z.string().min(1).optional(),
  toolName: z.string().min(1).optional(),
  toolUseId: z.string().min(1).optional()
});

function pageStateFromQuery(query: z.infer<typeof agentContextQuerySchema>) {
  const page = {
    activeTab: query.activeTab,
    selection: undefined as ReturnType<typeof buildAgentContext>["page"]["selection"]
  };
  if (query.selectionType === "project" && query.projectSelectionId) {
    page.selection = { type: "project", projectId: query.projectSelectionId };
  }
  if (query.selectionType === "tool" && query.toolName) {
    page.selection = { type: "tool", toolName: query.toolName };
  }
  if (query.selectionType === "task" && query.taskId) {
    page.selection = { type: "task", taskId: query.taskId };
  }
  if (query.selectionType === "asset" && query.assetRelativePath) {
    page.selection = { type: "asset", relativePath: query.assetRelativePath };
  }
  return page;
}

export function registerAgentRoutes(app: FastifyInstance) {
  app.get<{ Querystring: unknown }>("/api/agent/context", async (request, reply) => {
    const parsed = agentContextQuerySchema.safeParse(request.query ?? {});
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    return { context: buildAgentContext({ projectId: parsed.data.projectId, page: pageStateFromQuery(parsed.data) }) };
  });

  app.get<{ Querystring: unknown }>("/api/agent/runtime/status", async (request, reply) => {
    const parsed = agentRuntimeProjectSchema.safeParse(request.query ?? {});
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    return { status: await getAgentRuntimeStatus(parsed.data.projectId) };
  });

  app.post<{ Body: unknown }>("/api/agent/runtime/check", async (request, reply) => {
    const parsed = agentRuntimeProjectSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    return { status: await getAgentRuntimeStatus(parsed.data.projectId) };
  });

  app.get("/api/agent/runtime/settings", async () => ({ settings: getAgentRuntimeSettings() }));

  app.put<{ Body: unknown }>("/api/agent/runtime/settings", async (request, reply) => {
    const parsed = agentRuntimeSettingsSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    return { settings: saveAgentRuntimeSettings(parsed.data), status: await getAgentRuntimeStatus() };
  });

  app.post<{ Body: unknown }>("/api/agent/runtime/models", async (request, reply) => {
    const parsed = agentRuntimeModelsSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const settings = getAgentRuntimeSettings();
    if (settings.provider === "anthropic") return { result: await listAnthropicModels({ forceRefresh: parsed.data.forceRefresh }) };
    return { result: await listOpenAiCompatibleModels({ forceRefresh: parsed.data.forceRefresh }) };
  });

  app.post("/api/agent/runtime/test-first-byte", async () => {
    const settings = getAgentRuntimeSettings();
    return { result: settings.provider === "anthropic" ? await testAnthropicFirstByte() : await testOpenAiCompatibleFirstByte() };
  });

  app.post("/api/agent/runtime/open-setup", async () => ({ result: await setupBundledCodexCli(), status: await getAgentRuntimeStatus() }));
  app.get("/api/agent/teams", async () => ({ teams: listAgentTeams() }));

  app.post<{ Body: unknown }>("/api/agent/teams", async (request, reply) => {
    const parsed = agentTeamCreateSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    return { team: createAgentTeam(parsed.data) };
  });

  app.get<{ Params: { teamName: string } }>("/api/agent/teams/:teamName", async (request, reply) => {
    const team = getAgentTeam(request.params.teamName);
    if (!team) return reply.code(404).send({ error: `Agent team not found: ${request.params.teamName}` });
    return { team };
  });

  app.delete<{ Params: { teamName: string } }>("/api/agent/teams/:teamName", async (request, reply) => {
    const team = deleteAgentTeam(request.params.teamName);
    if (!team) return reply.code(404).send({ error: `Agent team not found: ${request.params.teamName}` });
    return { ok: true, team, teams: listAgentTeams() };
  });

  app.post<{ Body: unknown }>("/api/agent/runtime-sessions", async (request, reply) => {
    const parsed = agentRuntimeSessionSpawnSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    return agentRuntimeSessionManager.spawn(parsed.data);
  });

  app.post<{ Params: { runtimeSessionId: string }; Body: unknown }>("/api/agent/runtime-sessions/:runtimeSessionId/input", async (request, reply) => {
    const parsed = agentRuntimeSessionInputSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const result = await agentRuntimeSessionManager.sendInput({
      runtimeSessionId: request.params.runtimeSessionId,
      content: parsed.data.content,
      projectId: parsed.data.projectId,
      page: parsed.data.page,
      attachments: parsed.data.attachments,
      references: parsed.data.references
    });
    if (!result) return reply.code(404).send({ error: `Agent runtime session not found: ${request.params.runtimeSessionId}` });
    if (!result.accepted) return reply.code(409).send(result);
    return result;
  });

  app.post<{ Params: { runtimeSessionId: string }; Body: unknown }>("/api/agent/runtime-sessions/:runtimeSessionId/control-response", async (request, reply) => {
    const parsed = agentRuntimeControlResponseSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const result = await agentRuntimeSessionManager.respondControlRequest({
      runtimeSessionId: request.params.runtimeSessionId,
      requestId: parsed.data.requestId,
      allow: parsed.data.allow,
      input: parsed.data.input,
      messageId: parsed.data.messageId,
      toolName: parsed.data.toolName,
      toolUseId: parsed.data.toolUseId
    });
    if (!result) return reply.code(404).send({ error: `Agent runtime session not found: ${request.params.runtimeSessionId}` });
    return result;
  });

  app.post<{ Params: { runtimeSessionId: string } }>("/api/agent/runtime-sessions/:runtimeSessionId/stop", async (request, reply) => {
    const detail = await agentRuntimeSessionManager.stop(request.params.runtimeSessionId);
    if (!detail) return reply.code(404).send({ error: `Agent runtime session not found: ${request.params.runtimeSessionId}` });
    return { runtimeSessionId: request.params.runtimeSessionId, detail };
  });

  app.get("/api/agent/sessions", async () => getAgentControlSurface());

  app.post<{ Body: unknown }>("/api/agent/sessions", async (request, reply) => {
    const parsed = agentSessionCreateSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    return startAgentSession(parsed.data);
  });

  app.get<{ Params: { sessionId: string } }>("/api/agent/sessions/:sessionId", async (request, reply) => {
    const result = await readAgentSession(request.params.sessionId);
    if (!result) return reply.code(404).send({ error: `Agent session not found: ${request.params.sessionId}` });
    return result;
  });

  app.get<{ Params: { sessionId: string } }>("/api/agent/sessions/:sessionId/events", async (request, reply) => {
    const session = getAgentSessionRecord(request.params.sessionId);
    if (!session) return reply.code(404).send({ error: `Agent session not found: ${request.params.sessionId}` });
    const requestOrigin = request.headers.origin;
    reply.hijack();
    reply.raw.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "Access-Control-Allow-Origin": typeof requestOrigin === "string" ? requestOrigin : "*",
      "Vary": "Origin",
      "X-Accel-Buffering": "no"
    });
    const send = (event: unknown) => {
      reply.raw.write(`data: ${JSON.stringify(event)}\n\n`);
    };
    send({ type: "connected", sessionId: request.params.sessionId });
    const unsubscribe = subscribeAgentSessionEvents(request.params.sessionId, send);
    request.raw.on("close", unsubscribe);
  });

  app.patch<{ Params: { sessionId: string }; Body: unknown }>("/api/agent/sessions/:sessionId", async (request, reply) => {
    const parsed = agentSessionUpdateSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const result = await reviseAgentSession({ id: request.params.sessionId, ...parsed.data });
    if (!result) return reply.code(404).send({ error: `Agent session not found: ${request.params.sessionId}` });
    return result;
  });

  app.delete<{ Params: { sessionId: string } }>("/api/agent/sessions/:sessionId", async (request, reply) => {
    const session = removeAgentSession(request.params.sessionId);
    if (!session) return reply.code(404).send({ error: `Agent session not found: ${request.params.sessionId}` });
    return { ok: true, session, ...await getAgentControlSurface() };
  });

  app.get<{ Params: { sessionId: string }; Querystring: unknown }>("/api/agent/sessions/:sessionId/messages", async (request, reply) => {
    const parsed = agentMessagesQuerySchema.safeParse(request.query ?? {});
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const session = getAgentSessionRecord(request.params.sessionId);
    if (!session) return reply.code(404).send({ error: `Agent session not found: ${request.params.sessionId}` });
    const page = listAgentMessagesPage({
      sessionId: request.params.sessionId,
      limit: parsed.data.limit,
      before: parsed.data.beforeCreatedAt && parsed.data.beforeId
        ? { createdAt: parsed.data.beforeCreatedAt, id: parsed.data.beforeId }
        : undefined,
      after: parsed.data.afterCreatedAt && parsed.data.afterId
        ? { createdAt: parsed.data.afterCreatedAt, id: parsed.data.afterId }
        : undefined,
      anchorMessageId: parsed.data.anchorMessageId,
      turnIndex: parsed.data.turnIndex
    });
    return { messages: page.messages, page };
  });

  app.get<{ Params: { sessionId: string }; Querystring: unknown }>("/api/agent/sessions/:sessionId/message-index", async (request, reply) => {
    const parsed = agentMessageIndexQuerySchema.safeParse(request.query ?? {});
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const session = getAgentSessionRecord(request.params.sessionId);
    if (!session) return reply.code(404).send({ error: `Agent session not found: ${request.params.sessionId}` });
    return { index: listAgentMessageIndex(request.params.sessionId, parsed.data.maxEntries) };
  });

  app.post<{ Params: { sessionId: string }; Body: unknown }>("/api/agent/sessions/:sessionId/messages", async (request, reply) => {
    const parsed = agentMessageCreateSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const controller = new AbortController();
    const abortRuntime = () => controller.abort();
    request.raw.once("aborted", abortRuntime);
    reply.raw.once("close", () => {
      if (!reply.sent) abortRuntime();
    });
    const result = await appendUserAgentMessage({
      sessionId: request.params.sessionId,
      content: parsed.data.content,
      projectId: parsed.data.projectId,
      page: parsed.data.page,
      attachments: parsed.data.attachments,
      attachmentSourceMessageId: parsed.data.attachmentSourceMessageId,
      continueSourceMessageId: parsed.data.continueSourceMessageId,
      replaceFromMessageId: parsed.data.replaceFromMessageId,
      references: parsed.data.references,
      signal: controller.signal
    });
    if (!result) return reply.code(404).send({ error: `Agent session not found: ${request.params.sessionId}` });
    const session = await readAgentSession(request.params.sessionId);
    return { ...result, session: session?.session, messages: session?.messages ?? [], messagePage: session?.messagePage, messageIndex: session?.messageIndex, pi: session?.pi };
  });

  app.get<{ Params: { sessionId: string; fileName: string } }>("/api/agent/sessions/:sessionId/attachments/:fileName", async (request, reply) => {
    const session = getAgentSessionRecord(request.params.sessionId);
    if (!session) return reply.code(404).send({ error: `Agent session not found: ${request.params.sessionId}` });
    const fileName = path.basename(request.params.fileName);
    const filePath = path.join(config.dataDir, "agent-attachments", request.params.sessionId, fileName);
    const root = path.join(config.dataDir, "agent-attachments", request.params.sessionId);
    const resolvedRoot = path.resolve(root);
    const resolvedFilePath = path.resolve(filePath);
    if (!resolvedFilePath.startsWith(resolvedRoot + path.sep) || !fs.existsSync(resolvedFilePath)) {
      return reply.code(404).send({ error: "Attachment not found" });
    }
    return reply.send(fs.createReadStream(resolvedFilePath));
  });

  app.get<{ Params: { sessionId: string } }>("/api/agent/sessions/:sessionId/context-snapshots", async (request, reply) => {
    const result = await readAgentSession(request.params.sessionId);
    if (!result) return reply.code(404).send({ error: `Agent session not found: ${request.params.sessionId}` });
    return { contextSnapshots: result.contextSnapshots };
  });

  app.get<{ Params: { sessionId: string } }>("/api/agent/sessions/:sessionId/action-previews", async (request, reply) => {
    const result = await readAgentSession(request.params.sessionId);
    if (!result) return reply.code(404).send({ error: `Agent session not found: ${request.params.sessionId}` });
    return { actionPreviews: result.actionPreviews };
  });

  app.post<{ Params: { sessionId: string }; Body: unknown }>("/api/agent/sessions/:sessionId/action-previews", async (request, reply) => {
    const parsed = agentActionCreateSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const result = await createAgentSessionAction({
      sessionId: request.params.sessionId,
      actionKind: parsed.data.actionKind,
      projectId: parsed.data.projectId,
      args: parsed.data.args
    });
    if (!result) return reply.code(404).send({ error: `Agent session not found: ${request.params.sessionId}` });
    return result;
  });

  app.post<{ Params: { sessionId: string; previewId: string }; Body: unknown }>("/api/agent/sessions/:sessionId/action-previews/:previewId/decision", async (request, reply) => {
    const parsed = agentActionDecisionSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const result = await decideAgentSessionActionPreview({
      sessionId: request.params.sessionId,
      previewId: request.params.previewId,
      decision: parsed.data.decision,
      reason: parsed.data.reason
    });
    if (!result) return reply.code(404).send({ error: `Agent action preview not found: ${request.params.previewId}` });
    return result;
  });

  app.post<{ Params: { sessionId: string; previewId: string } }>("/api/agent/sessions/:sessionId/action-previews/:previewId/execute", async (request, reply) => {
    try {
      const result = await executeAgentSessionAction({
        sessionId: request.params.sessionId,
        previewId: request.params.previewId
      });
      if (!result) return reply.code(404).send({ error: `Agent action preview not found: ${request.params.previewId}` });
      return result;
    } catch (error) {
      return reply.code(400).send({ error: error instanceof Error ? error.message : String(error) });
    }
  });

  app.get<{ Params: { sessionId: string } }>("/api/agent/sessions/:sessionId/compressed-context", async (request, reply) => {
    const result = readCompressedAgentContext(request.params.sessionId);
    if (!result) return reply.code(404).send({ error: `Agent session not found: ${request.params.sessionId}` });
    return result;
  });

  app.post<{ Body: unknown }>("/api/agent/terminal-snapshot", async (request, reply) => {
    const parsed = agentTerminalSnapshotSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    try {
      return { snapshot: await runAgentTerminalSnapshot(parsed.data) };
    } catch (error) {
      return reply.code(500).send({ error: error instanceof Error ? error.message : String(error) });
    }
  });

  app.post<{ Body: unknown }>("/api/agent/browser/probe", async (request, reply) => {
    const parsed = agentBrowserProbeSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    try {
      return { probe: await probeAgentBrowserUrl(parsed.data.url) };
    } catch (error) {
      return reply.code(400).send({ error: error instanceof Error ? error.message : String(error) });
    }
  });

  app.get<{ Querystring: unknown }>("/api/agent/git-diff", async (request, reply) => {
    const parsed = agentGitDiffQuerySchema.safeParse(request.query ?? {});
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    try {
      return { snapshot: await readAgentGitDiffSnapshot(parsed.data) };
    } catch (error) {
      return reply.code(500).send({ error: error instanceof Error ? error.message : String(error) });
    }
  });
}


