import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const workspaceRoot = path.resolve(import.meta.dirname, "..");
const rootPackagePath = path.join(workspaceRoot, "package.json");
const appVersionPath = path.join(workspaceRoot, "app-version.json");
const tauriCliPackagePath = path.join(workspaceRoot, "node_modules", "@tauri-apps", "cli", "package.json");
const tauriConfigPath = path.join(workspaceRoot, "src-tauri", "tauri.conf.json");
const tauriCargoPath = path.join(workspaceRoot, "src-tauri", "Cargo.toml");
const tauriSrcDir = path.join(workspaceRoot, "src-tauri", "src");
const desktopUiViteConfigPath = path.join(workspaceRoot, "apps", "desktop", "vite.config.ts");
const desktopUiSourceIndex = path.join(workspaceRoot, "apps", "desktop", "index.html");
const desktopUiDistIndex = path.join(workspaceRoot, "apps", "desktop", "dist", "index.html");
const desktopUiDistDesktopLoading = path.join(workspaceRoot, "apps", "desktop", "dist", "desktop-loading.html");
const serverDistIndex = path.join(workspaceRoot, "apps", "server", "dist", "index.js");
const desktopDistDir = path.join(workspaceRoot, "desktop-dist");
const desktopSeededNpmCacheDir = path.join(desktopDistDir, "data", "npm-cache");
const desktopRuntimeManifestPath = path.join(desktopDistDir, "desktop-runtime-manifest.json");
const desktopUiIdentityName = 'name="taptap-maker-plus"';
const desktopUiIdentityContent = 'content="desktop-ui"';
const optionalBundledReadOnlyPaths = [
  "docs/help",
  "docs/templates",
  "docs/workflow-templates"
];

type JsonObject = Record<string, unknown>;

type MakerPackageCache = {
  packageDir: string;
  packageJsonPath: string;
  version: string;
  binPath: string;
  mainPath: string;
};

function relative(filePath: string) {
  return path.relative(workspaceRoot, filePath).replaceAll(path.sep, "/");
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readJsonObject(filePath: string) {
  const parsed = JSON.parse(fs.readFileSync(filePath, "utf8")) as unknown;
  if (!isObject(parsed)) {
    throw new Error(`Expected JSON object: ${relative(filePath)}`);
  }
  return parsed;
}

function commandVersion(command: string, args: string[]) {
  const usesCmdShim = process.platform === "win32" && ["npm", "npx"].includes(command);
  const executable = usesCmdShim ? "cmd.exe" : command;
  const spawnArgs = usesCmdShim ? ["/d", "/s", "/c", [command, ...args].join(" ")] : args;
  const result = spawnSync(executable, spawnArgs, {
    cwd: workspaceRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"]
  });
  if (result.error) {
    throw new Error(`Command unavailable: ${command} ${args.join(" ")} (${result.error.message})`);
  }
  if (result.status !== 0) {
    const details = (result.stderr || result.stdout || "").trim();
    throw new Error(`Command failed: ${command} ${args.join(" ")}${details ? `\n${details}` : ""}`);
  }
  return result.stdout.trim();
}

function requireFile(filePath: string) {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    throw new Error(`Required file missing: ${relative(filePath)}`);
  }
}

function requireDirectory(dirPath: string) {
  if (!fs.existsSync(dirPath) || !fs.statSync(dirPath).isDirectory()) {
    throw new Error(`Required directory missing: ${relative(dirPath)}`);
  }
}

function requireString(value: unknown, label: string) {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`Expected non-empty string: ${label}`);
  }
  return value;
}

function requireObject(value: unknown, label: string) {
  if (!isObject(value)) {
    throw new Error(`Expected object: ${label}`);
  }
  return value;
}

function requireArray(value: unknown, label: string) {
  if (!Array.isArray(value)) {
    throw new Error(`Expected array: ${label}`);
  }
  return value;
}

function requireExactString(value: unknown, expected: string, label: string) {
  const actual = requireString(value, label);
  if (actual !== expected) {
    throw new Error(`Unexpected ${label}: ${actual}`);
  }
  return actual;
}

function resolveFromDir(baseFile: string, relativePath: string) {
  return path.resolve(path.dirname(baseFile), relativePath);
}

