// @ts-check
"use strict";
// Lighthouse Sermons, desktop shell. It loads app/index.html through a privileged app://lighthouse protocol, keeps sermons as
// .srm files in Documents/Lighthouse Sermons, and stays quiet while presenting. The renderer is untrusted: every IPC call
// checks its sender and arguments, and the renderer never sends a path (dialogs do their I/O here).
const fs = require("node:fs");
const path = require("node:path");
const { EventEmitter } = require("node:events");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { app, BrowserWindow, Menu, dialog, ipcMain, net, powerSaveBlocker, protocol, session, shell } = require("electron");

const PKG = require("../package.json");
const { getConfig } = require("./config");
const paths = require("./lib/paths");
const { createLibraryStore } = require("./lib/library-store");
const { createLibraryService } = require("./lib/library-service");
const { createQuitFlusher } = require("./lib/quit");
const { installCrashHandlers } = require("./lib/crash");
const { extractFileArgs, readTextLimited } = require("./lib/open-requests");
const { removeConfirmOptions } = require("./lib/dialogs");
const { createPrefs } = require("./lib/prefs");
const { migrateLibrary } = require("./lib/migrate");
const { createUpdateManager } = require("./lib/updates");
const { createPresentationController } = require("./lib/presentation");
const { createDnd, createFileMarker } = require("./lib/dnd");
const { buildDesktopCsp } = require("./lib/csp");
const { createSignInManager } = require("./lib/drive-oauth");

const { MAX_FILE_BYTES, isTrustedSender, isAllowedExternalUrl, sanitizeFilename } = paths;
const APP_DIR = path.join(__dirname, "..", "app");
const START_URL = `${paths.APP_ORIGIN}/index.html`;
const log = (...args) => console.error("[lighthouse]", ...args);

// Test hooks and the environment's folder overrides exist only in an unpackaged run that asks for them.
const testMode = !app.isPackaged && process.env.LIGHTHOUSE_TEST === "1";

