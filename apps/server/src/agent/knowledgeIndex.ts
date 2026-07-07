import fs from "node:fs";
import path from "node:path";
import type { AgentKnowledgeReference } from "../types.js";

const DEFAULT_URHOX_DOCS_DIR = "C:\\Users\\Administrator\\Documents\\Codex\\2026-07-04\\wo\\work\\urhox-distilled-docs";
const MAX_KNOWLEDGE_REFERENCES = 180;
const MAX_SUMMARY_CHARS = 260;

function getUrhoxDocsRoot() {
  return (process.env.TAPTAP_URHOX_DISTILLED_DOCS_DIR?.trim() || DEFAULT_URHOX_DOCS_DIR);
}

function normalizeRelativePath(value: string) {
  return value.replace(/\\/g, "/");
}

function walkMarkdownFiles(root: string, current = root): string[] {
  const entries = fs.readdirSync(current, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    if (entry.name === ".git") continue;
    const absolutePath = path.join(current, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkMarkdownFiles(root, absolutePath));
      continue;
    }
    if (entry.isFile() && entry.name.toLowerCase().endsWith(".md")) {
      files.push(absolutePath);
    }
  }
  return files;
}

function readTitle(content: string, fileName: string) {
  const heading = content.match(/^#\s+(.+)$/m)?.[1]?.trim();
  if (heading) return heading;
  return fileName.replace(/\.md$/i, "");
}

function compactSummary(content: string) {
  const lines = content
    .split(/\r?\n/)
    .map((line) => line.replace(/^>\s?/, "").trim())
    .filter((line) =>
      line &&
      !line.startsWith("#") &&
      !line.startsWith("---") &&
      !line.startsWith("|") &&
      !line.startsWith("```")
    );
  const preferred = lines.find((line) => /这是什么|适用场景|核心目标|目标|摘要|推荐度/.test(line)) ?? lines[0] ?? "";
  const compacted = preferred.replace(/\s+/g, " ").trim();
  return compacted.length > MAX_SUMMARY_CHARS
    ? `${compacted.slice(0, MAX_SUMMARY_CHARS - 1)}…`
    : compacted;
}

function makeKnowledgeId(relativePath: string) {
  return `knowledge:urhox:${relativePath}`;
}

export function listAgentKnowledgeReferences(): AgentKnowledgeReference[] {
  const root = getUrhoxDocsRoot();
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) return [];

  return walkMarkdownFiles(root)
    .sort((left, right) => normalizeRelativePath(path.relative(root, left)).localeCompare(normalizeRelativePath(path.relative(root, right)), "zh-CN"))
    .slice(0, MAX_KNOWLEDGE_REFERENCES)
    .map((absolutePath) => {
      const content = fs.readFileSync(absolutePath, "utf8");
      const relativePath = normalizeRelativePath(path.relative(root, absolutePath));
      const category = relativePath.includes("/") ? relativePath.split("/")[0] ?? "" : "root";
      const title = readTitle(content, path.basename(absolutePath));
      return {
        id: makeKnowledgeId(relativePath),
        title,
        relativePath,
        absolutePath,
        category,
        summary: compactSummary(content),
        referenceOnly: true,
      };
    });
}
