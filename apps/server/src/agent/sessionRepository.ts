import { randomUUID } from "node:crypto";
import { parseJson, sqlite } from "../lib/db.js";
import type {
  AgentActionPreviewRecord,
  AgentContextSnapshot,
  AgentContextSnapshotRecord,
  AgentMessageRecord,
  AgentMessageRole,
  AgentMode,
  AgentSessionRecord
} from "../types.js";

const toAgentSession = (row: any): AgentSessionRecord => ({
  id: row.id,
  title: row.title,
  mode: row.mode,
  projectId: row.project_id ?? undefined,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  archivedAt: row.archived_at ?? undefined
});

const toAgentMessage = (row: any): AgentMessageRecord => ({
  id: row.id,
  sessionId: row.session_id,
  role: row.role,
  content: normalizeAgentMessageContent(row.content),
  createdAt: row.created_at,
  contextSnapshotId: row.context_snapshot_id ?? undefined,
  metadata: parseJson<Record<string, unknown>>(row.metadata_json, {})
});

const DEFAULT_AGENT_MESSAGE_WINDOW = 120;
const MAX_AGENT_MESSAGE_WINDOW = 500;
const DEFAULT_AGENT_MESSAGE_INDEX_LIMIT = 180;
const CONVERSATION_SUMMARY_SEGMENT_SIZE = 60;
const CONVERSATION_SUMMARY_RECENT_MESSAGE_EXEMPT = 16;
const CONVERSATION_SUMMARY_SOURCE = "deterministic";

type AgentMessageCursor = {
  createdAt: string;
  id: string;
};

export type AgentMessagePageDirection = "latest" | "before" | "after" | "around";

export type AgentMessagePage = {
  messages: AgentMessageRecord[];
  total: number;
  window: {
    direction: AgentMessagePageDirection;
    limit: number;
    anchorMessageId?: string;
    turnIndex?: number;
  };
  hasMoreBefore: boolean;
  hasMoreAfter: boolean;
  oldestCursor?: AgentMessageCursor;
  newestCursor?: AgentMessageCursor;
};

export type AgentMessageIndexEntry = {
  messageId: string;
  turnIndex: number;
  role: AgentMessageRole;
  createdAt: string;
  title: string;
  answerPreview: string;
  preview: string;
  bucketKey: string;
  bucketLabel: string;
  sparse: boolean;
};

export type AgentMessageSegmentSummary = {
  id: string;
  startMessageId: string;
  endMessageId: string;
  startTurnIndex: number;
  endTurnIndex: number;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
  title: string;
  summary: string;
  preview: string;
  keywords: string[];
  source: string;
};

export type AgentMessageIndex = {
  total: number;
  sparseStep: number;
  entries: AgentMessageIndexEntry[];
  segments: AgentMessageSegmentSummary[];
};

function clampMessageLimit(value: number | undefined, fallback = DEFAULT_AGENT_MESSAGE_WINDOW) {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(MAX_AGENT_MESSAGE_WINDOW, Math.max(1, Math.floor(value as number)));
}

function toCursor(message: AgentMessageRecord | undefined): AgentMessageCursor | undefined {
  return message ? { createdAt: message.createdAt, id: message.id } : undefined;
}

