import type { AgentHarnessAction } from "./harnessTypes.js";

const ACTION_BLOCK_RE = /MAKER_AGENT_ACTIONS\s*```json\s*([\s\S]*?)```/i;

export function parseHarnessActions(content: string): AgentHarnessAction[] {
  const match = ACTION_BLOCK_RE.exec(content);
  if (!match?.[1]) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(match[1]);
  } catch {
    return [];
  }
  const actions = Array.isArray(parsed)
    ? parsed
    : isRecord(parsed) && Array.isArray(parsed.actions)
      ? parsed.actions
      : [];
  return actions.flatMap(toHarnessAction);
}

export function stripHarnessActionBlock(content: string) {
  return content.replace(ACTION_BLOCK_RE, "").trim();
}

function toHarnessAction(value: unknown): AgentHarnessAction[] {
  if (!isRecord(value)) return [];
  const actionKind = readString(value, "actionKind");
  const args = isRecord(value.args) ? value.args : {};
  if (actionKind === "file_list") {
    return [{ actionKind, args: { directory: readOptionalString(args, "directory"), maxEntries: readOptionalNumber(args, "maxEntries") } }];
  }
  if (actionKind === "file_read") {
    const path = readString(args, "path");
    if (!path) return [];
    return [{ actionKind, args: { path, maxBytes: readOptionalNumber(args, "maxBytes") } }];
  }
  if (actionKind === "file_search") {
    const query = readString(args, "query");
    if (!query) return [];
    return [{ actionKind, args: { query, directory: readOptionalString(args, "directory"), maxResults: readOptionalNumber(args, "maxResults") } }];
  }
  if (actionKind === "file_create" || actionKind === "file_write") {
    const path = readString(args, "path");
    const content = readString(args, "content");
    if (!path) return [];
    return [{ actionKind, args: { path, content } }];
  }
  if (actionKind === "file_edit") {
    const path = readString(args, "path");
    const oldText = readString(args, "oldText");
    const newText = readString(args, "newText");
    if (!path || !oldText) return [];
    return [{ actionKind, args: { path, oldText, newText, replaceAll: args.replaceAll === true } }];
  }
  if (actionKind === "maker_tool_call") {
    const toolName = readString(args, "toolName");
    if (!toolName) return [];
    return [{ actionKind, args: { toolName, arguments: isRecord(args.arguments) ? args.arguments : {} } }];
  }
  if (actionKind === "maker_build") {
    return [{ actionKind, args: { arguments: isRecord(args.arguments) ? args.arguments : {} } }];
  }
  return [];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(value: Record<string, unknown>, key: string) {
  const field = value[key];
  return typeof field === "string" ? field : "";
}

function readOptionalString(value: Record<string, unknown>, key: string) {
  const field = readString(value, key).trim();
  return field || undefined;
}

function readOptionalNumber(value: Record<string, unknown>, key: string) {
  const field = value[key];
  return typeof field === "number" && Number.isFinite(field) ? field : undefined;
}
