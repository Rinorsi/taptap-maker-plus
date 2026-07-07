import fs from "node:fs";
import path from "node:path";
import { config } from "../lib/config.js";
import type { AgentTeamDetail, AgentTeamFile, AgentTeamMember, AgentTeamSummary } from "../types.js";

const TEAM_LEAD_NAME = "team-lead";
const AGENT_COLORS = ["red", "blue", "green", "yellow", "purple", "orange", "pink", "cyan"] as const;

export type CreateAgentTeamInput = {
  teamName: string;
  description?: string;
  agentType?: string;
  leadSessionId?: string;
};

function teamsRoot() {
  return path.join(config.dataDir, "agent-teams");
}

function sanitizeTeamName(name: string) {
  const trimmed = name.trim();
  const sanitized = trimmed
    .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, "-")
    .replace(/\s+/g, "-")
    .replace(/^\.+|\.+$/g, "")
    .slice(0, 80);
  return sanitized || "team";
}

function teamDirectory(teamName: string) {
  return path.join(teamsRoot(), sanitizeTeamName(teamName));
}

function teamFilePath(teamName: string) {
  return path.join(teamDirectory(teamName), "config.json");
}

function readJsonFile<T>(filePath: string): T | undefined {
  if (!fs.existsSync(filePath)) return undefined;
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
}

function writeTeamFile(team: AgentTeamFile) {
  const directory = teamDirectory(team.name);
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(teamFilePath(team.name), JSON.stringify(team, null, 2), "utf8");
}

function readTeamFile(teamName: string) {
  return readJsonFile<AgentTeamFile>(teamFilePath(teamName));
}

function listTeamFiles() {
  const root = teamsRoot();
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => {
      const filePath = path.join(root, entry.name, "config.json");
      const team = readJsonFile<AgentTeamFile>(filePath);
      return team ? [team] : [];
    })
    .sort((left, right) => right.createdAt - left.createdAt);
}

function uniqueTeamName(requestedName: string) {
  const base = sanitizeTeamName(requestedName);
  if (!readTeamFile(base)) return base;
  for (let index = 2; index < 1000; index += 1) {
    const next = `${base}-${index}`;
    if (!readTeamFile(next)) return next;
  }
  return `${base}-${Date.now()}`;
}

function toTeamDetail(team: AgentTeamFile): AgentTeamDetail {
  return {
    name: team.name,
    description: team.description,
    leadAgentId: team.leadAgentId,
    leadSessionId: team.leadSessionId,
    members: team.members.map((member, index): AgentTeamMember => ({
      agentId: member.agentId,
      name: member.name,
      role: member.agentType ?? member.name,
      status: member.isActive === false ? "idle" : "running",
      currentTask: member.prompt,
      color: member.color ?? AGENT_COLORS[index % AGENT_COLORS.length],
      sessionId: member.sessionId,
      backendType: member.backendType,
      cwd: member.cwd,
      joinedAt: new Date(member.joinedAt).toISOString(),
    })),
    createdAt: new Date(team.createdAt).toISOString(),
  };
}

export function listAgentTeams(): AgentTeamSummary[] {
  return listTeamFiles().map((team) => ({
    name: team.name,
    description: team.description,
    memberCount: team.members.length,
    createdAt: new Date(team.createdAt).toISOString(),
  }));
}

export function getAgentTeam(teamName: string): AgentTeamDetail | undefined {
  const team = readTeamFile(teamName);
  return team ? toTeamDetail(team) : undefined;
}

export function createAgentTeam(input: CreateAgentTeamInput): AgentTeamDetail {
  const name = uniqueTeamName(input.teamName);
  const now = Date.now();
  const leadAgentId = `${TEAM_LEAD_NAME}@${name}`;
  const leadMember = {
    agentId: leadAgentId,
    name: TEAM_LEAD_NAME,
    agentType: input.agentType ?? TEAM_LEAD_NAME,
    model: "codex-cli",
    color: AGENT_COLORS[0],
    prompt: input.description,
    joinedAt: now,
    tmuxPaneId: "",
    cwd: config.workspaceRoot,
    subscriptions: [] as string[],
    backendType: "codex-cli" as const,
    isActive: false,
  };
  const team: AgentTeamFile = {
    name,
    description: input.description,
    createdAt: now,
    leadAgentId,
    leadSessionId: input.leadSessionId,
    members: [leadMember],
  };
  writeTeamFile(team);
  return toTeamDetail(team);
}

export function deleteAgentTeam(teamName: string) {
  const team = readTeamFile(teamName);
  if (!team) return undefined;
  fs.rmSync(teamDirectory(team.name), { recursive: true, force: true });
  return toTeamDetail(team);
}
