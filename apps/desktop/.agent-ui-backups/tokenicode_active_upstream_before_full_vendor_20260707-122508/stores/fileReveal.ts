export const KNOWN_FILE_EXTENSIONS = new Set([
  "ts", "tsx", "js", "jsx", "json", "md", "txt", "css", "html", "lua", "xml", "yaml", "yml", "log", "py", "rs", "go", "toml", "csv", "sql",
]);

export function classifyPathToken(value: string): "file" | "folder" | null {
  const token = value.trim();
  if (!token) return null;
  if (token.endsWith("/") || token.endsWith("\\")) return "folder";
  if (/^[A-Za-z]:[\\/]/.test(token) || token.startsWith("/") || token.startsWith("./") || token.startsWith("../")) return token.includes(".") ? "file" : "folder";
  const ext = token.split(".").pop()?.toLowerCase();
  return ext && KNOWN_FILE_EXTENSIONS.has(ext) ? "file" : null;
}

export function resolvePathToken(token: string, workingDirectory: string): string {
  if (/^[A-Za-z]:[\\/]/.test(token) || token.startsWith("/")) return token;
  const base = workingDirectory.replace(/[\\/]+$/g, "");
  if (!base) return token;
  const separator = base.includes("\\") ? "\\" : "/";
  return `${base}${separator}${token.replace(/^[./\\]+/g, "").replace(/[\\/]/g, separator)}`;
}
