use std::{
  collections::HashSet,
  fs,
  fs::OpenOptions,
  io::{BufRead, BufReader, Read, Write},
  net::{TcpListener, TcpStream, ToSocketAddrs},
  path::{Path, PathBuf},
  process::{Child, Command, Stdio},
  sync::OnceLock,
  sync::atomic::{AtomicU64, Ordering},
  sync::{Arc, Mutex},
  sync::mpsc,
  thread,
  time::{Duration, SystemTime, UNIX_EPOCH},
};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

use tauri::webview::PageLoadEvent;
use tauri::{
  Emitter, LogicalPosition, LogicalSize, Manager, PhysicalPosition, PhysicalSize, RunEvent, Size,
  Url, Webview, WebviewBuilder, WebviewWindowBuilder, WindowEvent,
};

const SERVER_HOST: &str = "127.0.0.1";
const SERVER_PORT_NUMBER: u16 = 8787;
const SERVER_PORT_SCAN_LIMIT: u16 = 40;
const DEV_DESKTOP_UI_PORT_NUMBER: u16 = 5173;
const DEV_DESKTOP_UI_URL: &str = "http://127.0.0.1:5173";
const SERVER_READY_MAX_ATTEMPTS: u32 = 120;
const APP_ID: &str = "taptap-maker-plus";
const READINESS_TOKEN_QUERY_PREFIX: &str = "/api/desktop/readiness?token=";
const READINESS_APP_ID: &str = r#""appId":"taptap-maker-plus""#;
const READINESS_TOKEN_KEY: &str = r#""desktopInstanceToken":""#;
const DESKTOP_UI_IDENTITY_NAME: &str = r#"name="taptap-maker-plus""#;
const DESKTOP_UI_IDENTITY_CONTENT: &str = r#"content="desktop-ui""#;
const MIN_WINDOW_LOGICAL_WIDTH: f64 = 1366.0;
const MIN_WINDOW_LOGICAL_HEIGHT: f64 = 768.0;
const APP_PACKAGE_VERSION: &str = env!("CARGO_PKG_VERSION");
const SETTINGS_FILE_NAME: &str = "settings.json";
const MAKER_LOGIN_WEBVIEW_LABEL: &str = "maker-login";
const MAKER_PREVIEW_WEBVIEW_LABEL: &str = "maker-preview";
const MAKER_PREVIEW_LOAD_EVENT: &str = "taptap:maker-preview-load";
const MAKER_PREVIEW_HIDE_REQUESTED_EVENT: &str = "taptap:maker-preview-hide-requested";
const LOCAL_MAKER_PREVIEW_EVENT: &str = "taptap:local-maker-preview";
const AGENT_RUNTIME_EVENT: &str = "taptap:agent-runtime-event";
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;
static APP_DATA_DIR: OnceLock<PathBuf> = OnceLock::new();
static MAKER_PREVIEW_INIT_SCRIPT: OnceLock<String> = OnceLock::new();
static AGENT_RUNTIME_IPC_REQUEST_SEQUENCE: AtomicU64 = AtomicU64::new(1);

#[cfg(windows)]
type Hwnd = isize;
#[cfg(not(windows))]
type Hwnd = isize;

#[cfg(windows)]
const SW_HIDE: i32 = 0;
#[cfg(windows)]
const SW_SHOW: i32 = 5;
#[cfg(windows)]
const GW_OWNER: u32 = 4;
#[cfg(windows)]
const GWL_STYLE: i32 = -16;
#[cfg(windows)]
const WS_CHILD: isize = 0x40000000;
#[cfg(windows)]
const WS_POPUP: isize = 0x80000000_u32 as isize;
#[cfg(windows)]
const WS_CAPTION: isize = 0x00C00000;
#[cfg(windows)]
const WS_THICKFRAME: isize = 0x00040000;
#[cfg(windows)]
const WS_MINIMIZEBOX: isize = 0x00020000;
#[cfg(windows)]
const WS_MAXIMIZEBOX: isize = 0x00010000;
#[cfg(windows)]
const WS_SYSMENU: isize = 0x00080000;
#[cfg(windows)]
const SWP_NOZORDER: u32 = 0x0004;
#[cfg(windows)]
const SWP_NOACTIVATE: u32 = 0x0010;
#[cfg(windows)]
const SWP_FRAMECHANGED: u32 = 0x0020;
#[cfg(windows)]
const SWP_SHOWWINDOW: u32 = 0x0040;

#[cfg(windows)]
#[link(name = "user32")]
extern "system" {
  fn EnumWindows(callback: extern "system" fn(Hwnd, isize) -> i32, lparam: isize) -> i32;
  fn GetWindowThreadProcessId(hwnd: Hwnd, process_id: *mut u32) -> u32;
  fn IsWindowVisible(hwnd: Hwnd) -> i32;
  fn GetWindow(hwnd: Hwnd, command: u32) -> Hwnd;
  fn SetParent(hwnd_child: Hwnd, hwnd_new_parent: Hwnd) -> Hwnd;
  fn GetWindowLongPtrW(hwnd: Hwnd, index: i32) -> isize;
  fn SetWindowLongPtrW(hwnd: Hwnd, index: i32, value: isize) -> isize;
  fn ShowWindow(hwnd: Hwnd, command: i32) -> i32;
  fn SetWindowPos(
    hwnd: Hwnd,
    hwnd_insert_after: Hwnd,
    x: i32,
    y: i32,
    width: i32,
    height: i32,
    flags: u32,
  ) -> i32;
}

const MAKER_PREVIEW_SHELL_STYLE_TEMPLATE: &str =
  include_str!("../injected/maker-preview-shell.css");

