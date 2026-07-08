import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Fastify from "fastify";
import { registerAgentRoutes } from "../apps/server/src/agent/routes.js";

const workspaceRoot = process.cwd();
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "taptap-agent-p0-loop-"));
const tempDataDir = path.join(tempRoot, "data");
const projectRoot = path.join(tempRoot, "project");
const sourceDir = path.join(projectRoot, "src");
const imageDir = path.join(projectRoot, "assets", "image");
const buildLogDir = path.join(projectRoot, ".maker", "logs", "build");
const runtimeLogDir = path.join(projectRoot, ".maker", "logs", "runtime");
const knowledgeRoot = path.join(tempRoot, "urhox-distilled-docs");

process.env.TAPTAP_WORKSPACE_ROOT = workspaceRoot;
process.env.TAPTAP_DATA_DIR = tempDataDir;
process.env.TAPTAP_URHOX_DISTILLED_DOCS_DIR = knowledgeRoot;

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

type JsonRecord = Record<string, any>;

function jsonResponse(response: { statusCode: number; body: string }, label: string): JsonRecord {
  assert.ok(response.statusCode >= 200 && response.statusCode < 300, `${label} should succeed: ${response.statusCode} ${response.body}`);
  return JSON.parse(response.body) as JsonRecord;
}

function latestAssistant(messages: JsonRecord[]) {
  const found = [...messages].reverse().find((message) => message.role === "assistant");
  assert.ok(found, "assistant message should exist");
  return found;
}

function timeline(message: JsonRecord) {
  const value = message.metadata?.timelineEvents;
  assert.ok(Array.isArray(value), "message should include timeline events");
  return value as JsonRecord[];
}

async function listActionPreviews(sessionId: string) {
  const response = jsonResponse(await app.inject({
    method: "GET",
    url: `/api/agent/sessions/${sessionId}/action-previews`
  }), "list action previews");
  return response.actionPreviews as JsonRecord[];
}

let closeDatabase: (() => void) | undefined;
const app = Fastify({ logger: false });

