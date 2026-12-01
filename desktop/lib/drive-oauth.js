// @ts-check
"use strict";
// Google sign-in for the desktop app: the system browser, a loopback redirect on 127.0.0.1 and PKCE. No refresh token is
// asked for or kept, like the web's session-only token.
const crypto = require("node:crypto");
const http = require("node:http");

const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

/** @param {string} code @param {string} message */
const oauthError = (code, message) => Object.assign(new Error(message), { code });

/** @param {Buffer} buffer */
const base64url = (buffer) => buffer.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

function createPkce() {
  const verifier = base64url(crypto.randomBytes(32));
  return { verifier, challenge: base64url(crypto.createHash("sha256").update(verifier).digest()), method: "S256" };
}

const createState = () => base64url(crypto.randomBytes(16));

/** @param {{ clientId: string, redirectUri: string, challenge: string, state: string, scope?: string }} options */
function buildAuthUrl({ clientId, redirectUri, challenge, state, scope = DRIVE_SCOPE }) {
  const url = new URL(AUTH_URL);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", scope);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("state", state);
  return url.toString();
}

const PAGE = (title, text) =>
  `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>body{font:16px system-ui,sans-serif;margin:15vh auto;max-width:28em;padding:0 1em;color:#222}</style></head><body><h1>${title}</h1><p>${text}</p></body></html>`;

/**
 * Waits for Google's single redirect to http://127.0.0.1:<port>/callback.
 * @param {{ state: string, timeoutMs?: number }} options
 * @returns {Promise<{ redirectUri: string, port: number, result: Promise<{ code: string }>, close(): void }>}
 */
function startLoopback({ state, timeoutMs = 300000 }) {
  return new Promise((resolveStart, rejectStart) => {
    /** @type {(value: { code: string }) => void} */
    let resolveResult = () => {};
    /** @type {(error: Error) => void} */
    let rejectResult = () => {};
    const result = new Promise((resolve, reject) => {
      resolveResult = resolve;
      rejectResult = reject;
    });
    result.catch(() => {}); // a late rejection is not "unhandled"; callers still see it
    let settled = false;
    /** @type {any} */
    let timer = null;
    let port = 0;

    const server = http.createServer((req, res) => {
      const reply = (status, title, text) => {
        res.writeHead(status, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" });
        res.end(PAGE(title, text));
      };
      let url;
      try {
        url = new URL(req.url || "/", "http://127.0.0.1");
      } catch {
        return reply(400, "Bad request", "");
      }
      // Only this machine, by this address: a page that rebinds a host name to 127.0.0.1 is refused.
      if (req.headers.host !== `127.0.0.1:${port}` || req.method !== "GET" || url.pathname !== "/callback") {
        return reply(404, "Not found", "");
      }
      finish();
      if (url.searchParams.get("state") !== state) {
        reply(400, "Sign-in refused", "This reply does not match the request from the app. You can close this tab.");
        return rejectResult(oauthError("E_STATE", "The state does not match."));
      }
      const error = url.searchParams.get("error");
      const code = url.searchParams.get("code");
      if (error) {
        reply(200, "Access not granted", "Nothing was shared. You can close this tab and go back to Lighthouse.");
        return rejectResult(oauthError("E_DENIED", `Google answered: ${error}`));
      }
      if (!code) {
        reply(400, "Sign-in failed", "Google did not send a code. You can close this tab.");
        return rejectResult(oauthError("E_DENIED", "No code in the reply."));
      }
      reply(200, "Signed in", "You can close this tab and go back to Lighthouse.");
      resolveResult({ code });
    });

    function finish() {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      server.close();
      server.closeIdleConnections?.();
      setTimeout(() => server.closeAllConnections?.(), 200).unref();
    }

    server.on("error", (error) => {
      if (!settled) {
        finish();
        rejectStart(error);
      }
    });
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      port = address && typeof address === "object" ? address.port : 0;
      timer = setTimeout(() => {
        if (settled) return;
        finish();
        rejectResult(oauthError("E_TIMEOUT", "No reply from Google in time."));
      }, timeoutMs);
      if (timer && typeof timer.unref === "function") timer.unref();
      resolveStart({
        redirectUri: `http://127.0.0.1:${port}/callback`,
        port,
        result,
        close() {
          const wasSettled = settled;
          finish();
          if (!wasSettled) rejectResult(oauthError("E_CANCELLED", "Sign-in was cancelled."));
        },
      });
    });
  });
}

/**
 * @param {{ fetch: typeof fetch, clientId: string, clientSecret: string, code: string, verifier: string, redirectUri: string, tokenUrl?: string }} options
 */
async function exchangeCode({ fetch: fetchImpl, clientId, clientSecret, code, verifier, redirectUri, tokenUrl = TOKEN_URL }) {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    code_verifier: verifier,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
  });
  let response;
  try {
    response = await fetchImpl(tokenUrl, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: body.toString() });
  } catch (error) {
    throw oauthError("E_TOKEN", `The token request failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok || !data || typeof data.access_token !== "string" || data.access_token === "") throw oauthError("E_TOKEN", "Google did not return an access token.");
  return { accessToken: data.access_token, expiresIn: Number(data.expires_in) || 3600, tokenType: typeof data.token_type === "string" ? data.token_type : "Bearer" };
}

/**
 * One sign-in at a time. A new signIn() cancels the pending one (which resolves { ok: false, error: "cancelled" } and stops
 * listening at once), so a closed browser tab never leaves the next attempt "busy".
 * @param {{ getConfig: () => { driveClientId: string, driveClientSecret: string }, openExternal: (url: string) => Promise<unknown> | unknown, fetch: typeof fetch }} options
 */
function createSignInManager({ getConfig, openExternal, fetch: fetchImpl }) {
  /** @type {{ cancelled: boolean, loopback: { close(): void } | null } | null} */
  let current = null;

  function cancel() {
    if (!current) return;
    current.cancelled = true;
    if (current.loopback) current.loopback.close();
  }

  async function signIn() {
    const config = getConfig();
    if (!config.driveClientId) return { ok: false, error: "not-configured" };
    cancel();
    /** @type {{ cancelled: boolean, loopback: { close(): void } | null }} */
    const mine = { cancelled: false, loopback: null };
    current = mine;
    try {
      const state = createState();
      const pkce = createPkce();
      const loopback = await startLoopback({ state });
      mine.loopback = loopback;
      if (mine.cancelled) loopback.close();
      else if ((await openExternal(buildAuthUrl({ clientId: config.driveClientId, redirectUri: loopback.redirectUri, challenge: pkce.challenge, state }))) === false) {
        throw oauthError("E_OPEN", "The browser could not be opened.");
      }
      const { code } = await loopback.result;
      const token = await exchangeCode({ fetch: fetchImpl, clientId: config.driveClientId, clientSecret: config.driveClientSecret, code, verifier: pkce.verifier, redirectUri: loopback.redirectUri });
      return { ok: true, accessToken: token.accessToken, expiresIn: token.expiresIn };
    } catch (error) {
      const code = error && typeof error === "object" && "code" in error ? String(/** @type {any} */ (error).code) : "E_FAILED";
      return { ok: false, error: mine.cancelled || code === "E_CANCELLED" ? "cancelled" : code };
    } finally {
      if (mine.loopback) mine.loopback.close();
      if (current === mine) current = null;
    }
  }

  return { signIn, cancel };
}

module.exports = { createSignInManager, DRIVE_SCOPE, AUTH_URL, TOKEN_URL, createPkce, createState, buildAuthUrl, startLoopback, exchangeCode };