function previewText(content: string, maxLength = 120) {
  const normalized = content.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength - 1).trimEnd()}…`;
}

function toAgentConversationSummary(row: any): AgentMessageSegmentSummary {
  return {
    id: row.id,
    startMessageId: row.start_message_id,
    endMessageId: row.end_message_id,
    startTurnIndex: row.start_turn_index,
    endTurnIndex: row.end_turn_index,
    messageCount: row.message_count,
    title: row.title,
    summary: row.summary,
    preview: row.preview,
    keywords: parseJson<string[]>(row.keywords_json, []),
    source: row.source,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function formatMessageBucket(date: Date) {
  const yyyy = date.getFullYear();
  const mm = `${date.getMonth() + 1}`.padStart(2, "0");
  const dd = `${date.getDate()}`.padStart(2, "0");
  const hh = `${date.getHours()}`.padStart(2, "0");
  return {
    key: `${yyyy}-${mm}-${dd}T${hh}`,
    label: `${mm}-${dd} ${hh}:00`
  };
}

function countAgentMessages(sessionId: string) {
  const row = sqlite.prepare("SELECT COUNT(*) AS count FROM agent_messages WHERE session_id = ?").get(sessionId) as { count: number } | undefined;
  return row?.count ?? 0;
}

function messageExists(sessionId: string, messageId: string) {
  const row = sqlite.prepare("SELECT 1 AS ok FROM agent_messages WHERE session_id = ? AND id = ?").get(sessionId, messageId) as { ok: number } | undefined;
  return Boolean(row?.ok);
}

function getAgentMessageRowId(sessionId: string, messageId: string) {
  const row = sqlite.prepare("SELECT rowid AS message_order FROM agent_messages WHERE session_id = ? AND id = ?").get(sessionId, messageId) as { message_order: number } | undefined;
  return row?.message_order;
}

function normalizeAgentMessageContent(content: string) {
  if (!content.includes("TAPTAP_AGENT_MODEL_")) return content;
  return [
    "Pi Runtime Bridge 尚未接入真实 Agent 后端。",
    "当前页面只会刷新上下文、记录会话和生成动作预览；后续将通过 Pi SDK embedding 优先接入，RPC sidecar 作为 fallback。"
  ].join("\n");
}

const emptyAgentContextSnapshot = (createdAt: string): AgentContextSnapshot => ({
  generatedAt: createdAt,
  page: {},
  projects: [],
  tools: [],
  tasks: [],
  generations: [],
  assets: [],
  workflows: [],
  workflowRuns: [],
  credits: [],
  counts: {
    projects: 0,
    tools: 0,
    tasks: 0,
    generations: 0,
    assets: 0,
    workflows: 0,
    workflowRuns: 0,
    credits: 0,
    buildLogs: 0
  }
});

const toAgentContextSnapshot = (row: any): AgentContextSnapshotRecord => ({
  id: row.id,
  sessionId: row.session_id,
  projectId: row.project_id ?? undefined,
  snapshot: parseJson<AgentContextSnapshot>(row.snapshot_json, emptyAgentContextSnapshot(row.created_at)),
  createdAt: row.created_at
});

const toAgentActionPreview = (row: any): AgentActionPreviewRecord => ({
  id: row.id,
  sessionId: row.session_id,
  projectId: row.project_id ?? undefined,
  status: row.status,
  actionKind: row.action_kind,
  toolName: row.tool_name ?? undefined,
  title: row.title,
  summary: row.summary,
  args: parseJson<Record<string, unknown>>(row.args_json, {}),
  affectedPaths: parseJson<string[]>(row.affected_paths_json, []),
  riskLevel: row.risk_level,
  expectedCostText: row.expected_cost_text ?? undefined,
  expectedDurationText: row.expected_duration_text ?? undefined,
  createdAt: row.created_at,
  decidedAt: row.decided_at ?? undefined,
  decision: row.decision ?? undefined,
  decisionReason: row.decision_reason ?? undefined,
  raw: parseJson<Record<string, unknown>>(row.raw_json, {})
});

export function createAgentSession(input: { title?: string; mode?: AgentMode; projectId?: string }): AgentSessionRecord {
  const now = new Date().toISOString();
  const title = input.title?.trim() || "新助手会话";
  const record: AgentSessionRecord = {
    id: randomUUID(),
    title,
    mode: input.mode ?? "observe",
    projectId: input.projectId,
    createdAt: now,
    updatedAt: now
  };
  sqlite.prepare(`
    INSERT INTO agent_sessions (id, title, mode, project_id, created_at, updated_at, archived_at)
    VALUES (@id, @title, @mode, @projectId, @createdAt, @updatedAt, NULL)
  `).run({ ...record, projectId: record.projectId ?? null });
  return record;
}

export function listAgentSessions(limit = 40): AgentSessionRecord[] {
  return sqlite.prepare(`
    SELECT * FROM agent_sessions
    WHERE archived_at IS NULL
    ORDER BY updated_at DESC
    LIMIT ?
  `).all(limit).map(toAgentSession);
}

export function getAgentSession(sessionId: string): AgentSessionRecord | undefined {
  const row = sqlite.prepare("SELECT * FROM agent_sessions WHERE id = ? AND archived_at IS NULL").get(sessionId);
  return row ? toAgentSession(row) : undefined;
}

export function getAgentMessage(sessionId: string, messageId: string): AgentMessageRecord | undefined {
  const row = sqlite.prepare("SELECT * FROM agent_messages WHERE session_id = ? AND id = ?").get(sessionId, messageId);
  return row ? toAgentMessage(row) : undefined;
}

export function updateAgentSession(input: { id: string; title?: string; mode?: AgentMode; projectId?: string | null }): AgentSessionRecord | undefined {
  const existing = getAgentSession(input.id);
  if (!existing) return undefined;
  const next = {
    id: input.id,
    title: input.title?.trim() || existing.title,
    mode: input.mode ?? existing.mode,
    projectId: input.projectId === undefined ? existing.projectId : input.projectId ?? undefined,
    updatedAt: new Date().toISOString()
  };
  sqlite.prepare(`
    UPDATE agent_sessions
    SET title = @title, mode = @mode, project_id = @projectId, updated_at = @updatedAt
    WHERE id = @id
  `).run({ ...next, projectId: next.projectId ?? null });
  return getAgentSession(input.id);
}

export function archiveAgentSession(sessionId: string): AgentSessionRecord | undefined {
  const now = new Date().toISOString();
  sqlite.prepare("UPDATE agent_sessions SET archived_at = ?, updated_at = ? WHERE id = ?").run(now, now, sessionId);
  const row = sqlite.prepare("SELECT * FROM agent_sessions WHERE id = ?").get(sessionId);
  return row ? toAgentSession(row) : undefined;
}

export function addAgentMessage(input: {
  sessionId: string;
  role: AgentMessageRole;
  content: string;
  contextSnapshotId?: string;
  metadata?: Record<string, unknown>;
}): AgentMessageRecord {
  const now = new Date().toISOString();
  const record: AgentMessageRecord = {
    id: randomUUID(),
    sessionId: input.sessionId,
    role: input.role,
    content: input.content,
    createdAt: now,
    contextSnapshotId: input.contextSnapshotId,
    metadata: input.metadata ?? {}
  };
  sqlite.prepare(`
    INSERT INTO agent_messages (id, session_id, role, content, created_at, context_snapshot_id, metadata_json)
    VALUES (@id, @sessionId, @role, @content, @createdAt, @contextSnapshotId, @metadataJson)
  `).run({
    ...record,
    contextSnapshotId: record.contextSnapshotId ?? null,
    metadataJson: JSON.stringify(record.metadata, null, 2)
  });
  sqlite.prepare("UPDATE agent_sessions SET updated_at = ? WHERE id = ?").run(now, input.sessionId);
  return record;
}

export function updateAgentMessage(input: {
  sessionId: string;
  messageId: string;
  content?: string;
  metadata?: Record<string, unknown>;
}): AgentMessageRecord | undefined {
  const existing = getAgentMessage(input.sessionId, input.messageId);
  if (!existing) return undefined;
  const nextContent = input.content ?? existing.content;
  const nextMetadata = input.metadata ?? existing.metadata;
  const now = new Date().toISOString();
  sqlite.prepare(`
    UPDATE agent_messages
    SET content = @content, metadata_json = @metadataJson
    WHERE session_id = @sessionId AND id = @messageId
  `).run({
    sessionId: input.sessionId,
    messageId: input.messageId,
    content: nextContent,
    metadataJson: JSON.stringify(nextMetadata, null, 2)
  });
  sqlite.prepare("UPDATE agent_sessions SET updated_at = ? WHERE id = ?").run(now, input.sessionId);
  return getAgentMessage(input.sessionId, input.messageId);
}

export function truncateAgentMessagesFrom(sessionId: string, messageId: string): string[] {
  const target = sqlite.prepare("SELECT rowid AS message_order, created_at FROM agent_messages WHERE session_id = ? AND id = ?").get(sessionId, messageId) as { message_order: number; created_at: string } | undefined;
  if (!target) return [];
  const rows = sqlite.prepare("SELECT id FROM agent_messages WHERE session_id = ? AND rowid >= ? ORDER BY rowid ASC").all(sessionId, target.message_order) as Array<{ id: string }>;
  const ids = rows.map((row) => row.id);
  const now = new Date().toISOString();
  const tx = sqlite.transaction(() => {
    sqlite.prepare("DELETE FROM agent_action_previews WHERE session_id = ? AND created_at >= ?").run(sessionId, target.created_at);
    sqlite.prepare("DELETE FROM agent_messages WHERE session_id = ? AND rowid >= ?").run(sessionId, target.message_order);
    sqlite.prepare("UPDATE agent_sessions SET updated_at = ? WHERE id = ?").run(now, sessionId);
  });
  tx();
  return ids;
}

export function listAgentMessages(sessionId: string, limit = 200): AgentMessageRecord[] {
  const messageLimit = clampMessageLimit(limit);
  return sqlite.prepare(`
    SELECT * FROM (
      SELECT rowid AS message_order, * FROM agent_messages
      WHERE session_id = ?
      ORDER BY rowid DESC
      LIMIT ?
    )
    ORDER BY message_order ASC
  `).all(sessionId, messageLimit).map(toAgentMessage);
}

export function listAgentMessagesPage(input: {
  sessionId: string;
  limit?: number;
  before?: AgentMessageCursor;
  after?: AgentMessageCursor;
  anchorMessageId?: string;
  turnIndex?: number;
}): AgentMessagePage {
  const limit = clampMessageLimit(input.limit);
  const total = countAgentUserTurns(input.sessionId);
  let direction: AgentMessagePageDirection = "latest";
  let rows: any[] = [];

  if (input.anchorMessageId && messageExists(input.sessionId, input.anchorMessageId)) {
    direction = "around";
    rows = listAgentMessagesAroundAnchor(input.sessionId, input.anchorMessageId, limit);
  } else if (input.turnIndex !== undefined && Number.isFinite(input.turnIndex)) {
    direction = "around";
    rows = listAgentMessagesAroundTurnIndex(input.sessionId, Math.floor(input.turnIndex), limit);
  } else if (input.before) {
    direction = "before";
    const beforeRowId = getAgentMessageRowId(input.sessionId, input.before.id);
    rows = sqlite.prepare(`
      SELECT * FROM (
        SELECT rowid AS message_order, * FROM agent_messages
        WHERE session_id = @sessionId
          AND rowid < @rowid
        ORDER BY rowid DESC
        LIMIT @limit
      )
      ORDER BY message_order ASC
    `).all({ sessionId: input.sessionId, rowid: beforeRowId ?? 0, limit });
  } else if (input.after) {
    direction = "after";
    const afterRowId = getAgentMessageRowId(input.sessionId, input.after.id);
    rows = sqlite.prepare(`
      SELECT * FROM agent_messages
      WHERE session_id = @sessionId
        AND rowid > @rowid
      ORDER BY rowid ASC
      LIMIT @limit
    `).all({ sessionId: input.sessionId, rowid: afterRowId ?? Number.MAX_SAFE_INTEGER, limit });
  } else {
    rows = sqlite.prepare(`
      SELECT * FROM (
        SELECT rowid AS message_order, * FROM agent_messages
        WHERE session_id = ?
        ORDER BY rowid DESC
        LIMIT ?
      )
      ORDER BY message_order ASC
    `).all(input.sessionId, limit);
  }

  const messages = rows.map(toAgentMessage);
  const first = messages[0];
  const last = messages[messages.length - 1];
  return {
    messages,
    total,
    window: {
      direction,
      limit,
      anchorMessageId: input.anchorMessageId,
      turnIndex: input.turnIndex
    },
    hasMoreBefore: first ? hasAgentMessageBefore(input.sessionId, first) : false,
    hasMoreAfter: last ? hasAgentMessageAfter(input.sessionId, last) : false,
    oldestCursor: toCursor(first),
    newestCursor: toCursor(last)
  };
}

function listAgentMessagesAroundAnchor(sessionId: string, messageId: string, limit: number) {
  const target = sqlite.prepare("SELECT rowid AS message_order, * FROM agent_messages WHERE session_id = ? AND id = ?").get(sessionId, messageId) as any;
  if (!target) return [];
  const beforeCount = Math.floor((limit - 1) / 2);
  const afterCount = limit - beforeCount - 1;
  const before = sqlite.prepare(`
    SELECT * FROM (
      SELECT rowid AS message_order, * FROM agent_messages
      WHERE session_id = @sessionId
        AND rowid < @rowid
      ORDER BY rowid DESC
      LIMIT @limit
    )
    ORDER BY message_order ASC
  `).all({ sessionId, rowid: target.message_order, limit: beforeCount });
  const after = sqlite.prepare(`
    SELECT * FROM agent_messages
    WHERE session_id = @sessionId
      AND rowid > @rowid
    ORDER BY rowid ASC
    LIMIT @limit
  `).all({ sessionId, rowid: target.message_order, limit: afterCount });
  return [...before, target, ...after];
}

function listAgentMessagesAroundTurnIndex(sessionId: string, turnIndex: number, limit: number) {
  const total = countAgentUserTurns(sessionId);
  if (total <= 0) return [];
  const normalizedTurnIndex = Math.min(total, Math.max(1, turnIndex));
  const target = sqlite.prepare(`
    SELECT id, created_at
    FROM agent_messages
    WHERE session_id = ? AND role = 'user' AND trim(content) <> ''
    ORDER BY rowid ASC
    LIMIT 1 OFFSET ?
  `).get(sessionId, normalizedTurnIndex - 1) as { id: string; created_at: string } | undefined;
  if (!target) return [];
  return listAgentMessagesAroundAnchor(sessionId, target.id, limit);
}

function countAgentUserTurns(sessionId: string) {
  const row = sqlite.prepare(`
    SELECT COUNT(*) AS count
    FROM agent_messages
    WHERE session_id = ? AND role = 'user' AND trim(content) <> ''
  `).get(sessionId) as { count: number };
  return row.count;
}

function hasAgentMessageBefore(sessionId: string, message: AgentMessageRecord) {
  const rowid = getAgentMessageRowId(sessionId, message.id);
  const row = sqlite.prepare(`
    SELECT 1 AS ok FROM agent_messages
    WHERE session_id = @sessionId
      AND rowid < @rowid
    LIMIT 1
  `).get({ sessionId, rowid: rowid ?? 0 }) as { ok: number } | undefined;
  return Boolean(row?.ok);
}

function hasAgentMessageAfter(sessionId: string, message: AgentMessageRecord) {
  const rowid = getAgentMessageRowId(sessionId, message.id);
  const row = sqlite.prepare(`
    SELECT 1 AS ok FROM agent_messages
    WHERE session_id = @sessionId
      AND rowid > @rowid
    LIMIT 1
  `).get({ sessionId, rowid: rowid ?? Number.MAX_SAFE_INTEGER }) as { ok: number } | undefined;
  return Boolean(row?.ok);
}

export function listAgentMessageIndex(sessionId: string, maxEntries = DEFAULT_AGENT_MESSAGE_INDEX_LIMIT): AgentMessageIndex {
  const rows = sqlite.prepare(`
    SELECT id, role, content, created_at
    FROM agent_messages
    WHERE session_id = ?
    ORDER BY rowid ASC
  `).all(sessionId) as Array<{ id: string; role: AgentMessageRole; content: string; created_at: string }>;
  ensureAgentConversationSummaries(sessionId, rows);
  const indexRows = rows.filter((row) => row.role === "user" && normalizeAgentMessageContent(row.content));
  const total = indexRows.length;
  const entryLimit = Math.max(20, Math.floor(maxEntries));
  const sparseStep = total <= entryLimit ? 1 : Math.ceil(total / entryLimit);
  const entries: AgentMessageIndexEntry[] = [];
  indexRows.forEach((row, index) => {
    const include = index === 0 || index === total - 1 || index % sparseStep === 0;
    if (!include) return;
    const date = new Date(row.created_at);
    const bucket = Number.isNaN(date.getTime())
      ? { key: row.created_at.slice(0, 13), label: row.created_at.slice(0, 13) }
      : formatMessageBucket(date);
    entries.push({
      messageId: row.id,
      turnIndex: index + 1,
      role: row.role,
      createdAt: row.created_at,
      title: previewText(normalizeAgentMessageContent(row.content), 80) || "对话片段",
      answerPreview: buildMessageIndexAnswerPreview(rows, rows.findIndex((item) => item.id === row.id)),
      preview: previewText(normalizeAgentMessageContent(row.content), 140),
      bucketKey: bucket.key,
      bucketLabel: bucket.label,
      sparse: sparseStep > 1
    });
  });
  return {
    total,
    sparseStep,
    entries,
    segments: listAgentConversationSummaries(sessionId)
  };
}

function buildMessageIndexTitle(rows: Array<{ role: AgentMessageRole; content: string }>, index: number) {
  const current = rows[index];
  const question = current?.role === "user"
    ? current
    : rows.slice(0, index + 1).reverse().find((row) => row.role === "user");
  return previewText(normalizeAgentMessageContent(question?.content ?? current?.content ?? ""), 80) || "对话片段";
}

function buildMessageIndexAnswerPreview(rows: Array<{ role: AgentMessageRole; content: string }>, index: number) {
  const current = rows[index];
  const answer = current?.role === "assistant"
    ? current
    : rows.slice(index + 1).find((row) => row.role === "assistant");
  return previewText(normalizeAgentMessageContent(answer?.content ?? ""), 220);
}

export function ensureAgentConversationSummaries(
  sessionId: string,
  rows?: Array<{ id: string; role: AgentMessageRole; content: string; created_at: string }>
): AgentMessageSegmentSummary[] {
  const orderedRows = rows ?? sqlite.prepare(`
    SELECT id, role, content, created_at
    FROM agent_messages
    WHERE session_id = ?
    ORDER BY rowid ASC
  `).all(sessionId) as Array<{ id: string; role: AgentMessageRole; content: string; created_at: string }>;
  const summarizableCount = Math.max(0, orderedRows.length - CONVERSATION_SUMMARY_RECENT_MESSAGE_EXEMPT);
  const now = new Date().toISOString();
  const records: AgentMessageSegmentSummary[] = [];

  for (let start = 0; start < summarizableCount; start += CONVERSATION_SUMMARY_SEGMENT_SIZE) {
    const endExclusive = Math.min(start + CONVERSATION_SUMMARY_SEGMENT_SIZE, summarizableCount);
    const segment = orderedRows.slice(start, endExclusive);
    const first = segment[0];
    const last = segment[segment.length - 1];
    if (!first || !last) continue;

    const built = buildConversationSummary(segment, start + 1, start + segment.length);
    records.push({
      id: `summary:${sessionId}:${first.id}:${last.id}`,
      startMessageId: first.id,
      endMessageId: last.id,
      startTurnIndex: start + 1,
      endTurnIndex: start + segment.length,
      messageCount: segment.length,
      createdAt: first.created_at,
      updatedAt: now,
      source: CONVERSATION_SUMMARY_SOURCE,
      ...built
    });
  }

  const deleteExisting = sqlite.prepare("DELETE FROM agent_conversation_summaries WHERE session_id = ? AND source = ?");
  const insert = sqlite.prepare(`
    INSERT INTO agent_conversation_summaries (
      id, session_id, start_message_id, end_message_id, start_turn_index, end_turn_index,
      message_count, title, summary, preview, keywords_json, source, created_at, updated_at
    )
    VALUES (
      @id, @sessionId, @startMessageId, @endMessageId, @startTurnIndex, @endTurnIndex,
      @messageCount, @title, @summary, @preview, @keywordsJson, @source, @createdAt, @updatedAt
    )
  `);
  sqlite.transaction(() => {
    deleteExisting.run(sessionId, CONVERSATION_SUMMARY_SOURCE);
    for (const record of records) {
      insert.run({
        id: record.id,
        sessionId,
        startMessageId: record.startMessageId,
        endMessageId: record.endMessageId,
        startTurnIndex: record.startTurnIndex,
        endTurnIndex: record.endTurnIndex,
        messageCount: record.messageCount,
        title: record.title,
        summary: record.summary,
        preview: record.preview,
        keywordsJson: JSON.stringify(record.keywords),
        source: record.source,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt
      });
    }
  })();

  return records;
}

export function listAgentConversationSummaries(sessionId: string, limit = 24): AgentMessageSegmentSummary[] {
  return sqlite.prepare(`
    SELECT * FROM agent_conversation_summaries
    WHERE session_id = ?
    ORDER BY start_turn_index ASC
    LIMIT ?
  `).all(sessionId, limit).map(toAgentConversationSummary);
}

function buildConversationSummary(
  segment: Array<{ id: string; role: AgentMessageRole; content: string; created_at: string }>,
  startTurnIndex: number,
  endTurnIndex: number
) {
  const firstUser = segment.find((row) => row.role === "user") ?? segment[0];
  const assistantTexts = segment.filter((row) => row.role === "assistant").map((row) => normalizeAgentMessageContent(row.content));
  const userTexts = segment.filter((row) => row.role === "user").map((row) => normalizeAgentMessageContent(row.content));
  const title = previewText(firstUser ? normalizeAgentMessageContent(firstUser.content) : "", 48) || `对话 ${startTurnIndex}-${endTurnIndex}`;
  const keywords = extractConversationKeywords([...userTexts, ...assistantTexts].join("\n"));
  const summaryParts = [
    `范围：#${startTurnIndex} - #${endTurnIndex}，共 ${segment.length} 条消息。`,
    userTexts.length ? `用户关注：${previewText(userTexts.slice(0, 4).join(" / "), 220)}` : "",
    assistantTexts.length ? `助手结论：${previewText(assistantTexts.slice(-3).join(" / "), 260)}` : "",
    keywords.length ? `关键词：${keywords.join("、")}` : ""
  ].filter(Boolean);
  const summary = summaryParts.join("\n");
  return {
    title,
    summary,
    preview: previewText(summary, 220),
    keywords
  };
}