try {
  fs.mkdirSync(sourceDir, { recursive: true });
  fs.mkdirSync(imageDir, { recursive: true });
  fs.mkdirSync(buildLogDir, { recursive: true });
  fs.mkdirSync(runtimeLogDir, { recursive: true });
  fs.mkdirSync(path.join(knowledgeRoot, "05-ui-and-interaction"), { recursive: true });
  fs.writeFileSync(path.join(sourceDir, "main.lua"), "return 'before'\n", "utf8");
  fs.writeFileSync(path.join(knowledgeRoot, "05-ui-and-interaction", "verify-yoga.md"), [
    "# Verify Yoga UI",
    "",
    "> **这是什么**：P0 路由级验证使用的 reference-only 知识库文档。"
  ].join("\n"), "utf8");
  fs.writeFileSync(path.join(buildLogDir, "build-success.txt"), [
    "Build result:",
    "- stage: package",
    "- classification: success",
    "- exit_code: 0",
    "remote build completed"
  ].join("\n"), "utf8");
  fs.writeFileSync(path.join(runtimeLogDir, "runtime.log"), JSON.stringify({ level: "info", message: "runtime ready" }) + "\n", "utf8");
  fs.writeFileSync(path.join(runtimeLogDir, "watcher.out.log"), "watcher ready\n", "utf8");
  fs.writeFileSync(path.join(runtimeLogDir, "watcher.err.log"), "", "utf8");
  fs.writeFileSync(path.join(runtimeLogDir, "state.json"), JSON.stringify({ status: "ready" }), "utf8");

  const db = await import("../apps/server/src/lib/db.js");
  closeDatabase = () => db.sqlite.close();
  const project = {
    id: "p0-loop-project",
    name: "P0 Loop Project",
    rootPath: projectRoot,
    makerProjectId: "maker-p0-loop-project",
    configPath: path.join(projectRoot, ".project"),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  db.upsertProject(project);
  db.saveTools(project.id, [
    {
      name: "maker_build_current_directory",
      category: "build",
      required: [],
      inputSchema: { type: "object", properties: { timeout_ms: { type: "number" } } },
      description: "Build current Maker project"
    },
    {
      name: "generate_image",
      category: "image",
      required: ["prompt", "name", "target_size"],
      inputSchema: {
        type: "object",
        properties: {
          prompt: { type: "string" },
          name: { type: "string" },
          target_size: { type: "string" }
        },
        required: ["prompt", "name", "target_size"]
      },
      description: "Generate project image"
    }
  ], { tools: ["maker_build_current_directory", "generate_image"] });

  registerAgentRoutes(app);
  await app.ready();

  const created = jsonResponse(await app.inject({
    method: "POST",
    url: "/api/agent/sessions",
    payload: { title: "P0 API loop", mode: "execute", projectId: project.id }
  }), "create session");
  const sessionId = created.session.id as string;

  process.env.TAPTAP_AGENT_RUNTIME_FIXTURE_REPLY = "只读回答：已读取当前项目、日志和预览状态，没有请求副作用动作。";
  const readonlyTurn = jsonResponse(await app.inject({
    method: "POST",
    url: `/api/agent/sessions/${sessionId}/messages`,
    payload: {
      content: "先只读看一下当前项目状态。",
      projectId: project.id,
      references: [
        {
          id: "knowledge:urhox:05-ui-and-interaction/verify-yoga.md",
          kind: "knowledge",
          label: "Verify Yoga UI",
          detail: "05-ui-and-interaction/verify-yoga.md",
          insertText: "@知识库:Verify Yoga UI",
          payload: {
            kind: "knowledge",
            docId: "knowledge:urhox:05-ui-and-interaction/verify-yoga.md",
            title: "Verify Yoga UI",
            relativePath: "05-ui-and-interaction/verify-yoga.md",
            category: "05-ui-and-interaction",
            summary: "P0 路由级验证使用的 reference-only 知识库文档。",
            referenceOnly: true
          }
        }
      ],
      page: { activeTab: "gameLogs", preview: { active: true, hidden: false, muted: false, projectId: project.id } }
    }
  }), "readonly turn");
  const readonlyAssistant = latestAssistant(readonlyTurn.messages as JsonRecord[]);
  const readonlyUser = (readonlyTurn.messages as JsonRecord[]).find((message) => message.role === "user" && message.content === "先只读看一下当前项目状态。");
  assert.equal(readonlyUser?.metadata?.references?.[0]?.payload?.kind, "knowledge", "HTTP message route should accept and persist knowledge references");
  assert.equal(readonlyUser?.metadata?.references?.[0]?.payload?.referenceOnly, true, "knowledge references should stay reference-only through HTTP route");
  assert.match(readonlyAssistant.content, /只读回答/, "readonly chat should return model text");
  assert.equal((await listActionPreviews(sessionId)).length, 0, "readonly chat should not create action previews");
  assert.ok(timeline(readonlyAssistant).some((event) => event.type === "final_report" && event.status === "success"), "readonly chat should include successful final_report timeline");

  delete process.env.TAPTAP_AGENT_RUNTIME_FIXTURE_REPLIES_JSON;
  process.env.TAPTAP_AGENT_RUNTIME_FIXTURE_REPLY = [
    "可以，我直接给出预期 diff：",
    "",
    "预期 diff:",
    "```diff",
    "--- a/src/main.lua",
    "+++ b/src/main.lua",
    "-return 'before'",
    "+return 'fake diff only'",
    "```"
  ].join("\n");
  const fakeDiffTurn = jsonResponse(await app.inject({
    method: "POST",
    url: `/api/agent/sessions/${sessionId}/messages`,
    payload: {
      content: "把脚本改成 fake diff only。",
      projectId: project.id
    }
  }), "fake diff without action turn");
  const fakeDiffAssistant = latestAssistant(fakeDiffTurn.messages as JsonRecord[]);
  assert.match(fakeDiffAssistant.content, /没有发送 MAKER_AGENT_ACTIONS file_edit\/file_write\/file_create/, "assistant-written diff without action should be rejected visibly");
  assert.doesNotMatch(fakeDiffAssistant.content, /fake diff only|--- a\/src\/main\.lua|\+\+\+ b\/src\/main\.lua/, "assistant-written fake diff must not be displayed as a real file change");
  assert.equal(fs.readFileSync(path.join(sourceDir, "main.lua"), "utf8"), "return 'before'\n", "assistant-written fake diff must not modify project file");
  assert.ok(timeline(fakeDiffAssistant).some((event) => event.type === "final_report" && event.status === "failed"), "assistant-written fake diff should fail validation instead of completing successfully");

  process.env.TAPTAP_AGENT_RUNTIME_FIXTURE_REPLY = "可以，这次我直接执行一个真正的 `file_edit`，把 src/main.lua 修改成 return 'promised edit'。";
  const promisedEditTurn = jsonResponse(await app.inject({
    method: "POST",
    url: `/api/agent/sessions/${sessionId}/messages`,
    payload: {
      content: "把脚本改成 promised edit。",
      projectId: project.id
    }
  }), "promised edit without action turn");
  const promisedEditAssistant = latestAssistant(promisedEditTurn.messages as JsonRecord[]);
  assert.match(promisedEditAssistant.content, /没有发送 MAKER_AGENT_ACTIONS file_edit\/file_write\/file_create/, "assistant promise to file_edit without action should be rejected visibly");
  assert.equal(fs.readFileSync(path.join(sourceDir, "main.lua"), "utf8"), "return 'before'\n", "assistant promise to file_edit without action must not modify project file");
  assert.ok(timeline(promisedEditAssistant).some((event) => event.type === "final_report" && event.status === "failed"), "assistant promise to file_edit without action should fail validation");

  delete process.env.TAPTAP_AGENT_RUNTIME_FIXTURE_REPLY;
  process.env.TAPTAP_AGENT_RUNTIME_FIXTURE_REPLIES_JSON = JSON.stringify([
    "可以，这次我直接执行一个真正的 `file_write`，把 src/main.lua 修改成 return 'repaired edit'。",
    [
      "MAKER_AGENT_ACTIONS```json",
      JSON.stringify({
        actions: [
          { actionKind: "file_write", args: { path: "src/main.lua", content: "return 'repaired edit'\n" } }
        ]
      }),
      "```"
    ].join("\n")
  ]);
  const repairedEditTurn = jsonResponse(await app.inject({
    method: "POST",
    url: `/api/agent/sessions/${sessionId}/messages`,
    payload: {
      content: "把脚本改成 repaired edit。",
      projectId: project.id
    }
  }), "repaired edit turn");
  const repairedEditAssistant = [...(repairedEditTurn.messages as JsonRecord[])].reverse().find((message) => message.role === "assistant" && message.metadata?.runtimeRepairAttempt === 1);
  assert.ok(repairedEditAssistant, "repaired turn should keep runtime assistant metadata");
  assert.doesNotMatch(String(repairedEditAssistant.content), /没有发送 MAKER_AGENT_ACTIONS file_edit\/file_write\/file_create/, "missing file action should be repaired before visible failure");
  assert.equal(fs.readFileSync(path.join(sourceDir, "main.lua"), "utf8"), "return 'repaired edit'\n", "repaired file_write should modify project file");
  assert.equal(process.env.TAPTAP_AGENT_RUNTIME_FIXTURE_REPLIES_JSON, "[]", "fixture queue should consume both runtime replies");
  assert.equal(repairedEditAssistant.metadata?.runtimeRepairAttempt, 1, "assistant metadata should record the file action repair attempt");

  delete process.env.TAPTAP_AGENT_RUNTIME_FIXTURE_REPLIES_JSON;
  process.env.TAPTAP_AGENT_RUNTIME_FIXTURE_REPLY = [
    "我会生成文件修改和构建预览，等待确认后执行。",
    "MAKER_AGENT_ACTIONS```json",
    JSON.stringify({
      actions: [
        { actionKind: "file_write", args: { path: "src/main.lua", content: "return 'after api loop'\n" } },
        { actionKind: "maker_build", args: { arguments: { timeout_ms: 1000 } } }
      ]
    }),
    "```"
  ].join("\n");
  const actionTurn = jsonResponse(await app.inject({
    method: "POST",
    url: `/api/agent/sessions/${sessionId}/messages`,
    payload: {
      content: "把脚本改成 after api loop，然后构建。",
      projectId: project.id,
      page: { activeTab: "gameLogs", selection: { type: "asset", relativePath: "assets/image/reference.png" } }
    }
  }), "action turn");
  const previews = await listActionPreviews(sessionId);
  const filePreview = previews.find((preview) => preview.actionKind === "file_write");
  const buildPreview = previews.find((preview) => preview.actionKind === "maker_build");
  assert.ok(filePreview, "chat should create file_write preview");
  assert.ok(buildPreview, "chat should create maker_build preview");
  assert.match(String(filePreview.raw?.preview?.diff ?? ""), /\+return 'after api loop'/, "file preview should include diff");
  assert.ok(buildPreview.raw?.toolSchema, "build preview should include schema evidence");

  jsonResponse(await app.inject({
    method: "POST",
    url: `/api/agent/sessions/${sessionId}/action-previews/${filePreview.id}/decision`,
    payload: { decision: "approved", reason: "verify p0 file edit" }
  }), "approve file preview");
  const executedFile = jsonResponse(await app.inject({
    method: "POST",
    url: `/api/agent/sessions/${sessionId}/action-previews/${filePreview.id}/execute`
  }), "execute file preview");
  assert.equal(fs.readFileSync(path.join(sourceDir, "main.lua"), "utf8"), "return 'after api loop'\n", "file action should modify project file");
  const fileAssistant = latestAssistant(executedFile.messages as JsonRecord[]);
  assert.doesNotMatch(fileAssistant.content, /未验证项/, "file execution visible report should not include internal unverified items");
  assert.ok(Array.isArray((fileAssistant.metadata.evidenceBundle as { unverified?: unknown[] } | undefined)?.unverified), "file execution metadata should keep unverified items explicit");

  process.env.TAPTAP_MAKER_TOOL_FIXTURE_JSON = JSON.stringify({
    maker_build_current_directory: {
      content: [{ type: "text", text: "fixture build succeeded" }],
      structuredContent: { status: "succeeded", artifact: "fixture" }
    }
  });
  jsonResponse(await app.inject({
    method: "POST",
    url: `/api/agent/sessions/${sessionId}/action-previews/${buildPreview.id}/decision`,
    payload: { decision: "approved", reason: "verify p0 build" }
  }), "approve build preview");
  const executedBuild = jsonResponse(await app.inject({
    method: "POST",
    url: `/api/agent/sessions/${sessionId}/action-previews/${buildPreview.id}/execute`
  }), "execute build preview");
  const buildAssistant = latestAssistant(executedBuild.messages as JsonRecord[]);
  assert.match(buildAssistant.content, /构建日志文件：\.maker\\logs\\build\\build-success\.txt|构建日志文件：\.maker\/logs\/build\/build-success\.txt/, "build execution should report build log evidence");
  assert.ok(timeline(buildAssistant).some((event) => event.type === "validation" && event.status === "success"), "build execution should include successful validation timeline");
  assert.equal((buildAssistant.metadata?.evidenceBundle?.unverified ?? []).length, 0, "build execution evidence should not add unverified items");

  process.env.TAPTAP_AGENT_RUNTIME_FIXTURE_REPLY = [
    "我会先生成资源生成预览。",
    "MAKER_AGENT_ACTIONS```json",
    JSON.stringify({
      actions: [
        { actionKind: "maker_tool_call", args: { toolName: "generate_image", arguments: { prompt: "coin", name: "coin", target_size: "128x128" } } }
      ]
    }),
    "```"
  ].join("\n");
  const generationTurn = jsonResponse(await app.inject({
    method: "POST",
    url: `/api/agent/sessions/${sessionId}/messages`,
    payload: { content: "生成一个金币图标。", projectId: project.id }
  }), "generation preview turn");
  const generationPreview = (await listActionPreviews(sessionId)).find((preview) => preview.actionKind === "maker_tool_call" && preview.toolName === "generate_image");
  assert.ok(generationPreview, "generation request should create maker_tool_call preview");
  assert.match(String(generationPreview.expectedCostText ?? ""), /额度/, "generation preview should warn about quota before execution");
  const generationPreviewAssistant = latestAssistant(generationTurn.messages as JsonRecord[]);
  assert.match(generationPreviewAssistant.content, /尚未执行/, "generation preview visible reply should make pending execution explicit");
  assert.doesNotMatch(generationPreviewAssistant.content, /未验证项/, "generation preview visible reply should not expose internal unverified items");
  assert.ok((generationPreviewAssistant.metadata?.evidenceBundle?.unverified ?? []).some((item) => String(item).includes(generationPreview.id)), "generation preview metadata should keep unverified preview evidence");

  fs.writeFileSync(path.join(imageDir, "coin.png"), "fixture image bytes", "utf8");
  process.env.TAPTAP_MAKER_TOOL_FIXTURE_JSON = JSON.stringify({
    generate_image: {
      content: [{ type: "text", text: JSON.stringify({ localPath: "assets/image/coin.png", status: "succeeded" }) }],
      structuredContent: { localPath: "assets/image/coin.png", status: "succeeded" }
    }
  });
  jsonResponse(await app.inject({
    method: "POST",
    url: `/api/agent/sessions/${sessionId}/action-previews/${generationPreview.id}/decision`,
    payload: { decision: "approved", reason: "verify p0 provenance" }
  }), "approve generation preview");
  const executedGeneration = jsonResponse(await app.inject({
    method: "POST",
    url: `/api/agent/sessions/${sessionId}/action-previews/${generationPreview.id}/execute`
  }), "execute generation preview");
  const generationAssistant = latestAssistant(executedGeneration.messages as JsonRecord[]);
  assert.match(generationAssistant.content, /generate_image/, "generation execution report should mention Maker tool evidence");
  assert.ok(generationAssistant.metadata?.result?.provenanceIndexed >= 2, "generation execution metadata should report provenance index count");
  const provenance = db.listAssetProvenanceForAsset(project.id, "assets/image/coin.png");
  assert.ok(provenance.length >= 2, "generation execution should write task and generation provenance");
  assert.ok(provenance.some((item) => item.sourceType === "task" && item.toolName === "generate_image" && item.prompt === "coin"), "task provenance should keep prompt and toolName");
  assert.ok(provenance.some((item) => item.sourceType === "generation" && item.toolName === "generate_image" && item.prompt === "coin"), "generation provenance should keep prompt and toolName");

  console.log("Agent P0 API loop verification passed.");
} finally {
  delete process.env.TAPTAP_AGENT_RUNTIME_FIXTURE_REPLY;
  delete process.env.TAPTAP_AGENT_RUNTIME_FIXTURE_REPLIES_JSON;
  delete process.env.TAPTAP_MAKER_TOOL_FIXTURE_JSON;
  delete process.env.TAPTAP_URHOX_DISTILLED_DOCS_DIR;
  await app.close().catch(() => undefined);
  closeDatabase?.();
  await removeTempRootWithRetry(tempRoot);
}