function requirePackageScript(packageJson: JsonObject, scriptName: string, expectedCommand: string) {
  const scripts = requireObject(packageJson.scripts, "package.json scripts");
  requireExactString(scripts[scriptName], expectedCommand, `package.json scripts.${scriptName}`);
}

function requireDesktopUiAssets() {
  requireFile(desktopUiSourceIndex);
  requireFile(desktopUiDistIndex);
  requireFile(desktopUiDistDesktopLoading);
  const desktopLoadingHtml = fs.readFileSync(desktopUiDistDesktopLoading, "utf8");
  for (const forbiddenText of ["等待本地端口映射 (5173)", "window.location.replace(\"http://localhost:5173\")", "window.location.replace(\"index.html\")"]) {
    if (desktopLoadingHtml.includes(forbiddenText)) {
      throw new Error(`${relative(desktopUiDistDesktopLoading)} includes forbidden release loading behavior: ${forbiddenText}`);
    }
  }
  const sourceHtml = fs.readFileSync(desktopUiSourceIndex, "utf8");
  if (!sourceHtml.includes(desktopUiIdentityName) || !sourceHtml.includes(desktopUiIdentityContent)) {
    throw new Error(`${relative(desktopUiSourceIndex)} does not include the desktop UI identity meta`);
  }
  const html = fs.readFileSync(desktopUiDistIndex, "utf8");
  if (!html.includes(desktopUiIdentityName) || !html.includes(desktopUiIdentityContent)) {
    throw new Error(`${relative(desktopUiDistIndex)} does not include the desktop UI identity meta`);
  }
  const assetPaths = Array.from(html.matchAll(/(?:src|href)="([^"]+)"/g), (match) => match[1])
    .filter((assetPath) => assetPath.startsWith("/assets/"));
  if (assetPaths.length === 0) {
    throw new Error(`No built assets referenced by ${relative(desktopUiDistIndex)}`);
  }
  for (const assetPath of assetPaths) {
    requireFile(path.join(workspaceRoot, "apps", "desktop", "dist", assetPath));
  }
  return assetPaths;
}

function requireViteDevServerConfig() {
  requireFile(desktopUiViteConfigPath);
  const viteConfig = fs.readFileSync(desktopUiViteConfigPath, "utf8");
  for (const requiredText of ['host: "127.0.0.1"', "port: 5173", "strictPort: true"]) {
    if (!viteConfig.includes(requiredText)) {
      throw new Error(`${relative(desktopUiViteConfigPath)} does not include ${requiredText}`);
    }
  }
}

function requireServerArtifact() {
  requireFile(serverDistIndex);
  requireFile(path.join(workspaceRoot, "apps", "server", "dist", "generated", "appVersion.js"));
  requireFile(path.join(workspaceRoot, "apps", "server", "dist", "lib", "config.js"));
  requireFile(path.join(workspaceRoot, "apps", "server", "dist", "routes", "api.js"));
  requireFile(path.join(workspaceRoot, "apps", "server", "dist", "services", "mcpRuntime.js"));
  requireFile(path.join(workspaceRoot, "apps", "server", "dist", "services", "staticDesktopUi.js"));
  const serverEntry = fs.readFileSync(serverDistIndex, "utf8");
  for (const requiredImport of ["./routes/api.js", "./services/staticDesktopUi.js", "./services/mcpRuntime.js"]) {
    if (!serverEntry.includes(requiredImport)) {
      throw new Error(`${relative(serverDistIndex)} does not reference ${requiredImport}`);
    }
  }
  const serverConfigPath = path.join(workspaceRoot, "apps", "server", "dist", "lib", "config.js");
  const serverConfig = fs.readFileSync(serverConfigPath, "utf8");
  for (const requiredEnv of ["TAPTAP_DATA_DIR", "TAPTAP_WORKSPACE_ROOT", "TAPTAP_DESKTOP_UI_DIST_DIR", "TAPTAP_MAKER_NPM_CACHE_DIR", "TAPTAP_MCP_LOG_DIR", "TAPTAP_DESKTOP_INSTANCE_TOKEN"]) {
    if (!serverConfig.includes(requiredEnv)) {
      throw new Error(`${relative(serverConfigPath)} does not reference ${requiredEnv}`);
    }
  }
  const staticDesktopUiPath = path.join(workspaceRoot, "apps", "server", "dist", "services", "staticDesktopUi.js");
  const staticDesktopUi = fs.readFileSync(staticDesktopUiPath, "utf8");
  if (!staticDesktopUi.includes("desktopUiDistDir")) {
    throw new Error(`${relative(staticDesktopUiPath)} does not reference config.desktopUiDistDir`);
  }
  const apiPath = path.join(workspaceRoot, "apps", "server", "dist", "routes", "api.js");
  const api = fs.readFileSync(apiPath, "utf8");
  for (const requiredText of ["/api/desktop/readiness", "../generated/appVersion.js", "desktopInstanceToken", "TAPTAP_DESKTOP_INSTANCE_TOKEN"]) {
    if (!api.includes(requiredText)) {
      throw new Error(`${relative(apiPath)} does not include ${requiredText}`);
    }
  }
  const appVersionSource = readJsonObject(appVersionPath);
  const appVersionDistPath = path.join(workspaceRoot, "apps", "server", "dist", "generated", "appVersion.js");
  const appVersionDist = fs.readFileSync(appVersionDistPath, "utf8");
  for (const key of ["appId", "displayVersion", "packageVersion"]) {
    const value = requireString(appVersionSource[key], `app-version.json ${key}`);
    if (!appVersionDist.includes(value)) {
      throw new Error(`${relative(appVersionDistPath)} does not include app-version.json ${key}`);
    }
  }
}

