import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Fastify from "fastify";

const workspaceRoot = process.cwd();
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "taptap-agent-teams-"));
const tempDataDir = path.join(tempRoot, "data");

process.env.TAPTAP_WORKSPACE_ROOT = workspaceRoot;
process.env.TAPTAP_DATA_DIR = tempDataDir;

type JsonRecord = Record<string, any>;

function jsonResponse(response: { statusCode: number; body: string }, label: string): JsonRecord {
  assert.ok(response.statusCode >= 200 && response.statusCode < 300, `${label} should succeed: ${response.statusCode} ${response.body}`);
  return JSON.parse(response.body) as JsonRecord;
}

const app = Fastify({ logger: false });
let closeDatabase: (() => void) | undefined;

try {
  const { registerAgentRoutes } = await import("../apps/server/src/agent/routes.js");
  const db = await import("../apps/server/src/lib/db.js");
  closeDatabase = () => db.sqlite.close();
  registerAgentRoutes(app);
  await app.ready();

  const created = jsonResponse(await app.inject({
    method: "POST",
    url: "/api/agent/teams",
    payload: {
      teamName: "gameplay research",
      description: "Explore combat UI tasks",
      agentType: "explore",
      leadSessionId: "session-1"
    }
  }), "create agent team");

  assert.equal(created.team.name, "gameplay-research");
  assert.equal(created.team.leadAgentId, "team-lead@gameplay-research");
  assert.equal(created.team.leadSessionId, "session-1");
  assert.equal(created.team.members[0].backendType, "codex-cli");
  assert.equal(created.team.members[0].role, "explore");

  const configPath = path.join(tempDataDir, "agent-teams", "gameplay-research", "config.json");
  assert.ok(fs.existsSync(configPath), "team config should be persisted under data/agent-teams");
  const stored = JSON.parse(fs.readFileSync(configPath, "utf8"));
  assert.equal(stored.members[0].name, "team-lead");
  assert.equal(stored.members[0].model, "codex-cli");

  const listed = jsonResponse(await app.inject({ method: "GET", url: "/api/agent/teams" }), "list agent teams");
  assert.equal(listed.teams.length, 1);
  assert.equal(listed.teams[0].memberCount, 1);

  const detail = jsonResponse(await app.inject({ method: "GET", url: "/api/agent/teams/gameplay-research" }), "get agent team");
  assert.equal(detail.team.name, "gameplay-research");
  assert.equal(detail.team.members[0].agentId, "team-lead@gameplay-research");

  const duplicate = jsonResponse(await app.inject({
    method: "POST",
    url: "/api/agent/teams",
    payload: { teamName: "gameplay research" }
  }), "create duplicate agent team");
  assert.equal(duplicate.team.name, "gameplay-research-2");

  jsonResponse(await app.inject({ method: "DELETE", url: "/api/agent/teams/gameplay-research" }), "delete agent team");
  const afterDelete = jsonResponse(await app.inject({ method: "GET", url: "/api/agent/teams" }), "list after delete");
  assert.deepEqual(afterDelete.teams.map((team: JsonRecord) => team.name), ["gameplay-research-2"]);

  console.log("Agent teams verification passed.");
} finally {
  await app.close().catch(() => undefined);
  closeDatabase?.();
  fs.rmSync(tempRoot, { recursive: true, force: true });
}
