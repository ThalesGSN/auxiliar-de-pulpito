// Lighthouse app UI: features/drive.
import { DRIVE, LIMITS } from "../core/constants.js";
import { buildMultipartBody, buildOAuthUrl, driveAppProperties, driveErrorKind, driveFileSummary, driveFilesQuery, driveFolderQuery, parseOAuthRedirect } from "../core/drive.js";
import { exportFilename, readSermonText, serializeSermon, sermonsEqual } from "../core/serialize.js";
import { $, inPresenter } from "../dom.js";
import { hooks } from "../lazy.js";
import { MSG, desktop } from "../messages.js";
import { DRIVE_ACTIONS, DRIVE_KEYS, LIBRARY_ROUTE, S, saveWorking, showStatus } from "../state.js";
import { importFailure, importSermonText } from "./import.js";
import { closeLibrary, renderLibrary } from "./library.js";

export const driveEnabled = () => (desktop ? desktop.drive.enabled === true : DRIVE.clientId !== "");
export const driveStatusEl = () => S.driveStatusOverride || $("driveStatus");
let driveBusy = false;
export let resumePending = false; // Google just sent the person back with an action to finish: the panel must not list on its own first

function sessionRead(key) {
  try {
    const raw = window.sessionStorage.getItem(key);
    return raw === null ? null : JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

export function sessionWrite(key, value) {
  try {
    if (value === null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    return false;
  }
}

function randomHex(bytes = 16) {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The stored access token while it has at least a minute left, else null. */
function driveToken() {
  const stored = sessionRead(DRIVE_KEYS.token);
  return stored && typeof stored.token === "string" && Number(stored.expiresAt) > Date.now() + 60000 ? stored.token : null;
}

/** True while there is a usable Google sign-in. */
export const driveConnected = () => driveEnabled() && driveToken() !== null;

function forgetDrive() {
  sessionWrite(DRIVE_KEYS.token, null);
  sessionWrite(DRIVE_KEYS.folder, null);
}

/** Leaves for Google's sign-in page; the reply comes back to this page and resumes `action`. */
function driveSignIn(action) {
  if (desktop) return hooks.desktopDriveSignIn?.(action);
  const nonce = randomHex();
  const returnHash = LIBRARY_ROUTE; // the Drive controls only live in the side panel
  if (!sessionWrite(DRIVE_KEYS.pending, { nonce, action, returnHash })) {
    driveStatusEl().textContent = MSG.driveSessionUnavailable;
    return;
  }
  location.assign(buildOAuthUrl({ clientId: DRIVE.clientId, redirectUri: location.origin + location.pathname, state: nonce }));
}

/**
 * Reads Google's reply from the hash at start-up, then removes it from the address bar.
 * Returns null (no reply), { message } (refused or failed) or { action } to resume.
 */
function consumeOAuthReply() {
  const reply = parseOAuthRedirect(location.hash);
  if (reply === null) return null;
  const pending = sessionRead(DRIVE_KEYS.pending);
  sessionWrite(DRIVE_KEYS.pending, null);
  const returnHash = pending && typeof pending.returnHash === "string" && pending.returnHash.startsWith("#/") ? pending.returnHash : LIBRARY_ROUTE;
  window.history.replaceState(null, "", location.pathname + location.search + returnHash);
  if (!pending || typeof pending.nonce !== "string" || pending.nonce !== reply.state) return { message: MSG.driveStateMismatch };
  if (!reply.ok) return { message: reply.error === "access_denied" ? MSG.driveDenied : MSG.driveAuthFailed };
  if (!sessionWrite(DRIVE_KEYS.token, { token: reply.token, expiresAt: Date.now() + reply.expiresIn * 1000 })) {
    return { message: MSG.driveSessionUnavailable };
  }
  if (!DRIVE_ACTIONS.includes(pending.action)) return { message: "" };
  resumePending = true;
  return { action: pending.action };
}

const driveFailure = (kind) => ({ driveFailure: kind });

async function driveFetch(path, init = {}) {
  const token = driveToken();
  if (!token) throw driveFailure("expired");
  let response;
  try {
    response = await fetch(DRIVE.apiBase + path, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${token}` } });
  } catch (e) {
    throw driveFailure("network");
  }
  if (response.ok) return response;
  let body = null;
  try {
    body = await response.json();
  } catch (e) {
    body = null;
  }
  const kind = driveErrorKind(response.status, body);
  // Without a usable token the next click must go through Google's consent again.
  if (kind === "expired" || kind === "scope") forgetDrive();
  else sessionWrite(DRIVE_KEYS.folder, null); // the cached folder may be the reason
  throw driveFailure(kind);
}

async function driveJson(path, init) {
  const response = await driveFetch(path, init);
  try {
    return await response.json();
  } catch (e) {
    throw driveFailure("server");
  }
}

const driveSearch = (params) => `drive/v3/files?${new URLSearchParams({ spaces: "drive", ...params })}`;

/** The id of the app's folder in Drive, created on first use. */
async function driveFolderId() {
  const cached = sessionRead(DRIVE_KEYS.folder);
  if (typeof cached === "string" && cached) return cached;
  const found = await driveJson(driveSearch({ q: driveFolderQuery(), fields: "files(id)", pageSize: "1" }));
  let id = Array.isArray(found.files) && found.files[0] && found.files[0].id;
  if (!id) {
    const created = await driveJson("drive/v3/files?fields=id", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=UTF-8" },
      body: JSON.stringify({ name: DRIVE.folderName, mimeType: DRIVE.folderMime }),
    });
    id = created.id;
  }
  if (typeof id !== "string" || !id) throw driveFailure("server");
  sessionWrite(DRIVE_KEYS.folder, id);
  return id;
}

async function saveToDrive() {
  const status = driveStatusEl();
  status.textContent = MSG.driveSaving;
  const sermon = S.working.sermon;
  const name = exportFilename(sermon);
  const content = serializeSermon(sermon);
  const folder = await driveFolderId();
  const existing = await driveJson(driveSearch({ q: driveFilesQuery(folder, name), fields: "files(id)", pageSize: "1" }));
  const id = Array.isArray(existing.files) && existing.files[0] && existing.files[0].id;
  const appProperties = driveAppProperties(sermon);
  const boundary = `pulpito-${randomHex(8)}`;
  const upload = (path, method, metadata) =>
    driveFetch(path, {
      method,
      headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
      body: buildMultipartBody(metadata, content, boundary),
    });
  if (typeof id === "string" && id) {
    await upload(`upload/drive/v3/files/${encodeURIComponent(id)}?uploadType=multipart&fields=id`, "PATCH", { appProperties });
  } else {
    await upload("upload/drive/v3/files?uploadType=multipart&fields=id", "POST", { name, mimeType: DRIVE.fileMime, parents: [folder], appProperties });
  }
  let written = { ok: true };
  if (sermonsEqual(S.working.sermon, sermon)) {
    S.working.dirty = false;
    written = saveWorking();
  }
  showStatus(status, MSG.driveSaved(name), written);
  await listDrive(false);
}

async function listDrive(announce = true) {
  const status = driveStatusEl();
  if (announce) status.textContent = MSG.driveListing;
  const folder = await driveFolderId();
  const result = await driveJson(driveSearch({
    q: driveFilesQuery(folder), fields: "files(id,name,modifiedTime,size,appProperties)", orderBy: "modifiedTime desc", pageSize: "100",
  }));
  const files = (Array.isArray(result.files) ? result.files : []).filter(
    (f) => f && typeof f.id === "string" && f.id !== "" && typeof f.name === "string"
  );
  S.driveFiles = new Map(files.map((f) => [f.id, f]));
  renderLibrary();
  if (announce) status.textContent = files.length ? MSG.driveListed(files.length) : MSG.driveEmpty;
}

export async function openFromDrive(file, { edit = false } = {}) {
  const container = $("libraryImportResult");
  const status = driveStatusEl();
  if (Number(file.size) > LIMITS.maxFileBytes) {
    status.textContent = "";
    return importFailure(container, "file-too-large", MSG.fileTooLarge);
  }
  status.textContent = MSG.driveOpening(driveFileSummary(file).title);
  const response = await driveFetch(`drive/v3/files/${encodeURIComponent(file.id)}?alt=media`);
  let text;
  try {
    text = await response.text();
  } catch (e) {
    status.textContent = "";
    return importFailure(container, "file-read", MSG.fileRead);
  }
  status.textContent = "";
  if (new Blob([text]).size > LIMITS.maxFileBytes) return importFailure(container, "file-too-large", MSG.fileTooLarge);
  const outcome = await importSermonText(text, container);
  if (outcome && outcome.state === "success" && outcome.warnings.length === 0 && !outcome.saveFailed) {
    closeLibrary();
    if (edit) location.hash = "#/editar";
    else if (!inPresenter()) location.hash = "#/";
  }
}

/** The sermon inside a Drive file, or null (used for the cover previews; nothing is imported). */
export async function fetchDriveSermon(file) {
  if (driveToken() === null || Number(file.size) > LIMITS.maxFileBytes) return null;
  try {
    const response = await driveFetch(`drive/v3/files/${encodeURIComponent(file.id)}?alt=media`);
    const read = readSermonText(await response.text());
    return read.ok ? read.sermon : null;
  } catch (e) {
    return null;
  }
}

/** Moves a Drive file to Drive's trash (recoverable there for 30 days). The panel has already asked for confirmation. */
export async function trashOnDrive(file) {
  const { title } = driveFileSummary(file);
  const status = driveStatusEl();
  status.textContent = MSG.driveTrashing(title);
  await driveFetch(`drive/v3/files/${encodeURIComponent(file.id)}?fields=id`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json; charset=UTF-8" },
    body: JSON.stringify({ trashed: true }),
  });
  await listDrive(false);
  status.textContent = MSG.driveTrashed(title);
}

const DRIVE_FAILURE_MESSAGES = {
  expired: () => MSG.driveExpired, network: () => MSG.driveNetwork, scope: () => MSG.driveScope,
  "api-disabled": () => MSG.driveApiDisabled, "storage-full": () => MSG.driveStorageFull, "rate-limit": () => MSG.driveRateLimit,
  forbidden: () => MSG.driveForbidden, "not-found": () => MSG.driveNotFound, server: () => MSG.driveServer,
};

export function setDriveBusy(busy) {
  driveBusy = busy;
  for (const id of ["miDriveConnect", "miDriveSave", "miDriveDisconnect", "btnEditorDrive"]) $(id).disabled = busy;
  $("libraryBody").setAttribute("aria-busy", busy ? "true" : "false");
}

export function refreshDrive() {
  $("btnEditorDrive").hidden = !driveEnabled();
}

/** Runs a Drive task: signs in first when there is no token, and turns failures into messages. */
export async function runDrive(action, task) {
  if (driveBusy) return;
  if (driveToken() === null) return driveSignIn(action);
  setDriveBusy(true);
  try {
    await task();
  } catch (e) {
    const kind = e && e.driveFailure;
    if (!kind) throw e;
    driveStatusEl().textContent = DRIVE_FAILURE_MESSAGES[kind]();
  } finally {
    setDriveBusy(false);
    refreshDrive();
  }
}

export const driveRunners = {
  save: () => runDrive("save", saveToDrive),
  list: () => runDrive("list", listDrive),
  refresh: () => runDrive("list", () => listDrive(false)),
};

/** After Google's reply: shows its message or resumes the action that asked for sign-in. */
function resumeDrive(reply) {
  resumePending = false;
  if (!reply) return;
  refreshDrive();
  renderLibrary();
  if (reply.message) driveStatusEl().textContent = reply.message;
  if (reply.action) driveRunners[reply.action]();
}

export function disconnectDrive() {
  forgetDrive();
  S.driveFiles = new Map();
  renderLibrary();
  driveStatusEl().textContent = MSG.driveDisconnected;
  refreshDrive();
}

// Other chunks reach these through the hooks registry (lazy.js).
Object.assign(hooks, { consumeOAuthReply, disconnectDrive, driveEnabled, driveRunners, driveStatusEl, openFromDrive, refreshDrive, resumeDrive, runDrive, sessionWrite, setDriveBusy, trashOnDrive });