protocol.registerSchemesAsPrivileged([{ scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

// userData first: the single-instance lock and Electron's own localStorage live there.
app.setPath("userData", paths.userDataDir({ isPackaged: app.isPackaged, env: process.env, defaultDir: app.getPath("userData") }));

/** @type {BrowserWindow | null} */
let mainWindow = null;
let quitState = "running";

// .srm files the operating system asks us to open: read here (size-limited) and sent to the page once it is ready.
/** @type {string[]} */
const pendingOpens = [];
let deliverOpens = () => {};
/** @param {string[]} files */
function requestOpen(files) {
  pendingOpens.push(...files);
  deliverOpens();
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", (_event, argv, workingDirectory) => {
    requestOpen(extractFileArgs(argv, { cwd: workingDirectory }));
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });
  // macOS: a double-click or "Open With", also while the app is starting
  app.on("open-file", (event, file) => {
    event.preventDefault();
    requestOpen(extractFileArgs(["", file]));
  });
  requestOpen(extractFileArgs(process.argv));
  app.whenReady().then(start).catch((error) => {
    log("start failed", error);
    app.exit(1);
  });
}

// ---------------------------------------------------------------------------------------------------------------------

/** @param {string} code @param {string} [message] */
const coded = (code, message = code) => Object.assign(new Error(message), { code });
/** @param {unknown} error */
const failure = (error) => ({ ok: false, error: error && typeof error === "object" && "code" in error ? String(/** @type {any} */ (error).code) : "E_FAILED" });
/** @param {unknown} value @param {number} max */
const isText = (value, max) => typeof value === "string" && value.length <= max;

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

async function start() {
  const pt = String(app.getLocale()).toLowerCase().startsWith("pt");
  const userData = app.getPath("userData");
  const root = paths.libraryRoot({ isPackaged: app.isPackaged, env: process.env, documentsDir: app.getPath("documents") });
  const trashDir = path.join(userData, "test-trash");
  /** @type {string[]} */
  const opened = [];
  const stubs = { open: /** @type {string | null} */ (null), save: /** @type {string | null} */ (null), confirm: false };

  // --- the page, served from app/ only, with a CSP that allows exactly its own inline scripts ------------------------
  const indexPath = fs.realpathSync(path.join(APP_DIR, "index.html"));
  const indexHtml = fs.readFileSync(indexPath);
  const csp = buildDesktopCsp(indexHtml.toString("utf8"));
  protocol.handle("app", async (request) => {
    const file = paths.resolveAppAsset(APP_DIR, request.url);
    if (!file) return new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
    const headers = {
      "content-type": /** @type {Record<string, string>} */ (CONTENT_TYPES)[path.extname(file).toLowerCase()] || "application/octet-stream",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
    };
    if (file === indexPath) return new Response(indexHtml, { headers: { ...headers, "content-security-policy": csp } });
    return new Response(await fs.promises.readFile(file), { headers });
  });

  // --- storage -------------------------------------------------------------------------------------------------------
  const driveConfig = () => getConfig({ env: process.env, isPackaged: app.isPackaged });
  const trash = testMode
    ? async (/** @type {string} */ file) => {
        await fs.promises.mkdir(trashDir, { recursive: true });
        const ext = path.extname(file);
        const base = path.basename(file, ext);
        for (let n = 1; ; n++) {
          const target = path.join(trashDir, n === 1 ? path.basename(file) : `${base} (${n})${ext}`);
          if (!fs.existsSync(target)) return fs.promises.rename(file, target);
        }
      }
    : (/** @type {string} */ file) => shell.trashItem(file);
  const store = createLibraryStore({ root, trash, fallbackName: pt ? "Sermão" : "Sermon" });
  const prefs = createPrefs({ file: path.join(userData, "prefs.json") });
  let folder = await store.ensureFolder();
  /** @type {{ close(): void } | null} */
  let watcher = null;

  /** @param {string} channel @param {unknown} [payload] */
  function send(channel, payload) {
    const win = mainWindow;
    if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) win.webContents.send(channel, payload);
  }

  function watchFolder() {
    if (watcher) watcher.close();
    watcher = folder.status === "ok" ? store.watch(() => send("library:changed")) : null;
  }

  const library = createLibraryService({
    store,
    onAutosaved: (saved) => send("library:autosaved", saved),
    onAutosaveError: (error) => {
      log("autosave failed", error);
      send("library:autosave-error", failure(error));
    },
  });

  // The page holds its own debounce (250 ms): on quit it is asked to send what it has, then everything is written.
  /** @type {(() => void) | null} */
  let flushAck = null;
  const quitFlusher = createQuitFlusher({
    service: library,
    requestRendererFlush: () =>
      new Promise((resolve) => {
        const win = mainWindow;
        if (!win || win.isDestroyed() || win.webContents.isDestroyed()) return resolve(undefined);
        flushAck = () => resolve(undefined);
        win.webContents.send("library:flush-request");
      }),
  });

  // --- presentation, updates -----------------------------------------------------------------------------------------
  const blockerIds = new Set();
  const blocker = {
    start: (/** @type {string} */ type) => {
      const id = powerSaveBlocker.start(/** @type {any} */ (type));
      blockerIds.add(id);
      return id;
    },
    stop: (/** @type {number} */ id) => powerSaveBlocker.stop(id),
    isStarted: (/** @type {number} */ id) => powerSaveBlocker.isStarted(id),
  };
  const run = promisify(execFile);
  const dnd = createDnd({
    platform: process.platform,
    env: process.env,
    exec: (file, args) => run(file, args, { timeout: 5000, windowsHide: true }),
    marker: createFileMarker(path.join(userData, "dnd-state.json")),
    log,
  });
  /** @type {any} */
  let updates = null;
  const presentation = createPresentationController({ powerSaveBlocker: blocker, dnd, quiet: { set: (quiet) => updates && updates.setQuiet(quiet) }, log });

  /** @param {string} url */
  async function openExternal(url) {
    if (!isAllowedExternalUrl(url)) {
      log("blocked external address", url);
      return false;
    }
    if (testMode) {
      opened.push(url);
      return true;
    }
    await shell.openExternal(url);
    return true;
  }

  /** @type {any} */
  let lastNotice = null;
  /** @type {any} */
  const fakeUpdater = new EventEmitter();
  Object.assign(fakeUpdater, { autoDownload: true, checkForUpdates: async () => null, downloadUpdate: async () => [], quitAndInstall: () => {} });
  const useRealUpdater = app.isPackaged;
  /** @type {any} */
  let updater = fakeUpdater;
  if (useRealUpdater) {
    try {
      updater = require("electron-updater").autoUpdater;
    } catch (error) {
      log("electron-updater is unavailable", error);
    }
  }
  updates = createUpdateManager({
    updater,
    platform: process.platform,
    env: process.env,
    signed: /** @type {any} */ (PKG).lighthouseSigned === true,
    notify: (notice) => {
      lastNotice = notice.kind === "progress" ? lastNotice : notice;
      send("updates:notice", notice);
    },
    log,
    openExternal,
  });
  await presentation.recover(); // undoes what a crashed run left behind, before any window

  // --- test hooks: only in an unpackaged run with LIGHTHOUSE_TEST=1 ---------------------------------------------------
  if (testMode) {
    /** @type {any} */ (globalThis).__lighthouse = {
      libraryRoot: root,
      trashDir,
      opened,
      presentationActive: () => presentation.isActive(),
      powerBlockerActive: () => [...blockerIds].some((id) => powerSaveBlocker.isStarted(id)),
      stubDialogs: (/** @type {Record<string, unknown>} */ options) => {
        for (const key of /** @type {const} */ (["open", "save", "confirm"])) if (options && key in options) /** @type {any} */ (stubs)[key] = options[key];
      },
      emitUpdate: (/** @type {string} */ event, /** @type {unknown} */ payload) => fakeUpdater.emit(event, payload),
    };
  }

  // --- IPC -----------------------------------------------------------------------------------------------------------
  /** @param {import("electron").IpcMainInvokeEvent | import("electron").IpcMainEvent} event */
  function trusted(event) {
    const frame = event.senderFrame;
    return Boolean(frame && isTrustedSender(frame.url) && mainWindow && event.sender === mainWindow.webContents);
  }

  /** @param {string} channel @param {(...args: any[]) => unknown} handler */
  function handle(channel, handler) {
    ipcMain.handle(channel, async (event, ...args) => {
      if (!trusted(event)) throw new Error("Untrusted sender");
      try {
        return await handler(...args);
      } catch (error) {
        if (!(error && typeof error === "object" && "code" in error)) log(channel, error);
        return failure(error);
      }
    });
  }

  ipcMain.on("lighthouse:sync-info", (event) => {
    event.returnValue = trusted(event) ? { version: app.getVersion(), driveEnabled: driveConfig().driveClientId !== "" } : {};
  });

  /** A file name from the page: only a plain .srm name gets any further (the store checks that it exists). @param {unknown} value */
  const checkFile = (value) => {
    if (!isText(value, 255)) throw coded("E_LIBRARY_PATH");
    paths.resolveLibraryFile(root, value);
    return /** @type {string} */ (value);
  };
  /** @param {unknown} input @param {boolean} withFile */
  function checkSermonInput(input, withFile) {
    const data = /** @type {any} */ (input);
    if (!data || typeof data !== "object" || !isText(data.text, MAX_FILE_BYTES) || !isText(data.title, 1000)) throw coded("E_ARGS");
    if (Buffer.byteLength(data.text, "utf8") > MAX_FILE_BYTES) throw coded("E_TOO_LARGE");
    return { text: /** @type {string} */ (data.text), title: /** @type {string} */ (data.title), file: withFile && data.file !== undefined ? checkFile(data.file) : undefined, rev: Number.isSafeInteger(data.rev) ? data.rev : 0 };
  }

  handle("library:info", async () => ({ ok: true, ...folder, migrationDone: (await prefs.get("migrationDone")) === true }));
  handle("library:retry", async () => {
    folder = await store.ensureFolder();
    watchFolder();
    return { ok: true, ...folder, migrationDone: (await prefs.get("migrationDone")) === true };
  });
  handle("library:list", async () => ({ ok: true, entries: await store.list() }));
  handle("library:read", async (file) => ({ ok: true, text: await library.read(checkFile(file)) }));
  handle("library:save", async (input) => {
    const { text, title, file } = checkSermonInput(input, true);
    const saved = await library.save({ text, title, file });
    return { ok: true, file: saved.file };
  });
  handle("library:autosave", async (input) => {
    const { text, title, rev } = checkSermonInput(input, false);
    library.autosave({ text, title, rev });
    return { ok: true };
  });
  handle("library:rename", async (file, newName) => {
    const name = checkFile(file);
    if (!isText(newName, 1000)) throw coded("E_ARGS");
    const renamed = await library.rename(name, /** @type {string} */ (newName));
    return { ok: true, file: renamed.file };
  });
  handle("library:remove", async (file) => {
    const name = checkFile(file);
    const confirmed = testMode
      ? stubs.confirm === true
      : (await (mainWindow ? dialog.showMessageBox(mainWindow, removeConfirmOptions(name, { pt })) : dialog.showMessageBox(removeConfirmOptions(name, { pt })))).response === 0;
    if (!confirmed) return { ok: false, cancelled: true };
    await library.remove(name);
    return { ok: true };
  });
  ipcMain.on("library:flush-ack", (event) => {
    if (!trusted(event) || !flushAck) return;
    const ack = flushAck;
    flushAck = null;
    ack();
  });
  handle("library:open-folder", async () => {
    await store.ensureFolder();
    if (testMode) {
      opened.push(root);
      return { ok: true };
    }
    const problem = await shell.openPath(root);
    return problem ? { ok: false, error: "E_OPEN" } : { ok: true };
  });
  handle("library:migrate", async (entries) => {
    if (!Array.isArray(entries) || entries.length > 1000) throw coded("E_ARGS");
    const clean = entries.map((entry) => {
      if (!entry || typeof entry !== "object" || !isText(entry.id, 200) || !isText(entry.name, 1000) || !isText(entry.text, MAX_FILE_BYTES)) throw coded("E_ARGS");
      return { id: entry.id, name: entry.name, text: entry.text };
    });
    const result = await migrateLibrary({ entries: clean, store, prefs });
    return { ok: true, ...result };
  });

  handle("files:open", async () => {
    let file;
    if (testMode) file = stubs.open;
    else {
      const picked = await dialog.showOpenDialog(/** @type {BrowserWindow} */ (mainWindow), {
        title: pt ? "Abrir sermão" : "Open sermon",
        defaultPath: app.getPath("documents"),
        properties: ["openFile"],
        filters: [{ name: "Lighthouse", extensions: ["srm", "json"] }],
      });
      file = picked.canceled ? null : picked.filePaths[0];
    }
    if (!file) return { ok: false, cancelled: true };
    return { ok: true, name: path.basename(file), text: await readTextLimited(file) };
  });
  handle("files:save-as", async (text, suggestedName) => {
    if (!isText(text, MAX_FILE_BYTES) || !isText(suggestedName, 1000)) throw coded("E_ARGS");
    if (Buffer.byteLength(/** @type {string} */ (text), "utf8") > MAX_FILE_BYTES) throw coded("E_TOO_LARGE");
    const suggested = sanitizeFilename(path.basename(/** @type {string} */ (suggestedName)).replace(/\.srm$/i, ""), { fallback: pt ? "sermao" : "sermon" }) + ".srm";
    let file;
    if (testMode) file = stubs.save;
    else {
      const picked = await dialog.showSaveDialog(/** @type {BrowserWindow} */ (mainWindow), {
        title: pt ? "Salvar sermão" : "Save sermon",
        defaultPath: path.join(app.getPath("documents"), suggested),
        filters: [{ name: "Lighthouse", extensions: ["srm"] }],
      });
      file = picked.canceled ? null : picked.filePath;
    }
    if (!file) return { ok: false, cancelled: true };
    if (!path.extname(file)) file += ".srm";
    await fs.promises.writeFile(file, /** @type {string} */ (text), "utf8");
    return { ok: true, name: path.basename(file) };
  });

  /** @type {Promise<boolean> | null} */
  let dndSupport = null;
  handle("presentation:set", async (presenting) => {
    if (typeof presenting !== "boolean") throw coded("E_ARGS");
    await presentation.set(presenting);
    return { ok: true };
  });
  handle("presentation:info", async () => {
    dndSupport = dndSupport || dnd.supported();
    return { ok: true, dndSupported: await dndSupport };
  });

  handle("updates:current", async () => lastNotice);
  handle("updates:download", () => updates.download());
  handle("updates:install", () => updates.install());
  handle("updates:open-release-page", async () => {
    await updates.openReleasePage();
    return { ok: true };
  });

  const PREF_KEYS = ["dndTipSeen", "autosave"];
  handle("prefs:get", async (key) => {
    if (!PREF_KEYS.includes(/** @type {string} */ (key))) throw coded("E_ARGS");
    return { ok: true, value: await prefs.get(/** @type {string} */ (key)) };
  });
  handle("prefs:set", async (key, value) => {
    if (!PREF_KEYS.includes(/** @type {string} */ (key)) || typeof value !== "boolean") throw coded("E_ARGS");
    await prefs.set(/** @type {string} */ (key), value);
    return { ok: true };
  });

  const signIns = createSignInManager({
    getConfig: driveConfig,
    openExternal,
    fetch: (input, init) => net.fetch(String(input), init),
  });
  handle("drive:sign-in", () => signIns.signIn());

  // --- window and its guards -----------------------------------------------------------------------------------------
  const NETWORK_HOSTS = new Set(["www.googleapis.com", "oauth2.googleapis.com", "accounts.google.com"]);
  session.defaultSession.webRequest.onBeforeRequest({ urls: ["http://*/*", "https://*/*", "ws://*/*", "wss://*/*"] }, (details, callback) => {
    let allowed = false;
    try {
      const url = new URL(details.url);
      allowed = url.protocol === "https:" && NETWORK_HOSTS.has(url.hostname);
    } catch {
      allowed = false;
    }
    callback({ cancel: !allowed });
  });
  /** @param {string} permission @param {string} [url] */
  const permitted = (permission, url) => (permission === "fullscreen" || permission === "screen-wake-lock") && (url === undefined || isTrustedSender(url));
  session.defaultSession.setPermissionRequestHandler((_contents, permission, callback, details) => callback(permitted(permission, details.requestingUrl)));
  session.defaultSession.setPermissionCheckHandler((_contents, permission, requestingOrigin) => permitted(permission, requestingOrigin.endsWith("/") ? requestingOrigin : requestingOrigin + "/"));

  app.on("web-contents-created", (_event, contents) => {
    contents.on("will-navigate", (event, url) => {
      if (isTrustedSender(url)) return;
      event.preventDefault();
      if (isAllowedExternalUrl(url)) openExternal(url);
    });
    contents.on("will-redirect", (event, url) => {
      if (!isTrustedSender(url)) event.preventDefault();
    });
    contents.on("will-attach-webview", (event) => event.preventDefault());
    contents.setWindowOpenHandler(({ url }) => {
      if (isAllowedExternalUrl(url)) openExternal(url);
      return { action: "deny" };
    });
  });

  // Files the OS asked us to open are sent once the page says it is listening ("files:ready"); each page load starts over.
  let pageReady = false;
  let delivering = false;
  deliverOpens = async () => {
    if (delivering || !pageReady) return;
    delivering = true;
    try {
      while (pageReady && pendingOpens.length > 0) {
        const file = /** @type {string} */ (pendingOpens.shift());
        try {
          send("files:opened", { name: path.basename(file), text: await readTextLimited(file) });
        } catch (error) {
          log("could not read", file, error);
        }
      }
    } finally {
      delivering = false;
    }
  };
  ipcMain.on("files:ready", (event) => {
    if (!trusted(event)) return;
    pageReady = true;
    deliverOpens();
  });

  function createWindow() {
    const win = new BrowserWindow({
      width: 1280,
      height: 820,
      minWidth: 360,
      minHeight: 480,
      show: false,
      backgroundColor: "#0e0f11",
      title: PKG.productName || "Lighthouse Sermons",
      autoHideMenuBar: true,
      // macOS: no title bar strip; the traffic lights sit inside the page, which leaves room for them and drags the window
      ...(process.platform === "darwin" ? { titleBarStyle: /** @type {const} */ ("hidden"), trafficLightPosition: { x: 18, y: 22 } } : {}),
      webPreferences: {
        preload: path.join(__dirname, "preload.js"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        devTools: !app.isPackaged,
      },
    });
    mainWindow = win;
    win.once("ready-to-show", () => win.show());
    const sendFullScreen = () => send("window:fullscreen", win.isFullScreen());
    win.on("enter-full-screen", sendFullScreen);
    win.on("leave-full-screen", sendFullScreen);
    win.webContents.on("did-finish-load", sendFullScreen);
    win.on("close", (event) => {
      // closing the last window quits: go through before-quit, so the page can hand over its latest edit first
      if (quitState === "running") {
        event.preventDefault();
        app.quit();
      }
    });
    win.webContents.on("did-start-loading", () => {
      pageReady = false;
    });
    win.on("closed", () => {
      if (mainWindow === win) mainWindow = null;
      presentation.exit();
    });
    win.webContents.on("render-process-gone", (_event, details) => {
      log("render process gone", details && details.reason);
      presentation.exit();
    });
    win.loadURL(START_URL).catch((error) => log("load failed", error));
  }

  const template = [
    ...(process.platform === "darwin" ? [{ role: /** @type {const} */ ("appMenu") }] : []),
    { role: /** @type {const} */ ("editMenu") },
    ...(app.isPackaged ? [] : [{ role: /** @type {const} */ ("viewMenu") }]),
    { role: /** @type {const} */ ("windowMenu") },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));

  // --- lifecycle -----------------------------------------------------------------------------------------------------
  app.on("before-quit", (event) => {
    if (quitState === "done") return;
    event.preventDefault();
    if (quitState === "flushing") return;
    quitState = "flushing";
    signIns.cancel();
    Promise.allSettled([quitFlusher.run(), presentation.exit()]).finally(() => {
      if (watcher) watcher.close();
      updates.stop();
      quitState = "done";
      app.quit();
    });
  });
  app.on("window-all-closed", () => app.quit());
  installCrashHandlers({ process, presentation, app, log });

  watchFolder();
  createWindow();
  if (useRealUpdater) updates.start();
}
