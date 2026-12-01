# Desktop test contract

The tests in `test/desktop/` and the desktop cases in `test/e2e/` rely on the module contracts below.
The implementation may add exports, options and fields. It may not change anything described here
without changing the tests (which the implementer may not do).

General rules for every `desktop/lib/*` module:

- CommonJS, no top-level `require("electron")`. Anything that touches Electron, the network, the
  shell, timers or the file system in a way tests need to control is **injected**. Unit tests run in
  plain Node (`node --test`).
- Errors that the tests check carry a string `code` property (`err.code`).
- Timers use the global `setTimeout` / `setInterval` / `clearTimeout` / `clearInterval`, looked up
  at call time (tests use `node:test` `mock.timers`), unless a module documents an injected timer.

Unit tests load modules lazily (`test/desktop/unit/helpers/lazy.js`), so a missing module fails
each test separately with `MODULE_NOT_FOUND`.

---

## `desktop/lib/paths.js`

```js
FOLDER_NAME      // "Lighthouse Sermons"
MAX_FILE_BYTES   // 1048576 (1 MiB), the same as the web's LIMITS.maxFileBytes
APP_ORIGIN       // "app://lighthouse"
RELEASES_URL     // "https://github.com/ThalesGSN/lighthouse-app/releases/latest"
```

### `sanitizeFilename(title, { fallback = "Sermão", maxLength = 120 } = {}) → string`

Returns a file **base name without extension**. Steps, in order:

1. Non-strings are treated as `""`. Unicode NFC normalisation.
2. Remove `< > : " / \ | ? *` and control characters (U+0000–U+001F, U+007F). They are removed,
   not replaced.
3. Collapse every run of whitespace to one space; trim.
4. Remove leading dots; remove trailing dots and spaces.
5. Cut to at most `maxLength` UTF-16 code units, never splitting a surrogate pair (the result is
   always well-formed), then remove trailing dots and spaces again.
6. If the result (case-insensitive, and also the part before the first dot) is a Windows reserved
   name (`CON PRN AUX NUL COM1–COM9 LPT1–LPT9`), append `_` to the whole result: `"con"` →
   `"con_"`, `"COM1"` → `"COM1_"`, `"nul.backup"` → `"nul.backup_"`.
7. If the result is empty, return `fallback` (the fallback is returned as given).

Accents, emoji, parentheses, apostrophes, `#`, `&`, `-`, `,` are kept.

### `resolveLibraryFile(root, name) → string` (synchronous)

Returns the absolute path of `name` inside `root`, or **throws** an error with
`code === "E_LIBRARY_PATH"`. `name` is accepted only when all hold:

- it is a string of 1–255 UTF-16 code units with no NUL byte;
- it contains no `/` or `\`, is not absolute, is not a UNC path, is not `.` or `..`, and does not
  start with `.`;
- it ends with `.srm` (case-insensitive) and the base before `.srm` is non-empty;
- `sanitizeFilename(base, { maxLength: 200 }) === base` (so reserved names, trailing dots, `:` and
  the other forbidden characters are refused);
- if the file exists, `fs.realpathSync(file)` is inside `fs.realpathSync(root)` (a symlink that
  points outside the folder is refused). When `root` exists it is resolved with `realpathSync`;
  the returned path is `path.join(realRoot, name)`.

### `resolveAppAsset(appDir, requestUrl) → string | null` (synchronous)

For the `app://` protocol handler. Returns the absolute path of the file under `appDir` that the
URL asks for, or `null` (the handler answers 404):

