// The bridge the desktop preload exposes as `window.lighthouseDesktop` (contextBridge). On the web it is `undefined`.
// The page never sends a path: files are named by the folder listing, and dialogs do their I/O in the main process.
// Handlers do not throw for expected problems: they resolve `{ ok: false, error }` (an `E_*` code, or "E_FAILED").

export interface Failure {
  ok: false;
  /** An `E_*` code such as E_LIBRARY_PATH, E_TOO_LARGE, E_EMPTY_NAME, E_ARGS, or "E_FAILED". */
  error: string;
  /** The user closed a dialog; nothing was done. */
  cancelled?: boolean;
}

export type Result<T = {}> = ({ ok: true } & T) | Failure;

export interface FolderInfo {
  /** "ok", "missing" (cannot be created) or "unwritable". */
  status: "ok" | "missing" | "unwritable";
  /** Absolute path of "Documents/Lighthouse Sermons". */
  path: string;
  /** True once the one-time import from the app's own localStorage has finished. */
  migrationDone: boolean;
}

export interface LibraryEntry {
  /** File name with extension, e.g. "Estudo A.srm" (the key of an entry). */
  file: string;
  /** The file name without the extension. */
  name: string;
  /** ISO 8601 of the file's modification time. */
  savedAt: string;
  size: number;
  /** True when the file is not JSON for an object. Opening it shows the import errors. */
  invalid: boolean;
  id?: string;
  title?: string;
  passage?: string;
}

export type UpdateNotice =
  | { kind: "available"; version: string; mode: "install" | "link" }
  | { kind: "progress"; percent: number }
  | { kind: "downloaded"; version: string };

export interface LighthouseDesktop {
  /** The version of package.json. */
  readonly version: string;
  /** process.platform */
  readonly platform: "darwin" | "win32" | "linux" | string;
  readonly library: {
    info(): Promise<Result<FolderInfo>>;
    /** Checks the folder again (creating it when it is missing) and restarts the watcher. */
    retry(): Promise<Result<FolderInfo>>;
    list(): Promise<Result<{ entries: LibraryEntry[] }>>;
    read(file: string): Promise<Result<{ text: string }>>;
    /** Writes the sermon into its own file (found by id), or creates "<title>.srm". */
    save(input: { text: string; title: string; file?: string }): Promise<Result<{ file: string }>>;
    /** Debounced write (800 ms per sermon). `rev` comes back in `onAutosaved`. */
    autosave(input: { text: string; title: string; rev?: number }): Promise<Result>;
    rename(file: string, newName: string): Promise<Result<{ file: string }>>;
    /** Asks in the main process (it builds the dialog text itself), then moves the file to the trash. */
    remove(file: string): Promise<Result>;
    openFolder(): Promise<Result>;
    /** The localStorage library, each sermon already serialized. One time only. */
    migrate(entries: Array<{ id: string; name: string; text: string }>): Promise<Result<{ imported: number; skipped: number; failed: number; alreadyDone: boolean }>>;
    onChanged(callback: () => void): () => void;
    onAutosaved(callback: (saved: { id: string; file: string; rev: number }) => void): () => void;
    onAutosaveError(callback: (failure: Failure) => void): () => void;
    /** Main is quitting: send the pending autosave, then call `flushDone()` (main waits at most 1 s). */
    onFlushRequest(callback: () => void): () => void;
    flushDone(): void;
  };
  readonly files: {
    /** Native "open" dialog; the main process reads the file (at most 1 MiB). */
    open(): Promise<Result<{ name: string; text: string }>>;
    /** Native "save" dialog; the main process writes the file. */
    saveAs(text: string, suggestedName: string): Promise<Result<{ name: string }>>;
    /** Files the system asked the app to open (double-click, "Open with", a second launch): read in main, 1 MiB at most. Subscribing says the page is listening. */
    onOpened(callback: (file: { name: string; text: string }) => void): () => void;
  };
  readonly presentation: {
    set(presenting: boolean): Promise<Result>;
    /** `dndSupported` is true only where the app can switch notifications off itself (GNOME). */
    info(): Promise<Result<{ dndSupported: boolean }>>;
  };
  readonly updates: {
    /** Also delivers the notice that was already showing when the page loaded. */
    onNotice(callback: (notice: UpdateNotice) => void): () => void;
    download(): Promise<Result>;
    install(): Promise<Result>;
    openReleasePage(): Promise<Result>;
  };
  readonly window: {
    /** The window entered or left full screen; also sent after each page load. */
    onFullScreen(callback: (fullScreen: boolean) => void): () => void;
  };
  readonly prefs: {
    /** Only "dndTipSeen" and "autosave" (undefined means on). */
    get(key: "dndTipSeen" | "autosave"): Promise<Result<{ value: boolean | undefined }>>;
    set(key: "dndTipSeen" | "autosave", value: boolean): Promise<Result>;
  };
  readonly drive: {
    /** A desktop OAuth client id is configured (desktop/config.js or LIGHTHOUSE_DRIVE_CLIENT_ID). */
    readonly enabled: boolean;
    /** Opens Google's sign-in in the system browser (loopback + PKCE) and resolves with a session-only access token. A new call cancels a pending one (`error: "cancelled"`). */
    signIn(): Promise<Result<{ accessToken: string; expiresIn: number }>>;
  };
}

declare global {
  interface Window {
    lighthouseDesktop?: LighthouseDesktop;
  }
}