const MAKER_PREVIEW_INIT_SCRIPT_TEMPLATE: &str = r##"
(() => {
  const SCRIPT_VERSION = "2026-07-03-device-wrapper-v27";
  if (window.top !== window) return;
  if (window.__TAPTAP_MAKER_PREVIEW_ISOLATOR__ && window.__TAPTAP_MAKER_PREVIEW_ISOLATOR_VERSION__ === SCRIPT_VERSION) {
    const existingShell = document.getElementById("taptap-maker-preview-shell");
    if (existingShell && typeof window.__TAPTAP_MAKER_PREVIEW_SCHEDULE__ === "function") {
      window.__TAPTAP_MAKER_PREVIEW_SCHEDULE__();
      return;
    }
  }
  if (window.__TAPTAP_MAKER_PREVIEW_ISOLATOR__ && window.__TAPTAP_MAKER_PREVIEW_ISOLATOR_VERSION__ !== SCRIPT_VERSION) {
    document.getElementById("taptap-maker-preview-shell")?.remove();
    document.getElementById("taptap-maker-preview-style")?.remove();
  }
  if (window.__TAPTAP_MAKER_PREVIEW_INTERVAL__) {
    window.clearInterval(window.__TAPTAP_MAKER_PREVIEW_INTERVAL__);
    window.__TAPTAP_MAKER_PREVIEW_INTERVAL__ = null;
  }
  if (window.__TAPTAP_MAKER_PREVIEW_OBSERVER__) {
    window.__TAPTAP_MAKER_PREVIEW_OBSERVER__.disconnect();
    window.__TAPTAP_MAKER_PREVIEW_OBSERVER__ = null;
  }
  window.__TAPTAP_MAKER_PREVIEW_ISOLATOR__ = true;
  window.__TAPTAP_MAKER_PREVIEW_ISOLATOR_VERSION__ = SCRIPT_VERSION;

  const SHELL_ID = "taptap-maker-preview-shell";
  const STYLE_ID = "taptap-maker-preview-style";
  const STORAGE_KEY = "taptap.makerPreview.shellSettings";
  const SETTINGS_OPEN_KEY = "taptap.makerPreview.shellSettingsOpen";
  const SETTINGS_VERSION = "2026-07-03-v22";
  const state = {
    isolated: false,
    previewRequested: false,
    shell: null,
    stage: null,
    holder: null,
    frame: null,
    viewport: null,
    chrome: null,
    settingsOpen: readSettingsOpen(),
    toastTimer: 0,
    theme: "light",
    settings: readSettings(),
    resizeObserver: null,
    pickerSequence: 0,
    device: null,
    lastStageSize: null,
  };
  window.__TAPTAP_MAKER_PREVIEW_READY__ = false;

  function isProjectPage() {
    return location.hostname === "maker.taptap.cn" && location.pathname.startsWith("/app/");
  }

  function isGamePage() {
    return location.hostname.endsWith("games.tapapps.cn");
  }

  function findGameIframe() {
    return document.querySelector('iframe[src*="games.tapapps.cn"]') ||
      document.querySelector('iframe[src*=".games.tapapps.cn"]') ||
      document.querySelector('iframe[src*="tapapps.cn"]');
  }

  function readSettings() {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      return {
        version: SETTINGS_VERSION,
        device: ["adaptive", "pc", "phone", "tablet"].includes(value.device) ? value.device : "phone",
        orientation: value.orientation === "landscape" ? "landscape" : "portrait",
        scale: ["1", "0.89", "0.75", "0.5"].includes(String(value.scale)) ? String(value.scale) : "0.89",
        chrome: ["none", "capsule", "island", "capsule+island"].includes(value.chrome) ? value.chrome : "capsule",
      };
    } catch (_error) {
      return { version: SETTINGS_VERSION, device: "phone", orientation: "portrait", scale: "0.89", chrome: "capsule" };
    }
  }

  function writeSettings() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state.settings, version: SETTINGS_VERSION })); } catch (_error) {}
  }

  function readSettingsOpen() {
    try { return localStorage.getItem(SETTINGS_OPEN_KEY) === "true"; } catch (_error) { return false; }
  }

  function writeSettingsOpen() {
    try { localStorage.setItem(SETTINGS_OPEN_KEY, String(state.settingsOpen)); } catch (_error) {}
  }

  function normalizeTheme(value) {
    return value === "dark" ? "dark" : "light";
  }

  function applyShellTheme(value) {
    state.theme = normalizeTheme(value);
    if (state.shell) state.shell.dataset.theme = state.theme;
  }

  window.__TAPTAP_MAKER_PREVIEW_SET_THEME__ = applyShellTheme;

  function deviceDimensions() {
    const sizes = {
      pc: [1920, 1080],
      phone: [390, 867],
      tablet: [820, 1180],
    };
    const size = sizes[state.settings.device];
    if (!size) return null;
    const width = Math.min(size[0], size[1]);
    const height = Math.max(size[0], size[1]);
    return state.settings.orientation === "landscape" ? [height, width] : [width, height];
  }

  function installStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = __TAPTAP_MAKER_SHELL_STYLE__;
    document.head.appendChild(style);
  }

  function controlName(element) {
    return [element.getAttribute("aria-label"), element.getAttribute("title"), element.textContent]
      .filter(Boolean)
      .join(" ")
      .trim();
  }

  function normalizedControlName(element) {
    return controlName(element).replace(/\s+/g, "").trim().toLowerCase();
  }

  function nativeControls() {
    return Array.from(document.querySelectorAll('button, a, [role="button"], [role="tab"]'))
      .filter((element) => {
        if (element.closest(`#${SHELL_ID}`)) return false;
        const style = window.getComputedStyle(element);
        if (style.display === "none" || style.visibility === "hidden" || style.pointerEvents === "none") return false;
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      });
  }

  function clickNativeControlByNames(names) {
    const normalizedNames = names.map((name) => String(name).replace(/\s+/g, "").trim().toLowerCase());
    const control = nativeControls().find((element) => normalizedNames.includes(normalizedControlName(element)));
    if (!control) return false;
    control.click();
    return true;
  }

  function currentPreviewLink() {
    const iframe = findGameIframe();
    if (iframe && iframe.src) return iframe.src;
    return location.href;
  }

  function emitDebug(action, detail) {
    if (state.shell) {
      state.shell.dataset.debugAction = action;
      state.shell.dataset.debugDetail = JSON.stringify(detail || {});
    }
    console.debug("[maker-preview-shell]", action, detail || {});
    if (action === "settings-toggle" || action === "settings-commit" || action === "settings-commit-after-frame") {
      try {
        const signal = document.createElement("iframe");
        signal.style.display = "none";
        signal.setAttribute("aria-hidden", "true");
        signal.src = "https://taptap-maker-preview.local/debug?action=" +
          encodeURIComponent(action) +
          "&version=" + encodeURIComponent(SCRIPT_VERSION) +
          "&detail=" + encodeURIComponent(JSON.stringify(detail || {}));
        (document.body || document.documentElement).appendChild(signal);
        window.setTimeout(() => signal.remove(), 1000);
      } catch (_error) {}
    }
    window.__TAPTAP_MAKER_PREVIEW_DEBUG_EVENTS__ = [
      ...(window.__TAPTAP_MAKER_PREVIEW_DEBUG_EVENTS__ || []).slice(-39),
      { action, version: SCRIPT_VERSION, detail: detail || {}, time: Date.now() },
    ];
  }

  function showToast(message) {
    if (!state.shell) return;
    const toast = state.shell.querySelector(".tmp-toast");
    if (!toast) return;
    toast.textContent = message;
    toast.dataset.open = "true";
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => {
      toast.dataset.open = "false";
    }, 1600);
  }

  async function copyText(value) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch (_error) {
      const textarea = document.createElement("textarea");
      textarea.value = value;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand("copy");
      textarea.remove();
      return ok;
    }
  }

  function reloadPreview() {
    if (clickNativeControlByNames(["重载预览", "重新预览", "刷新预览", "刷新"])) {
      showToast("已触发 Maker 原生刷新");
      return;
    }
    window.location.reload();
  }

  async function copyPreviewLink() {
    if (clickNativeControlByNames(["分享测试链接", "复制测试链接", "分享", "复制链接"])) {
      showToast("已触发 Maker 原生分享");
      return;
    }
    const ok = await copyText(currentPreviewLink());
    showToast(ok ? "已复制当前预览链接" : "复制失败");
  }

  async function requestHidePreview() {
    closePickers();
    window.location.href = "https://taptap-maker-preview.local/hide";
  }

  function requestPreviewTab() {
    if (state.previewRequested) return;
    try {
      if (new URLSearchParams(location.search).get("tab") === "preview") return;
    } catch (_error) {}
    const controls = Array.from(document.querySelectorAll('button, a, [role="button"], [role="tab"]'))
      .filter((element) => !element.closest(`#${SHELL_ID}`));
    const previewControl = controls.find((element) => {
      const name = controlName(element);
      const normalizedName = name.replace(/\s+/g, "").trim();
      const role = element.getAttribute("role");
      return normalizedName === "预览" ||
        normalizedName === "Preview" ||
        ((role === "tab" || role === "button") && /^预览$/.test(normalizedName)) ||
        ((role === "tab" || role === "button") && /^preview$/i.test(normalizedName));
    });
    if (!previewControl) return;
    state.previewRequested = true;
    previewControl.click();
  }

  function createToolbarButton(label, icon) {
    const button = document.createElement("button");
    button.className = "tmp-button";
    button.type = "button";
    button.title = label;
    button.setAttribute("aria-label", label);
    button.innerHTML = icon;
    return button;
  }

  function createPreviewModeControl() {
    const control = document.createElement("div");
    control.className = "tmp-preview-mode";
    control.setAttribute("aria-label", "预览模式");

    const cloud = document.createElement("button");
    cloud.className = "tmp-preview-mode-button";
    cloud.type = "button";
    cloud.dataset.active = "true";
    cloud.textContent = "云端";
    cloud.title = "当前使用云端 iframe 预览";
    cloud.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
    });

    const local = document.createElement("button");
    local.className = "tmp-preview-mode-button";
    local.type = "button";
    local.disabled = true;
    local.textContent = "本地";
    local.title = "本地预览敬请期待";

    const badge = document.createElement("span");
    badge.className = "tmp-preview-mode-badge";
    badge.textContent = "敬请期待";

    control.append(cloud, local, badge);
    return control;
  }

  function runToolbarAction(action, event) {
    if (!action) return false;
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    if (action === "reload") {
      reloadPreview();
      return true;
    }
    if (action === "hide") {
      void requestHidePreview();
      return true;
    }
    if (action === "settings") {
      toggleSettingsPanel();
      return true;
    }
    return false;
  }

  function bindShellToolbarActions() {
    if (!state.shell) return;
    const toolbarActions = ["reload", "hide", "settings", "screenshot", "record", "fullscreen"];
    const buttons = Array.from(state.shell.querySelectorAll(".tmp-toolbar-actions .tmp-button"));
    buttons.forEach((button, index) => {
      if (!button.dataset.action && toolbarActions[index]) {
        button.dataset.action = toolbarActions[index];
      }
      button.style.pointerEvents = "auto";
      button.onclick = (event) => {
        if (button.disabled) return;
        emitDebug("toolbar-button-click", {
          action: button.dataset.action || null,
          disabled: Boolean(button.disabled),
          shellExists: Boolean(state.shell),
        });
        runToolbarAction(button.dataset.action, event);
      };
    });
    if (state.toolbarActionsBound) return;
    state.toolbarActionsBound = true;
    state.shell.dataset.toolbarActionsBound = SCRIPT_VERSION;
    emitDebug("toolbar-bound", {
      buttonCount: buttons.length,
      actions: buttons.map((button) => button.dataset.action || ""),
      shellExists: Boolean(state.shell),
      version: SCRIPT_VERSION,
    });
    state.shell.addEventListener("click", (event) => {
      const button = event.target instanceof Element ? event.target.closest(".tmp-toolbar-actions .tmp-button") : null;
      if (event.defaultPrevented) return;
      emitDebug("toolbar-shell-click", {
        targetTag: event.target && event.target.tagName ? event.target.tagName : null,
        hasButton: Boolean(button),
        action: button ? button.dataset.action || null : null,
        disabled: button ? Boolean(button.disabled) : null,
        shellExists: Boolean(state.shell),
      });
      if (!button || !state.shell.contains(button)) return;
      if (button.disabled) return;
      runToolbarAction(button.dataset.action, event);
    });
  }

  function toggleSettingsPanel() {
    const panel = state.shell ? state.shell.querySelector(".tmp-settings") : null;
    const visuallyOpen = panel ? panel.dataset.open === "true" : state.settingsOpen;
    const beforeOpen = String(visuallyOpen);
    state.settingsOpen = !visuallyOpen;
    writeSettingsOpen();
    applySettingsPanelState();
    window.requestAnimationFrame(() => {
      const afterPanel = state.shell ? state.shell.querySelector(".tmp-settings") : null;
      const settingsButton = state.shell ? state.shell.querySelector('.tmp-button[data-action="settings"]') : null;
      const panelStyle = afterPanel ? window.getComputedStyle(afterPanel) : null;
      const panelRect = afterPanel ? afterPanel.getBoundingClientRect() : null;
      const shellStyle = state.shell ? window.getComputedStyle(state.shell) : null;
      emitDebug("settings-toggle", {
        beforeOpen,
        stateSettingsOpen: state.settingsOpen,
        panelExists: Boolean(afterPanel),
        panelOpen: afterPanel ? afterPanel.dataset.open : null,
        buttonExists: Boolean(settingsButton),
        buttonActive: settingsButton ? settingsButton.dataset.active : null,
        shellExists: Boolean(state.shell),
        stageExists: Boolean(state.stage),
        frameExists: Boolean(state.frame),
        viewportExists: Boolean(state.viewport),
        panelComputedHeight: panelStyle ? panelStyle.height : null,
        panelComputedDisplay: panelStyle ? panelStyle.display : null,
        panelComputedOpacity: panelStyle ? panelStyle.opacity : null,
        panelComputedOverflow: panelStyle ? panelStyle.overflow : null,
        panelComputedPosition: panelStyle ? panelStyle.position : null,
        panelComputedZIndex: panelStyle ? panelStyle.zIndex : null,
        panelRect: panelRect ? { x: panelRect.x, y: panelRect.y, width: panelRect.width, height: panelRect.height } : null,
        shellGridRows: shellStyle ? shellStyle.gridTemplateRows : null,
      });
    });
  }

  function applySettingsPanelState() {
    if (!state.shell) return;
    const panel = state.shell.querySelector(".tmp-settings");
    const settingsButton = state.shell.querySelector('.tmp-button[data-action="settings"]') ||
      Array.from(state.shell.querySelectorAll(".tmp-button")).find((button) => button.getAttribute("aria-label") === "打开设备预览设置");
    if (panel) {
      panel.dataset.open = String(state.settingsOpen);
      panel.removeAttribute("style");
    }
    if (settingsButton) {
      settingsButton.dataset.active = String(state.settingsOpen);
      const label = state.settingsOpen ? "收起设备预览设置" : "打开设备预览设置";
      settingsButton.setAttribute("aria-label", label);
      settingsButton.title = label;
    }
    state.shell.dataset.settings = String(state.settingsOpen);
    state.shell.dataset.settingsOpen = String(state.settingsOpen);
    state.shell.style.gridTemplateRows = "";
    if (state.stage) state.stage.dataset.settings = String(state.settingsOpen);
    if (!state.settingsOpen) closePickers();
  }

  function closePickers(except) {
    for (const picker of Array.from(document.querySelectorAll(".tmp-picker[data-open='true']"))) {
      if (picker !== except) {
        picker.dataset.open = "false";
        const button = picker.querySelector(".tmp-picker-button");
        if (button) button.setAttribute("aria-expanded", "false");
        const menu = picker.dataset.menuId ? document.getElementById(picker.dataset.menuId) : null;
        if (menu) menu.dataset.open = "false";
      }
    }
  }

  function bindPickerDismiss() {
    if (state.pickerDismissBound) return;
    state.pickerDismissBound = true;
    document.addEventListener("click", (event) => {
      if (!event.target.closest(".tmp-picker")) closePickers();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closePickers();
    });
  }

  function positionPickerMenu(picker, button, menu) {
    if (!state.shell || !picker || !button || !menu) return;
    const shellRect = state.shell.getBoundingClientRect();
    const buttonRect = button.getBoundingClientRect();
    const minWidth = Math.max(buttonRect.width, 136);
    menu.style.minWidth = `${Math.round(minWidth)}px`;
    menu.style.maxWidth = `${Math.max(160, Math.round(shellRect.width - 16))}px`;
    const menuRect = menu.getBoundingClientRect();
    const left = Math.min(
      Math.max(buttonRect.left - shellRect.left, 8),
      Math.max(8, shellRect.width - Math.max(menuRect.width, minWidth) - 8),
    );
    const bottomTop = buttonRect.bottom - shellRect.top + 6;
    const top = bottomTop + menuRect.height <= shellRect.height - 8
      ? bottomTop
      : Math.max(8, buttonRect.top - shellRect.top - menuRect.height - 6);
    menu.style.left = `${Math.round(left)}px`;
    menu.style.top = `${Math.round(top)}px`;
  }

  function bindShellResizeObserver() {
    if (state.resizeObserver || typeof ResizeObserver !== "function") return;
    const target = state.stage || state.shell;
    if (!target) return;
    state.resizeObserver = new ResizeObserver(() => {
      applySettings();
    });
    state.resizeObserver.observe(target);
  }

  function disconnectShellResizeObserver() {
    if (!state.resizeObserver) return;
    state.resizeObserver.disconnect();
    state.resizeObserver = null;
  }

  function createMenuControl(label, value, options, icon, onChange) {
    const field = document.createElement("div");
    field.className = "tmp-field";
    const text = document.createElement("span");
    text.className = "tmp-field-label";
    text.textContent = label;
    const picker = document.createElement("div");
    picker.className = "tmp-picker";
    picker.dataset.open = "false";
    picker.dataset.menuId = `tmp-picker-menu-${++state.pickerSequence}`;
    const button = document.createElement("button");
    button.className = "tmp-picker-button";
    button.type = "button";
    button.setAttribute("aria-haspopup", "listbox");
    button.setAttribute("aria-expanded", "false");
    const iconNode = document.createElement("span");
    iconNode.className = "tmp-control-icon";
    iconNode.dataset.icon = icon;
    const valueNode = document.createElement("span");
    valueNode.className = "tmp-picker-value";
    valueNode.textContent = options.find((option) => option.value === value)?.label || "";
    const chevron = document.createElement("span");
    chevron.className = "tmp-picker-chevron";
    button.append(iconNode, valueNode, chevron);
    const menu = document.createElement("div");
    menu.className = "tmp-picker-menu";
    menu.id = picker.dataset.menuId;
    menu.dataset.open = "false";
    menu.setAttribute("role", "listbox");
    for (const option of options) {
      const item = document.createElement("button");
      item.className = "tmp-picker-option";
      item.type = "button";
      item.value = option.value;
      item.dataset.selected = String(option.value === value);
      item.setAttribute("role", "option");
      item.setAttribute("aria-selected", String(option.value === value));
      item.textContent = option.label;
      item.addEventListener("click", (event) => {
        event.stopPropagation();
        picker.dataset.open = "false";
        menu.dataset.open = "false";
        button.setAttribute("aria-expanded", "false");
        valueNode.textContent = option.label;
        for (const sibling of Array.from(menu.querySelectorAll(".tmp-picker-option"))) {
          sibling.dataset.selected = String(sibling === item);
          sibling.setAttribute("aria-selected", String(sibling === item));
        }
        onChange(option.value);
      });
      menu.appendChild(item);
    }
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      const nextOpen = picker.dataset.open !== "true";
      closePickers(picker);
      picker.dataset.open = String(nextOpen);
      menu.dataset.open = String(nextOpen);
      button.setAttribute("aria-expanded", String(nextOpen));
      if (nextOpen && state.shell && menu.parentElement !== state.shell) {
        state.shell.appendChild(menu);
      }
      if (nextOpen) {
        positionPickerMenu(picker, button, menu);
        window.requestAnimationFrame(() => positionPickerMenu(picker, button, menu));
      }
    });
    picker.append(button);
    field.append(text, picker);
    return field;
  }

  function createOrientationToggle(label, onChange) {
    const field = document.createElement("div");
    field.className = "tmp-field";
    const text = document.createElement("span");
    text.className = "tmp-field-label";
    text.textContent = label;
    const button = document.createElement("button");
    button.className = "tmp-toggle-button";
    button.type = "button";
    button.dataset.orientation = state.settings.orientation;
    button.setAttribute("aria-label", "切换横竖屏");
    const iconNode = document.createElement("span");
    iconNode.className = "tmp-control-icon";
    iconNode.dataset.icon = "orientation";
    const valueNode = document.createElement("span");
    valueNode.className = "tmp-picker-value";
    valueNode.textContent = state.settings.orientation === "portrait" ? "竖屏" : "横屏";
    button.append(iconNode, valueNode);
    button.addEventListener("click", () => {
      closePickers();
      const next = state.settings.orientation === "landscape" ? "portrait" : "landscape";
      onChange(next);
      button.dataset.orientation = next;
      valueNode.textContent = next === "portrait" ? "竖屏" : "横屏";
    });
    field.append(text, button);
    return field;
  }

  function buildShell() {
    installStyle();
    const existing = document.getElementById(SHELL_ID);
    if (existing) {
      state.shell = existing;
      state.stage = existing.querySelector(".tmp-stage");
      state.holder = existing.querySelector(".tmp-holder");
      state.frame = existing.querySelector(".tmp-frame");
      state.device = existing.querySelector(".tmp-device");
      state.viewport = existing.querySelector(".tmp-viewport");
      state.chrome = existing.querySelector(".tmp-host-chrome");
      bindPickerDismiss();
      bindShellToolbarActions();
      bindShellResizeObserver();
      applySettings();
      return;
    }

    const shell = document.createElement("div");
    shell.id = SHELL_ID;
    shell.setAttribute("data-taptap-maker-preview", "shell");
    shell.dataset.shellActionsNative = "true";
    shell.dataset.scriptVersion = SCRIPT_VERSION;

    const toolbar = document.createElement("div");
    toolbar.className = "tmp-toolbar";
    const leftEdge = document.createElement("div");
    leftEdge.className = "tmp-toolbar-edge";
    const actions = document.createElement("div");
    actions.className = "tmp-toolbar-actions";
    const rightEdge = document.createElement("div");
    rightEdge.className = "tmp-toolbar-edge";

    const reload = createToolbarButton("重载预览", '<svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>');
    reload.dataset.action = "reload";

    const hidden = createToolbarButton("隐藏预览", '<svg viewBox="0 0 24 24"><path d="M10.7 5.1A10.94 10.94 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.53 13.53 0 0 0 2 12s3 7 10 7a10.76 10.76 0 0 0 5.39-1.39"/><path d="M2 2l20 20"/><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/></svg>');
    hidden.dataset.action = "hide";

    const settings = createToolbarButton("打开设备预览设置", '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8"/><path d="M12 16v4"/><path d="M17 8h1"/></svg>');
    settings.dataset.action = "settings";

    const screenshot = createToolbarButton("截图", '<svg viewBox="0 0 24 24"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>');
    screenshot.dataset.action = "screenshot";
    screenshot.disabled = true;
    screenshot.style.opacity = "0.45";

    const record = createToolbarButton("录制", '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="14" height="14" rx="2"/><path d="M17 9l4-2v10l-4-2z"/></svg>');
    record.dataset.action = "record";
    record.disabled = true;
    record.style.opacity = "0.45";

    const fullscreen = createToolbarButton("全屏", '<svg viewBox="0 0 24 24"><path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/></svg>');
    fullscreen.dataset.action = "fullscreen";
    fullscreen.disabled = true;
    fullscreen.style.opacity = "0.45";

    const share = createToolbarButton("复制预览链接", '<svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4"/><path d="M15.4 6.5l-6.8 4"/></svg>');
    share.addEventListener("click", () => { void copyPreviewLink(); });

    actions.append(reload, hidden, settings, screenshot, record, fullscreen);
    rightEdge.append(createPreviewModeControl());
    toolbar.append(leftEdge, actions, rightEdge);

    const settingsPanel = document.createElement("div");
    settingsPanel.className = "tmp-settings";
    settingsPanel.addEventListener("scroll", () => closePickers());
    settingsPanel.append(
      createMenuControl("设备", state.settings.device, [
        { value: "adaptive", label: "自适应" },
        { value: "pc", label: "PC 1920x1080" },
        { value: "phone", label: "手机 390x867" },
        { value: "tablet", label: "平板 820x1180" },
      ], "device", (value) => {
        commitSettingsChange(settingsPanel, "device", () => {
          state.settings.device = value;
        });
      }),
      createOrientationToggle("方向", (value) => {
        commitSettingsChange(settingsPanel, "orientation", () => {
          state.settings.orientation = value;
        });
      }),
      createMenuControl("缩放", state.settings.scale, [
        { value: "1", label: "100%" },
        { value: "0.89", label: "89%" },
        { value: "0.75", label: "75%" },
        { value: "0.5", label: "50%" },
      ], "scale", (value) => {
        commitSettingsChange(settingsPanel, "scale", () => {
          state.settings.scale = value;
        });
      }),
      createMenuControl("外壳", state.settings.chrome, [
        { value: "none", label: "无" },
        { value: "capsule", label: "小程序按钮" },
        { value: "island", label: "灵动岛" },
        { value: "capsule+island", label: "按钮 + 灵动岛" },
      ], "shell", (value) => {
        commitSettingsChange(settingsPanel, "shell", () => {
          state.settings.chrome = value;
        });
      })
    );

    const stage = document.createElement("div");
    stage.className = "tmp-stage";
    const holder = document.createElement("div");
    holder.className = "tmp-holder";
    const frame = document.createElement("div");
    frame.className = "tmp-frame";
    const device = document.createElement("div");
    device.className = "tmp-device";
    const viewport = document.createElement("div");
    viewport.className = "tmp-viewport";
    const chrome = document.createElement("div");
    chrome.className = "tmp-host-chrome";
    chrome.innerHTML = '<div class="tmp-island"></div><div class="tmp-capsule"><span class="tmp-capsule-dot"></span><span class="tmp-capsule-dot"></span><span class="tmp-capsule-ring"></span></div>';
    const loading = document.createElement("div");
    loading.className = "tmp-loading";
    loading.textContent = "正在等待 TapTap Maker 返回游戏 iframe";
    const toast = document.createElement("div");
    toast.className = "tmp-toast";
    toast.dataset.open = "false";
    device.append(viewport, chrome);
    frame.append(device);
    holder.append(frame);
    stage.append(holder, loading);
    shell.append(toolbar, settingsPanel, stage, toast);
    document.body.appendChild(shell);
    emitDebug("shell-installed", {
      version: SCRIPT_VERSION,
      href: location.href,
      bodyChildCount: document.body.children.length,
      toolbarButtonCount: actions.querySelectorAll(".tmp-button").length,
    });

    state.shell = shell;
    state.stage = stage;
    state.holder = holder;
    state.frame = frame;
    state.device = device;
    state.viewport = viewport;
    state.chrome = chrome;
    bindPickerDismiss();
    bindShellToolbarActions();
    bindShellResizeObserver();
    applyShellTheme(state.theme);
    applySettings();
  }

  function settingsSnapshot(reason) {
    const frameRect = state.frame ? state.frame.getBoundingClientRect() : null;
    const viewportRect = state.viewport ? state.viewport.getBoundingClientRect() : null;
    const iframe = state.viewport ? state.viewport.querySelector("iframe") : null;
    const iframeRect = iframe ? iframe.getBoundingClientRect() : null;
    return {
      reason,
      version: SCRIPT_VERSION,
      settings: { ...state.settings },
      stageDevice: state.stage ? state.stage.dataset.device || null : null,
      frameDevice: state.frame ? state.frame.dataset.device || null : null,
      chromeMode: state.chrome ? state.chrome.dataset.mode || null : null,
      frameStyle: state.frame ? state.frame.getAttribute("style") : null,
      frameRect: frameRect ? { width: frameRect.width, height: frameRect.height } : null,
      viewportRect: viewportRect ? { width: viewportRect.width, height: viewportRect.height } : null,
      iframeRect: iframeRect ? { width: iframeRect.width, height: iframeRect.height } : null,
    };
  }

  function commitSettingsChange(panel, reason, update) {
    update();
    state.settingsOpen = true;
    writeSettings();
    writeSettingsOpen();
    applySettings();
    scheduleViewportReflow();
    centerStageScroll();
    emitDebug("settings-commit", settingsSnapshot(reason));
    window.requestAnimationFrame(() => {
      state.settingsOpen = true;
      writeSettingsOpen();
      applySettings();
      scheduleViewportReflow();
      scheduleMeasuredApply();
      centerStageScroll();
      emitDebug("settings-commit-after-frame", settingsSnapshot(reason));
    });
  }

  function syncViewportChildrenSize() {
    if (!state.viewport) return;
    const rect = state.viewport.getBoundingClientRect();
    const width = Math.max(1, Math.round(state.viewport.clientWidth || rect.width));
    const height = Math.max(1, Math.round(state.viewport.clientHeight || rect.height));
    state.viewport.style.setProperty("--tmp-viewport-width", `${width}px`);
    state.viewport.style.setProperty("--tmp-viewport-height", `${height}px`);
    for (const child of Array.from(state.viewport.children)) {
      child.style.setProperty("width", "100%", "important");
      child.style.setProperty("height", "100%", "important");
      child.style.setProperty("min-width", "100%", "important");
      child.style.setProperty("min-height", "100%", "important");
      child.style.setProperty("max-width", "100%", "important");
      child.style.setProperty("max-height", "100%", "important");
      if (child.tagName === "IFRAME") {
        child.setAttribute("width", String(width));
        child.setAttribute("height", String(height));
        try {
          child.contentWindow?.postMessage({
            source: "taptap-maker-preview-shell",
            type: "viewport-resize",
            width,
            height,
          }, "*");
        } catch (_error) {}
      }
    }
  }

  function scheduleViewportReflow() {
    if (!state.viewport) return;
    syncViewportChildrenSize();
    window.requestAnimationFrame(() => {
      if (!state.viewport) return;
      syncViewportChildrenSize();
      void state.viewport.offsetWidth;
      window.requestAnimationFrame(() => {
        if (!state.viewport) return;
        syncViewportChildrenSize();
      });
    });
  }

  function centerStageScroll() {
    if (!state.stage) return;
    window.requestAnimationFrame(() => {
      if (!state.stage) return;
      state.stage.scrollLeft = Math.max(0, Math.round((state.stage.scrollWidth - state.stage.clientWidth) / 2));
      state.stage.scrollTop = Math.max(0, Math.round((state.stage.scrollHeight - state.stage.clientHeight) / 2));
    });
  }

  function scheduleMeasuredApply() {
    window.requestAnimationFrame(() => {
      if (!state.frame) return;
      applySettings();
      window.requestAnimationFrame(() => {
        if (!state.frame) return;
        applySettings();
      });
    });
  }

  function stageContentSize() {
    if (!state.stage) return null;
    const rect = state.stage.getBoundingClientRect();
    const shellRect = state.shell ? state.shell.getBoundingClientRect() : null;
    const shellWidth = shellRect && shellRect.width > 1 ? shellRect.width : 0;
    const shellHeight = shellRect && shellRect.height > 1 ? shellRect.height : 0;
    const fallbackWidth = state.stage.clientWidth || shellWidth || window.innerWidth || document.documentElement.clientWidth || 0;
    const fallbackHeight = state.stage.clientHeight ||
      Math.max(0, (shellHeight || window.innerHeight || document.documentElement.clientHeight || 0) - 54);
    const style = window.getComputedStyle(state.stage);
    const paddingX = Number.parseFloat(style.paddingLeft || "0") + Number.parseFloat(style.paddingRight || "0");
    const paddingY = Number.parseFloat(style.paddingTop || "0") + Number.parseFloat(style.paddingBottom || "0");
    const width = Math.max(0, (rect.width > 1 ? rect.width : fallbackWidth) - paddingX);
    const height = Math.max(0, (rect.height > 1 ? rect.height : fallbackHeight) - paddingY);
    if (width < 2 || height < 2) return null;
    return { width, height };
  }

  function applySettings() {
    applySettingsPanelState();
    if (!state.shell || !state.stage || !state.holder || !state.frame || !state.device || !state.chrome) return;
    state.stage.dataset.device = state.settings.device;
    state.holder.dataset.device = state.settings.device;
    state.frame.dataset.device = state.settings.device;
    state.device.dataset.device = state.settings.device;
    state.chrome.dataset.mode = state.settings.chrome;

    const dimensions = deviceDimensions();
    const measured = stageContentSize();
    if (measured) state.lastStageSize = measured;
    const available = measured || state.lastStageSize;
    if (!available) {
      window.requestAnimationFrame(() => {
        if (state.frame) applySettings();
      });
      return;
    }

    for (const property of ["width", "height", "min-width", "min-height", "max-width", "max-height", "aspect-ratio"]) {
      state.frame.style.removeProperty(property);
    }
    for (const property of ["width", "height", "min-width", "min-height", "max-width", "max-height", "padding"]) {
      state.holder.style.removeProperty(property);
    }
    for (const property of ["width", "height", "min-width", "min-height", "max-width", "max-height", "transform", "transform-origin"]) {
      state.device.style.removeProperty(property);
    }
    if (!dimensions) {
      const width = Math.round(available.width);
      const height = Math.round(available.height);
      state.frame.style.width = `${width}px`;
      state.frame.style.height = `${height}px`;
      state.frame.style.minWidth = `${width}px`;
      state.frame.style.minHeight = `${height}px`;
      state.frame.style.maxWidth = `${width}px`;
      state.frame.style.maxHeight = `${height}px`;
      state.device.style.width = `${width}px`;
      state.device.style.height = `${height}px`;
      state.device.style.minWidth = `${width}px`;
      state.device.style.minHeight = `${height}px`;
      state.device.style.maxWidth = `${width}px`;
      state.device.style.maxHeight = `${height}px`;
      state.device.style.transform = "none";
      state.frame.style.aspectRatio = "auto";
      state.holder.style.width = "100%";
      state.holder.style.height = "100%";
      state.holder.style.minWidth = "100%";
      state.holder.style.minHeight = "100%";
      state.holder.style.maxWidth = "100%";
      state.holder.style.maxHeight = "100%";
      state.holder.style.padding = "0";
      state.chrome.style.setProperty("--tmp-chrome-scale", "1");
      scheduleViewportReflow();
      return;
    }

    const selectedScale = Math.max(0.01, Number(state.settings.scale) || 1);
    const fitPadding = 32;
    const fitWidth = Math.max(1, available.width - fitPadding);
    const fitHeight = Math.max(1, available.height - fitPadding);
    const fitScale = Math.min(fitWidth / dimensions[0], fitHeight / dimensions[1]);
    const targetScale = Math.max(0.01, Math.min(selectedScale, fitScale));
    state.frame.style.setProperty("--tmp-scale", String(targetScale));
    const frameWidth = Math.max(1, Math.round(dimensions[0] * targetScale));
    const frameHeight = Math.max(1, Math.round(dimensions[1] * targetScale));
    state.holder.style.minWidth = "100%";
    state.holder.style.minHeight = "100%";
    state.holder.style.width = "fit-content";
    state.holder.style.height = "fit-content";
    state.frame.style.aspectRatio = `${dimensions[0]} / ${dimensions[1]}`;
    state.frame.style.width = `${frameWidth}px`;
    state.frame.style.height = `${frameHeight}px`;
    state.frame.style.minWidth = `${frameWidth}px`;
    state.frame.style.minHeight = `${frameHeight}px`;
    state.frame.style.maxWidth = "none";
    state.frame.style.maxHeight = "none";
    state.device.style.width = `${dimensions[0]}px`;
    state.device.style.height = `${dimensions[1]}px`;
    state.device.style.minWidth = `${dimensions[0]}px`;
    state.device.style.minHeight = `${dimensions[1]}px`;
    state.device.style.maxWidth = `${dimensions[0]}px`;
    state.device.style.maxHeight = `${dimensions[1]}px`;
    state.device.style.transformOrigin = "left top";
    state.device.style.transform = `scale(${targetScale})`;
    state.chrome.style.setProperty("--tmp-chrome-scale", "1");
    scheduleViewportReflow();
  }

  function hideMakerChrome() {
    if (!document.body) return;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    for (const child of Array.from(document.body.children)) {
      if (child.id === SHELL_ID || child.id === STYLE_ID) continue;
      if (child.tagName === "SCRIPT" || child.tagName === "STYLE") continue;
      child.style.setProperty("display", "none", "important");
      child.style.setProperty("visibility", "hidden", "important");
    }
  }

  function mountInViewport(element) {
    buildShell();
    if (!state.viewport) return false;
    const alreadyMounted = state.isolated && element.parentElement === state.viewport;
    if (!alreadyMounted && element.parentElement !== state.viewport) state.viewport.appendChild(element);
    if (!alreadyMounted) {
      element.setAttribute("data-taptap-maker-preview", "active");
      element.style.setProperty("display", "block", "important");
      element.style.setProperty("visibility", "visible", "important");
      const loading = state.shell.querySelector(".tmp-loading");
      if (loading) loading.dataset.hidden = "true";
      hideMakerChrome();
      applySettings();
      centerStageScroll();
    }
    window.__TAPTAP_MAKER_PREVIEW_READY__ = true;
    state.isolated = true;
    return true;
  }

  function isolateGamePage() {
    const root = document.getElementById("root") || document.querySelector("#app") || document.body.firstElementChild;
    if (!root) return false;
    return mountInViewport(root);
  }

  function isolatePreview() {
    if (!document.body) return false;
    if (isGamePage()) return isolateGamePage();

    if (!isProjectPage()) {
      state.isolated = false;
      window.__TAPTAP_MAKER_PREVIEW_READY__ = false;
      return false;
    }

    if (state.isolated && state.viewport && state.viewport.querySelector('iframe[src*="tapapps.cn"]')) {
      window.__TAPTAP_MAKER_PREVIEW_READY__ = true;
      return true;
    }

    const iframe = findGameIframe();
    if (!iframe) {
      state.isolated = false;
      window.__TAPTAP_MAKER_PREVIEW_READY__ = false;
      const existingShell = document.getElementById(SHELL_ID);
      if (existingShell && existingShell.parentElement) {
        existingShell.parentElement.removeChild(existingShell);
      }
      disconnectShellResizeObserver();
      state.shell = null;
      state.stage = null;
      state.frame = null;
      state.device = null;
      state.viewport = null;
      state.chrome = null;
      requestPreviewTab();
      return false;
    }
    return mountInViewport(iframe);
  }

  function schedule() {
    isolatePreview();
    window.requestAnimationFrame(() => {
      isolatePreview();
    });
    window.setTimeout(() => {
      isolatePreview();
    }, 0);
  }

  window.__TAPTAP_MAKER_PREVIEW_SCHEDULE__ = schedule;
  window.__TAPTAP_MAKER_PREVIEW_APPLY_SETTINGS__ = applySettings;

  schedule();
  window.addEventListener("DOMContentLoaded", schedule, { once: false });
  window.addEventListener("load", schedule, { once: false });
  window.addEventListener("resize", () => { applySettings(); schedule(); });
  window.__TAPTAP_MAKER_PREVIEW_INTERVAL__ = window.setInterval(schedule, 500);

  const previewObserver = new MutationObserver((mutations) => {
    const shouldSchedule = mutations.some((mutation) => {
      const target = mutation.target;
      if (target instanceof Element && target.closest(`#${SHELL_ID}`)) return false;
      return true;
    });
    if (shouldSchedule) schedule();
  });
  if (document.documentElement instanceof Node) {
    previewObserver.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["src", "class", "style"]
    });
    window.__TAPTAP_MAKER_PREVIEW_OBSERVER__ = previewObserver;
  }
})();
"##;