- the URL must parse and have protocol `app:` and host `lighthouse`; otherwise `null`;
- the pathname is percent-decoded; `/` means `/index.html`; a decoded NUL, `\`, or any `..`
  segment gives `null`;
- the file must exist, be a regular file, and its `realpathSync` must be inside
  `realpathSync(appDir)`; otherwise `null`. Query and hash are ignored.

### `isTrustedSender(url) → boolean`

`true` only for a string URL that parses with protocol `app:`, host `lighthouse`, no username,
password or port. Everything else (other hosts, `lighthouse.evil`, `file:`, `https:`, `""`,
`undefined`, non-strings) is `false`. Every IPC handler checks `event.senderFrame.url` with it.

### `isAllowedExternalUrl(url) → boolean`

`true` only for `https:` URLs on `github.com` whose path starts with
`/ThalesGSN/lighthouse-app/releases`, and `https:` URLs on `accounts.google.com`. Everything else
(`http:`, other hosts, look-alike hosts, `javascript:`, `file:`) is `false`.

### `libraryRoot({ isPackaged, env, documentsDir }) → string`
### `userDataDir({ isPackaged, env, defaultDir }) → string`

- `libraryRoot` = `path.join(base, FOLDER_NAME)`, where `base` is `env.LIGHTHOUSE_DOCUMENTS_DIR`
  when `!isPackaged` and that variable is a non-empty string, else `documentsDir`
  (`app.getPath("documents")`).
- `userDataDir` = `env.LIGHTHOUSE_USER_DATA` when `!isPackaged` and non-empty, else `defaultDir`.
- A packaged app ignores both variables.

---

## `desktop/lib/library-store.js`

```js
createLibraryStore({ root, fs = require("node:fs"), trash, fallbackName = "Sermão", maxBytes = MAX_FILE_BYTES })
```

- `root`: the folder (`…/Lighthouse Sermons`).
- `fs`: an object shaped like `node:fs`. The store does all its file I/O through `fs.promises.*`
  and watches with `fs.watch` (so tests can replace `fs.promises.rename` or `fs.watch`). Name
  validation uses `paths.resolveLibraryFile`, which may use the real `fs` synchronously.
- `trash(absolutePath) → Promise`: `shell.trashItem` in the app; a fake in tests.

All methods are async. File names (`file`) are always basenames such as `"Estudo A.srm"` and are
validated with `resolveLibraryFile`; an invalid name rejects with `code === "E_LIBRARY_PATH"`.

| method | contract |
| --- | --- |
| `ensureFolder()` | Creates `root` (recursive). Resolves `{ status: "ok", path: root }`; `{ status: "missing", path: root }` when it cannot be created (for example its parent is a regular file); `{ status: "unwritable", path: root }` when it exists but cannot be written. Never rejects. |
| `list()` | Resolves an array of entries, **newest mtime first** (ties: `file` ascending). Only regular files whose name ends with `.srm` (case-insensitive), that `resolveLibraryFile` accepts, and whose size is `<= maxBytes`. Ignored: `*.tmp`, dotfiles, other extensions, directories, files over `maxBytes` (**skipped, not listed**). A missing folder gives `[]`. |
| `read(file)` | Resolves the UTF-8 text. Rejects `code === "E_TOO_LARGE"` when the file is over `maxBytes`, and with the fs error (`ENOENT`) when it is missing. |
| `create({ title, text })` | Name = `sanitizeFilename(title, { fallback: fallbackName }) + ".srm"`. If taken, ` (2)`, ` (3)`… are added before `.srm`. Never overwrites. Writes atomically. Resolves `{ file }`. |
| `write(file, text)` | Atomic replace (see below). Re-creates `root` if it was deleted. Rejects `E_TOO_LARGE` when `Buffer.byteLength(text) > maxBytes`. Resolves `{ file }`. |
| `rename(file, newName)` | `newName` is a display name without extension. Rejects `code === "E_EMPTY_NAME"` when it is blank after trimming. Target = sanitized name + `.srm`; if it is the same file, nothing changes; if another file has that name, ` (2)`, ` (3)`… are added. Never overwrites. Resolves `{ file: newFile }`. |
| `remove(file)` | Calls `trash(absolutePath)` and resolves `{ ok: true }`. It never deletes the file itself. |
| `watch(onChange)` | `fs.watch(root, listener)`; calls `onChange()` once, 300 ms after the last relevant event (debounced). Events whose filename ends with `.tmp` or starts with `.` are ignored. Returns `{ close() }`, which closes the watcher and cancels a pending call. |

Entry shape:

```js
{ file: "Estudo A.srm", name: "Estudo A", savedAt: "<ISO 8601 of mtime>", size: 123,
  invalid: false, id: "estudo-a", title: "Estudo A", passage: "Sl 1" }
