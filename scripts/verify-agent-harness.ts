import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";

const workspaceRoot = process.cwd();
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "taptap-agent-harness-"));
const tempDataDir = path.join(tempRoot, "data");
const projectRoot = path.join(tempRoot, "project");
const knowledgeRoot = path.join(tempRoot, "urhox-distilled-docs");
fs.mkdirSync(projectRoot, { recursive: true });
fs.mkdirSync(path.join(knowledgeRoot, "05-ui-and-interaction"), { recursive: true });
fs.writeFileSync(
  path.join(knowledgeRoot, "05-ui-and-interaction", "verify-yoga.md"),
  [
    "# Verify Yoga UI",
    "",
    "> **这是什么**：用于验证 Agent 知识库引用链路的 Yoga UI reference-only 文档。",
    "",
    "## 核心目标",
    "只作为知识库参考，不覆盖当前项目事实。"
  ].join("\n"),
  "utf8"
);

async function removeTempRootWithRetry(target: string) {
  for (let attempt = 1; attempt <= 8; attempt += 1) {
    try {
      fs.rmSync(target, { recursive: true, force: true });
      return;
    } catch (error) {
      if (attempt === 8) {
        console.warn(`Warning: failed to remove temp directory ${target}: ${String(error)}`);
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, attempt * 100));
    }
  }
}

process.env.TAPTAP_WORKSPACE_ROOT = workspaceRoot;
process.env.TAPTAP_DATA_DIR = tempDataDir;
process.env.TAPTAP_URHOX_DISTILLED_DOCS_DIR = knowledgeRoot;
process.env.TAPTAP_AGENT_RUNTIME_FIXTURE_REPLY = [
  "我会先生成两个动作预览。",
  "MAKER_AGENT_ACTIONS```json",
  JSON.stringify({
    actions: [
      { actionKind: "file_create", args: { path: "src/chat-created.lua", content: "return 'chat loop'\n" } },
      { actionKind: "maker_build", args: { arguments: { timeout_ms: 1000 } } }
    ]
  }),
  "```"
].join("\n");

let closeDatabase: (() => void) | undefined;