function extractConversationKeywords(content: string) {
  const normalized = content.replace(/\s+/g, " ");
  const matches = normalized.match(/[A-Za-z0-9_./\\:-]{4,}/g) ?? [];
  const stopWords = new Set(["http", "https", "true", "false", "null", "undefined"]);
  const result: string[] = [];
  for (const match of matches) {
    const value = match.replace(/^[./\\:-]+|[./\\:-]+$/g, "");
    if (!value || stopWords.has(value.toLowerCase())) continue;
    if (result.includes(value)) continue;
    result.push(value);
    if (result.length >= 8) break;
  }
  return result;
}

export function saveAgentContextSnapshot(input: { sessionId: string; projectId?: string; snapshot: AgentContextSnapshot }): AgentContextSnapshotRecord {
  const now = new Date().toISOString();
  const record = {
    id: randomUUID(),
    sessionId: input.sessionId,
    projectId: input.projectId,
    snapshotJson: JSON.stringify(input.snapshot, null, 2),
    createdAt: now
  };
  sqlite.prepare(`
    INSERT INTO agent_context_snapshots (id, session_id, project_id, snapshot_json, created_at)
    VALUES (@id, @sessionId, @projectId, @snapshotJson, @createdAt)
  `).run({ ...record, projectId: record.projectId ?? null });
  sqlite.prepare("UPDATE agent_sessions SET updated_at = ? WHERE id = ?").run(now, input.sessionId);
  return getAgentContextSnapshot(record.id)!;
}