```

`name` is the file name without the extension. When the text is JSON for an object,
`invalid: false` and `id` / `title` / `passage` are copied when they are strings. Otherwise
`invalid: true` and those three are absent. The renderer validates a sermon fully
(`readSermonText`) only when it is opened.

**Atomic write**: write to `.<file>.<random>.tmp` in `root`, fsync, `fs.promises.rename` onto
the target. If any step fails, the temp file is removed, the original file is unchanged, and the
promise rejects with the original error. On win32 a rename failing with EPERM/EBUSY is retried up
to 3 times (not unit-tested).

---

## `desktop/lib/autosave.js`

```js
createAutosaver({ write, delayMs = 800, onError }) → { schedule(key, payload), flush(), pending() }
```

- `schedule(key, payload)`: (re)starts a `delayMs` timer for `key`; the latest payload wins.
  When the timer fires, `write(key, payload)` is called once. Keys are independent.
- `flush()`: cancels the timers, starts the pending writes at once (latest payload per key), and
  returns a promise that resolves when they **and** any writes already in flight have settled. It
  never rejects; a failed write goes to `onError(error, key)`.
- `pending()`: the number of keys with a scheduled, not yet started write.
- Main calls `flush()` on `before-quit` and holds the quit until it settles.

---

## `desktop/lib/prefs.js`

```js
createPrefs({ file, fs = require("node:fs") }) → { get(key), set(key, value) }   // both async
```

A JSON object stored in `file` (`userData/prefs.json`). A missing or corrupt file reads as `{}`.
`set` creates the parent folder and writes atomically. Keys used: `migrationDone`, `dndTipSeen`.

---

## `desktop/lib/migrate.js`

```js
migrateLibrary({ entries, store, prefs }) → Promise<{ imported, skipped, failed, alreadyDone }>
```

- `entries`: `[{ id, name, text }]`, the Electron `localStorage` library, each sermon already
  serialized by the renderer (`core.serializeSermon`).
- If `await prefs.get("migrationDone") === true`: resolves
  `{ imported: 0, skipped: 0, failed: 0, alreadyDone: true }` and touches nothing.
- Otherwise: ids already in the folder (`store.list()`) and ids seen earlier in `entries` are
  skipped; every other entry is written with `store.create({ title: name, text })`. A failing
  create counts as `failed` and the rest go on. When `failed === 0`,
  `prefs.set("migrationDone", true)`. `alreadyDone: false`.

---

## `desktop/lib/updates.js`

```js
createUpdateManager({ updater, platform, env, signed, notify, log, openExternal, releaseUrl = RELEASES_URL })
→ { mode, start(), stop(), check(), setQuiet(bool), download(), install(), openReleasePage() }
```

- `updater`: an EventEmitter with `autoDownload`, `checkForUpdates()`, `downloadUpdate()`,
  `quitAndInstall()` (electron-updater's `autoUpdater`). On creation the manager sets
  `updater.autoDownload = false`.
- `mode` (a string property): `"install"` on `win32`; on `linux` when `env.APPIMAGE` is set;
  on `darwin` when `signed === true`. Otherwise `"link"`.
- `start()`: first `check()` after **10 000 ms**, then every **21 600 000 ms** (6 h).
  `stop()` cancels them.
- `check()`: calls `updater.checkForUpdates()`. A throw or rejection is passed to `log` and
  never to `notify`; `check()` itself resolves. The updater's `"error"` event goes to `log` only.
- Notices, given to `notify(notice)`:
  - `"update-available"`(info) → `{ kind: "available", version: info.version, mode }`;
  - `"download-progress"`(p) → `{ kind: "progress", percent: p.percent }`;
  - `"update-downloaded"`(info) → `{ kind: "downloaded", version: info.version }`.
- `setQuiet(true)` (presentation started): `available` and `downloaded` notices are queued;
  `progress` notices are dropped. `setQuiet(false)` delivers the queued notices in order, then
  empties the queue.
- `download()`: in install mode calls `updater.downloadUpdate()` and resolves `{ ok: true }`
  (`{ ok: false, error: "download-failed" }` if it rejects, logged). In link mode resolves
  `{ ok: false, error: "link-mode" }` without calling the updater.
- `install()`: only in install mode **and** after `update-downloaded`: calls
  `updater.quitAndInstall()` and resolves `{ ok: true }`. Otherwise `{ ok: false, error }`
  (`"link-mode"` or `"not-downloaded"`) without calling it.
- `openReleasePage()`: `openExternal(releaseUrl)`.

---

## `desktop/lib/presentation.js`

```js
createPresentationController({ powerSaveBlocker, dnd, quiet, log })
→ { enter(), exit(), set(bool), isActive(), recover() }
```

- `powerSaveBlocker`: `{ start(type) → id, stop(id), isStarted(id) }` (Electron's).
- `dnd`: the object from `createDnd` (below). `quiet`: `{ set(bool) }` (the update manager's
  `setQuiet`).
- `enter()` (async, idempotent): `powerSaveBlocker.start("prevent-display-sleep")`,
  `quiet.set(true)`, `await dnd.enable()`. A second `enter()` while active does nothing.
- `exit()` (async, idempotent): stops the blocker (if `isStarted`), `quiet.set(false)`,
  `await dnd.restore()`. Does nothing when not active.
- A rejecting `dnd.enable()` / `dnd.restore()` is logged; `enter()`/`exit()` still resolve and
  the blocker is still started / stopped.
- `set(true)` = `enter()`, `set(false)` = `exit()`.
- `recover()`: `await dnd.recover()` (run at startup, before any window).
- Main calls `exit()` on `before-quit`, window `closed`, `render-process-gone`, SIGINT/SIGTERM and
  `uncaughtException`.

---

## `desktop/lib/dnd/index.js` (+ `linux.js`, `darwin.js`, `win32.js`)

```js
createDnd({ platform, env, exec, marker, log }) → { supported(), enable(), restore(), recover() }
createFileMarker(file) → { read(), write(data), clear() }      // all async
```

- `exec(file, args) → Promise<{ stdout, stderr }>`, rejecting on failure (a promisified
  `execFile`). The only commands used are
  `gsettings get org.gnome.desktop.notifications show-banners` and
  `gsettings set org.gnome.desktop.notifications show-banners <true|false>`.
- `marker`: `{ read() → object|null, write(obj), clear() }`. `createFileMarker` stores JSON in a
  file (`userData/dnd-state.json`); `read()` gives `null` when the file is missing or corrupt;
  `clear()` removes the file and does not fail when it is already gone.
- `supported()` → `Promise<boolean>`: `true` only when `platform === "linux"`,
  `env.XDG_CURRENT_DESKTOP` contains `GNOME` (case-insensitive, colon-separated list such as
  `ubuntu:GNOME`), and the `gsettings get` call succeeds. Darwin and win32 resolve `false` and
  never call `exec`.
- `enable()`: when not supported → `{ ok: false, supported: false }`, no `exec` and no marker.
  When `show-banners` is `true`: **first** `marker.write({ showBanners: true })`, **then**
  `gsettings set … false` → `{ ok: true, changed: true }`. When it is already `false`: nothing is
  written → `{ ok: true, changed: false }`.
- `restore()` and `recover()`: when `marker.read()` gives a marker: if `show-banners` is still
  `false`, set it to `true`; if the user turned it back on meanwhile, leave it. Then
  `marker.clear()`. No marker → no `set`. Failures are logged; both resolve.
- macOS and Windows have no safe API: they are "tip mode" (the renderer shows `#desktopDndTip`).

