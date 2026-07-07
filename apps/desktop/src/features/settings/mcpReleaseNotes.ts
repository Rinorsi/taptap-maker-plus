import { type McpPackageUpdateStatus } from "../../api";

const DEFAULT_CHANGELOG_TEXT = "暂无更新日志";

export function getMcpReleaseNotesForVersion(status: McpPackageUpdateStatus | undefined, version: string) {
  const content = status?.releaseNotes?.trim() || DEFAULT_CHANGELOG_TEXT;
  const normalizedVersion = version.trim().replace(/^v/i, "");
  if (!normalizedVersion) return content;

  const lines = content.split("\n");
  const headingPattern = /^##\s+@taptap\/maker@(.+?)\s*$/;
  let startIndex = -1;
  let endIndex = lines.length;

  for (let index = 0; index < lines.length; index += 1) {
    const match = headingPattern.exec(lines[index].trim());
    if (!match) continue;
    const headingVersion = match[1].trim().replace(/^v/i, "");
    if (startIndex >= 0) {
      endIndex = index;
      break;
    }
    if (headingVersion === normalizedVersion) {
      startIndex = index;
    }
  }

  if (startIndex < 0) {
    return [
      `## @taptap/maker@${normalizedVersion}`,
      "",
      "当前更新日志中没有找到这个版本的条目。"
    ].join("\n");
  }

  return lines.slice(startIndex, endIndex).join("\n").trim() || DEFAULT_CHANGELOG_TEXT;
}