fn encode_base64(input: &[u8]) -> String {
  const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let mut output = String::with_capacity(((input.len() + 2) / 3) * 4);
  let mut index = 0;
  while index + 3 <= input.len() {
    let chunk = &input[index..index + 3];
    output.push(TABLE[(chunk[0] >> 2) as usize] as char);
    output.push(TABLE[(((chunk[0] & 0b0000_0011) << 4) | (chunk[1] >> 4)) as usize] as char);
    output.push(TABLE[(((chunk[1] & 0b0000_1111) << 2) | (chunk[2] >> 6)) as usize] as char);
    output.push(TABLE[(chunk[2] & 0b0011_1111) as usize] as char);
    index += 3;
  }

  match input.len() - index {
    1 => {
      let byte = input[index];
      output.push(TABLE[(byte >> 2) as usize] as char);
      output.push(TABLE[((byte & 0b0000_0011) << 4) as usize] as char);
      output.push('=');
      output.push('=');
    }
    2 => {
      let first = input[index];
      let second = input[index + 1];
      output.push(TABLE[(first >> 2) as usize] as char);
      output.push(TABLE[(((first & 0b0000_0011) << 4) | (second >> 4)) as usize] as char);
      output.push(TABLE[((second & 0b0000_1111) << 2) as usize] as char);
      output.push('=');
    }
    _ => {}
  }

  output
}

fn maker_preview_shell_style_template(app: Option<&tauri::AppHandle>) -> String {
  if cfg!(debug_assertions) {
    if let Some(app_handle) = app {
      if let Ok(root) = workspace_root(app_handle) {
        let path = root
          .join("src-tauri")
          .join("injected")
          .join("maker-preview-shell.css");
        if let Ok(style) = fs::read_to_string(path) {
          return style;
        }
      }
    }
  }
  MAKER_PREVIEW_SHELL_STYLE_TEMPLATE.to_string()
}

fn maker_preview_shell_style(app: Option<&tauri::AppHandle>) -> String {
  let light_background = format!(
    "data:image/jpeg;base64,{}",
    encode_base64(include_bytes!(
      "../../apps/desktop/public/taptap-backgrounds/bg-pattern_white.jpg"
    ))
  );
  let dark_background = format!(
    "data:image/png;base64,{}",
    encode_base64(include_bytes!(
      "../../apps/desktop/public/taptap-backgrounds/bg-pattern_black.png"
    ))
  );
  maker_preview_shell_style_template(app)
    .replace("__TAPTAP_MAKER_LIGHT_BACKGROUND__", &light_background)
    .replace("__TAPTAP_MAKER_DARK_BACKGROUND__", &dark_background)
}

fn maker_preview_init_script() -> &'static str {
  MAKER_PREVIEW_INIT_SCRIPT.get_or_init(|| {
    let shell_style = maker_preview_shell_style(None);
    let shell_style = serde_json::to_string(&shell_style).unwrap_or_else(|_| "\"\"".to_string());
    MAKER_PREVIEW_INIT_SCRIPT_TEMPLATE
      .replace("__TAPTAP_MAKER_SHELL_STYLE__", &shell_style)
  })
}

#[cfg(debug_assertions)]
fn start_maker_preview_shell_style_dev_watcher(app: tauri::AppHandle) {
  thread::spawn(move || {
    let Ok(root) = workspace_root(&app) else {
      return;
    };
    let path = root
      .join("src-tauri")
      .join("injected")
      .join("maker-preview-shell.css");
    let mut last_modified = fs::metadata(&path).and_then(|metadata| metadata.modified()).ok();
    loop {
      thread::sleep(Duration::from_millis(500));
      let modified = fs::metadata(&path).and_then(|metadata| metadata.modified()).ok();
      if modified.is_none() || modified == last_modified {
        continue;
      }
      last_modified = modified;
      let _ = maker_preview_reload_shell_style(app.clone());
    }
  });
}

#[derive(serde::Serialize, serde::Deserialize)]
struct SettingsPreferencesFile {
  #[serde(default)]
  preferences: serde_json::Map<String, serde_json::Value>,
  #[serde(rename = "updatedAt", skip_serializing_if = "Option::is_none")]
  updated_at: Option<String>,
}

#[derive(serde::Serialize)]
struct SettingsPreferencesFileResponse {
  preferences: serde_json::Map<String, serde_json::Value>,
  #[serde(rename = "updatedAt", skip_serializing_if = "Option::is_none")]
  updated_at: Option<String>,
  path: String,
  exists: bool,
}

#[derive(Clone, Default)]
struct MakerPreviewState {
  webview: Arc<Mutex<Option<Webview>>>,
  project_id: Arc<Mutex<Option<String>>>,
  loading: Arc<Mutex<bool>>,
  probe_id: Arc<Mutex<u64>>,
  bounds: Arc<Mutex<Option<LocalMakerPreviewBounds>>>,
}

#[derive(Clone, Default)]
struct LocalMakerPreviewState {
  runtime: Arc<Mutex<Option<LocalMakerRuntime>>>,
  bounds: Arc<Mutex<Option<LocalMakerPreviewBounds>>>,
}

struct LocalMakerRuntime {
  child: Child,
  project_id: String,
  project_root: PathBuf,
  script_path: PathBuf,
  hwnd: Option<Hwnd>,
  hidden: bool,
}

#[derive(Clone, Copy, PartialEq, Eq)]
struct LocalMakerPreviewBounds {
  x: i32,
  y: i32,
  width: i32,
  height: i32,
}

struct LocalMakerEntryScript {
  path: PathBuf,
  argument: String,
}

#[derive(Clone, Default)]
struct MakerPreviewReadyProbeSnapshot {
  ready: bool,
  href: Option<String>,
  game_iframe_src: Option<String>,
  game_page: bool,
  shell_installed: bool,
  shell_has_viewport: bool,
  shell_child_count: u64,
  shell_script_version: Option<String>,
  frame_style: Option<String>,
  frame_rect: Option<String>,
  viewport_rect: Option<String>,
  debug_action: Option<String>,
  raw: String,
}
struct LocalPortProbe {
  host: &'static str,
  port: u16,
}

struct DesktopServerLaunch {
  port: u16,
  instance_token: String,
}

struct StartupResourceReport {
  ok: bool,
  missing: Vec<PathBuf>,
}

#[derive(Clone, Default)]
struct DesktopServer {
  child: Arc<Mutex<Option<Child>>>,
  launch: Arc<Mutex<Option<DesktopServerLaunch>>>,
  ipc: Arc<Mutex<Option<AgentRuntimeIpcBridge>>>,
}

#[derive(Clone, Default)]
struct AgentRuntimeEventBridge {
  subscriptions: Arc<Mutex<HashSet<String>>>,
}

#[derive(Clone)]
struct AgentRuntimeIpcBridge {
  stdin: Arc<Mutex<std::process::ChildStdin>>,
  pending: Arc<Mutex<std::collections::HashMap<String, mpsc::Sender<serde_json::Value>>>>,
}

impl DesktopServer {
  fn start(&self, app: &tauri::AppHandle) -> Result<(), String> {
    if self
      .child
      .lock()
      .map_err(|error| error.to_string())?
      .is_some()
    {
      return Ok(());
    }

    let app_data_dir = app
      .path()
      .app_data_dir()
      .map_err(|error| error.to_string())?;
    let npm_cache_dir = app_data_dir.join("npm-cache");
    let mcp_log_dir = app_data_dir.join("mcp-logs");
    let desktop_log_path = app_data_dir.join("desktop.log");
    let server_log_path = app_data_dir.join("server.log");
    fs::create_dir_all(&npm_cache_dir).map_err(|error| error.to_string())?;
    fs::create_dir_all(&mcp_log_dir).map_err(|error| error.to_string())?;

    let workspace_root = normalize_windows_path(workspace_root(app)?);
    append_log(
      &desktop_log_path,
      &format!("starting Fastify from {}", workspace_root.display()),
    );
    append_log(
      &desktop_log_path,
      &format!("server log {}", server_log_path.display()),
    );
    let resource_report = check_startup_resources(&workspace_root);
    if !resource_report.ok {
      for missing_path in &resource_report.missing {
        append_log(
          &desktop_log_path,
          &format!("missing startup resource: {}", missing_path.display()),
        );
      }
      return Err(format_missing_startup_resources(&resource_report.missing));
    }
    seed_maker_npm_cache(&workspace_root, &npm_cache_dir, &desktop_log_path);
    let server_port =
      find_available_local_port(SERVER_HOST, SERVER_PORT_NUMBER, SERVER_PORT_SCAN_LIMIT)
        .ok_or_else(|| format!("Unable to find available local port from {SERVER_PORT_NUMBER}"))?;
    let instance_token = make_desktop_instance_token();
    append_log(
      &desktop_log_path,
      &format!("Fastify target port {server_port}"),
    );
    let mut command = server_command(&workspace_root);
    let node_runtime_dir = workspace_root.join("node-runtime");
    let server_stdout = OpenOptions::new()
      .create(true)
      .append(true)
      .open(&server_log_path)
      .map_err(|error| error.to_string())?;
    let server_stderr = server_stdout
      .try_clone()
      .map_err(|error| error.to_string())?;
    command
      .current_dir(&workspace_root)
      .env(
        "NODE_ENV",
        if cfg!(debug_assertions) {
          "development"
        } else {
          "production"
        },
      )
      .env("TAPTAP_WORKSPACE_ROOT", &workspace_root)
      .env(
        "TAPTAP_DESKTOP_UI_DIST_DIR",
        workspace_root.join("apps").join("desktop").join("dist"),
      )
      .env("TAPTAP_MAKER_PROJECTS_ROOT", maker_projects_root())
      .env("TAPTAP_DESKTOP_PARENT_PID", std::process::id().to_string())
      .env("TAPTAP_DATA_DIR", &app_data_dir)
      .env("TAPTAP_MAKER_NPM_CACHE_DIR", &npm_cache_dir)
      .env("TAPTAP_MCP_LOG_DIR", &mcp_log_dir)
      .env("TAPTAP_SERVER_HOST", SERVER_HOST)
      .env("TAPTAP_SERVER_PORT", server_port.to_string())
      .env("TAPTAP_DESKTOP_INSTANCE_TOKEN", &instance_token)
      .env("TAPTAP_MCP_ENV", "production")
      .env("TAPTAP_AGENT_RUNTIME_IPC", "1")
      .stdin(Stdio::piped())
      .stdout(Stdio::piped())
      .stderr(Stdio::from(server_stderr));
    if node_runtime_is_usable(&node_runtime_dir) {
      command.env("TAPTAP_NODE_RUNTIME_DIR", &node_runtime_dir);
    }

    let mut child = command.spawn().map_err(|error| error.to_string())?;
    let child_stdin = child
      .stdin
      .take()
      .ok_or_else(|| "Failed to open Fastify stdin for Agent runtime IPC".to_string())?;
    let child_stdout = child
      .stdout
      .take()
      .ok_or_else(|| "Failed to open Fastify stdout for Agent runtime IPC".to_string())?;
    let ipc = AgentRuntimeIpcBridge {
      stdin: Arc::new(Mutex::new(child_stdin)),
      pending: Arc::new(Mutex::new(std::collections::HashMap::new())),
    };
    spawn_agent_runtime_ipc_reader(app.clone(), child_stdout, ipc.pending.clone(), server_log_path.clone());
    append_log(
      &desktop_log_path,
      &format!("Fastify child pid {}", child.id()),
    );
    *self.child.lock().map_err(|error| error.to_string())? = Some(child);
    *self.ipc.lock().map_err(|error| error.to_string())? = Some(ipc);
    *self.launch.lock().map_err(|error| error.to_string())? = Some(DesktopServerLaunch {
      port: server_port,
      instance_token,
    });
    Ok(())
  }

  fn launch(&self) -> Result<DesktopServerLaunch, String> {
    let launch = self.launch.lock().map_err(|error| error.to_string())?;
    let Some(launch) = launch.as_ref() else {
      return Err("Desktop server has not been launched".to_string());
    };
    Ok(DesktopServerLaunch {
      port: launch.port,
      instance_token: launch.instance_token.clone(),
    })
  }