export function getAgentContextSnapshot(snapshotId: string): AgentContextSnapshotRecord | undefined {
  const row = sqlite.prepare("SELECT * FROM agent_context_snapshots WHERE id = ?").get(snapshotId);
  return row ? toAgentContextSnapshot(row) : undefined;
}

export function listAgentContextSnapshots(sessionId: string, limit = 20): AgentContextSnapshotRecord[] {
  return sqlite.prepare(`
    SELECT * FROM agent_context_snapshots
    WHERE session_id = ?
    ORDER BY created_at DESC
    LIMIT ?
  `).all(sessionId, limit).map(toAgentContextSnapshot);
}

export function listAgentActionPreviews(sessionId: string, status?: AgentActionPreviewRecord["status"], limit = 80): AgentActionPreviewRecord[] {
  const sql = status
    ? "SELECT * FROM agent_action_previews WHERE session_id = ? AND status = ? ORDER BY created_at DESC LIMIT ?"
    : "SELECT * FROM agent_action_previews WHERE session_id = ? ORDER BY created_at DESC LIMIT ?";
  const rows = status
    ? sqlite.prepare(sql).all(sessionId, status, limit)
    : sqlite.prepare(sql).all(sessionId, limit);
  return rows.map(toAgentActionPreview);
}

export function createAgentActionPreview(input: {
  sessionId: string;
  projectId?: string;
  actionKind: string;
  toolName?: string;
  title: string;
  summary: string;
  args?: Record<string, unknown>;
  affectedPaths?: string[];
  riskLevel?: AgentActionPreviewRecord["riskLevel"];
  expectedCostText?: string;
  expectedDurationText?: string;
  raw?: Record<string, unknown>;
}): AgentActionPreviewRecord {
  const now = new Date().toISOString();
  const record = {
    id: randomUUID(),
    sessionId: input.sessionId,
    projectId: input.projectId,
    status: "pending",
    actionKind: input.actionKind,
    toolName: input.toolName,
    title: input.title,
    summary: input.summary,
    argsJson: JSON.stringify(input.args ?? {}, null, 2),
    affectedPathsJson: JSON.stringify(input.affectedPaths ?? [], null, 2),
    riskLevel: input.riskLevel ?? "medium",
    expectedCostText: input.expectedCostText,
    expectedDurationText: input.expectedDurationText,
    createdAt: now,
    rawJson: JSON.stringify(input.raw ?? {}, null, 2)
  };
  sqlite.prepare(`
    INSERT INTO agent_action_previews (
      id, session_id, project_id, status, action_kind, tool_name, title, summary,
      args_json, affected_paths_json, risk_level, expected_cost_text, expected_duration_text,
      created_at, raw_json
    )
    VALUES (
      @id, @sessionId, @projectId, @status, @actionKind, @toolName, @title, @summary,
      @argsJson, @affectedPathsJson, @riskLevel, @expectedCostText, @expectedDurationText,
      @createdAt, @rawJson
    )
  `).run({
    ...record,
    projectId: record.projectId ?? null,
    toolName: record.toolName ?? null,
    expectedCostText: record.expectedCostText ?? null,
    expectedDurationText: record.expectedDurationText ?? null
  });
  sqlite.prepare("UPDATE agent_sessions SET updated_at = ? WHERE id = ?").run(now, input.sessionId);
  return getAgentActionPreview(record.id)!;
}