---

## `desktop/lib/drive-oauth.js`

```js
DRIVE_SCOPE   // "https://www.googleapis.com/auth/drive.file"
AUTH_URL      // "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL     // "https://oauth2.googleapis.com/token"
createPkce()  → { verifier, challenge, method: "S256" }
createState() → string
buildAuthUrl({ clientId, redirectUri, challenge, state, scope = DRIVE_SCOPE }) → string
startLoopback({ state, timeoutMs = 300000 }) → Promise<{ redirectUri, port, result, close() }>
exchangeCode({ fetch, clientId, clientSecret, code, verifier, redirectUri, tokenUrl = TOKEN_URL }) → Promise<{ accessToken, expiresIn, tokenType }>
```

- `createPkce`: `verifier` is 43–128 characters of `[A-Za-z0-9-._~]`; `challenge` is
  base64url(SHA-256(verifier)) without padding. `createState` is at least 16 base64url
  characters. Every call is random.
- `buildAuthUrl`: `AUTH_URL` with `client_id`, `redirect_uri`, `response_type=code`, `scope`,
  `code_challenge`, `code_challenge_method=S256`, `state`. No `access_type=offline` (no refresh
  token).
- `startLoopback`: an HTTP server on `127.0.0.1`, port 0. `redirectUri` =
  `http://127.0.0.1:<port>/callback`. `result` is a promise:
  - `GET /callback?code=…&state=<state>` → resolves `{ code }`, answers 200 with a small page;
  - `GET /callback` with another state → rejects `code === "E_STATE"`, answers 400;
  - `GET /callback?error=…` → rejects `code === "E_DENIED"`;
  - any other path → 404, and it keeps waiting;
  - no callback within `timeoutMs` → rejects `code === "E_TIMEOUT"`.
  After the first `/callback` request, or the timeout, or `close()`, the server stops listening.