  fn agent_runtime_ipc(&self) -> Result<AgentRuntimeIpcBridge, String> {
    let ipc = self.ipc.lock().map_err(|error| error.to_string())?;
    ipc
      .as_ref()
      .cloned()
      .ok_or_else(|| "Agent runtime IPC bridge has not been launched".to_string())
  }

  fn stop(&self) {
    let Ok(mut child) = self.child.lock() else {
      return;
    };
    if let Some(mut child) = child.take() {
      terminate_child_process_tree(&mut child);
    }
    if let Ok(mut launch) = self.launch.lock() {
      *launch = None;
    }
    if let Ok(mut ipc) = self.ipc.lock() {
      *ipc = None;
    }
  }
}

fn agent_runtime_server_base(server: &DesktopServer) -> Result<String, String> {
  let launch = server.launch()?;
  Ok(format!("http://{SERVER_HOST}:{}", launch.port))
}

fn spawn_agent_runtime_ipc_reader(
  app: tauri::AppHandle,
  stdout: std::process::ChildStdout,
  pending: Arc<Mutex<std::collections::HashMap<String, mpsc::Sender<serde_json::Value>>>>,
  server_log_path: PathBuf,
) {
  thread::spawn(move || {
    let reader = BufReader::new(stdout);
    for line_result in reader.lines() {
      let Ok(line) = line_result else {
        break;
      };
      if let Some(payload) = line.strip_prefix("TAPTAP_AGENT_RUNTIME_IPC ") {
        match serde_json::from_str::<serde_json::Value>(payload) {
          Ok(value) => handle_agent_runtime_ipc_message(&app, &pending, value),
          Err(error) => append_desktop_event_log(
            &app,
            &format!("agent runtime IPC parse failed: {error}"),
          ),
        }
      } else {
        append_log(&server_log_path, &line);
      }
    }
    append_desktop_event_log(&app, "agent runtime IPC stdout reader closed");
  });
}

fn handle_agent_runtime_ipc_message(
  app: &tauri::AppHandle,
  pending: &Arc<Mutex<std::collections::HashMap<String, mpsc::Sender<serde_json::Value>>>>,
  value: serde_json::Value,
) {
  if value.get("type").and_then(|item| item.as_str()) == Some("agent_runtime_event") {
    let runtime_session_id = value
      .get("runtimeSessionId")
      .and_then(|item| item.as_str())
      .unwrap_or_default()
      .to_string();
    let event = value.get("event").cloned().unwrap_or(serde_json::Value::Null);
    let _ = app.emit(
      AGENT_RUNTIME_EVENT,
      serde_json::json!({
        "runtimeSessionId": runtime_session_id,
        "event": event,
      }),
    );
    return;
  }

  if value.get("type").and_then(|item| item.as_str()) != Some("agent_runtime_response") {
    return;
  }
  let Some(id) = value.get("id").and_then(|item| item.as_str()) else {
    return;
  };
  let sender = pending.lock().ok().and_then(|mut items| items.remove(id));
  if let Some(sender) = sender {
    let _ = sender.send(value);
  }
}

fn agent_runtime_ipc_request(
  server: &DesktopServer,
  method: &str,
  runtime_session_id: Option<&str>,
  input: serde_json::Value,
) -> Result<serde_json::Value, String> {
  let ipc = server.agent_runtime_ipc()?;
  let request_id = format!(
    "agent-runtime-ipc-{}-{}",
    std::process::id(),
    AGENT_RUNTIME_IPC_REQUEST_SEQUENCE.fetch_add(1, Ordering::Relaxed)
  );
  let (sender, receiver) = mpsc::channel();
  {
    let mut pending = ipc.pending.lock().map_err(|error| error.to_string())?;
    pending.insert(request_id.clone(), sender);
  }
  let mut request = serde_json::json!({
    "type": "agent_runtime_request",
    "id": request_id,
    "method": method,
    "input": input,
  });
  if let Some(runtime_session_id) = runtime_session_id {
    request["runtimeSessionId"] = serde_json::Value::String(runtime_session_id.to_string());
  }
  let mut request_line = serde_json::to_string(&request).map_err(|error| error.to_string())?;
  request_line.push('\n');
  {
    let mut stdin = ipc.stdin.lock().map_err(|error| error.to_string())?;
    stdin
      .write_all(request_line.as_bytes())
      .map_err(|error| error.to_string())?;
    stdin.flush().map_err(|error| error.to_string())?;
  }
  let response = receiver
    .recv_timeout(Duration::from_secs(120))
    .map_err(|error| format!("Agent runtime IPC response timeout or channel closed: {error}"))?;
  if response.get("ok").and_then(|item| item.as_bool()) == Some(true) {
    return Ok(response
      .get("result")
      .cloned()
      .unwrap_or(serde_json::Value::Null));
  }
  Err(response
    .get("error")
    .and_then(|item| item.as_str())
    .unwrap_or("Agent runtime IPC request failed")
    .to_string())
}

fn http_post_json(url: &str, body: &serde_json::Value) -> Result<serde_json::Value, String> {
  let parsed = Url::parse(url).map_err(|error| error.to_string())?;
  let host = parsed
    .host_str()
    .ok_or_else(|| format!("Missing host for {url}"))?;
  let port = parsed
    .port_or_known_default()
    .ok_or_else(|| format!("Missing port for {url}"))?;
  let path = parsed.path();
  let query = parsed
    .query()
    .map(|value| format!("?{value}"))
    .unwrap_or_default();
  let body_text = serde_json::to_string(body).map_err(|error| error.to_string())?;
  let mut stream = TcpStream::connect((host, port)).map_err(|error| error.to_string())?;
  stream
    .set_read_timeout(Some(Duration::from_secs(120)))
    .map_err(|error| error.to_string())?;
  stream
    .set_write_timeout(Some(Duration::from_secs(30)))
    .map_err(|error| error.to_string())?;
  let request = format!(
    "POST {path}{query} HTTP/1.1\r\nHost: {host}:{port}\r\nContent-Type: application/json\r\nAccept: application/json\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{body_text}",
    body_text.as_bytes().len()
  );
  stream
    .write_all(request.as_bytes())
    .map_err(|error| error.to_string())?;
  read_http_json_response(stream)
}

fn http_get_sse(url: &str, on_event: impl Fn(serde_json::Value) + Send + 'static) -> Result<(), String> {
  let parsed = Url::parse(url).map_err(|error| error.to_string())?;
  let host = parsed
    .host_str()
    .ok_or_else(|| format!("Missing host for {url}"))?;
  let port = parsed
    .port_or_known_default()
    .ok_or_else(|| format!("Missing port for {url}"))?;
  let path = parsed.path();
  let query = parsed
    .query()
    .map(|value| format!("?{value}"))
    .unwrap_or_default();
  let mut stream = TcpStream::connect((host, port)).map_err(|error| error.to_string())?;
  stream
    .set_read_timeout(Some(Duration::from_secs(60)))
    .map_err(|error| error.to_string())?;
  stream
    .set_write_timeout(Some(Duration::from_secs(30)))
    .map_err(|error| error.to_string())?;
  let request = format!(
    "GET {path}{query} HTTP/1.1\r\nHost: {host}:{port}\r\nAccept: text/event-stream\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n"
  );
  stream
    .write_all(request.as_bytes())
    .map_err(|error| error.to_string())?;
  let mut reader = BufReader::new(stream);
  let mut status_line = String::new();
  reader
    .read_line(&mut status_line)
    .map_err(|error| error.to_string())?;
  if !status_line.contains(" 200 ") {
    return Err(format!("Agent runtime event stream returned {}", status_line.trim()));
  }
  loop {
    let mut header = String::new();
    let bytes = reader.read_line(&mut header).map_err(|error| error.to_string())?;
    if bytes == 0 {
      return Ok(());
    }
    if header == "\r\n" || header == "\n" {
      break;
    }
  }
  let mut data_lines: Vec<String> = Vec::new();
  loop {
    let mut line = String::new();
    let bytes = reader.read_line(&mut line).map_err(|error| error.to_string())?;
    if bytes == 0 {
      if !data_lines.is_empty() {
        emit_sse_data_lines(&data_lines, &on_event);
      }
      return Ok(());
    }
    let trimmed = line.trim_end_matches(['\r', '\n']);
    if trimmed.is_empty() {
      if !data_lines.is_empty() {
        emit_sse_data_lines(&data_lines, &on_event);
        data_lines.clear();
      }
      continue;
    }
    if let Some(data) = trimmed.strip_prefix("data: ") {
      data_lines.push(data.to_string());
    }
  }
}

fn emit_sse_data_lines(data_lines: &[String], on_event: &impl Fn(serde_json::Value)) {
  let payload = data_lines.join("\n");
  if let Ok(value) = serde_json::from_str::<serde_json::Value>(&payload) {
    on_event(value);
  }
}

fn read_http_json_response(mut stream: TcpStream) -> Result<serde_json::Value, String> {
  let mut response = Vec::new();
  stream
    .read_to_end(&mut response)
    .map_err(|error| error.to_string())?;
  let response_text = String::from_utf8_lossy(&response);
  let Some((head, body)) = response_text.split_once("\r\n\r\n") else {
    return Err("Invalid HTTP response from Agent runtime server".to_string());
  };
  let status_line = head.lines().next().unwrap_or_default();
  if !status_line.contains(" 200 ") {
    return Err(body.trim().to_string());
  }
  serde_json::from_str(body.trim()).map_err(|error| error.to_string())
}

fn agent_runtime_post(
  server: &DesktopServer,
  path: String,
  body: serde_json::Value,
) -> Result<serde_json::Value, String> {
  let base = agent_runtime_server_base(server)?;
  http_post_json(&format!("{base}{path}"), &body)
}

fn agent_runtime_method_post(
  server: &DesktopServer,
  method: &str,
  runtime_session_id: Option<&str>,
  fallback_path: String,
  body: serde_json::Value,
) -> Result<serde_json::Value, String> {
  match agent_runtime_ipc_request(server, method, runtime_session_id, body.clone()) {
    Ok(value) => Ok(value),
    Err(ipc_error) => {
      if !should_fallback_agent_runtime_http(&ipc_error) {
        return Err(ipc_error);
      }
      let fallback = agent_runtime_post(server, fallback_path, body);
      if fallback.is_err() {
        return Err(format!(
          "Agent runtime IPC failed: {ipc_error}; HTTP fallback also failed: {}",
          fallback.err().unwrap_or_default()
        ));
      }
      fallback
    }
  }
}

fn should_fallback_agent_runtime_http(error: &str) -> bool {
  error.contains("Agent runtime IPC bridge has not been launched")
}

async fn agent_runtime_method_post_blocking(
  server: DesktopServer,
  method: String,
  runtime_session_id: Option<String>,
  fallback_path: String,
  body: serde_json::Value,
) -> Result<serde_json::Value, String> {
  tauri::async_runtime::spawn_blocking(move || {
    agent_runtime_method_post(
      &server,
      &method,
      runtime_session_id.as_deref(),
      fallback_path,
      body,
    )
  })
  .await
  .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn agent_runtime_spawn(
  app: tauri::AppHandle,
  server: tauri::State<'_, DesktopServer>,
  input: serde_json::Value,
) -> Result<serde_json::Value, String> {
  append_desktop_event_log(&app, "agent runtime spawn requested through Tauri IPC");
  agent_runtime_method_post_blocking(
    server.inner().clone(),
    "spawn".to_string(),
    None,
    "/api/agent/runtime-sessions".to_string(),
    input,
  )
  .await
}

#[tauri::command]
async fn agent_runtime_send_input(
  app: tauri::AppHandle,
  server: tauri::State<'_, DesktopServer>,
  runtime_session_id: String,
  input: serde_json::Value,
) -> Result<serde_json::Value, String> {
  append_desktop_event_log(
    &app,
    &format!("agent runtime input requested through Tauri IPC: {runtime_session_id}"),
  );
  agent_runtime_method_post_blocking(
    server.inner().clone(),
    "sendInput".to_string(),
    Some(runtime_session_id.clone()),
    format!(
      "/api/agent/runtime-sessions/{}/input",
      percent_encode_path_segment(&runtime_session_id)
    ),
    input,
  )
  .await
}

#[tauri::command]
async fn agent_runtime_respond_control_request(
  app: tauri::AppHandle,
  server: tauri::State<'_, DesktopServer>,
  runtime_session_id: String,
  input: serde_json::Value,
) -> Result<serde_json::Value, String> {
  append_desktop_event_log(
    &app,
    &format!("agent runtime control response requested through Tauri IPC: {runtime_session_id}"),
  );
  agent_runtime_method_post_blocking(
    server.inner().clone(),
    "respondControlRequest".to_string(),
    Some(runtime_session_id.clone()),
    format!(
      "/api/agent/runtime-sessions/{}/control-response",
      percent_encode_path_segment(&runtime_session_id)
    ),
    input,
  )
  .await
}

#[tauri::command]
async fn agent_runtime_stop(
  app: tauri::AppHandle,
  server: tauri::State<'_, DesktopServer>,
  runtime_session_id: String,
) -> Result<serde_json::Value, String> {
  append_desktop_event_log(
    &app,
    &format!("agent runtime stop requested through Tauri IPC: {runtime_session_id}"),
  );
  agent_runtime_method_post_blocking(
    server.inner().clone(),
    "stop".to_string(),
    Some(runtime_session_id.clone()),
    format!(
      "/api/agent/runtime-sessions/{}/stop",
      percent_encode_path_segment(&runtime_session_id)
    ),
    serde_json::json!({}),
  )
  .await
}

#[tauri::command]
fn agent_runtime_subscribe_events(
  app: tauri::AppHandle,
  server: tauri::State<DesktopServer>,
  bridge: tauri::State<AgentRuntimeEventBridge>,
  runtime_session_id: String,
) -> Result<(), String> {
  let mut subscriptions = bridge
    .subscriptions
    .lock()
    .map_err(|error| error.to_string())?;
  if !subscriptions.insert(runtime_session_id.clone()) {
    return Ok(());
  }
  drop(subscriptions);

  append_desktop_event_log(
    &app,
    &format!("agent runtime event subscription opened through Tauri IPC: {runtime_session_id}"),
  );
  let result = agent_runtime_ipc_request(
    &server,
    "subscribeEvents",
    Some(&runtime_session_id),
    serde_json::json!({}),
  );
  if result.is_ok() {
    return Ok(());
  }

  let base = agent_runtime_server_base(&server)?;
  let url = format!(
    "{base}/api/agent/sessions/{}/events",
    percent_encode_path_segment(&runtime_session_id)
  );
  let app_for_thread = app.clone();
  let bridge_for_thread = bridge.inner().clone();
  thread::spawn(move || {
    let session_id_for_events = runtime_session_id.clone();
    let app_for_events = app_for_thread.clone();
    let result = http_get_sse(&url, move |event| {
      let _ = app_for_events.emit(
        AGENT_RUNTIME_EVENT,
        serde_json::json!({
          "runtimeSessionId": session_id_for_events.clone(),
          "event": event,
        }),
      );
    });
    if let Err(error) = result {
      append_desktop_event_log(
        &app_for_thread,
        &format!("agent runtime event subscription failed: {runtime_session_id}: {error}"),
      );
      let _ = app_for_thread.emit(
        AGENT_RUNTIME_EVENT,
        serde_json::json!({
          "runtimeSessionId": runtime_session_id.clone(),
          "event": {
            "type": "transport_error",
            "sessionId": runtime_session_id.clone(),
            "message": error,
          },
        }),
      );
    }
    if let Ok(mut subscriptions) = bridge_for_thread.subscriptions.lock() {
      subscriptions.remove(&runtime_session_id);
    }
  });
  Ok(())
}

fn percent_encode_path_segment(value: &str) -> String {
  let mut output = String::new();
  for byte in value.bytes() {
    let keep = matches!(
      byte,
      b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~'
    );
    if keep {
      output.push(byte as char);
    } else {
      output.push_str(&format!("%{byte:02X}"));
    }
  }
  output
}

fn terminate_child_process_tree(child: &mut Child) {
  #[cfg(windows)]
  {
    let status = Command::new("taskkill.exe")
      .args(["/PID", &child.id().to_string(), "/T", "/F"])
      .stdin(Stdio::null())
      .stdout(Stdio::null())
      .stderr(Stdio::null())
      .creation_flags(CREATE_NO_WINDOW)
      .status();
    if status.as_ref().map(|item| item.success()).unwrap_or(false) {
      let _ = child.wait();
      return;
    }
  }

  let _ = child.kill();
  let _ = child.wait();
}

fn maker_preview_apply_bounds(webview: &Webview, bounds: LocalMakerPreviewBounds) -> Result<(), String> {
  webview
    .set_bounds(tauri::Rect {
      position: tauri::Position::Physical(PhysicalPosition::new(bounds.x, bounds.y)),
      size: tauri::Size::Physical(PhysicalSize::new(
        bounds.width.max(1) as u32,
        bounds.height.max(1) as u32,
      )),
    })
    .map_err(|error| error.to_string())
}

fn append_log(log_path: &Path, message: &str) {
  if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(log_path) {
    let _ = writeln!(file, "{message}");
  }
}

fn append_desktop_event_log(app_handle: &tauri::AppHandle, message: &str) {
  if let Ok(app_data_dir) = app_handle.path().app_data_dir() {
    append_log(&app_data_dir.join("desktop.log"), message);
  }
}

fn safe_url_for_log(url: &Url) -> String {
  let mut output = format!("{}://{}", url.scheme(), url.host_str().unwrap_or(""));
  if let Some(port) = url.port() {
    output.push_str(&format!(":{port}"));
  }
  output.push_str(url.path());
  if url.query().is_some() {
    output.push_str("?<redacted>");
  }
  if url.fragment().is_some() {
    output.push_str("#<redacted>");
  }
  output
}

fn show_loading_error(app: &tauri::AppHandle, detail: &str) {
  let Some(window) = app.get_webview_window("main") else {
    return;
  };
  let escaped_detail =
    serde_json::to_string(detail).unwrap_or_else(|_| "\"Desktop startup failed\"".to_string());
  thread::spawn(move || {
    for _ in 0..8 {
      let script = format!(
        "window.__TAPTAP_DESKTOP_LOADING_ERROR__ && window.__TAPTAP_DESKTOP_LOADING_ERROR__({escaped_detail});"
      );
      let _ = window.eval(script);
      thread::sleep(Duration::from_millis(500));
    }
  });
}

fn check_startup_resources(workspace_root: &Path) -> StartupResourceReport {
  let mut missing = Vec::new();
  let required_files = [
    workspace_root
      .join("apps")
      .join("server")
      .join("dist")
      .join("index.js"),
    workspace_root
      .join("apps")
      .join("desktop")
      .join("dist")
      .join("index.html"),
    workspace_root
      .join("node_modules")
      .join("better-sqlite3")
      .join("build")
      .join("Release")
      .join("better_sqlite3.node"),
  ];
  for file_path in required_files {
    if !file_path.is_file() {
      missing.push(file_path);
    }
  }

  if cfg!(not(debug_assertions)) {
    let node_name = if cfg!(windows) { "node.exe" } else { "node" };
    let required_release_files = [
      workspace_root.join("desktop-runtime-manifest.json"),
      workspace_root.join("node-runtime").join(node_name),
      workspace_root
        .join("node-runtime")
        .join(if cfg!(windows) { "npm.cmd" } else { "npm" }),
      workspace_root
        .join("node-runtime")
        .join(if cfg!(windows) { "npx.cmd" } else { "npx" }),
    ];
    for file_path in required_release_files {
      if !file_path.is_file() {
        missing.push(file_path);
      }
    }
    if !has_cached_maker_package(&workspace_root.join("data").join("npm-cache")) {
      missing.push(
        workspace_root
          .join("data")
          .join("npm-cache")
          .join("_npx")
          .join("@taptap-maker"),
      );
    }
  }

  StartupResourceReport {
    ok: missing.is_empty(),
    missing,
  }
}

fn format_missing_startup_resources(missing: &[PathBuf]) -> String {
  let details = missing
    .iter()
    .map(|path| path.to_string_lossy().to_string())
    .collect::<Vec<_>>()
    .join("; ");
  format!("Missing required startup resources: {details}")
}

fn seed_maker_npm_cache(workspace_root: &Path, npm_cache_dir: &Path, desktop_log_path: &Path) {
  let seed_dir = workspace_root.join("data").join("npm-cache");
  if !seed_dir.is_dir() {
    append_log(
      desktop_log_path,
      &format!(
        "bundled maker npm cache seed not found: {}",
        seed_dir.display()
      ),
    );
    return;
  }
  if has_cached_maker_package(npm_cache_dir) {
    return;
  }
  let _ = fs::remove_dir_all(npm_cache_dir.join("_npx"));
  let _ = fs::remove_dir_all(npm_cache_dir.join("_cacache"));
  if let Err(error) = copy_dir_contents(&seed_dir, npm_cache_dir) {
    append_log(
      desktop_log_path,
      &format!(
        "failed to seed maker npm cache from {} to {}: {error}",
        seed_dir.display(),
        npm_cache_dir.display()
      ),
    );
  } else {
    append_log(
      desktop_log_path,
      &format!(
        "seeded maker npm cache from {} to {}",
        seed_dir.display(),
        npm_cache_dir.display()
      ),
    );
  }
}

fn has_cached_maker_package(cache_root: &Path) -> bool {
  let npx_root = cache_root.join("_npx");
  if !npx_root.is_dir() {
    return false;
  }
  let mut stack = vec![npx_root];
  while let Some(current) = stack.pop() {
    let Ok(entries) = fs::read_dir(&current) else {
      continue;
    };
    for entry in entries.flatten() {
      let path = entry.path();
      if path.is_dir() {
        stack.push(path);
        continue;
      }
      if path.file_name().and_then(|name| name.to_str()) != Some("package.json") {
        continue;
      }
      let Ok(text) = fs::read_to_string(&path) else {
        continue;
      };
      if text.contains(r#""name":"@taptap/maker""#) || text.contains(r#""name": "@taptap/maker""#) {
        return true;
      }
    }
  }
  false
}

fn copy_dir_contents(source: &Path, target: &Path) -> Result<(), String> {
  fs::create_dir_all(target).map_err(|error| error.to_string())?;
  for entry in fs::read_dir(source).map_err(|error| error.to_string())? {
    let entry = entry.map_err(|error| error.to_string())?;
    let source_path = entry.path();
    let target_path = target.join(entry.file_name());
    let file_type = entry.file_type().map_err(|error| error.to_string())?;
    if file_type.is_dir() {
      fs::create_dir_all(&target_path).map_err(|error| error.to_string())?;
      copy_dir_contents(&source_path, &target_path)?;
    } else if file_type.is_file() {
      fs::copy(&source_path, &target_path).map_err(|error| error.to_string())?;
    }
  }
  Ok(())
}

fn settings_preferences_file_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
  Ok(
    app
      .path()
      .app_data_dir()
      .map_err(|error| error.to_string())?
      .join(SETTINGS_FILE_NAME),
  )
}

