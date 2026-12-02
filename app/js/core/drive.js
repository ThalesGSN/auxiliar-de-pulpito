// Lighthouse app core: drive. Pure logic (no DOM). Split from the former single-file core.
import { DRIVE, DRIVE_PROPERTY_BYTES } from "./constants.js";
import { SERMON_FILE_EXT } from "./serialize.js";
import { estimatedMinutes } from "./time.js";

/** The Google sign-in address for the token flow; the reply comes back to `redirectUri` in the hash. */
export function buildOAuthUrl({ clientId, redirectUri, state }) {
  const params = new URLSearchParams({
    client_id: clientId, redirect_uri: redirectUri, response_type: "token",
    scope: DRIVE.scope, state, include_granted_scopes: "true", prompt: "select_account",
  });
  return `${DRIVE.authUrl}?${params}`;
}

/**
 * Reads the hash Google sends back. null when `hash` is not an OAuth reply (the app's own #/ routes);
 * { ok: true, token, expiresIn, state } on success; { ok: false, error, state } otherwise.
 */
export function parseOAuthRedirect(hash) {
  if (typeof hash !== "string" || hash.startsWith("#/")) return null;
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const state = params.get("state") || "";
  if (params.has("error")) return { ok: false, error: params.get("error") || "unknown", state };
  if (!params.has("access_token")) return null;
  const token = params.get("access_token");
  const expiresIn = Number(params.get("expires_in"));
  if (!token) return { ok: false, error: "missing-token", state };
  return { ok: true, token, expiresIn: Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 3600, state };
}

/** A Drive search string literal: backslashes and single quotes escaped. */
export const driveLiteral = (text) => `'${String(text).replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;

export const driveFolderQuery = (name = DRIVE.folderName) =>
  `name = ${driveLiteral(name)} and mimeType = ${driveLiteral(DRIVE.folderMime)} and trashed = false`;

/** The sermon files in a folder; with `name`, only that file. */
export function driveFilesQuery(folderId, name) {
  const base = `${driveLiteral(folderId)} in parents and trashed = false and mimeType != ${driveLiteral(DRIVE.folderMime)}`;
  return name === undefined ? `${base} and name contains ${driveLiteral(SERMON_FILE_EXT)}` : `${base} and name = ${driveLiteral(name)}`;
}

/**
 * What a failed Drive answer means, from its status and its JSON error body (any shape, even none):
 * "expired" (sign in again), "scope" (Drive access not granted), "api-disabled" (the Cloud project has no
 * Drive API), "storage-full", "rate-limit", "forbidden", "not-found" or "server".
 */
export function driveErrorKind(status, body) {
  const error = body !== null && typeof body === "object" && body.error !== null && typeof body.error === "object" ? body.error : {};
  const reasons = [
    ...(Array.isArray(error.errors) ? error.errors : []),
    ...(Array.isArray(error.details) ? error.details : []),
  ].map((e) => (e !== null && typeof e === "object" && typeof e.reason === "string" ? e.reason : ""));
  const has = (...names) => reasons.some((r) => names.includes(r));
  if (status === 401) return "expired";
  if (has("insufficientPermissions", "ACCESS_TOKEN_SCOPE_INSUFFICIENT")) return "scope";
  if (has("accessNotConfigured", "SERVICE_DISABLED")) return "api-disabled";
  if (has("storageQuotaExceeded", "quotaExceeded")) return "storage-full";
  if (status === 429 || has("userRateLimitExceeded", "rateLimitExceeded", "dailyLimitExceeded", "RATE_LIMIT_EXCEEDED")) return "rate-limit";
  if (status === 403) return "forbidden";
  if (status === 404) return "not-found";
  return "server";
} // Drive's limit for one appProperties key plus its value, in UTF-8 bytes

/** `text` cut to at most `maxBytes` UTF-8 bytes, on a character boundary, with "…" when cut. */
export function truncateUtf8(text, maxBytes) {
  const size = (t) => new TextEncoder().encode(t).length;
  if (size(text) <= maxBytes) return text;
  const chars = Array.from(text);
  while (chars.length && size(chars.join("") + "…") > maxBytes) chars.pop();
  return chars.join("").trimEnd() + "…";
}

/** The sermon summary stored on its Drive file (appProperties), so the list can show it without downloading. */
export function driveAppProperties(sermon) {
  const prop = (key, value) => [key, truncateUtf8(String(value), DRIVE_PROPERTY_BYTES - key.length)];
  return Object.fromEntries([
    prop("title", sermon.title),
    prop("passage", sermon.passage),
    prop("slides", sermon.slides.length),
    prop("minutes", estimatedMinutes(sermon)),
  ]);
}

/**
 * What a Drive file card shows: { title, fileName, passage, slides, minutes }. Files saved without the
 * summary (or with a damaged one) fall back to the file name as the title and null counts.
 */
export function driveFileSummary(file) {
  const props = file !== null && typeof file === "object" && file.appProperties !== null && typeof file.appProperties === "object" ? file.appProperties : {};
  const fileName = file !== null && typeof file === "object" && typeof file.name === "string" ? file.name : "";
  const text = (key) => (typeof props[key] === "string" ? props[key].trim() : "");
  const count = (key, integer) => {
    const raw = text(key);
    const value = Number(raw);
    return raw !== "" && Number.isFinite(value) && value >= 0 && (!integer || Number.isInteger(value)) ? value : null;
  };
  const title = text("title") || fileName.replace(/\.srm$/i, "") || fileName;
  return { title, fileName, passage: text("passage"), slides: count("slides", true), minutes: count("minutes", false) };
}

/** A multipart/related body: JSON metadata, then the file content. */
export function buildMultipartBody(metadata, content, boundary) {
  return [
    `--${boundary}`, "Content-Type: application/json; charset=UTF-8", "", JSON.stringify(metadata),
    `--${boundary}`, `Content-Type: ${DRIVE.fileMime}; charset=UTF-8`, "", content,
    `--${boundary}--`, "",
  ].join("\r\n");
}
