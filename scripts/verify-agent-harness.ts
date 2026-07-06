import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";

const workspaceRoot = process.cwd();
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "taptap-agent-harness-"));
const tempDataDir = path.join(tempRoot, "data");
const projectRoot = path.join(tempRoot, "project");
fs.mkdirSync(projectRoot, { recursive: true });

process.env.TAPTAP_WORKSPACE_ROOT = workspaceRoot;
process.env.TAPTAP_DATA_DIR = tempDataDir;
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
      }
    ]
  });
  assert.ok(turn, "appendUserAgentMessage should return a turn result");
  assert.match(turn!.assistantMessage.content, /证据报告/, "assistant reply should include evidence report");
  assert.match(turn!.assistantMessage.content, /preview_state/, "assistant evidence should include preview state");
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
  assert.match(String((chatFilePreview!.raw.preview as { diff?: string }).diff ?? ""), /\+return 'chat loop'/, "chat file preview should include diff");
  assert.ok(chatBuildPreview!.raw.toolSchema, "chat build preview should include schema evidence");

  const chatUserMessage = sessions.listAgentMessages(chatSession.id).find((message) => message.role === "user");
  const imageAttachment = (chatUserMessage!.metadata.attachments as Array<{ id: string; kind: string }>).find((attachment) => attachment.kind === "image");
  assert.ok(imageAttachment?.id, "image attachment should keep a stable id for Maker MCP references");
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
  assert.match(executedAssistant!.content, /证据报告/, "executed assistant message should include evidence report");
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
  fs.rmSync(tempRoot, { recursive: true, force: true });
}
