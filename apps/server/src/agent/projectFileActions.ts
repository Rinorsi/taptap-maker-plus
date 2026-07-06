import fs from "node:fs";
import path from "node:path";

const DEFAULT_MAX_READ_BYTES = 96 * 1024;
const DEFAULT_MAX_LIST_ENTRIES = 200;
const DEFAULT_MAX_SEARCH_RESULTS = 80;
const TEXT_EXTENSIONS = new Set([
  ".txt", ".md", ".markdown", ".json", ".jsonc", ".log", ".lua", ".js", ".jsx", ".ts", ".tsx",
  ".css", ".html", ".xml", ".yaml", ".yml", ".csv", ".ini", ".toml", ".h", ".hpp", ".c", ".cpp"
]);
const EXCLUDED_DIRS = new Set([".git", "node_modules", "dist", "build", ".turbo", ".next", "target", "Library", "Temp"]);

export type ProjectFileChangePreview = {
  relativePath: string;
  status: "added" | "modified";
  diff: string;
  summary: string;
};

export function resolveAgentProjectPath(projectRoot: string, relativePath = ".") {
  const normalized = relativePath.replaceAll("\\", "/").replace(/^\/+/, "");
  if (path.isAbsolute(relativePath)) throw new Error("Agent 文件路径必须是当前项目内的相对路径。");
  const fullPath = path.resolve(projectRoot, normalized || ".");
  const root = path.resolve(projectRoot);
  if (fullPath !== root && !fullPath.startsWith(root + path.sep)) {
    throw new Error(`路径越界，已拒绝：${relativePath}`);
  }
  return { fullPath, relativePath: path.relative(root, fullPath).replaceAll("\\", "/") || "." };
}

export function listProjectTextFiles(projectRoot: string, input: { directory?: string; maxEntries?: number }) {
  const root = resolveAgentProjectPath(projectRoot, input.directory ?? ".");
  if (!fs.existsSync(root.fullPath)) throw new Error(`目录不存在：${root.relativePath}`);
  if (!fs.statSync(root.fullPath).isDirectory()) throw new Error(`不是目录：${root.relativePath}`);
  const maxEntries = Math.max(1, Math.min(input.maxEntries ?? DEFAULT_MAX_LIST_ENTRIES, 1000));
  const entries: Array<{ path: string; kind: "file" | "directory"; sizeBytes?: number }> = [];
  const stack = [root.fullPath];
  while (stack.length && entries.length < maxEntries) {
    const current = stack.shift()!;
    for (const dirent of fs.readdirSync(current, { withFileTypes: true })) {
      if (entries.length >= maxEntries) break;
      if (dirent.isDirectory() && EXCLUDED_DIRS.has(dirent.name)) continue;
      const fullPath = path.join(current, dirent.name);
      const relative = path.relative(projectRoot, fullPath).replaceAll("\\", "/");
      if (dirent.isDirectory()) {
        entries.push({ path: relative, kind: "directory" });
        stack.push(fullPath);
      } else if (isTextFile(fullPath)) {
        entries.push({ path: relative, kind: "file", sizeBytes: fs.statSync(fullPath).size });
      }
    }
  }
  return { root: root.relativePath, entries, truncated: entries.length >= maxEntries };
}

export function readProjectTextFile(projectRoot: string, input: { path: string; maxBytes?: number }) {
  const target = resolveAgentProjectPath(projectRoot, input.path);
  if (!fs.existsSync(target.fullPath)) throw new Error(`文件不存在：${target.relativePath}`);
  if (!fs.statSync(target.fullPath).isFile()) throw new Error(`不是文件：${target.relativePath}`);
  if (!isTextFile(target.fullPath)) throw new Error(`不是受支持的文本文件：${target.relativePath}`);
  const maxBytes = Math.max(1024, Math.min(input.maxBytes ?? DEFAULT_MAX_READ_BYTES, 512 * 1024));
  const buffer = fs.readFileSync(target.fullPath);
  const truncated = buffer.byteLength > maxBytes;
  return {
    path: target.relativePath,
    sizeBytes: buffer.byteLength,
    content: buffer.subarray(0, maxBytes).toString("utf8"),
    truncated
  };
}

export function searchProjectText(projectRoot: string, input: { query: string; directory?: string; maxResults?: number }) {
  const query = input.query;
  if (!query.trim()) throw new Error("搜索 query 不能为空。");
  const root = resolveAgentProjectPath(projectRoot, input.directory ?? ".");
  const maxResults = Math.max(1, Math.min(input.maxResults ?? DEFAULT_MAX_SEARCH_RESULTS, 500));
  const results: Array<{ path: string; line: number; preview: string }> = [];
  for (const file of walkTextFiles(root.fullPath)) {
    if (results.length >= maxResults) break;
    const relative = path.relative(projectRoot, file).replaceAll("\\", "/");
    const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
    for (let index = 0; index < lines.length && results.length < maxResults; index += 1) {
      if (lines[index]?.includes(query)) {
        results.push({ path: relative, line: index + 1, preview: lines[index].trim().slice(0, 240) });
      }
    }
  }
  return { query, results, truncated: results.length >= maxResults };
}

export function previewProjectFileCreate(projectRoot: string, input: { path: string; content: string }): ProjectFileChangePreview {
  const target = resolveAgentProjectPath(projectRoot, input.path);
  if (fs.existsSync(target.fullPath)) throw new Error(`文件已存在，不能 create：${target.relativePath}`);
  return {
    relativePath: target.relativePath,
    status: "added",
    diff: unifiedDiff(target.relativePath, "", input.content),
    summary: `新建 ${target.relativePath}，${Buffer.byteLength(input.content, "utf8")} bytes`
  };
}