fn unix_timestamp_millis() -> String {
  SystemTime::now()
    .duration_since(UNIX_EPOCH)
    .map(|duration| duration.as_millis().to_string())
    .unwrap_or_else(|_| "0".to_string())
}

fn install_panic_logger() {
  std::panic::set_hook(Box::new(|panic_info| {
    let log_dir = APP_DATA_DIR
      .get()
      .cloned()
      .unwrap_or_else(|| std::env::current_dir().unwrap_or_else(|_| PathBuf::from(".")));
    let _ = fs::create_dir_all(&log_dir);
    let log_path = log_dir.join("desktop-crash.log");
    append_log(&log_path, &format!("panic: {panic_info}"));
  }));
}

fn maintain_webview_cache(app: &tauri::App) {
  let Ok(app_data_dir) = app.path().app_data_dir() else {
    return;
  };
  let log_path = app_data_dir.join("desktop.log");
  let Ok(app_local_data_dir) = app.path().app_local_data_dir() else {
    append_log(
      &log_path,
      "unable to resolve app local data dir for webview cache maintenance",
    );
    return;
  };
  let marker_path = app_local_data_dir.join("webview-cache-version.txt");
  let previous_version = fs::read_to_string(&marker_path).unwrap_or_default();
  if previous_version.trim() == APP_PACKAGE_VERSION {
    return;
  }

  append_log(
    &log_path,
    &format!(
      "webview cache version changed from '{}' to '{}'; clearing regenerated cache directories",
      previous_version.trim(),
      APP_PACKAGE_VERSION
    ),
  );

  let webview_root = app_local_data_dir.join("EBWebView");
  let relative_paths = [
    Path::new("Default").join("Cache"),
    Path::new("Default").join("Code Cache"),
    Path::new("Default")
      .join("Service Worker")
      .join("CacheStorage"),
    Path::new("Default")
      .join("Service Worker")
      .join("ScriptCache"),
    Path::new("Default").join("GPUCache"),
    Path::new("Default").join("DawnCache"),
    Path::new("Default").join("blob_storage"),
    PathBuf::from("Cache"),
    PathBuf::from("Code Cache"),
    PathBuf::from("GPUCache"),
    PathBuf::from("GrShaderCache"),
    PathBuf::from("ShaderCache"),
    PathBuf::from("component_crx_cache"),
  ];

  for relative_path in relative_paths {
    remove_webview_cache_path(
      &app_local_data_dir,
      &webview_root.join(relative_path),
      &log_path,
    );
  }

  if let Err(error) = fs::create_dir_all(&app_local_data_dir) {
    append_log(
      &log_path,
      &format!("failed to create app local data dir: {error}"),
    );
    return;
  }
  if let Err(error) = fs::write(&marker_path, APP_PACKAGE_VERSION) {
    append_log(
      &log_path,
      &format!("failed to write webview cache version marker: {error}"),
    );
  }
}

fn remove_webview_cache_path(base_dir: &Path, target_path: &Path, log_path: &Path) {
  if !target_path.exists() {
    return;
  }

  let Ok(base_dir) = base_dir.canonicalize() else {
    append_log(
      log_path,
      "failed to canonicalize app local data dir before cache cleanup",
    );
    return;
  };
  let Ok(canonical_target) = target_path.canonicalize() else {
    append_log(
      log_path,
      &format!(
        "failed to canonicalize webview cache path {}",
        target_path.display()
      ),
    );
    return;
  };
  if !canonical_target.starts_with(&base_dir) {
    append_log(
      log_path,
      &format!(
        "refused to remove webview cache path outside app local data dir: {}",
        canonical_target.display()
      ),
    );
    return;
  }

  let result = if canonical_target.is_dir() {
    fs::remove_dir_all(&canonical_target)
  } else {
    fs::remove_file(&canonical_target)
  };
  match result {
    Ok(()) => append_log(
      log_path,
      &format!("removed webview cache path {}", canonical_target.display()),
    ),
    Err(error) => append_log(
      log_path,
      &format!(
        "failed to remove webview cache path {}: {error}",
        canonical_target.display()
      ),
    ),
  }
}

fn normalize_windows_path(path: PathBuf) -> PathBuf {
  let text = path.to_string_lossy();
  if let Some(stripped) = text.strip_prefix(r"\\?\") {
    return PathBuf::from(stripped);
  }
  path
}

fn maker_projects_root() -> PathBuf {
  PathBuf::from(env!("CARGO_MANIFEST_DIR"))
    .parent()
    .and_then(Path::parent)
    .map(Path::to_path_buf)
    .unwrap_or_else(|| PathBuf::from(r"G:\TapTap_Maker"))
}

fn workspace_root(app: &tauri::AppHandle) -> Result<PathBuf, String> {
  if cfg!(debug_assertions) {
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    return manifest_dir
      .parent()
      .map(Path::to_path_buf)
      .ok_or_else(|| "Unable to resolve workspace root".to_string());
  }

  Ok(
    app
      .path()
      .resource_dir()
      .map_err(|error| error.to_string())?,
  )
}

fn server_command(workspace_root: &Path) -> Command {
  if cfg!(debug_assertions) {
    let mut command = Command::new("cmd.exe");
    command.args([
      "/d",
      "/s",
      "/c",
      "npx.cmd",
      "tsx",
      "apps/server/src/index.ts",
    ]);
    hide_command_window(&mut command);
    return command;
  }

  let node_exe =
    workspace_root
      .join("node-runtime")
      .join(if cfg!(windows) { "node.exe" } else { "node" });
  let mut command = Command::new(node_exe);
  command.arg(
    workspace_root
      .join("apps")
      .join("server")
      .join("dist")
      .join("index.js"),
  );
  hide_command_window(&mut command);
  command
}

fn node_runtime_is_usable(node_runtime_dir: &Path) -> bool {
  let node_name = if cfg!(windows) { "node.exe" } else { "node" };
  let npm_name = if cfg!(windows) { "npm.cmd" } else { "npm" };
  let npx_name = if cfg!(windows) { "npx.cmd" } else { "npx" };
  node_runtime_dir.join(node_name).is_file()
    && node_runtime_dir.join(npm_name).is_file()
    && node_runtime_dir.join(npx_name).is_file()
}

fn hide_command_window(command: &mut Command) {
  #[cfg(windows)]
  {
    command.creation_flags(CREATE_NO_WINDOW);
  }
}

fn find_available_local_port(host: &str, preferred_port: u16, scan_limit: u16) -> Option<u16> {
  for offset in 0..=scan_limit {
    let port = preferred_port.checked_add(offset)?;
    if TcpListener::bind((host, port)).is_ok() {
      return Some(port);
    }
  }
  None
}

fn make_desktop_instance_token() -> String {
  let now = SystemTime::now()
    .duration_since(UNIX_EPOCH)
    .map(|duration| duration.as_nanos())
    .unwrap_or_default();
  format!("{APP_ID}-{}-{now}", std::process::id())
}

fn read_local_http_path(host: &str, port: u16, path: &str) -> Option<String> {
  let Ok(addresses) = (host, port).to_socket_addrs() else {
    return None;
  };
  for address in addresses {
    let Ok(mut stream) = TcpStream::connect_timeout(&address, Duration::from_millis(250)) else {
      continue;
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(500)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(500)));
    let request = format!(
      "GET {path} HTTP/1.1\r\nHost: {host}:{port}\r\nConnection: close\r\nAccept: */*\r\n\r\n"
    );
    if stream.write_all(request.as_bytes()).is_err() {
      continue;
    }
    let mut response = Vec::new();
    let mut buffer = [0; 2048];
    loop {
      match stream.read(&mut buffer) {
        Ok(0) => break,
        Ok(bytes_read) => {
          response.extend_from_slice(&buffer[..bytes_read]);
          let response_text = String::from_utf8_lossy(&response);
          if response_text.contains("</html>") || response_text.contains(r#""ok":true"#) {
            return Some(response_text.into_owned());
          }
        }
        Err(_) => break,
      }
    }
  }
  None
}

fn read_local_http_root(host: &str, port: u16) -> Option<String> {
  read_local_http_path(host, port, "/")
}

fn has_desktop_ui_identity(host: &str, port: u16) -> bool {
  let Some(response) = read_local_http_root(host, port) else {
    return false;
  };
  response.contains(DESKTOP_UI_IDENTITY_NAME) && response.contains(DESKTOP_UI_IDENTITY_CONTENT)
}

fn response_has_readiness_identity(response: &str, instance_token: &str) -> bool {
  response.contains(READINESS_APP_ID)
    && response.contains(READINESS_TOKEN_KEY)
    && response.contains(instance_token)
}

fn has_readiness_identity(host: &str, port: u16, instance_token: &str) -> bool {
  let path = format!("{READINESS_TOKEN_QUERY_PREFIX}{instance_token}");
  let Some(response) = read_local_http_path(host, port, &path) else {
    return false;
  };
  response_has_readiness_identity(&response, instance_token)
}

fn wait_for_desktop_server_identity_until_ready(
  host: &'static str,
  port: u16,
  instance_token: &str,
  desktop_log_path: &Path,
) -> bool {
  let mut attempts = 0u32;
  loop {
    attempts += 1;
    if has_readiness_identity(host, port, instance_token) && has_desktop_ui_identity(host, port) {
      if attempts > 1 {
        append_log(
          desktop_log_path,
          &format!("desktop server identity ready after retry batch {attempts}"),
        );
      }
      return true;
    }
    if attempts % 120 == 0 {
      append_log(
        desktop_log_path,
        "still waiting for desktop server identity",
      );
    }
    if attempts >= SERVER_READY_MAX_ATTEMPTS {
      append_log(
        desktop_log_path,
        "timed out waiting for desktop server identity",
      );
      return false;
    }
    thread::sleep(Duration::from_millis(250));
  }
}