try {
  const parser = await import("../apps/server/src/agent/harnessActionParser.js");
  const files = await import("../apps/server/src/agent/projectFileActions.js");
  const db = await import("../apps/server/src/lib/db.js");
  closeDatabase = () => db.sqlite.close();
  const sessions = await import("../apps/server/src/agent/sessionRepository.js");
  const actions = await import("../apps/server/src/agent/actionExecutor.js");
  const sessionStore = await import("../apps/server/src/agent/sessionStore.js");
  const openaiRuntime = await import("../apps/server/src/agent/openaiCompatibleProvider.js");
  const contextBuilder = await import("../apps/server/src/agent/contextBuilder.js");

  const parsedActions = parser.parseHarnessActions([
    "准备读取和修改。",
    "MAKER_AGENT_ACTIONS```json",
    JSON.stringify({
      actions: [
        { actionKind: "file_read", args: { path: "src/main.lua" } },
        { actionKind: "maker_build", args: { arguments: { timeout_ms: 1000 } } }
      ]
    }),
    "```"
  ].join("\n"));
  assert.equal(parsedActions.length, 2, "MAKER_AGENT_ACTIONS should parse two actions");
  assert.equal(parsedActions[0]?.actionKind, "file_read");
  assert.equal(parsedActions[1]?.actionKind, "maker_build");

  fs.mkdirSync(path.join(projectRoot, "src"), { recursive: true });
  fs.writeFileSync(path.join(projectRoot, "src", "main.lua"), "local score = 1\nprint(score)\n", "utf8");
  fs.writeFileSync(path.join(projectRoot, "src", "readme.md"), "hello marker\n", "utf8");
  fs.writeFileSync(path.join(projectRoot, "src", "path-attachment.txt"), "hello path attachment\n", "utf8");
  fs.writeFileSync(path.join(tempRoot, "outside.txt"), "outside\n", "utf8");

  assert.throws(
    () => files.resolveAgentProjectPath(projectRoot, "../outside.lua"),
    /路径越界|相对路径/,
    "project file resolver must reject traversal"
  );

  const listed = files.listProjectTextFiles(projectRoot, { directory: "src", maxEntries: 10 });
  assert.ok(listed.entries.some((entry) => entry.path === "src/main.lua"), "file_list should include project text files");

  const read = files.readProjectTextFile(projectRoot, { path: "src/main.lua", maxBytes: 1024 });
  assert.match(read.content, /local score = 1/, "file_read should return text content");

  const search = files.searchProjectText(projectRoot, { query: "marker", directory: "src", maxResults: 5 });
  assert.equal(search.results[0]?.path, "src/readme.md", "file_search should find text evidence");

  const createPreview = files.previewProjectFileCreate(projectRoot, { path: "src/generated.lua", content: "return 42\n" });
  assert.equal(createPreview.status, "added");
  assert.match(createPreview.diff, /\+return 42/, "file_create preview should contain added diff");
  files.applyProjectFileChange(projectRoot, "file_create", { path: "src/generated.lua", content: "return 42\n" });
  assert.equal(fs.readFileSync(path.join(projectRoot, "src", "generated.lua"), "utf8"), "return 42\n");
  const overwriteCreatePreview = files.previewProjectFileCreate(projectRoot, { path: "src/generated.lua", content: "return 43\n" });
  assert.equal(overwriteCreatePreview.status, "modified", "file_create should preview overwrite when the target already exists");
  files.applyProjectFileChange(projectRoot, "file_create", { path: "src/generated.lua", content: "return 43\n" });
  assert.equal(fs.readFileSync(path.join(projectRoot, "src", "generated.lua"), "utf8"), "return 43\n");

  const editPreview = files.previewProjectFileEdit(projectRoot, {
    path: "src/main.lua",
    oldText: "local score = 1",
    newText: "local score = 2"
  });
  assert.match(editPreview.diff, /-local score = 1/, "file_edit preview should contain removed line");
  assert.match(editPreview.diff, /\+local score = 2/, "file_edit preview should contain added line");
  files.applyProjectFileChange(projectRoot, "file_edit", {
    path: "src/main.lua",
    oldText: "local score = 1",
    newText: "local score = 2"
  });
  assert.match(fs.readFileSync(path.join(projectRoot, "src", "main.lua"), "utf8"), /local score = 2/);

  const project = {
    id: "verify-project",
    name: "Verify Project",
    rootPath: projectRoot,
    makerProjectId: "maker-verify-project",
    configPath: path.join(projectRoot, ".project"),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  db.upsertProject(project);
  const contextWithKnowledge = contextBuilder.buildAgentContext({ projectId: project.id });
  const knowledgeReference = contextWithKnowledge.knowledgeReferences?.find((reference) => reference.relativePath === "05-ui-and-interaction/verify-yoga.md");
  assert.ok(knowledgeReference, "Agent context should expose UrhoX distilled docs knowledge references");
  assert.equal(knowledgeReference!.referenceOnly, true, "knowledge references must be marked reference-only");
  const session = sessions.createAgentSession({ title: "verify", mode: "execute", projectId: project.id });
  const buildPreview = actions.createAgentSessionActionPreview({
    sessionId: session.id,
    projectId: project.id,
    actionKind: "maker_build",
    args: { arguments: { timeout_ms: 1000 } }
  });
  assert.equal(buildPreview.toolName, "maker_build_current_directory");
  assert.ok(buildPreview.raw.toolSchema, "maker_build preview should include schema evidence");
  assert.equal(buildPreview.status, "pending");

  const imagePreview = actions.createAgentSessionActionPreview({
    sessionId: session.id,
    projectId: project.id,
    actionKind: "maker_tool_call",
    args: {
      toolName: "generate_image",
      arguments: { prompt: "coin", name: "coin", target_size: "128x128" }
    }
  });
  assert.equal(imagePreview.riskLevel, "high");
  assert.match(imagePreview.expectedCostText ?? "", /额度/, "generation tool preview should warn about quota");
  assert.ok(imagePreview.raw.toolSchema, "maker_tool_call preview should include schema evidence");

  const chatSession = sessions.createAgentSession({ title: "chat verify", mode: "execute", projectId: project.id });
  const turn = await sessionStore.appendUserAgentMessage({
    sessionId: chatSession.id,
    projectId: project.id,
    content: "请通过聊天创建一个脚本并准备构建。",
    page: {
      activeTab: "gameLogs",
      selection: { type: "asset", relativePath: "assets/image/reference.png" },
      preview: { active: true, hidden: false, muted: true, projectId: project.id }
    },
    attachments: [
      {
        fileName: "note.txt",
        mimeType: "text/plain",
        sizeBytes: 12,
        dataUrl: `data:text/plain,${encodeURIComponent("hello agent")}`
      },
      {
        fileName: "reference.png",
        mimeType: "image/png",
        sizeBytes: 8,
        dataUrl: "data:image/png;base64,iVBORw0KGgo="
      },
      {
        fileName: "path-attachment.txt",
        mimeType: "text/plain",
        sizeBytes: 0,
        path: path.join(projectRoot, "src", "path-attachment.txt")
      }
    ],
    references: [
      {
        id: `project:${project.id}`,
        kind: "project",
        label: project.name,
        detail: project.rootPath,
        insertText: `@项目:${project.name}`,
        payload: {
          kind: "project",
          projectId: project.id,
          name: project.name,
          rootPath: project.rootPath
        }
      },
      {
        id: "preview:current",
        kind: "preview",
        label: "当前游戏预览",
        detail: "运行中",
        insertText: "@预览:当前游戏画面",
        payload: {
          kind: "preview",
          projectId: project.id,
          active: true,
          hidden: false,
          muted: true
        }
      },
      {
        id: knowledgeReference!.id,
        kind: "knowledge",
        label: knowledgeReference!.title,
        detail: knowledgeReference!.relativePath,
        insertText: `@知识库:${knowledgeReference!.title}`,
        payload: {
          kind: "knowledge",
          docId: knowledgeReference!.id,
          title: knowledgeReference!.title,
          relativePath: knowledgeReference!.relativePath,
          category: knowledgeReference!.category,
          summary: knowledgeReference!.summary,
          referenceOnly: true
        }
      }
    ]
  });
  assert.ok(turn, "appendUserAgentMessage should return a turn result");
  assert.doesNotMatch(turn!.assistantMessage.content, /证据报告/, "assistant visible reply should not include the internal evidence report");
  const turnEvidence = turn!.assistantMessage.metadata.evidenceBundle as { items?: Array<{ kind?: string }> } | undefined;
  assert.ok(turnEvidence?.items?.some((item) => item.kind === "preview_state"), "assistant metadata evidence should include preview state");
  assert.equal(turn!.assistantMessage.metadata.runtime, "fixture", "fixture runtime should drive chat-level verification");
  const turnTimeline = turn!.assistantMessage.metadata.timelineEvents as Array<{ type?: string; status?: string; summary?: string }>;
  assert.ok(turnTimeline.some((event) => event.type === "validation" && event.status === "paused"), "chat turn should include a validation timeline event");
  assert.ok(turnTimeline.some((event) => event.type === "final_report" && event.status === "paused"), "chat turn should include a final_report timeline event");

  const chatPreviews = sessions.listAgentActionPreviews(chatSession.id);
  assert.equal(chatPreviews.length, 2, "chat turn should create action previews from runtime actions");
  const chatFilePreview = chatPreviews.find((preview) => preview.actionKind === "file_create");
  const chatBuildPreview = chatPreviews.find((preview) => preview.actionKind === "maker_build");
  assert.ok(chatFilePreview, "chat turn should create file_create preview");
  assert.ok(chatBuildPreview, "chat turn should create maker_build preview");
  assert.equal(chatFilePreview!.status, "executed", "project file actions should auto-execute inside the selected project root");
  assert.equal(chatBuildPreview!.status, "pending", "Maker build should remain a pending preview");
  assert.match(String((chatFilePreview!.raw.preview as { diff?: string }).diff ?? ""), /\+return 'chat loop'/, "chat file preview should include diff");
  assert.ok(chatBuildPreview!.raw.toolSchema, "chat build preview should include schema evidence");

  const resendSession = sessions.createAgentSession({ title: "resend verify", mode: "execute", projectId: project.id });
  const resendFirstTurn = await sessionStore.appendUserAgentMessage({
    sessionId: resendSession.id,
    projectId: project.id,
    content: "第一轮需要重发。"
  });
  const resendSecondTurn = await sessionStore.appendUserAgentMessage({
    sessionId: resendSession.id,
    projectId: project.id,
    content: "第二轮会被截断。"
  });
  assert.ok(resendFirstTurn, "first resend fixture turn should be created");
  assert.ok(resendSecondTurn, "second resend fixture turn should be created");
  assert.equal(sessions.listAgentActionPreviews(resendSession.id).length, 4, "two resend fixture turns should create four previews before truncation");
  const replacementTurn = await sessionStore.appendUserAgentMessage({
    sessionId: resendSession.id,
    projectId: project.id,
    content: "第一轮重发后的内容。",
    replaceFromMessageId: resendFirstTurn!.userMessage.id
  });
  assert.ok(replacementTurn, "replacement resend turn should be created");
  const resendMessages = sessions.listAgentMessages(resendSession.id);
  assert.equal(resendMessages[0]?.id, replacementTurn!.userMessage.id, "replacement user message should occupy the truncated turn position");
  assert.equal(resendMessages[1]?.id, replacementTurn!.assistantMessage.id, "replacement assistant message should follow replacement user message");
  assert.ok(!resendMessages.some((message) => message.id === resendSecondTurn!.userMessage.id || message.id === resendSecondTurn!.assistantMessage.id), "later old messages should be removed after resend");
  assert.equal(sessions.listAgentActionPreviews(resendSession.id).length, 2, "resend truncation should remove stale action previews before creating replacement previews");

  const chatUserMessage = sessions.listAgentMessages(chatSession.id).find((message) => message.role === "user");
  const chatReferences = chatUserMessage!.metadata.references as Array<{ id: string; payload: { kind: string; projectId?: string } }>;
  assert.equal(chatReferences.length, 3, "user message should persist structured composer references");
  assert.equal(chatReferences[0]?.id, `project:${project.id}`);
  assert.equal(chatReferences[0]?.payload.kind, "project");
  assert.equal(chatReferences[0]?.payload.projectId, project.id);
  assert.equal(chatReferences[1]?.id, "preview:current");
  assert.equal(chatReferences[1]?.payload.kind, "preview");
  assert.equal(chatReferences[2]?.id, knowledgeReference!.id);
  assert.equal(chatReferences[2]?.payload.kind, "knowledge");
  const imageAttachment = (chatUserMessage!.metadata.attachments as Array<{ id: string; kind: string }>).find((attachment) => attachment.kind === "image");
  assert.ok(imageAttachment?.id, "image attachment should keep a stable id for Maker MCP references");
  const pathAttachment = (chatUserMessage!.metadata.attachments as Array<{ fileName: string; kind: string; textPreview?: string }>).find((attachment) => attachment.fileName === "path-attachment.txt");
  assert.equal(pathAttachment?.kind, "text", "path-only text attachment should be stored as text");
  assert.equal(pathAttachment?.textPreview, "hello path attachment", "path-only text attachment should generate text preview after server-side read");
  await assert.rejects(
    () => sessionStore.appendUserAgentMessage({
      sessionId: chatSession.id,
      projectId: project.id,
      content: "这个路径不应该被允许。",
      attachments: [
        {
          fileName: "outside.txt",
          mimeType: "text/plain",
          sizeBytes: 0,
          path: path.join(tempRoot, "outside.txt")
        }
      ]
    }),
    /不在允许的项目或工作区目录内|路径不存在/,
    "path-only attachment must reject files outside allowed roots"
  );
  const attachmentResendTurn = await sessionStore.appendUserAgentMessage({
    sessionId: chatSession.id,
    projectId: project.id,
    content: "请带着刚才的附件再跑一遍。",
    attachmentSourceMessageId: chatUserMessage!.id
  });
  assert.ok(attachmentResendTurn, "attachment resend turn should succeed");
  const originalAttachments = chatUserMessage!.metadata.attachments as Array<{ id: string; kind: string; fileName: string; textPreview?: string }>;
  const resentAttachments = attachmentResendTurn!.userMessage.metadata.attachments as Array<{ id: string; kind: string; fileName: string; textPreview?: string }>;
  assert.equal(resentAttachments.length, originalAttachments.length, "attachment resend should preserve attachment count");
  assert.notEqual(resentAttachments[0]?.id, originalAttachments[0]?.id, "attachment resend should create a fresh attachment id");
  assert.equal(resentAttachments.find((attachment) => attachment.kind === "text")?.textPreview, "hello agent", "attachment resend should preserve text preview");
  assert.equal(resentAttachments.find((attachment) => attachment.kind === "image")?.fileName, "reference.png", "attachment resend should preserve image attachment metadata");
  await assert.rejects(
    () => sessionStore.appendUserAgentMessage({
      sessionId: chatSession.id,
      projectId: project.id,
      content: "继续生成。",
      continueSourceMessageId: chatUserMessage!.id
    }),
    /继续生成来源必须是 assistant 消息/,
    "continue generation source must reject user messages"
  );
  const canceledAssistant = sessions.addAgentMessage({
    sessionId: chatSession.id,
    role: "assistant",
    content: "第一段已经生成，停在这里",
    metadata: {
      runtimeStatus: "canceled",
      runtimeCanceled: true
    }
  });
  const continueTurn = await sessionStore.appendUserAgentMessage({
    sessionId: chatSession.id,
    projectId: project.id,
    content: "继续生成。",
    continueSourceMessageId: canceledAssistant.id
  });
  assert.ok(continueTurn, "continue generation turn should succeed");
  assert.equal(continueTurn!.userMessage.metadata.continueSourceMessageId, canceledAssistant.id, "continue generation user message should persist source assistant id");
  assert.equal(continueTurn!.userMessage.metadata.continueSourceContent, "第一段已经生成，停在这里", "continue generation user message should persist source assistant content");
  assert.equal(continueTurn!.userMessage.metadata.continueSourceRuntimeCanceled, true, "continue generation should preserve canceled source state");
  const runtimeMessages = openaiRuntime.buildAgentRuntimeMessages({
    sessionId: chatSession.id,
    context: {
      generatedAt: new Date().toISOString(),
      selectedProjectId: project.id,
      page: {},
      project,
      projects: [project],
      tools: [],
      tasks: [],
      generations: [],
      assets: [],
      workflows: [],
      workflowRuns: [],
      credits: [],
      counts: {
        projects: 1,
        tools: 0,
        tasks: 0,
        generations: 0,
        assets: 0,
        workflows: 0,
        workflowRuns: 0,
        credits: 0,
        buildLogs: 0
      }
    },
    instruction: {
      project,
      rootPath: project.rootPath,
      agentsMdPath: path.join(project.rootPath, "AGENTS.md"),
      agentsMdDetected: false,
      content: ""
    },
    messages: sessions.listAgentMessages(chatSession.id),
    conversationSummaries: []
  });
  const continueRuntimeMessage = runtimeMessages.find((message) => message.role === "user" && message.content.includes(canceledAssistant.id));
  assert.ok(continueRuntimeMessage, "runtime messages should include continue generation source id");
  assert.match(continueRuntimeMessage!.content, /\[继续生成请求\]/, "runtime messages should include continue generation section");
  assert.match(continueRuntimeMessage!.content, /第一段已经生成，停在这里/, "runtime messages should include continue generation source content");
  const referenceArgs = { image: `agent-attachment://${imageAttachment!.id}`, prompt: "reference edit", name: "reference", target_size: "128x128" };
  const resolvedReferenceArgs = actions.resolveMakerToolReferenceArguments(chatSession.id, referenceArgs);
  assert.match(String(resolvedReferenceArgs.image), /^data:image\/png;base64,/, "Maker MCP image reference should resolve to a data URL only at execution time");

  await sessionStore.createAgentSessionAction({
    sessionId: chatSession.id,
    projectId: project.id,
    actionKind: "maker_tool_call",
    args: { toolName: "edit_image", arguments: referenceArgs }
  });
  const referencePreview = sessions.listAgentActionPreviews(chatSession.id).find((preview) => preview.actionKind === "maker_tool_call" && preview.toolName === "edit_image");
  assert.ok(referencePreview, "image reference tool call should create an action preview");
  assert.deepEqual(referencePreview!.raw.attachmentRefs, [{ attachmentId: imageAttachment!.id }], "action preview should expose image attachment reference evidence without base64");

  await sessionStore.decideAgentSessionActionPreview({
    sessionId: chatSession.id,
    previewId: chatFilePreview!.id,
    decision: "approved"
  });
  const executed = await sessionStore.executeAgentSessionAction({
    sessionId: chatSession.id,
    previewId: chatFilePreview!.id
  });
  assert.ok(executed, "approved file preview should execute through session store");
  assert.equal(fs.readFileSync(path.join(projectRoot, "src", "chat-created.lua"), "utf8"), "return 'chat loop'\n");
  const executedAssistant = executed!.messages.find((message) => message.role === "assistant" && message.metadata.actionPreviewId === chatFilePreview!.id);
  assert.ok(executedAssistant, "executed action should be reported as assistant message");
  assert.doesNotMatch(executedAssistant!.content, /证据报告/, "executed assistant visible message should not include evidence report");
  assert.equal((executedAssistant!.metadata.evidenceBundle as { items?: unknown[] }).items?.length, 1, "executed action should include evidence bundle");
  const executedTimeline = executedAssistant!.metadata.timelineEvents as Array<{ type?: string; status?: string }>;
  assert.ok(executedTimeline.some((event) => event.type === "validation"), "executed action should include validation timeline evidence");
  assert.ok(executedTimeline.some((event) => event.type === "final_report"), "executed action should include final_report timeline evidence");

  const missingProjectSession = sessions.createAgentSession({ title: "missing project", mode: "execute" });
  const missingProjectTurn = await sessionStore.appendUserAgentMessage({
    sessionId: missingProjectSession.id,
    content: "请新建一个脚本。"
  });
  assert.ok(missingProjectTurn, "missing-project turn should still produce an assistant reply");
  assert.equal(sessions.listAgentActionPreviews(missingProjectSession.id).length, 0, "Evidence Gate should not create previews without a selected project");
  assert.match(missingProjectTurn!.assistantMessage.content, /需要先选择当前 Maker 项目/, "Evidence Gate should ask for project evidence");
  const missingProjectTimeline = missingProjectTurn!.assistantMessage.metadata.timelineEvents as Array<{ type?: string; status?: string; summary?: string }>;
  assert.ok(missingProjectTimeline.some((event) => event.type === "error" && event.status === "failed"), "missing project should create an error timeline card");
  assert.ok(missingProjectTimeline.some((event) => event.type === "final_report" && event.status === "failed"), "missing project should create a failed final_report card");

  console.log("Agent harness verification passed.");
} finally {
  closeDatabase?.();
  await removeTempRootWithRetry(tempRoot);
}