function requireNpmCache(cacheRoot: string) {
  requireDirectory(cacheRoot);
  requireDirectory(path.join(cacheRoot, "_cacache"));
  requireDirectory(path.join(cacheRoot, "_cacache", "content-v2"));
  requireDirectory(path.join(cacheRoot, "_cacache", "index-v5"));
  requireDirectory(path.join(cacheRoot, "_npx"));
}

function findMakerPackageCache(cacheRoot: string): MakerPackageCache | undefined {
  const npxRoot = path.join(cacheRoot, "_npx");
  if (!fs.existsSync(npxRoot)) return undefined;
  for (const entry of fs.readdirSync(npxRoot)) {
    const packageDir = path.join(npxRoot, entry, "node_modules", "@taptap", "maker");
    const packageJsonPath = path.join(packageDir, "package.json");
    if (fs.existsSync(packageJsonPath)) {
      const parsed = readJsonObject(packageJsonPath);
      requireExactString(parsed.name, "@taptap/maker", `${relative(packageJsonPath)} name`);
      const version = requireString(parsed.version, `${relative(packageJsonPath)} version`);
      const bin = requireObject(parsed.bin, `${relative(packageJsonPath)} bin`);
      const binPath = path.join(packageDir, requireString(bin["taptap-maker"], `${relative(packageJsonPath)} bin.taptap-maker`));
      const mainPath = path.join(packageDir, requireString(parsed.main, `${relative(packageJsonPath)} main`));
      requireFile(binPath);
      requireFile(mainPath);
      return { packageDir, packageJsonPath, version, binPath, mainPath };
    }
  }
  return undefined;
}

function requireDesktopRuntimeManifest(makerCache: MakerPackageCache) {
  requireFile(desktopRuntimeManifestPath);
  const manifest = readJsonObject(desktopRuntimeManifestPath);
  const nodeRuntime = requireObject(manifest.nodeRuntime, "desktop-runtime-manifest.json nodeRuntime");
  requireExactString(nodeRuntime.node, "node-runtime/node.exe", "desktop-runtime-manifest.json nodeRuntime.node");
  requireExactString(nodeRuntime.npm, "node-runtime/npm.cmd", "desktop-runtime-manifest.json nodeRuntime.npm");
  requireExactString(nodeRuntime.npx, "node-runtime/npx.cmd", "desktop-runtime-manifest.json nodeRuntime.npx");
  requireString(nodeRuntime.nodeVersion, "desktop-runtime-manifest.json nodeRuntime.nodeVersion");
  requireString(nodeRuntime.npmVersion, "desktop-runtime-manifest.json nodeRuntime.npmVersion");
  requireString(nodeRuntime.npxVersion, "desktop-runtime-manifest.json nodeRuntime.npxVersion");
  const makerPackage = requireObject(manifest.makerPackage, "desktop-runtime-manifest.json makerPackage");
  requireExactString(makerPackage.name, "@taptap/maker", "desktop-runtime-manifest.json makerPackage.name");
  requireExactString(makerPackage.version, makerCache.version, "desktop-runtime-manifest.json makerPackage.version");
  requireExactString(
    makerPackage.packageJson,
    path.relative(desktopDistDir, makerCache.packageJsonPath).replaceAll(path.sep, "/"),
    "desktop-runtime-manifest.json makerPackage.packageJson"
  );
  requireExactString(manifest.npmCache, "data/npm-cache", "desktop-runtime-manifest.json npmCache");
  return manifest;
}

