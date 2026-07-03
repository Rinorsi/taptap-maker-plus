import fs from "node:fs";
import path from "node:path";
import { getProject, getSelectedProjectId } from "../lib/db.js";
import type { ProjectSummary } from "../types.js";

const AGENTS_FILE_NAME = "AGENTS.md";
const MAX_AGENTS_CHARS = 24_000;

export type AgentProjectInstruction = {
  project?: ProjectSummary;
  rootPath?: string;
  agentsMdPath?: string;
  agentsMdDetected: boolean;
  content: string;
};

export function loadAgentProjectInstruction(projectId?: string): AgentProjectInstruction {
  const resolvedProjectId = projectId ?? getSelectedProjectId();
  const project = resolvedProjectId ? getProject(resolvedProjectId) : undefined;
  const rootPath = project?.rootPath;
  const agentsMdPath = rootPath ? path.join(rootPath, AGENTS_FILE_NAME) : undefined;
  if (!agentsMdPath || !fs.existsSync(agentsMdPath) || !fs.statSync(agentsMdPath).isFile()) {
    return { project, rootPath, agentsMdPath, agentsMdDetected: false, content: "" };
  }
  const content = fs.readFileSync(agentsMdPath, "utf8").slice(0, MAX_AGENTS_CHARS);
  return { project, rootPath, agentsMdPath, agentsMdDetected: true, content };
}