export function getAgentActionPreview(previewId: string): AgentActionPreviewRecord | undefined {
  const row = sqlite.prepare("SELECT * FROM agent_action_previews WHERE id = ?").get(previewId);
  return row ? toAgentActionPreview(row) : undefined;
}

export function decideAgentActionPreview(input: {
  id: string;
  decision: "approved" | "rejected";
  reason?: string;
}): AgentActionPreviewRecord | undefined {
  const now = new Date().toISOString();
  sqlite.prepare(`
    UPDATE agent_action_previews
    SET status = ?, decision = ?, decision_reason = ?, decided_at = ?
    WHERE id = ?
  `).run(input.decision, input.decision, input.reason ?? null, now, input.id);
  const preview = getAgentActionPreview(input.id);
  if (preview) sqlite.prepare("UPDATE agent_sessions SET updated_at = ? WHERE id = ?").run(now, preview.sessionId);
  return preview;
}

export function updateAgentActionPreviewStatus(input: {
  id: string;
  status: AgentActionPreviewRecord["status"];
  raw?: Record<string, unknown>;
}): AgentActionPreviewRecord | undefined {
  const now = new Date().toISOString();
  const current = getAgentActionPreview(input.id);
  if (!current) return undefined;
  const raw = input.raw ? { ...current.raw, ...input.raw } : current.raw;
  sqlite.prepare(`
    UPDATE agent_action_previews
    SET status = ?, raw_json = ?
    WHERE id = ?
  `).run(input.status, JSON.stringify(raw, null, 2), input.id);
  sqlite.prepare("UPDATE agent_sessions SET updated_at = ? WHERE id = ?").run(now, current.sessionId);
  return getAgentActionPreview(input.id);
}
