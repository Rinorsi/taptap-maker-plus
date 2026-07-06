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

let closeDatabase: (() => void) | undefined;

try {
  const parser = await import("../apps/server/src/agent/harnessActionParser.js");
  const files = await import("../apps/server/src/agent/projectFileActions.js");
  const db = await import("../apps/server/src/lib/db.js");
  closeDatabase = () => db.sqlite.close();
  const sessions = await import("../apps/server/src/agent/sessionRepository.js");
  const actions = await import("../apps/server/src/agent/actionExecutor.js");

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

  console.log("Agent harness verification passed.");
} finally {
  closeDatabase?.();
  fs.rmSync(tempRoot, { recursive: true, force: true });
}