export function previewProjectFileWrite(projectRoot: string, input: { path: string; content: string }): ProjectFileChangePreview {
  const target = resolveAgentProjectPath(projectRoot, input.path);
  const before = fs.existsSync(target.fullPath) ? fs.readFileSync(target.fullPath, "utf8") : "";
  return {
    relativePath: target.relativePath,
    status: fs.existsSync(target.fullPath) ? "modified" : "added",
    diff: unifiedDiff(target.relativePath, before, input.content),
    summary: `${fs.existsSync(target.fullPath) ? "覆盖" : "新建"} ${target.relativePath}`
  };
}

export function previewProjectFileEdit(projectRoot: string, input: { path: string; oldText: string; newText: string; replaceAll?: boolean }): ProjectFileChangePreview {
  const target = resolveAgentProjectPath(projectRoot, input.path);
  if (!fs.existsSync(target.fullPath)) throw new Error(`文件不存在：${target.relativePath}`);
  const before = fs.readFileSync(target.fullPath, "utf8");
  if (!before.includes(input.oldText)) throw new Error(`文件中未找到 oldText：${target.relativePath}`);
  const after = input.replaceAll ? before.split(input.oldText).join(input.newText) : before.replace(input.oldText, input.newText);
  return {
    relativePath: target.relativePath,
    status: "modified",
    diff: unifiedDiff(target.relativePath, before, after),
    summary: `编辑 ${target.relativePath}`
  };
}

export function applyProjectFileChange(projectRoot: string, actionKind: "file_create" | "file_write" | "file_edit", args: Record<string, unknown>) {
  if (actionKind === "file_create") {
    const input = readCreateWriteArgs(args);
    const preview = previewProjectFileCreate(projectRoot, input);
    writeFile(projectRoot, preview.relativePath, input.content, false);
    return preview;
  }
  if (actionKind === "file_write") {
    const input = readCreateWriteArgs(args);
    const preview = previewProjectFileWrite(projectRoot, input);
    writeFile(projectRoot, preview.relativePath, input.content, true);
    return preview;
  }
  const input = readEditArgs(args);
  const preview = previewProjectFileEdit(projectRoot, input);
  const target = resolveAgentProjectPath(projectRoot, input.path);
  const before = fs.readFileSync(target.fullPath, "utf8");
  const after = input.replaceAll ? before.split(input.oldText).join(input.newText) : before.replace(input.oldText, input.newText);
  writeFile(projectRoot, preview.relativePath, after, true);
  return preview;
}

function readCreateWriteArgs(args: Record<string, unknown>) {
  const targetPath = typeof args.path === "string" ? args.path : "";
  const content = typeof args.content === "string" ? args.content : "";
  if (!targetPath) throw new Error("文件动作需要 path。");
  return { path: targetPath, content };
}

function readEditArgs(args: Record<string, unknown>) {
  const targetPath = typeof args.path === "string" ? args.path : "";
  const oldText = typeof args.oldText === "string" ? args.oldText : "";
  const newText = typeof args.newText === "string" ? args.newText : "";
  if (!targetPath || !oldText) throw new Error("file_edit 需要 path 和 oldText。");
  return { path: targetPath, oldText, newText, replaceAll: args.replaceAll === true };
}

function writeFile(projectRoot: string, relativePath: string, content: string, allowOverwrite: boolean) {
  const target = resolveAgentProjectPath(projectRoot, relativePath);
  if (!allowOverwrite && fs.existsSync(target.fullPath)) throw new Error(`文件已存在：${target.relativePath}`);
  fs.mkdirSync(path.dirname(target.fullPath), { recursive: true });
  fs.writeFileSync(target.fullPath, content, "utf8");
}

function* walkTextFiles(root: string): Generator<string> {
  if (!fs.existsSync(root)) return;
  for (const dirent of fs.readdirSync(root, { withFileTypes: true })) {
    if (dirent.isDirectory() && EXCLUDED_DIRS.has(dirent.name)) continue;
    const fullPath = path.join(root, dirent.name);
    if (dirent.isDirectory()) yield* walkTextFiles(fullPath);
    else if (isTextFile(fullPath)) yield fullPath;
  }
}

function isTextFile(fullPath: string) {
  const ext = path.extname(fullPath).toLowerCase();
  if (TEXT_EXTENSIONS.has(ext)) return true;
  if (fs.statSync(fullPath).size > 512 * 1024) return false;
  try {
    const buffer = fs.readFileSync(fullPath);
    return !buffer.includes(0);
  } catch {
    return false;
  }
}

function unifiedDiff(relativePath: string, before: string, after: string) {
  if (before === after) return "";
  const beforeLines = before.split(/\r?\n/);
  const afterLines = after.split(/\r?\n/);
  const output = [`--- a/${relativePath}`, `+++ b/${relativePath}`];
  const max = Math.max(beforeLines.length, afterLines.length);
  for (let index = 0; index < max; index += 1) {
    const oldLine = beforeLines[index];
    const newLine = afterLines[index];
    if (oldLine === newLine) {
      if (oldLine !== undefined) output.push(` ${oldLine}`);
    } else {
      if (oldLine !== undefined) output.push(`-${oldLine}`);
      if (newLine !== undefined) output.push(`+${newLine}`);
    }
  }
  return output.join("\n").slice(0, 48_000);
}