- `exchangeCode`: `POST tokenUrl`, `content-type: application/x-www-form-urlencoded`, body with
  `grant_type=authorization_code`, `code`, `code_verifier`, `client_id`, `client_secret`,
  `redirect_uri`. A non-OK response, or one without `access_token`, rejects `code === "E_TOKEN"`.
  A `refresh_token` in the response is never returned.

---

## `desktop/lib/csp.js`

```js
scriptHashes(html) → string[]       // "'sha256-<base64>'" per executable inline script, document order
buildDesktopCsp(html) → string
```

- Executable scripts are the `<script>` elements without `type="application/json"`. The hash is
  SHA-256 of the exact text between `<script …>` and `</script>`, base64 (standard, padded).
- `buildDesktopCsp` returns the `content` of the page's CSP `<meta>` with
  `script-src 'unsafe-inline'` replaced by `script-src <hash> <hash> <hash>` (one space between).
  Every other directive is unchanged (`style-src 'unsafe-inline'` stays). Throws when the page has
  no CSP meta.
- Main sends it as the `Content-Security-Policy` header for `index.html` on `app://lighthouse`.

---

## `desktop/preload.js`: `window.lighthouseDesktop`

Exposed with `contextBridge.exposeInMainWorld`; only `ipcRenderer.invoke` wrappers and event
subscriptions, never `ipcRenderer` itself. On the web `window.lighthouseDesktop` is `undefined`.
The implementer documents the exact types in `desktop/api.d.ts`. Namespaces:

- `version` (the `package.json` version), `platform` (`process.platform`);
- `library`: `info()` (folder status `{ status, path }`), `retry()`, `list()`, `read(file)`,
  `save({ text, title, file? })`, `autosave({ text, title })` (main tracks the file the current
  sermon came from), `rename(file, newName)`, `remove(file)`, `openFolder()`, `onChanged(cb)`,
  `migrate(entries)`;
- `files`: `open()` (main shows the dialog and reads, at most 1 MiB; the renderer never sends a
  path), `saveAs(text, suggestedName)`;
- `presentation`: `set(bool)`;
- `updates`: `onNotice(cb)`, `download()`, `install()`, `openReleasePage()`;
- `prefs`: `get(key)` / `set(key, value)` for `dndTipSeen` only;
- `drive`: `enabled` (a desktop client id is configured), `signIn()` → `{ accessToken, expiresIn }`.

---

## Main process in test mode

Main loads the window at `app://lighthouse/index.html`. When `!app.isPackaged` and
`process.env.LIGHTHOUSE_TEST === "1"`:

- `LIGHTHOUSE_DOCUMENTS_DIR` / `LIGHTHOUSE_USER_DATA` are honoured (see `paths.js`);
  `userData` is set before the single-instance lock.
- No update check reaches the network: the update manager is given an in-memory EventEmitter
  updater.
- `shell.openPath`, `shell.openExternal` and `shell.trashItem` are not called; see below.
- `globalThis.__lighthouse` (read with `electronApp.evaluate`):

```js
{
  libraryRoot: string,                 // "<LIGHTHOUSE_DOCUMENTS_DIR>/Lighthouse Sermons"
  trashDir: string,                    // "<LIGHTHOUSE_USER_DATA>/test-trash"; remove() moves files here
  opened: string[],                    // every path given to openPath and URL given to openExternal, in order
  presentationActive(): boolean,
  powerBlockerActive(): boolean,       // the presentation's blocker is started (powerSaveBlocker.isStarted)
  stubDialogs({ open, save, confirm }): void,
                                       // replaces the native dialogs until changed (keys left out keep their stub):
                                       // files.open() reads `open` (a path, or null = cancelled);
                                       // files.saveAs() writes to `save` (a path, or null = cancelled);
                                       // the delete confirmation answers `confirm` (true = move to trash)
  emitUpdate(event, payload): void,    // emits on the in-memory updater, e.g. ("update-available", { version })
}
```

---

## DOM contract

### App (`app/index.html`): desktop-only markup

Present in the web markup with the `hidden` attribute; the desktop boot un-hides what applies.
Every new Portuguese text has an English entry.