fn wait_for_dev_desktop_identity_until_ready(
  desktop_ui_probes: &[LocalPortProbe],
  server_host: &'static str,
  server_port: u16,
  instance_token: &str,
  desktop_log_path: &Path,
) -> bool {
  let mut attempts = 0u32;
  loop {
    attempts += 1;
    let desktop_ui_ready = desktop_ui_probes
      .iter()
      .any(|probe| has_desktop_ui_identity(probe.host, probe.port));
    let server_ready = has_readiness_identity(server_host, server_port, instance_token);
    if desktop_ui_ready && server_ready {
      if attempts > 1 {
        append_log(
          desktop_log_path,
          &format!("dev desktop identity ready after retry batch {attempts}"),
        );
      }
      return true;
    }
    if attempts % 120 == 0 {
      append_log(desktop_log_path, &format!("still waiting for dev desktop identity: desktop_ui_ready={desktop_ui_ready}, server_ready={server_ready}"));
    }
    if attempts >= SERVER_READY_MAX_ATTEMPTS {
      append_log(desktop_log_path, &format!("timed out waiting for dev desktop identity: desktop_ui_ready={desktop_ui_ready}, server_ready={server_ready}"));
      return false;
    }
    thread::sleep(Duration::from_millis(250));
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn finds_next_port_when_preferred_port_is_bound() {
    let listener = TcpListener::bind((SERVER_HOST, 0)).expect("bind ephemeral port");
    let occupied_port = listener.local_addr().expect("read local address").port();
    let selected_port = find_available_local_port(SERVER_HOST, occupied_port, 4)
      .expect("find available fallback port");
    assert_ne!(selected_port, occupied_port);
  }

  #[test]
  fn readiness_identity_requires_app_id_and_matching_instance_token() {
    let token = "test-token";
    let matching_response = format!(
      r#"HTTP/1.1 200 OK
Content-Type: application/json

{{"ok":true,"appId":"taptap-maker-plus","desktopInstanceToken":"{token}"}}"#
    );
    let wrong_token_response = r#"HTTP/1.1 200 OK
Content-Type: application/json

{"ok":true,"appId":"taptap-maker-plus","desktopInstanceToken":"other-token"}"#;
    let wrong_app_response = format!(
      r#"HTTP/1.1 200 OK
Content-Type: application/json

{{"ok":true,"appId":"other-app","desktopInstanceToken":"{token}"}}"#
    );

    assert!(response_has_readiness_identity(&matching_response, token));
    assert!(!response_has_readiness_identity(
      wrong_token_response,
      token
    ));
    assert!(!response_has_readiness_identity(&wrong_app_response, token));
  }

  #[test]
  fn maker_preview_ready_probe_value_extracts_game_iframe_src() {
    let value = r#"{"ready":true,"href":"https://maker.taptap.cn/app/test-project","gameIframeSrc":"https://test-project.games.tapapps.cn/play?token=abc","gamePage":false}"#;

    let snapshot = maker_preview_ready_probe_value(value);

    assert!(snapshot.ready);
    assert_eq!(
      snapshot.href.as_deref(),
      Some("https://maker.taptap.cn/app/test-project")
    );
    assert_eq!(
      snapshot.game_iframe_src.as_deref(),
      Some("https://test-project.games.tapapps.cn/play?token=abc")
    );
    assert!(!snapshot.game_page);
    assert!(snapshot.raw.contains("gameIframeSrc"));
  }

  #[test]
  fn maker_preview_should_probe_only_remote_preview_pages() {
    let project_url =
      Url::parse("https://maker.taptap.cn/app/test-project").expect("parse project url");
    let game_url =
      Url::parse("https://test-project.games.tapapps.cn/play").expect("parse game url");
    let loading_url =
      Url::parse("tauri://localhost/desktop-loading.html").expect("parse loading url");
    let maker_home_url = Url::parse("https://maker.taptap.cn/").expect("parse maker home url");

    assert!(maker_preview_should_probe_url(&project_url));
    assert!(maker_preview_should_probe_url(&game_url));
    assert!(!maker_preview_should_probe_url(&loading_url));
    assert!(!maker_preview_should_probe_url(&maker_home_url));
  }
}

#[tauri::command]
#[cfg(any(debug_assertions, feature = "devtools"))]
fn open_devtools(app: tauri::AppHandle) -> Result<(), String> {
  let Some(window) = app.get_webview_window("main") else {
    return Err("Unable to find main window".to_string());
  };
  window.open_devtools();
  Ok(())
}

#[tauri::command]
#[cfg(not(any(debug_assertions, feature = "devtools")))]
fn open_devtools() -> Result<(), String> {
  Err("DevTools is only available in debug builds.".to_string())
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
  if !(url.starts_with("https://") || url.starts_with("http://")) {
    return Err("Only http and https URLs can be opened externally.".to_string());
  }

  #[cfg(windows)]
  {
    let status = Command::new("cmd.exe")
      .args(["/d", "/s", "/c", "start", "", &url])
      .creation_flags(CREATE_NO_WINDOW)
      .status()
      .map_err(|error| error.to_string())?;
    if status.success() {
      return Ok(());
    }
    return Err(format!("Failed to open external URL: {status}"));
  }

  #[cfg(target_os = "macos")]
  {
    Command::new("open")
      .arg(&url)
      .status()
      .map_err(|error| error.to_string())?;
    return Ok(());
  }

  #[cfg(all(unix, not(target_os = "macos")))]
  {
    Command::new("xdg-open")
      .arg(&url)
      .status()
      .map_err(|error| error.to_string())?;
    return Ok(());
  }
}

fn validate_maker_project_id(project_id: &str) -> Result<(), String> {
  let valid = !project_id.is_empty()
    && project_id.len() <= 96
    && project_id
      .chars()
      .all(|item| item.is_ascii_alphanumeric() || item == '-' || item == '_');
  if valid {
    Ok(())
  } else {
    Err("Invalid Maker project id".to_string())
  }
}

fn validate_local_project_root(project_root: &str) -> Result<PathBuf, String> {
  let root = PathBuf::from(project_root);
  if !root.exists() {
    return Err(format!("本地 Maker 项目目录不存在：{}", root.display()));
  }
  if !root.is_dir() {
    return Err(format!("本地 Maker 项目路径不是目录：{}", root.display()));
  }
  fs::canonicalize(&root).map_err(|error| format!("无法解析项目目录 {}：{error}", root.display()))
}

fn local_maker_project_file(project_root: &Path) -> PathBuf {
  project_root.join(".project").join("project.json")
}

fn resolve_local_maker_entry_script(project_root: &Path) -> Result<LocalMakerEntryScript, String> {
  let project_file = local_maker_project_file(project_root);
  if !project_file.exists() {
    return Err(format!(
      "未找到 Maker 项目配置文件：{}。请先通过 taptap-maker init 或绑定本地项目。",
      project_file.display()
    ));
  }
  let raw = fs::read_to_string(&project_file)
    .map_err(|error| format!("无法读取 {}：{error}", project_file.display()))?;
  let parsed: serde_json::Value = serde_json::from_str(&raw)
    .map_err(|error| format!("无法解析 {}：{error}", project_file.display()))?;
  let Some(entry) = parsed.get("entry").and_then(|item| item.as_str()) else {
    return Err(format!(
      "{} 缺少字符串字段 entry，无法确定本地 runtime 入口脚本。",
      project_file.display()
    ));
  };
  if entry.trim().is_empty() {
    return Err(format!("{} 的 entry 为空，无法启动本地 runtime。", project_file.display()));
  }
  let entry_path = Path::new(entry);
  if entry_path.is_absolute() {
    return Err(format!(
      "{} 的 entry 必须是相对 scripts 目录的路径，当前值为：{}",
      project_file.display(),
      entry
    ));
  }
  if entry_path
    .components()
    .any(|component| matches!(component, std::path::Component::ParentDir))
  {
    return Err(format!(
      "{} 的 entry 不能包含上级目录片段，当前值为：{}",
      project_file.display(),
      entry
    ));
  }
  let script_path = project_root.join("scripts").join(entry_path);
  if !script_path.exists() {
    return Err(format!(
      "入口脚本不存在：{}。该路径来自 {} 的 entry 字段。",
      script_path.display(),
      project_file.display()
    ));
  }
  let script_path = fs::canonicalize(&script_path)
    .map_err(|error| format!("无法解析入口脚本 {}：{error}", script_path.display()))?;
  let script_argument = Path::new("scripts")
    .join(entry_path)
    .to_string_lossy()
    .replace('\\', "/");
  Ok(LocalMakerEntryScript {
    path: script_path,
    argument: script_argument,
  })
}

fn local_maker_runtime_command_path(project_root: &Path) -> PathBuf {
  #[cfg(windows)]
  {
    project_root.join(".cli").join("UrhoXRuntime.cmd")
  }
  #[cfg(not(windows))]
  {
    project_root.join(".cli").join("UrhoXRuntime")
  }
}

fn local_maker_runtime_executable_path(project_root: &Path) -> PathBuf {
  #[cfg(windows)]
  {
    project_root.join(".cli").join("UrhoXRuntime.exe")
  }
  #[cfg(not(windows))]
  {
    project_root.join(".cli").join("UrhoXRuntime")
  }
}

fn install_local_maker_runtime(app: &tauri::AppHandle, project_root: &Path) -> Result<(), String> {
  let script_path = project_root.join(".cli").join("install-urhox-runtime.py");
  if !script_path.exists() {
    return Err(format!(
      "未找到 runtime 安装脚本：{}。请先运行 taptap-maker dev-kit update。",
      script_path.display()
    ));
  }
  append_desktop_event_log(
    app,
    &format!("local maker runtime install requested: {}", project_root.display()),
  );
  let mut command = Command::new("python");
  command
    .arg(&script_path)
    .arg("--dest")
    .arg(project_root.join(".cli"))
    .arg("--platform")
    .arg(if cfg!(windows) {
      "win32"
    } else if cfg!(target_os = "macos") {
      "darwin"
    } else {
      "linux"
    })
    .current_dir(project_root)
    .stdin(Stdio::null())
    .stdout(Stdio::piped())
    .stderr(Stdio::piped());
  #[cfg(windows)]
  {
    command.creation_flags(CREATE_NO_WINDOW);
  }
  let output = command
    .output()
    .map_err(|error| format!("运行 runtime 安装脚本失败：{error}"))?;
  let stdout = String::from_utf8_lossy(&output.stdout);
  let stderr = String::from_utf8_lossy(&output.stderr);
  append_desktop_event_log(
    app,
    &format!(
      "local maker runtime install finished: success={}, stdout={}, stderr={}",
      output.status.success(),
      stdout.trim(),
      stderr.trim()
    ),
  );
  if output.status.success() {
    Ok(())
  } else {
    Err(format!(
      "runtime 安装脚本失败，退出码：{}。\n{}{}",
      output
        .status
        .code()
        .map(|item| item.to_string())
        .unwrap_or_else(|| "unknown".to_string()),
      stdout.trim(),
      if stderr.trim().is_empty() {
        String::new()
      } else {
        format!("\n{}", stderr.trim())
      }
    ))
  }
}

fn ensure_local_maker_runtime(app: &tauri::AppHandle, project_root: &Path) -> Result<PathBuf, String> {
  let command_path = local_maker_runtime_command_path(project_root);
  let executable_path = local_maker_runtime_executable_path(project_root);
  if !command_path.exists() || !executable_path.exists() {
    install_local_maker_runtime(app, project_root)?;
  }
  if executable_path.exists() {
    ensure_local_maker_runtime_resource_dirs(project_root)?;
    Ok(executable_path)
  } else {
    Err(format!(
      "runtime 安装后仍未找到启动程序：{}",
      executable_path.display()
    ))
  }
}

fn ensure_local_maker_runtime_resource_dirs(project_root: &Path) -> Result<(), String> {
  for relative_path in ["Data", "CoreData", "Data/LuaScripts"] {
    let path = project_root.join(".cli").join(relative_path);
    fs::create_dir_all(&path)
      .map_err(|error| format!("无法创建 runtime 资源目录 {}：{error}", path.display()))?;
  }
  Ok(())
}

fn spawn_log_reader(app: tauri::AppHandle, label: &'static str, reader: impl Read + Send + 'static) {
  thread::spawn(move || {
    let mut reader = std::io::BufReader::new(reader);
    let mut buffer = String::new();
    loop {
      buffer.clear();
      match std::io::BufRead::read_line(&mut reader, &mut buffer) {
        Ok(0) => break,
        Ok(_) => {
          let line = buffer.trim_end();
          if !line.is_empty() {
            append_desktop_event_log(&app, &format!("local maker runtime {label}: {line}"));
          }
        }
        Err(error) => {
          append_desktop_event_log(
            &app,
            &format!("local maker runtime {label} reader failed: {error}"),
          );
          break;
        }
      }
    }
  });
}

#[cfg(windows)]
struct FindWindowByPid {
  process_id: u32,
  hwnd: Hwnd,
}

#[cfg(windows)]
extern "system" fn find_window_by_pid_callback(hwnd: Hwnd, lparam: isize) -> i32 {
  let state = unsafe { &mut *(lparam as *mut FindWindowByPid) };
  let mut process_id = 0_u32;
  unsafe {
    GetWindowThreadProcessId(hwnd, &mut process_id as *mut u32);
  }
  if process_id == state.process_id
    && unsafe { IsWindowVisible(hwnd) } != 0
    && unsafe { GetWindow(hwnd, GW_OWNER) } == 0
  {
    state.hwnd = hwnd;
    return 0;
  }
  1
}

#[cfg(windows)]
fn find_runtime_window(process_id: u32) -> Option<Hwnd> {
  let mut state = FindWindowByPid {
    process_id,
    hwnd: 0,
  };
  unsafe {
    EnumWindows(find_window_by_pid_callback, &mut state as *mut FindWindowByPid as isize);
  }
  if state.hwnd == 0 {
    None
  } else {
    Some(state.hwnd)
  }
}

#[cfg(not(windows))]
fn find_runtime_window(_process_id: u32) -> Option<Hwnd> {
  None
}

#[cfg(windows)]
fn main_window_hwnd(app: &tauri::AppHandle) -> Result<Hwnd, String> {
  let window = app
    .get_webview_window("main")
    .ok_or_else(|| "无法找到主窗口，不能嵌入本地 runtime。".to_string())?;
  let hwnd = window
    .hwnd()
    .map_err(|error| format!("无法获取主窗口 HWND：{error}"))?;
  Ok(hwnd.0 as isize)
}

#[cfg(not(windows))]
fn main_window_hwnd(_app: &tauri::AppHandle) -> Result<Hwnd, String> {
  Err("当前平台暂不支持嵌入本地 UrhoXRuntime 窗口。".to_string())
}

#[cfg(windows)]
fn embed_runtime_window(app: &tauri::AppHandle, hwnd: Hwnd) -> Result<(), String> {
  let parent = main_window_hwnd(app)?;
  unsafe {
    SetParent(hwnd, parent);
    let style = GetWindowLongPtrW(hwnd, GWL_STYLE);
    let embedded_style = (style | WS_CHILD)
      & !WS_POPUP
      & !WS_CAPTION
      & !WS_THICKFRAME
      & !WS_MINIMIZEBOX
      & !WS_MAXIMIZEBOX
      & !WS_SYSMENU;
    SetWindowLongPtrW(hwnd, GWL_STYLE, embedded_style);
    SetWindowPos(
      hwnd,
      0,
      0,
      0,
      0,
      0,
      SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
    );
  }
  Ok(())
}

#[cfg(not(windows))]
fn embed_runtime_window(_app: &tauri::AppHandle, _hwnd: Hwnd) -> Result<(), String> {
  Err("当前平台暂不支持嵌入本地 UrhoXRuntime 窗口。".to_string())
}

#[cfg(windows)]
fn apply_runtime_window_bounds(
  app: &tauri::AppHandle,
  hwnd: Hwnd,
  bounds: LocalMakerPreviewBounds,
) -> Result<(), String> {
  embed_runtime_window(app, hwnd)?;
  set_runtime_window_bounds(hwnd, bounds);
  Ok(())
}

#[cfg(windows)]
fn set_runtime_window_bounds(hwnd: Hwnd, bounds: LocalMakerPreviewBounds) {
  unsafe {
    SetWindowPos(
      hwnd,
      0,
      bounds.x,
      bounds.y,
      bounds.width,
      bounds.height,
      SWP_NOZORDER | SWP_NOACTIVATE | SWP_SHOWWINDOW,
    );
    ShowWindow(hwnd, SW_SHOW);
  }
}

#[cfg(not(windows))]
fn apply_runtime_window_bounds(
  _app: &tauri::AppHandle,
  _hwnd: Hwnd,
  _bounds: LocalMakerPreviewBounds,
) -> Result<(), String> {
  Err("当前平台暂不支持嵌入本地 UrhoXRuntime 窗口。".to_string())
}

#[cfg(not(windows))]
fn set_runtime_window_bounds(_hwnd: Hwnd, _bounds: LocalMakerPreviewBounds) {}

#[cfg(windows)]
fn hide_runtime_window(hwnd: Hwnd) {
  unsafe {
    ShowWindow(hwnd, SW_HIDE);
  }
}

#[cfg(not(windows))]
fn hide_runtime_window(_hwnd: Hwnd) {}

#[cfg(windows)]
fn show_runtime_window(hwnd: Hwnd) {
  unsafe {
    ShowWindow(hwnd, SW_SHOW);
  }
}

#[cfg(not(windows))]
fn show_runtime_window(_hwnd: Hwnd) {}

fn wait_for_runtime_window(process_id: u32) -> Option<Hwnd> {
  for _ in 0..80 {
    if let Some(hwnd) = find_runtime_window(process_id) {
      return Some(hwnd);
    }
    thread::sleep(Duration::from_millis(100));
  }
  None
}

fn local_maker_preview_emit(app: &tauri::AppHandle, event: &str, payload: serde_json::Value) {
  let _ = app.emit(
    LOCAL_MAKER_PREVIEW_EVENT,
    serde_json::json!({
      "event": event,
      "payload": payload,
    }),
  );
}

fn local_maker_preview_stop_runtime(runtime: &mut LocalMakerRuntime) {
  terminate_child_process_tree(&mut runtime.child);
}

fn maker_preview_url(project_id: &str) -> Result<Url, String> {
  validate_maker_project_id(project_id)?;
  Url::parse(&format!(
    "https://maker.taptap.cn/app/{project_id}?hide_chat=1&tab=preview"
  ))
    .map_err(|error| error.to_string())
}

fn maker_preview_should_probe_url(url: &Url) -> bool {
  if url.scheme() != "https" {
    return false;
  }
  let Some(host) = url.host_str() else {
    return false;
  };
  (host == "maker.taptap.cn" && url.path().starts_with("/app/"))
    || host.ends_with("games.tapapps.cn")
}

fn maker_preview_is_debug_signal_url(url: &Url) -> bool {
  url.scheme() == "https"
    && url.host_str() == Some("taptap-maker-preview.local")
    && url.path() == "/debug"
}

fn maker_preview_handle_debug_signal(app: &tauri::AppHandle, url: &Url) {
  let detail = url.query().unwrap_or("");
  append_desktop_event_log(app, &format!("maker preview shell debug: {detail}"));
}

fn maker_preview_is_hide_signal_url(url: &Url) -> bool {
  url.scheme() == "https"
    && url.host_str() == Some("taptap-maker-preview.local")
    && url.path() == "/hide"
}

fn maker_preview_handle_hide_request(app: &tauri::AppHandle) {
  append_desktop_event_log(app, "maker preview hide requested from shell");
  let _ = app.emit_to("main", MAKER_PREVIEW_HIDE_REQUESTED_EVENT, ());
  let _ = maker_preview_close(app.clone());
}

fn maker_home_url() -> Result<Url, String> {
  Url::parse("https://maker.taptap.cn/").map_err(|error| error.to_string())
}

fn maker_preview_webview(app: &tauri::AppHandle) -> Result<Webview, String> {
  let state = app.state::<MakerPreviewState>();
  if let Some(webview) = state
    .webview
    .lock()
    .map_err(|error| error.to_string())?
    .as_ref()
    .cloned()
  {
    return Ok(webview);
  }
  if let Some(webview) = app.get_webview(MAKER_PREVIEW_WEBVIEW_LABEL) {
    append_desktop_event_log(app, "maker preview webview handle recovered");
    *state.webview.lock().map_err(|error| error.to_string())? = Some(webview.clone());
    return Ok(webview);
  }
  Err("Maker preview webview has not been opened".to_string())
}

fn maker_preview_inject_current_shell_script(
  app: &tauri::AppHandle,
  webview: &Webview,
  reason: &str,
) {
  match webview.eval(maker_preview_init_script()) {
    Ok(()) => append_desktop_event_log(
      app,
      &format!("maker preview shell script injected: {reason}"),
    ),
    Err(error) => append_desktop_event_log(
      app,
      &format!("maker preview shell script injection failed: {reason}: {error}"),
    ),
  }
}

fn maker_preview_ready_probe_script() -> String {
  format!(
    r#"(() => {{
      try {{
        {script}
        const iframeElements = Array.from(document.querySelectorAll('iframe'));
        const iframeSources = iframeElements
          .map((item) => item.src || item.getAttribute('src') || '')
          .filter(Boolean)
          .slice(0, 12);
        const controlNames = Array.from(document.querySelectorAll('button, a, [role="button"], [role="tab"]'))
          .filter((item) => !item.closest('#taptap-maker-preview-shell'))
          .map((item) => [item.getAttribute('aria-label'), item.getAttribute('title'), item.textContent].filter(Boolean).join(' ').trim())
          .filter(Boolean)
          .slice(0, 20);
        const iframe = document.querySelector('iframe[src*="games.tapapps.cn"], iframe[src*=".games.tapapps.cn"], iframe[src*="tapapps.cn"]');
        const shell = document.getElementById('taptap-maker-preview-shell');
        const shellViewport = shell ? shell.querySelector('.tmp-viewport') : null;
        const shellFrame = shell ? shell.querySelector('.tmp-frame') : null;
        const shellChildCount = shellViewport ? shellViewport.children.length : 0;
        const shellReady = Boolean(shell && shellViewport && shellChildCount > 0);
        const rectText = (element) => {{
          if (!element) return null;
          const rect = element.getBoundingClientRect();
          return Math.round(rect.width) + 'x' + Math.round(rect.height) + '@' + Math.round(rect.x) + ',' + Math.round(rect.y);
        }};
        return {{
          ready: shellReady && Boolean(window.__TAPTAP_MAKER_PREVIEW_READY__),
          href: location.href,
          host: location.hostname,
          pathname: location.pathname,
          documentReadyState: document.readyState,
          bodyChildCount: document.body ? document.body.children.length : 0,
          iframeCount: iframeElements.length,
          iframeSources,
          controlNames,
          gameIframeSrc: iframe && iframe.src ? iframe.src : null,
          gamePage: location.hostname.endsWith("games.tapapps.cn"),
          shellInstalled: Boolean(shell),
          shellHasViewport: Boolean(shellViewport),
          shellChildCount,
          isolatorInstalled: Boolean(window.__TAPTAP_MAKER_PREVIEW_ISOLATOR__),
          shellScriptVersion: shell ? shell.dataset.scriptVersion || null : null,
          frameStyle: shellFrame ? shellFrame.getAttribute('style') || '' : null,
          frameRect: rectText(shellFrame),
          viewportRect: rectText(shellViewport),
          debugAction: shell ? shell.dataset.debugAction || null : null
        }};
      }} catch (error) {{
        return {{
          ready: false,
          href: location && location.href ? location.href : null,
          error: error && error.message ? error.message : String(error)
        }};
      }}
    }})()"#,
    script = maker_preview_init_script(),
  )
}

fn maker_preview_ready_probe_value(value: &str) -> MakerPreviewReadyProbeSnapshot {
  let raw = value.chars().take(2048).collect::<String>();
  let Ok(parsed) = serde_json::from_str::<serde_json::Value>(value) else {
    return MakerPreviewReadyProbeSnapshot {
      ready: value.contains("true"),
      raw,
      ..Default::default()
    };
  };
  let ready = parsed
    .get("ready")
    .and_then(|item| item.as_bool())
    .unwrap_or(false);
  let href = parsed
    .get("href")
    .and_then(|item| item.as_str())
    .map(str::to_string);
  let game_iframe_src = parsed
    .get("gameIframeSrc")
    .and_then(|item| item.as_str())
    .map(str::to_string);
  let game_page = parsed
    .get("gamePage")
    .and_then(|item| item.as_bool())
    .unwrap_or(false);
  let shell_installed = parsed
    .get("shellInstalled")
    .and_then(|item| item.as_bool())
    .unwrap_or(false);
  let shell_has_viewport = parsed
    .get("shellHasViewport")
    .and_then(|item| item.as_bool())
    .unwrap_or(false);
  let shell_child_count = parsed
    .get("shellChildCount")
    .and_then(|item| item.as_u64())
    .unwrap_or(0);
  let shell_script_version = parsed
    .get("shellScriptVersion")
    .and_then(|item| item.as_str())
    .map(str::to_string);
  let frame_style = parsed
    .get("frameStyle")
    .and_then(|item| item.as_str())
    .map(str::to_string);
  let frame_rect = parsed
    .get("frameRect")
    .and_then(|item| item.as_str())
    .map(str::to_string);
  let viewport_rect = parsed
    .get("viewportRect")
    .and_then(|item| item.as_str())
    .map(str::to_string);
  let debug_action = parsed
    .get("debugAction")
    .and_then(|item| item.as_str())
    .map(str::to_string);
  MakerPreviewReadyProbeSnapshot {
    ready,
    href,
    game_iframe_src,
    game_page,
    shell_installed,
    shell_has_viewport,
    shell_child_count,
    shell_script_version,
    frame_style,
    frame_rect,
    viewport_rect,
    debug_action,
    raw,
  }
}