function requireCargoTauriDependency(cargoToml: string, crateName: string) {
  const match = cargoToml.match(new RegExp(`^${crateName} = \\{ version = "([^"]+)"`, "m"));
  if (!match) {
    throw new Error(`Missing Cargo dependency version for ${crateName}`);
  }
  return match[1];
}

function requireTauriConfig(rootPackage: JsonObject, tauriCliPackage: JsonObject) {
  requireFile(tauriConfigPath);
  const tauriConfig = readJsonObject(tauriConfigPath);
  const schema = requireString(tauriConfig.$schema, "tauri.conf.json $schema");
  requireFile(resolveFromDir(tauriConfigPath, schema));
  requireString(tauriConfig.productName, "tauri.conf.json productName");
  requireString(tauriConfig.version, "tauri.conf.json version");
  requireString(tauriConfig.identifier, "tauri.conf.json identifier");

  const build = requireObject(tauriConfig.build, "tauri.conf.json build");
  const frontendDist = requireExactString(build.frontendDist, "../apps/desktop/dist", "tauri.conf.json build.frontendDist");
  const devUrl = requireExactString(build.devUrl, "http://127.0.0.1:5173", "tauri.conf.json build.devUrl");
  const beforeDevCommand = requireExactString(build.beforeDevCommand, "node scripts/ensure-dev-desktop-ui.mjs", "tauri.conf.json build.beforeDevCommand");
  const beforeBuildCommand = requireExactString(build.beforeBuildCommand, "npm run build:desktop", "tauri.conf.json build.beforeBuildCommand");
  requirePackageScript(rootPackage, "dev:desktop-ui", "npm run dev --workspace @taptap/desktop");
  requirePackageScript(rootPackage, "dev:server", "npm run dev --workspace @taptap/server");
  requirePackageScript(rootPackage, "sync:version", "node scripts/sync-app-version.mjs");
  requirePackageScript(rootPackage, "build", "npm run sync:version && npm run build --workspace @taptap/server && npm run build --workspace @taptap/desktop");
  requirePackageScript(rootPackage, "prepare:desktop", "node scripts/prepare-desktop-resources.mjs");
  requirePackageScript(rootPackage, "build:desktop", "npm run build && npm run sync:version && npm run prepare:desktop && npm run verify:desktop");
  requireDirectory(resolveFromDir(tauriConfigPath, frontendDist));

  const app = requireObject(tauriConfig.app, "tauri.conf.json app");
  const windows = requireArray(app.windows, "tauri.conf.json app.windows");
  if (windows.length === 0) {
    throw new Error("tauri.conf.json app.windows is empty");
  }
  const mainWindow = requireObject(windows[0], "tauri.conf.json app.windows[0]");
  requireExactString(mainWindow.url, "desktop-loading.html", "tauri.conf.json app.windows[0].url");
  const bundle = requireObject(tauriConfig.bundle, "tauri.conf.json bundle");
  requireExactString(bundle.targets, "nsis", "tauri.conf.json bundle.targets");
  const resources = requireObject(bundle.resources, "tauri.conf.json bundle.resources");
  if (resources["../desktop-dist"] !== "") {
    throw new Error("Unexpected tauri.conf.json bundle.resources../desktop-dist");
  }
  requireDirectory(desktopDistDir);
  requireFile(path.join(desktopDistDir, "apps", "server", "dist", "index.js"));
  requireFile(path.join(desktopDistDir, "apps", "server", "package.json"));
  requireFile(path.join(desktopDistDir, "apps", "desktop", "dist", "index.html"));
  requireFile(desktopRuntimeManifestPath);
  requireFile(path.join(desktopDistDir, "node-runtime", "node.exe"));
  requireFile(path.join(desktopDistDir, "node-runtime", "npm.cmd"));
  requireFile(path.join(desktopDistDir, "node-runtime", "npx.cmd"));
  requireFile(path.join(desktopDistDir, "node-runtime", "node_modules", "npm", "bin", "npm-cli.js"));
  requireFile(path.join(desktopDistDir, "node-runtime", "node_modules", "npm", "bin", "npx-cli.js"));
  requireFile(path.join(desktopDistDir, "Export Diagnostics.cmd"));
  requireFile(path.join(desktopDistDir, "collect-desktop-diagnostics.mjs"));
  requireFile(path.join(desktopDistDir, "node_modules", "better-sqlite3", "build", "Release", "better_sqlite3.node"));
  requireDirectory(desktopSeededNpmCacheDir);
  const bundledMakerCache = findMakerPackageCache(desktopSeededNpmCacheDir);
  if (!bundledMakerCache) {
    throw new Error("No bundled @taptap/maker package found under desktop-dist/data/npm-cache/_npx");
  }
  requireDesktopRuntimeManifest(bundledMakerCache);
  for (const relativePath of optionalBundledReadOnlyPaths) {
    const sourcePath = path.join(workspaceRoot, relativePath);
    const outputPath = path.join(desktopDistDir, relativePath);
    if (fs.existsSync(sourcePath)) requireDirectory(outputPath);
  }
  const workflowTemplateSource = path.join(workspaceRoot, "docs", "workflow-templates", "basic-asset-workflow.json");
  if (fs.existsSync(workflowTemplateSource)) {
    requireFile(path.join(desktopDistDir, "docs", "workflow-templates", "basic-asset-workflow.json"));
  }
  requireDirectory(path.join(desktopDistDir, "node_modules", "fastify"));
  requireDirectory(path.join(desktopDistDir, "node_modules", "better-sqlite3"));
  const icons = requireArray(bundle.icon, "tauri.conf.json bundle.icon");
  if (icons.length === 0) {
    throw new Error("tauri.conf.json bundle.icon is empty");
  }
  for (const icon of icons) {
    requireFile(resolveFromDir(tauriConfigPath, requireString(icon, "tauri.conf.json bundle.icon entry")));
  }

  requireDirectory(tauriSrcDir);
  requireFile(path.join(tauriSrcDir, "main.rs"));
  const tauriLibPath = path.join(tauriSrcDir, "lib.rs");
  requireFile(tauriLibPath);
  const tauriLib = fs.readFileSync(tauriLibPath, "utf8");
  for (const requiredText of ["DesktopServer", "resource_dir", "find_available_local_port", "make_desktop_instance_token", "wait_for_desktop_server_identity", "wait_for_dev_desktop_identity", "TAPTAP_WORKSPACE_ROOT", "TAPTAP_DESKTOP_UI_DIST_DIR", "TAPTAP_NODE_RUNTIME_DIR", "TAPTAP_MAKER_PROJECTS_ROOT", "TAPTAP_DESKTOP_PARENT_PID", "TAPTAP_DATA_DIR", "TAPTAP_MAKER_NPM_CACHE_DIR", "TAPTAP_MCP_LOG_DIR", "TAPTAP_SERVER_PORT", "TAPTAP_DESKTOP_INSTANCE_TOKEN", "RunEvent::Exit", "RunEvent::ExitRequested"]) {
    if (!tauriLib.includes(requiredText)) {
      throw new Error(`${relative(tauriLibPath)} does not reference ${requiredText}`);
    }
  }
  requireFile(path.join(workspaceRoot, "src-tauri", "build.rs"));
  requireFile(path.join(workspaceRoot, "src-tauri", "capabilities", "default.json"));

  requireFile(tauriCargoPath);
  const cargoToml = fs.readFileSync(tauriCargoPath, "utf8");
  const tauriCargoVersion = requireCargoTauriDependency(cargoToml, "tauri");
  const tauriBuildVersion = requireCargoTauriDependency(cargoToml, "tauri-build");
  const tauriCliVersion = requireString(tauriCliPackage.version, "@tauri-apps/cli package version");
  if (tauriCargoVersion !== tauriCliVersion) {
    throw new Error(`Tauri Cargo dependency version ${tauriCargoVersion} does not match @tauri-apps/cli ${tauriCliVersion}`);
  }

  const cliBin = requireObject(tauriCliPackage.bin, "@tauri-apps/cli bin");
  const tauriBin = requireString(cliBin.tauri, "@tauri-apps/cli bin.tauri");
  requireFile(path.join(workspaceRoot, "node_modules", "@tauri-apps", "cli", tauriBin));

  return {
    productName: tauriConfig.productName,
    identifier: tauriConfig.identifier,
    frontendDist,
    devUrl,
    beforeDevCommand,
    beforeBuildCommand,
    windowCount: windows.length,
    iconCount: icons.length,
    resourceCount: Object.keys(resources).length,
    cargo: {
      tauri: tauriCargoVersion,
      tauriBuild: tauriBuildVersion
    },
    cli: {
      version: tauriCliVersion,
      bin: tauriBin
    }
  };
}

