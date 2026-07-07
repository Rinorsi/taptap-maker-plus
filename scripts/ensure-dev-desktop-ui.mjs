import { spawn } from "node:child_process";
import http from "node:http";

const DEV_DESKTOP_UI_HOST = "127.0.0.1";
const DEV_DESKTOP_UI_PORT = 5173;
const DESKTOP_UI_IDENTITY_NAME = 'name="taptap-maker-plus"';
const DESKTOP_UI_IDENTITY_CONTENT = 'content="desktop-ui"';

function readDevDesktopUiRoot() {
  return new Promise((resolve) => {
    const request = http.get(
      {
        host: DEV_DESKTOP_UI_HOST,
        port: DEV_DESKTOP_UI_PORT,
        path: "/",
        timeout: 750,
      },
      (response) => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          body += chunk;
        });
        response.on("end", () => resolve(body));
      },
    );

    request.on("error", () => resolve(""));
    request.on("timeout", () => {
      request.destroy();
      resolve("");
    });
  });
}

const existingRoot = await readDevDesktopUiRoot();

if (
  existingRoot.includes(DESKTOP_UI_IDENTITY_NAME) &&
  existingRoot.includes(DESKTOP_UI_IDENTITY_CONTENT)
) {
  console.log(`Reusing existing TapTap Maker desktop UI dev server on http://${DEV_DESKTOP_UI_HOST}:${DEV_DESKTOP_UI_PORT}`);
  process.exit(0);
}

const child =
  process.platform === "win32"
    ? spawn(process.env.ComSpec || "C:\\Windows\\System32\\cmd.exe", ["/d", "/s", "/c", "npm run dev:desktop-ui"], {
        stdio: "inherit",
      })
    : spawn("npm", ["run", "dev:desktop-ui"], {
        stdio: "inherit",
      });

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 1);
});