fn next_maker_preview_probe_id(state: &MakerPreviewState) -> Result<u64, String> {
  let mut probe_id = state.probe_id.lock().map_err(|error| error.to_string())?;
  *probe_id = probe_id.wrapping_add(1).max(1);
  Ok(*probe_id)
}

fn maker_preview_probe_is_current(state: &MakerPreviewState, probe_id: u64) -> bool {
  state
    .probe_id
    .lock()
    .map(|current| *current == probe_id)
    .unwrap_or(false)
}

fn start_maker_preview_ready_probe(app: tauri::AppHandle, webview: Webview, probe_id: u64) {
  thread::spawn(move || {
    let mut last_snapshot: Option<MakerPreviewReadyProbeSnapshot> = None;
    let mut last_eval_error: Option<String> = None;
    for _attempt in 0..80 {
      let (sender, receiver) = std::sync::mpsc::channel::<String>();
      let eval_result =
        webview.eval_with_callback(maker_preview_ready_probe_script(), move |value| {
          let _ = sender.send(value);
        });
      if eval_result.is_ok() {
        if let Ok(value) = receiver.recv_timeout(Duration::from_millis(250)) {
          let snapshot = maker_preview_ready_probe_value(&value);
          if snapshot.ready {
            if let Some(state) = app.try_state::<MakerPreviewState>() {
              if !maker_preview_probe_is_current(&state, probe_id) {
                append_desktop_event_log(&app, "maker preview stale ready probe ignored");
                return;
              }
              if let Ok(mut loading) = state.loading.lock() {
                *loading = false;
              }
              if let Ok(bounds) = state.bounds.lock().map(|item| *item) {
                if let Some(bounds) = bounds {
                  let _ = maker_preview_apply_bounds(&webview, bounds);
                }
              }
            }
            let _ = webview.show();
            append_desktop_event_log(
              &app,
              &format!(
                "maker preview ready: href={}, gameIframeSrc={}, gamePage={}, shellInstalled={}, shellHasViewport={}, shellChildCount={}, shellScriptVersion={}, frameRect={}, viewportRect={}, frameStyle={}, debugAction={}",
                snapshot.href.as_deref().unwrap_or(""),
                snapshot.game_iframe_src.as_deref().unwrap_or(""),
                snapshot.game_page,
                snapshot.shell_installed,
                snapshot.shell_has_viewport,
                snapshot.shell_child_count,
                snapshot.shell_script_version.as_deref().unwrap_or(""),
                snapshot.frame_rect.as_deref().unwrap_or(""),
                snapshot.viewport_rect.as_deref().unwrap_or(""),
                snapshot.frame_style.as_deref().unwrap_or(""),
                snapshot.debug_action.as_deref().unwrap_or(""),
              ),
            );
            let _ = app.emit(
              MAKER_PREVIEW_LOAD_EVENT,
              serde_json::json!({
                "event": "ready",
                "href": snapshot.href,
                "gameIframeSrc": snapshot.game_iframe_src,
                "gamePage": snapshot.game_page,
                "shellInstalled": snapshot.shell_installed,
                "shellHasViewport": snapshot.shell_has_viewport,
                "shellChildCount": snapshot.shell_child_count,
              }),
            );
            return;
          }
          last_snapshot = Some(snapshot);
        }
      } else if let Err(error) = eval_result {
        last_eval_error = Some(error.to_string());
      }
      thread::sleep(Duration::from_millis(100));
    }

    let timeout_snapshot = last_snapshot.clone();
    let timeout_eval_error = last_eval_error.clone();
    let timeout_detail = match (last_snapshot, last_eval_error) {
      (Some(snapshot), Some(eval_error)) => format!(
        "maker preview ready probe timed out: lastSnapshot={}, lastEvalError={}",
        snapshot.raw, eval_error,
      ),
      (Some(snapshot), None) => format!(
        "maker preview ready probe timed out: lastSnapshot={}",
        snapshot.raw,
      ),
      (None, Some(eval_error)) => format!(
        "maker preview ready probe timed out: lastEvalError={}",
        eval_error,
      ),
      (None, None) => "maker preview ready probe timed out: no snapshot".to_string(),
    };
    append_desktop_event_log(&app, &timeout_detail);
    if let Some(state) = app.try_state::<MakerPreviewState>() {
      if !maker_preview_probe_is_current(&state, probe_id) {
        append_desktop_event_log(&app, "maker preview stale ready timeout ignored");
        return;
      }
      if let Ok(mut loading) = state.loading.lock() {
        *loading = false;
      }
      if let Ok(mut stored_webview) = state.webview.lock() {
        *stored_webview = None;
      }
      if let Ok(mut project_id) = state.project_id.lock() {
        *project_id = None;
      }
    }
    let _ = webview.close();
    let _ = app.emit(
      MAKER_PREVIEW_LOAD_EVENT,
      serde_json::json!({
        "event": "ready-timeout",
        "href": timeout_snapshot.as_ref().and_then(|snapshot| snapshot.href.clone()),
        "gameIframeSrc": timeout_snapshot.as_ref().and_then(|snapshot| snapshot.game_iframe_src.clone()),
        "gamePage": timeout_snapshot.as_ref().map(|snapshot| snapshot.game_page),
        "probeSnapshot": timeout_snapshot.as_ref().map(|snapshot| snapshot.raw.clone()),
        "probeError": timeout_eval_error,
      }),
    );
  });
}

#[tauri::command]
async fn maker_preview_open(app: tauri::AppHandle, project_id: String) -> Result<(), String> {
  let url = maker_preview_url(&project_id)?;
  let state = app.state::<MakerPreviewState>();
  append_desktop_event_log(
    &app,
    &format!("maker preview open requested: {}", safe_url_for_log(&url)),
  );

  if let Some(webview) = state
    .webview
    .lock()
    .map_err(|error| error.to_string())?
    .as_ref()
    .cloned()
  {
    let current_project_id = state
      .project_id
      .lock()
      .map_err(|error| error.to_string())?
      .clone();
    if current_project_id.as_deref() == Some(project_id.as_str()) {
      append_desktop_event_log(&app, "maker preview reused without navigation");
      maker_preview_inject_current_shell_script(&app, &webview, "reuse-same-project");
      webview.show().map_err(|error| error.to_string())?;
      return Ok(());
    }
    *state.loading.lock().map_err(|error| error.to_string())? = true;
    next_maker_preview_probe_id(&state)?;
    webview.hide().map_err(|error| error.to_string())?;
    webview.navigate(url).map_err(|error| error.to_string())?;
    *state.project_id.lock().map_err(|error| error.to_string())? = Some(project_id);
    return Ok(());
  }

  if let Some(webview) = app.get_webview(MAKER_PREVIEW_WEBVIEW_LABEL) {
    append_desktop_event_log(&app, "maker preview webview recovered");
    let current_project_id = state
      .project_id
      .lock()
      .map_err(|error| error.to_string())?
      .clone();
    if current_project_id.as_deref() == Some(project_id.as_str()) {
      append_desktop_event_log(&app, "maker preview webview recovered without navigation");
      maker_preview_inject_current_shell_script(&app, &webview, "recover-same-project");
      *state.webview.lock().map_err(|error| error.to_string())? = Some(webview);
      maker_preview_show(app)?;
      return Ok(());
    }
    *state.loading.lock().map_err(|error| error.to_string())? = true;
    next_maker_preview_probe_id(&state)?;
    webview.hide().map_err(|error| error.to_string())?;
    webview.navigate(url).map_err(|error| error.to_string())?;
    *state.webview.lock().map_err(|error| error.to_string())? = Some(webview);
    *state.project_id.lock().map_err(|error| error.to_string())? = Some(project_id);
    return Ok(());
  }

  let Some(main_window) = app.get_window("main") else {
    return Err("Unable to find main window".to_string());
  };
  *state.loading.lock().map_err(|error| error.to_string())? = true;
  next_maker_preview_probe_id(&state)?;
  let app_for_load = app.clone();
  let app_for_navigation = app.clone();
  append_desktop_event_log(&app, "maker preview child webview build starting");
  let webview_builder = WebviewBuilder::new(
    MAKER_PREVIEW_WEBVIEW_LABEL,
    tauri::WebviewUrl::App("desktop-loading.html".into()),
  )
  .on_navigation(move |url| {
    eprintln!("[maker-preview-navigation] {url}");
    if maker_preview_is_debug_signal_url(url) {
      maker_preview_handle_debug_signal(&app_for_navigation, url);
      return false;
    }
    if maker_preview_is_hide_signal_url(url) {
      maker_preview_handle_hide_request(&app_for_navigation);
      return false;
    }
    true
  })
  .initialization_script(maker_preview_init_script())
  .on_page_load(move |webview, payload| {
    let event = match payload.event() {
      PageLoadEvent::Started => "started",
      PageLoadEvent::Finished => "finished",
    };
    append_desktop_event_log(
      &app_for_load,
      &format!(
        "maker preview page load {event}: {}",
        safe_url_for_log(payload.url())
      ),
    );
    if matches!(payload.event(), PageLoadEvent::Started) {
      let _ = webview.hide();
      if let Some(state) = app_for_load.try_state::<MakerPreviewState>() {
        if let Ok(mut loading) = state.loading.lock() {
          *loading = true;
        }
      }
    }
    if matches!(payload.event(), PageLoadEvent::Finished)
      && maker_preview_should_probe_url(payload.url())
    {
      if let Some(state) = app_for_load.try_state::<MakerPreviewState>() {
        if let Ok(probe_id) = state.probe_id.lock().map(|item| *item) {
          start_maker_preview_ready_probe(app_for_load.clone(), webview.clone(), probe_id);
        }
      }
    }
    let _ = app_for_load.emit(
      MAKER_PREVIEW_LOAD_EVENT,
      serde_json::json!({
        "event": event,
        "url": safe_url_for_log(payload.url()),
      }),
    );
  });
  let webview = main_window
    .add_child(
      webview_builder,
      LogicalPosition::new(0.0, 0.0),
      Size::Logical(LogicalSize::new(1.0, 1.0)),
    )
    .map_err(|error| error.to_string())?;
  append_desktop_event_log(&app, "maker preview child webview built");
  if let Some(bounds) = *state.bounds.lock().map_err(|error| error.to_string())? {
    let _ = maker_preview_apply_bounds(&webview, bounds);
  }
  webview.hide().map_err(|error| error.to_string())?;
  webview.navigate(url).map_err(|error| error.to_string())?;
  *state.webview.lock().map_err(|error| error.to_string())? = Some(webview);
  *state.project_id.lock().map_err(|error| error.to_string())? = Some(project_id);
  Ok(())
}

#[tauri::command]
async fn maker_preview_open_login(app: tauri::AppHandle, project_id: String) -> Result<(), String> {
  validate_maker_project_id(&project_id)?;
  let url = maker_home_url()?;
  append_desktop_event_log(
    &app,
    &format!(
      "maker login window open requested: {}",
      safe_url_for_log(&url)
    ),
  );

  if let Some(webview) = app.get_webview_window(MAKER_LOGIN_WEBVIEW_LABEL) {
    append_desktop_event_log(&app, "maker login window reused");
    webview.navigate(url).map_err(|error| error.to_string())?;
    webview.show().map_err(|error| error.to_string())?;
    webview.set_focus().map_err(|error| error.to_string())?;
    return Ok(());
  }

  let app_for_navigation = app.clone();
  let app_for_load = app.clone();
  append_desktop_event_log(&app, "maker login window build starting");
  let webview = WebviewWindowBuilder::new(
    &app,
    MAKER_LOGIN_WEBVIEW_LABEL,
    tauri::WebviewUrl::App("desktop-loading.html".into()),
  )
  .title("TapTap Maker Login")
  .inner_size(1180.0, 820.0)
  .center()
  .focused(true)
  .devtools(cfg!(debug_assertions))
  .on_navigation(move |url| {
    append_desktop_event_log(
      &app_for_navigation,
      &format!("maker login navigation: {}", safe_url_for_log(url)),
    );
    true
  })
  .on_page_load(move |_window, payload| {
    let event = match payload.event() {
      PageLoadEvent::Started => "started",
      PageLoadEvent::Finished => "finished",
    };
    append_desktop_event_log(
      &app_for_load,
      &format!(
        "maker login page load {event}: {}",
        safe_url_for_log(payload.url())
      ),
    );
  })
  .build()
  .map_err(|error| error.to_string())?;
  append_desktop_event_log(&app, "maker login window built");
  webview.navigate(url).map_err(|error| error.to_string())?;
  append_desktop_event_log(&app, "maker login navigation requested after build");
  Ok(())
}

#[tauri::command]
fn maker_preview_close_login(app: tauri::AppHandle) -> Result<(), String> {
  append_desktop_event_log(&app, "maker login window close requested");
  if let Some(webview) = app.get_webview_window(MAKER_LOGIN_WEBVIEW_LABEL) {
    webview.destroy().map_err(|error| error.to_string())?;
  }
  Ok(())
}

#[tauri::command]
async fn maker_preview_confirm_logged_in(
  app: tauri::AppHandle,
  project_id: String,
) -> Result<(), String> {
  append_desktop_event_log(&app, "maker login confirmation requested");

  maker_preview_open(app.clone(), project_id).await?;
  maker_preview_reload(app)
}

#[tauri::command]
fn maker_preview_set_bounds(
  app: tauri::AppHandle,
  x: f64,
  y: f64,
  width: f64,
  height: f64,
  scale_factor: f64,
) -> Result<(), String> {
  if width <= 0.0 || height <= 0.0 || scale_factor <= 0.0 {
    return maker_preview_hide(app);
  }
  let webview = maker_preview_webview(&app)?;
  let x = (x * scale_factor).round() as i32;
  let y = (y * scale_factor).round() as i32;
  let width = (width * scale_factor).round().max(1.0) as i32;
  let height = (height * scale_factor).round().max(1.0) as i32;
  let bounds = LocalMakerPreviewBounds { x, y, width, height };
  *app
    .state::<MakerPreviewState>()
    .bounds
    .lock()
    .map_err(|error| error.to_string())? = Some(bounds);
  maker_preview_apply_bounds(&webview, bounds)?;
  let _ = webview.eval(
    r#"(() => {
      const apply = () => {
        if (typeof window.__TAPTAP_MAKER_PREVIEW_APPLY_SETTINGS__ === "function") {
          window.__TAPTAP_MAKER_PREVIEW_APPLY_SETTINGS__();
        }
      };
      apply();
      window.requestAnimationFrame(() => {
        apply();
        window.requestAnimationFrame(apply);
      });
      window.setTimeout(apply, 80);
      window.setTimeout(apply, 180);
    })()"#,
  );
  if *app
    .state::<MakerPreviewState>()
    .loading
    .lock()
    .map_err(|error| error.to_string())?
  {
    return Ok(());
  }
  webview.show().map_err(|error| error.to_string())
}

#[tauri::command]
fn maker_preview_hide(app: tauri::AppHandle) -> Result<(), String> {
  if let Ok(webview) = maker_preview_webview(&app) {
    webview.hide().map_err(|error| error.to_string())?;
  }
  Ok(())
}

#[tauri::command]
fn maker_preview_request_hide(app: tauri::AppHandle) -> Result<(), String> {
  maker_preview_handle_hide_request(&app);
  Ok(())
}

#[tauri::command]
fn maker_preview_show(app: tauri::AppHandle) -> Result<(), String> {
  maker_preview_webview(&app)?
    .show()
    .map_err(|error| error.to_string())
}

#[tauri::command]
fn maker_preview_set_theme(app: tauri::AppHandle, theme: String) -> Result<(), String> {
  let normalized = if theme == "dark" { "dark" } else { "light" };
  if let Ok(webview) = maker_preview_webview(&app) {
    let script = format!(
      "if (typeof window.__TAPTAP_MAKER_PREVIEW_SET_THEME__ === 'function') window.__TAPTAP_MAKER_PREVIEW_SET_THEME__({}); else {{ const shell = document.getElementById('taptap-maker-preview-shell'); if (shell) shell.dataset.theme = {}; }}",
      serde_json::to_string(normalized).map_err(|error| error.to_string())?,
      serde_json::to_string(normalized).map_err(|error| error.to_string())?,
    );
    webview.eval(&script).map_err(|error| error.to_string())?;
  }
  Ok(())
}

#[tauri::command]
fn maker_preview_debug_snapshot(app: tauri::AppHandle) -> Result<(), String> {
  let webview = maker_preview_webview(&app)?;
  let script = r#"(() => {
    const shell = document.getElementById("taptap-maker-preview-shell");
    const panel = shell ? shell.querySelector(".tmp-settings") : null;
    const button = shell ? shell.querySelector('.tmp-button[data-action="settings"]') : null;
    const stage = shell ? shell.querySelector(".tmp-stage") : null;
    const frame = shell ? shell.querySelector(".tmp-frame") : null;
    const viewport = shell ? shell.querySelector(".tmp-viewport") : null;
    const iframe = viewport ? viewport.querySelector("iframe") : null;
    const chrome = shell ? shell.querySelector(".tmp-host-chrome") : null;
    const capsule = shell ? shell.querySelector(".tmp-capsule") : null;
    const island = shell ? shell.querySelector(".tmp-island") : null;
    const style = panel ? window.getComputedStyle(panel) : null;
    const frameStyle = frame ? window.getComputedStyle(frame) : null;
    const chromeStyle = chrome ? window.getComputedStyle(chrome) : null;
    const rect = (element) => {
      if (!element) return null;
      const item = element.getBoundingClientRect();
      return { x: item.x, y: item.y, width: item.width, height: item.height };
    };
    return JSON.stringify({
      href: location.href,
      shellExists: Boolean(shell),
      shellSettings: shell ? shell.dataset.settings : null,
      shellScriptVersion: shell ? shell.dataset.scriptVersion : null,
      shellDebugAction: shell ? shell.dataset.debugAction : null,
      shellDebugDetail: shell ? shell.dataset.debugDetail : null,
      panelExists: Boolean(panel),
      panelOpen: panel ? panel.dataset.open : null,
      panelClass: panel ? panel.className : null,
      panelHeight: style ? style.height : null,
      panelDisplay: style ? style.display : null,
      panelOpacity: style ? style.opacity : null,
      panelOverflow: style ? style.overflow : null,
      panelPointerEvents: style ? style.pointerEvents : null,
      panelRect: rect(panel),
      buttonExists: Boolean(button),
      buttonActive: button ? button.dataset.active : null,
      stageExists: Boolean(stage),
      stageDevice: stage ? stage.dataset.device : null,
      stageRect: rect(stage),
      frameExists: Boolean(frame),
      frameDevice: frame ? frame.dataset.device : null,
      frameStyle: frame ? frame.getAttribute("style") : null,
      frameComputedWidth: frameStyle ? frameStyle.width : null,
      frameComputedHeight: frameStyle ? frameStyle.height : null,
      frameComputedBorderRadius: frameStyle ? frameStyle.borderRadius : null,
      frameRect: rect(frame),
      viewportExists: Boolean(viewport),
      viewportRect: rect(viewport),
      iframeExists: Boolean(iframe),
      iframeSrc: iframe ? iframe.src : null,
      iframeRect: rect(iframe),
      chromeExists: Boolean(chrome),
      chromeMode: chrome ? chrome.dataset.mode : null,
      chromeDisplay: chromeStyle ? chromeStyle.display : null,
      chromeScale: chromeStyle ? chromeStyle.getPropertyValue("--tmp-chrome-scale").trim() : null,
      capsuleRect: rect(capsule),
      islandRect: rect(island),
      debugEvents: window.__TAPTAP_MAKER_PREVIEW_DEBUG_EVENTS__ || [],
    });
  })()"#;
  let snapshot = webview.eval(script).map_err(|error| error.to_string())?;
  append_desktop_event_log(&app, &format!("maker preview debug snapshot requested: {snapshot:?}"));
  Ok(())
}