requireFile(rootPackagePath);
requireFile(appVersionPath);
requireFile(tauriCliPackagePath);
const rootPackage = readJsonObject(rootPackagePath);
const tauriCliPackage = readJsonObject(tauriCliPackagePath);

requirePackageScript(rootPackage, "verify:desktop", "tsx scripts/verify-desktop-readiness.ts");
const tauri = requireTauriConfig(rootPackage, tauriCliPackage);
requireViteDevServerConfig();
requireServerArtifact();
const desktopUiAssets = requireDesktopUiAssets();
requireNpmCache(desktopSeededNpmCacheDir);
const bundledMakerCache = findMakerPackageCache(desktopSeededNpmCacheDir);
if (!bundledMakerCache) {
  throw new Error("No bundled @taptap/maker package found under desktop-dist/data/npm-cache/_npx");
}
const runtimeManifest = requireDesktopRuntimeManifest(bundledMakerCache);

const versions = {
  node: commandVersion("node", ["-v"]),
  npm: commandVersion("npm", ["-v"]),
  npx: commandVersion("npx", ["--version"]),
  rustc: commandVersion("rustc", ["--version"]),
  cargo: commandVersion("cargo", ["--version"]),
  tauri: commandVersion("npx", ["tauri", "--version"])
};

console.log(JSON.stringify({
  ok: true,
  tauri,
  server: {
    supportsDataDirEnv: "TAPTAP_DATA_DIR",
    supportsMcpLogDirEnv: "TAPTAP_MCP_LOG_DIR",
    defaultDataDir: relative(path.join(workspaceRoot, "data")),
    serverDist: relative(serverDistIndex),
    desktopUiDist: relative(desktopUiDistIndex),
    desktopLoading: relative(desktopUiDistDesktopLoading),
    desktopDist: relative(desktopDistDir),
    nodeRuntime: relative(path.join(desktopDistDir, "node-runtime", "node.exe")),
    nativeRuntime: relative(path.join(desktopDistDir, "node_modules", "better-sqlite3", "build", "Release", "better_sqlite3.node")),
    desktopUiAssets
  },
  maker: {
    bundledNpmCacheDir: relative(desktopSeededNpmCacheDir),
    bundledPackageDir: relative(bundledMakerCache.packageDir),
    bundledPackageJson: relative(bundledMakerCache.packageJsonPath),
    bundledVersion: bundledMakerCache.version,
    runtimeManifest: {
      nodeVersion: requireString(requireObject(runtimeManifest.nodeRuntime, "desktop-runtime-manifest.json nodeRuntime").nodeVersion, "desktop-runtime-manifest.json nodeRuntime.nodeVersion"),
      npmVersion: requireString(requireObject(runtimeManifest.nodeRuntime, "desktop-runtime-manifest.json nodeRuntime").npmVersion, "desktop-runtime-manifest.json nodeRuntime.npmVersion"),
      npxVersion: requireString(requireObject(runtimeManifest.nodeRuntime, "desktop-runtime-manifest.json nodeRuntime").npxVersion, "desktop-runtime-manifest.json nodeRuntime.npxVersion"),
      makerVersion: bundledMakerCache.version
    },
    bin: relative(bundledMakerCache.binPath),
    main: relative(bundledMakerCache.mainPath)
  },
  versions
}, null, 2));