| id | where / what |
| --- | --- |
| `#desktopFolderNotice` | Library panel, in place of `#storageNotice` (which is hidden on desktop; `#editorStorageNotice` too). Contains `#desktopFolderPath` (text = the folder's absolute path) and the button `#btnOpenFolder` ("Abrir pasta"). |
| `#desktopFolderError` | Library panel, `role="alert"`: the folder is missing or unwritable. Button `#btnFolderRetry` ("Tentar novamente"). |
| `#desktopMigrate` | Library panel: offer to import the Electron `localStorage` library. Button `#btnDesktopMigrate`, text "Importar {n} sermões" (`{n}` = entry count). Hidden after a successful import and on later launches. |
| `#desktopUpdateBanner` | Non-modal banner. `#desktopUpdateText` contains the version. Buttons `#btnUpdateDownload` ("Baixar", install mode), `#btnUpdateOpenPage` ("Abrir página de download", link mode), `#btnUpdateLater` ("Depois"), `#btnUpdateInstall` ("Reiniciar para instalar", after download). Not shown while presenting; shown when the presentation ends. |
| `#desktopDndTip` | On the presenter cover, before Start, in tip mode, until dismissed with `#btnDndTipDismiss` (remembered in prefs). |
| `#desktopVersion` | Library panel footer; text contains the app version. |
| `#desktopRenameDialog` | See "Rename" below. |

Desktop library entries are `li.lib-item` with `data-file="<file name>"` (and `data-id` when
known); an unparseable file has `data-invalid="true"`. The buttons keep the web's aria-labels
(`Abrir {name}`, `Renomear {name}`, `Excluir {name}`), with `{name}` = the file name without
`.srm`. The list refreshes on `library:changed` while the panel is open.

- **Rename**: Electron has no `window.prompt`, so desktop rename uses in-page markup (also
  hidden on the web): `#desktopRenameDialog` containing the text input `#desktopRenameInput`
  (pre-filled with the current name) and the buttons `#btnDesktopRenameOk` /
  `#btnDesktopRenameCancel`. Enter in the input confirms. A blank name shows the web's message
  "O nome não pode ficar vazio." in `#libraryStatus` and renames nothing.
- **Delete**: `library.remove(file)` asks in **main** with a native message box (stubbed in test
  mode by `stubDialogs({ confirm })`), then trashes. The renderer does not call `window.confirm`
  for it.
- Opening an entry reads the file through `library.read(file)` and the web's
  `readSermonText` path; an unreadable file shows the error in `#libraryImportResult`
  (`data-state="error"`).
On desktop, `#btnLibSave` writes the sermon's file (creating it the first time), `#btnLibOpen`
uses `files.open()`, `#btnLibExport` uses `files.saveAs()`.

### Landing page (`index.html`): download section

| selector | contract |
| --- | --- |
| `section#download` | The download section. |
| `#downloadButtons` | Contains the four OS links as direct children, in this order without JS: `#dlMacArm`, `#dlMacIntel`, `#dlWindows`, `#dlLinux`. |
| `#dlMacArm` | `data-os="mac"`, href `https://github.com/ThalesGSN/lighthouse-app/releases/latest/download/Lighthouse-Sermons-mac-arm64.dmg` |
| `#dlMacIntel` | `data-os="mac"`, href `…/releases/latest/download/Lighthouse-Sermons-mac-x64.dmg` |
| `#dlWindows` | `data-os="windows"`, href `…/releases/latest/download/Lighthouse-Sermons-win-x64.exe` |
| `#dlLinux` | `data-os="linux"`, href `…/releases/latest/download/Lighthouse-Sermons-linux-x86_64.AppImage` |
| `#dlAll` | href `https://github.com/ThalesGSN/lighthouse-app/releases`, text "Todas as versões" / "All releases". |
| `#downloadMobileNote` | Hidden on computers; visible on phones and tablets: says the desktop app is for computers (PT contains "computador", EN contains "computer") and points to the web app. |

Phones and tablets: `userAgentData.mobile`, an Android/iPhone/iPad user agent, or a Mac user
agent with `navigator.maxTouchPoints > 1` (iPadOS asks for the desktop site).

OS detection (inline script, `navigator.userAgentData` first, then `navigator.userAgent`): the
detected OS's links get `data-primary="true"` and move to the front of `#downloadButtons` (for
macOS both links, Apple silicon first). The others have no `data-primary="true"`. Without JS, on
an unknown OS or on mobile, no link is primary and the order is the one above.