#[tauri::command]
fn maker_preview_reload_shell_style(app: tauri::AppHandle) -> Result<(), String> {
  let webview = maker_preview_webview(&app)?;
  let shell_style = serde_json::to_string(&maker_preview_shell_style(Some(&app)))
    .map_err(|error| error.to_string())?;
  let script = format!(
    r#"(() => {{
      const style = document.getElementById("taptap-maker-preview-style");
      if (!style) return false;
      style.textContent = {};
      if (typeof window.__TAPTAP_MAKER_PREVIEW_SCHEDULE__ === "function") {{
        window.__TAPTAP_MAKER_PREVIEW_SCHEDULE__();
      }}
      return true;
    }})()"#,
    shell_style
  );
  webview.eval(&script).map_err(|error| error.to_string())?;
  append_desktop_event_log(&app, "maker preview shell style reloaded");
  Ok(())
}

#[tauri::command]
fn maker_preview_reload(app: tauri::AppHandle) -> Result<(), String> {
  let state = app.state::<MakerPreviewState>();
  let project_id = state
    .project_id
    .lock()
    .map_err(|error| error.to_string())?
    .clone()
    .ok_or_else(|| "Maker preview project id is not set".to_string())?;
  *state.loading.lock().map_err(|error| error.to_string())? = true;
  next_maker_preview_probe_id(&state)?;
  let webview = maker_preview_webview(&app)?;
  webview.hide().map_err(|error| error.to_string())?;
  webview
    .navigate(maker_preview_url(&project_id)?)
    .map_err(|error| error.to_string())
}

#[tauri::command]
fn maker_preview_close(app: tauri::AppHandle) -> Result<(), String> {
  let state = app.state::<MakerPreviewState>();
  next_maker_preview_probe_id(&state)?;
  let webview = state
    .webview
    .lock()
    .map_err(|error| error.to_string())?
    .take();
  if let Some(webview) = webview {
    webview.close().map_err(|error| error.to_string())?;
  }
  *state.project_id.lock().map_err(|error| error.to_string())? = None;
  *state.loading.lock().map_err(|error| error.to_string())? = false;
  Ok(())
}

#[tauri::command]
fn local_maker_preview_open(
  app: tauri::AppHandle,
  project_id: String,
  project_root: String,
) -> Result<(), String> {
  validate_maker_project_id(&project_id)?;
  let project_root = validate_local_project_root(&project_root)?;
  let entry_script = resolve_local_maker_entry_script(&project_root)?;
  let runtime_command = ensure_local_maker_runtime(&app, &project_root)?;
  append_desktop_event_log(
    &app,
    &format!(
      "local maker preview open requested: projectId={}, root={}, script={}, scriptArg={}, runtime={}",
      project_id,
      project_root.display(),
      entry_script.path.display(),
      entry_script.argument,
      runtime_command.display()
    ),
  );

  local_maker_preview_close(app.clone())?;

  let mut command = Command::new(&runtime_command);
  command
    .arg(&entry_script.argument)
    .arg("-tapcode_dir=.")
    .arg("-skip_login")
    .current_dir(&project_root)
    .stdin(Stdio::null())
    .stdout(Stdio::piped())
    .stderr(Stdio::piped());

  let mut child = command
    .spawn()
    .map_err(|error| format!("启动 UrhoXRuntime 失败：{error}"))?;
  let process_id = child.id();
  if let Some(stdout) = child.stdout.take() {
    spawn_log_reader(app.clone(), "stdout", stdout);
  }
  if let Some(stderr) = child.stderr.take() {
    spawn_log_reader(app.clone(), "stderr", stderr);
  }

  let Some(hwnd) = wait_for_runtime_window(process_id) else {
    terminate_child_process_tree(&mut child);
    return Err(format!(
      "UrhoXRuntime 已启动但没有找到可嵌入窗口，进程 ID：{process_id}。"
    ));
  };
  let state = app.state::<LocalMakerPreviewState>();
  let bounds = *state.bounds.lock().map_err(|error| error.to_string())?;
  if let Some(bounds) = bounds {
    apply_runtime_window_bounds(&app, hwnd, bounds)?;
  } else {
    embed_runtime_window(&app, hwnd)?;
    show_runtime_window(hwnd);
  }
  *state.runtime.lock().map_err(|error| error.to_string())? = Some(LocalMakerRuntime {
    child,
    project_id: project_id.clone(),
    project_root: project_root.clone(),
    script_path: entry_script.path.clone(),
    hwnd: Some(hwnd),
    hidden: false,
  });
  append_desktop_event_log(
    &app,
    &format!("local maker preview child pid {process_id}, hwnd={hwnd}"),
  );
  local_maker_preview_emit(
    &app,
    "ready",
    serde_json::json!({
      "projectId": project_id,
      "projectRoot": project_root,
      "scriptPath": entry_script.path,
      "processId": process_id,
      "hwnd": hwnd,
    }),
  );
  Ok(())
}

#[tauri::command]
fn local_maker_preview_reload(app: tauri::AppHandle) -> Result<(), String> {
  let state = app.state::<LocalMakerPreviewState>();
  let (project_id, project_root) = {
    let runtime = state.runtime.lock().map_err(|error| error.to_string())?;
    let Some(runtime) = runtime.as_ref() else {
      return Err("本地 Maker runtime 尚未启动，无法刷新。".to_string());
    };
    (
      runtime.project_id.clone(),
      runtime.project_root.to_string_lossy().to_string(),
    )
  };
  local_maker_preview_open(app, project_id, project_root)
}

#[tauri::command]
fn local_maker_preview_set_bounds(
  app: tauri::AppHandle,
  x: f64,
  y: f64,
  width: f64,
  height: f64,
  scale_factor: f64,
) -> Result<(), String> {
  if width <= 0.0 || height <= 0.0 || scale_factor <= 0.0 {
    return local_maker_preview_hide(app);
  }
  let bounds = LocalMakerPreviewBounds {
    x: (x * scale_factor).round() as i32,
    y: (y * scale_factor).round() as i32,
    width: (width * scale_factor).round().max(1.0) as i32,
    height: (height * scale_factor).round().max(1.0) as i32,
  };
  let state = app.state::<LocalMakerPreviewState>();
  let previous_bounds = {
    let mut stored_bounds = state.bounds.lock().map_err(|error| error.to_string())?;
    let previous_bounds = *stored_bounds;
    *stored_bounds = Some(bounds);
    previous_bounds
  };
  let mut runtime = state.runtime.lock().map_err(|error| error.to_string())?;
  if let Some(runtime) = runtime.as_mut() {
    let hwnd = runtime
      .hwnd
      .or_else(|| find_runtime_window(runtime.child.id()));
    runtime.hwnd = hwnd;
    if let Some(hwnd) = hwnd {
      if runtime.hidden {
        hide_runtime_window(hwnd);
      } else if previous_bounds != Some(bounds) {
        set_runtime_window_bounds(hwnd, bounds);
      }
    }
  }
  Ok(())
}

#[tauri::command]
fn local_maker_preview_hide(app: tauri::AppHandle) -> Result<(), String> {
  let state = app.state::<LocalMakerPreviewState>();
  let mut runtime = state.runtime.lock().map_err(|error| error.to_string())?;
  if let Some(runtime) = runtime.as_mut() {
    let hwnd = runtime
      .hwnd
      .or_else(|| find_runtime_window(runtime.child.id()));
    runtime.hwnd = hwnd;
    runtime.hidden = true;
    if let Some(hwnd) = hwnd {
      hide_runtime_window(hwnd);
    }
  }
  Ok(())
}

#[tauri::command]
fn local_maker_preview_show(app: tauri::AppHandle) -> Result<(), String> {
  let state = app.state::<LocalMakerPreviewState>();
  let bounds = *state.bounds.lock().map_err(|error| error.to_string())?;
  let mut runtime = state.runtime.lock().map_err(|error| error.to_string())?;
  if let Some(runtime) = runtime.as_mut() {
    let hwnd = runtime
      .hwnd
      .or_else(|| find_runtime_window(runtime.child.id()));
    runtime.hwnd = hwnd;
    runtime.hidden = false;
    if let Some(hwnd) = hwnd {
      if let Some(bounds) = bounds {
        set_runtime_window_bounds(hwnd, bounds);
      } else {
        embed_runtime_window(&app, hwnd)?;
        show_runtime_window(hwnd);
      }
    }
  }
  Ok(())
}

#[tauri::command]
fn local_maker_preview_close(app: tauri::AppHandle) -> Result<(), String> {
  let state = app.state::<LocalMakerPreviewState>();
  let runtime = state.runtime.lock().map_err(|error| error.to_string())?.take();
  if let Some(mut runtime) = runtime {
    append_desktop_event_log(
      &app,
      &format!(
        "local maker preview close requested: projectId={}, script={}",
        runtime.project_id,
        runtime.script_path.display()
      ),
    );
    local_maker_preview_stop_runtime(&mut runtime);
  }
  Ok(())
}

#[tauri::command]
fn desktop_window_action(app: tauri::AppHandle, action: String) -> Result<(), String> {
  let Some(window) = app.get_webview_window("main") else {
    return Err("Unable to find main window".to_string());
  };
  append_desktop_event_log(&app, &format!("desktop window action requested: {action}"));
  match action.as_str() {
    "minimize" => window.minimize().map_err(|error| error.to_string()),
    "toggleMaximize" => {
      if window.is_maximized().map_err(|error| error.to_string())? {
        window.unmaximize().map_err(|error| error.to_string())
      } else {
        window.maximize().map_err(|error| error.to_string())
      }
    }
    "close" => window.close().map_err(|error| error.to_string()),
    _ => Err(format!("Unsupported desktop window action: {action}")),
  }
}

#[tauri::command]
fn read_settings_preferences_file(
  app: tauri::AppHandle,
) -> Result<SettingsPreferencesFileResponse, String> {
  let settings_path = settings_preferences_file_path(&app)?;
  if !settings_path.exists() {
    return Ok(SettingsPreferencesFileResponse {
      preferences: serde_json::Map::new(),
      updated_at: None,
      path: settings_path.to_string_lossy().to_string(),
      exists: false,
    });
  }

  let raw = fs::read_to_string(&settings_path).map_err(|error| error.to_string())?;
  let file =
    serde_json::from_str::<SettingsPreferencesFile>(&raw).map_err(|error| error.to_string())?;
  Ok(SettingsPreferencesFileResponse {
    preferences: file.preferences,
    updated_at: file.updated_at,
    path: settings_path.to_string_lossy().to_string(),
    exists: true,
  })
}

#[tauri::command]
fn write_settings_preferences_file(
  app: tauri::AppHandle,
  preferences: serde_json::Map<String, serde_json::Value>,
) -> Result<SettingsPreferencesFileResponse, String> {
  let settings_path = settings_preferences_file_path(&app)?;
  let app_data_dir = settings_path
    .parent()
    .ok_or_else(|| "Unable to resolve settings file parent directory".to_string())?;
  fs::create_dir_all(app_data_dir).map_err(|error| error.to_string())?;
  let updated_at = unix_timestamp_millis();
  let file = SettingsPreferencesFile {
    preferences,
    updated_at: Some(updated_at.clone()),
  };
  let raw = serde_json::to_string_pretty(&file).map_err(|error| error.to_string())?;
  fs::write(&settings_path, raw).map_err(|error| error.to_string())?;

  Ok(SettingsPreferencesFileResponse {
    preferences: file.preferences,
    updated_at: Some(updated_at),
    path: settings_path.to_string_lossy().to_string(),
    exists: true,
  })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  install_panic_logger();
  let app = tauri::Builder::default()
    .plugin(tauri_plugin_dialog::init())
    .setup(|app| {
      if let Ok(app_data_dir) = app.path().app_data_dir() {
        let _ = fs::create_dir_all(&app_data_dir);
        let _ = APP_DATA_DIR.set(app_data_dir);
      }
      maintain_webview_cache(app);
      let window_config = app.config().app.windows.first().ok_or_else(|| {
        tauri::Error::Io(std::io::Error::new(
          std::io::ErrorKind::Other,
          "Missing main window config",
        ))
      })?;
      WebviewWindowBuilder::from_config(app.handle(), window_config)?.build()?;
      if let Some(window) = app.get_webview_window("main") {
        let _ = window.set_min_size(Some(LogicalSize::new(
          MIN_WINDOW_LOGICAL_WIDTH,
          MIN_WINDOW_LOGICAL_HEIGHT,
        )));
      }
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      let server = DesktopServer::default();
      let app_handle = app.handle().clone();
      if let Err(error) = server.start(&app_handle) {
        if let Ok(app_data_dir) = app.path().app_data_dir() {
          append_log(
            &app_data_dir.join("desktop.log"),
            &format!("failed to start Fastify: {error}"),
          );
        }
        let detail = if let Ok(app_data_dir) = app.path().app_data_dir() {
          format!(
            "{error}\n\ndesktop.log: {}\nserver.log: {}",
            app_data_dir.join("desktop.log").display(),
            app_data_dir.join("server.log").display()
          )
        } else {
          error.clone()
        };
        show_loading_error(app.handle(), &detail);
        app.manage(server.clone());
        return Ok(());
      }
      let server_launch = server.launch().map_err(|error| {
        if let Ok(app_data_dir) = app.path().app_data_dir() {
          append_log(
            &app_data_dir.join("desktop.log"),
            &format!("failed to read Fastify launch: {error}"),
          );
        }
        tauri::Error::Io(std::io::Error::new(std::io::ErrorKind::Other, error))
      })?;
      app.manage(server.clone());
      app.manage(MakerPreviewState::default());
      app.manage(LocalMakerPreviewState::default());
      app.manage(AgentRuntimeEventBridge::default());
      #[cfg(debug_assertions)]
      start_maker_preview_shell_style_dev_watcher(app.handle().clone());

      let dev_desktop_ui_probes = [LocalPortProbe {
        host: "127.0.0.1",
        port: DEV_DESKTOP_UI_PORT_NUMBER,
      }];
      let desktop_log_path = app
        .path()
        .app_data_dir()
        .map(|dir| dir.join("desktop.log"))
        .ok();
      thread::spawn(move || {
        let ready = if cfg!(debug_assertions) {
          wait_for_dev_desktop_identity_until_ready(
            &dev_desktop_ui_probes,
            SERVER_HOST,
            server_launch.port,
            &server_launch.instance_token,
            desktop_log_path
              .as_deref()
              .unwrap_or_else(|| Path::new("desktop.log")),
          )
        } else {
          wait_for_desktop_server_identity_until_ready(
            SERVER_HOST,
            server_launch.port,
            &server_launch.instance_token,
            desktop_log_path
              .as_deref()
              .unwrap_or_else(|| Path::new("desktop.log")),
          )
        };
        if !ready {
          let detail = if let Some(path) = desktop_log_path.as_ref() {
            let server_log_path = path.parent().map(|dir| dir.join("server.log"));
            format!(
              "本地桌面服务启动后没有在规定时间内完成接管。\n\ndesktop.log: {}\nserver.log: {}",
              path.display(),
              server_log_path
                .as_ref()
                .map(|item| item.display().to_string())
                .unwrap_or_else(|| "无法解析 server.log 路径".to_string())
            )
          } else {
            "本地桌面服务启动后没有在规定时间内完成接管。".to_string()
          };
          let error_app_handle = app_handle.clone();
          let _ = app_handle.run_on_main_thread(move || {
            show_loading_error(&error_app_handle, &detail);
          });
          return;
        }
        let api_base = format!("http://{SERVER_HOST}:{}", server_launch.port);
        let target_url = if cfg!(debug_assertions) {
          format!("{DEV_DESKTOP_UI_URL}?apiBase={api_base}&appVersion={APP_PACKAGE_VERSION}")
        } else {
          format!("{api_base}?apiBase={api_base}&appVersion={APP_PACKAGE_VERSION}")
        };
        let window_app_handle = app_handle.clone();
        let _ = app_handle.run_on_main_thread(move || {
          if let Some(window) = window_app_handle.get_webview_window("main") {
            if let Ok(url) = Url::parse(&target_url) {
              let _ = window.navigate(url);
            }
          }
        });
      });
      Ok(())
    })
    .invoke_handler(tauri::generate_handler![
      agent_runtime_respond_control_request,
      agent_runtime_send_input,
      agent_runtime_spawn,
      agent_runtime_stop,
      agent_runtime_subscribe_events,
      desktop_window_action,
      local_maker_preview_close,
      local_maker_preview_hide,
      local_maker_preview_open,
      local_maker_preview_reload,
      local_maker_preview_set_bounds,
      local_maker_preview_show,
      maker_preview_close,
      maker_preview_close_login,
      maker_preview_confirm_logged_in,
      maker_preview_hide,
      maker_preview_open_login,
      maker_preview_open,
      maker_preview_reload,
      maker_preview_debug_snapshot,
      maker_preview_reload_shell_style,
      maker_preview_request_hide,
      maker_preview_set_bounds,
      maker_preview_set_theme,
      maker_preview_show,
      open_devtools,
      open_external_url,
      read_settings_preferences_file,
      write_settings_preferences_file
    ])
    .build(tauri::generate_context!())
    .expect("error while building tauri application");

  app.run(move |app_handle, event| match event {
    RunEvent::WindowEvent {
      label,
      event: WindowEvent::CloseRequested { .. },
      ..
    } => {
      append_desktop_event_log(&app_handle, &format!("window close requested: {label}"));
    }
    RunEvent::WindowEvent {
      label,
      event: WindowEvent::Destroyed,
      ..
    } => {
      append_desktop_event_log(&app_handle, &format!("window destroyed: {label}"));
    }
    RunEvent::ExitRequested { code, .. } => {
      append_desktop_event_log(&app_handle, &format!("app exit requested: {code:?}"));
      let _ = local_maker_preview_close(app_handle.clone());
      app_handle.state::<DesktopServer>().stop();
    }
    RunEvent::Exit => {
      append_desktop_event_log(&app_handle, "app event loop exit");
      let _ = local_maker_preview_close(app_handle.clone());
      app_handle.state::<DesktopServer>().stop();
    }
    _ => {}
  });
}
