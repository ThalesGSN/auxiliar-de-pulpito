"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const net = require("node:net");
const { lazy } = require("./helpers/lazy");

const O = lazy("desktop/lib/drive-oauth.js");

const b64url = (buf) => buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

test("constants: scope, auth and token endpoints", () => {
  assert.equal(O.DRIVE_SCOPE, "https://www.googleapis.com/auth/drive.file");
  assert.equal(O.AUTH_URL, "https://accounts.google.com/o/oauth2/v2/auth");
  assert.equal(O.TOKEN_URL, "https://oauth2.googleapis.com/token");
});

test("createPkce: S256 challenge of a 43-128 char unreserved verifier; random each call", () => {
  const a = O.createPkce();
  const b = O.createPkce();
  assert.equal(a.method, "S256");
  assert.match(a.verifier, /^[A-Za-z0-9\-._~]{43,128}$/);
  assert.equal(a.challenge, b64url(crypto.createHash("sha256").update(a.verifier).digest()));
  assert.match(a.challenge, /^[A-Za-z0-9_-]{43}$/, "base64url, no padding");
  assert.notEqual(a.verifier, b.verifier);
});

test("createState: at least 16 base64url chars, random", () => {
  const s = O.createState();
  assert.match(s, /^[A-Za-z0-9_-]{16,}$/);
  assert.notEqual(s, O.createState());
});

test("buildAuthUrl: Google's endpoint with code flow, PKCE S256, state and the drive.file scope; no offline access", () => {
  const url = new URL(
    O.buildAuthUrl({ clientId: "cid.apps.googleusercontent.com", redirectUri: "http://127.0.0.1:5555/callback", challenge: "CH", state: "ST" })
  );
  assert.equal(url.origin + url.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  const q = url.searchParams;
  assert.equal(q.get("client_id"), "cid.apps.googleusercontent.com");
  assert.equal(q.get("redirect_uri"), "http://127.0.0.1:5555/callback");
  assert.equal(q.get("response_type"), "code");
  assert.equal(q.get("scope"), "https://www.googleapis.com/auth/drive.file");
  assert.equal(q.get("code_challenge"), "CH");
  assert.equal(q.get("code_challenge_method"), "S256");
  assert.equal(q.get("state"), "ST");
  assert.notEqual(q.get("access_type"), "offline");
});

async function get(url) {
  const res = await fetch(url);
  await res.text();
  return res.status;
}

test("loopback: listens on 127.0.0.1 with a random port and resolves the code of a matching callback", async () => {
  const lb = await O.startLoopback({ state: "good-state", timeoutMs: 10_000 });
  try {
    assert.ok(Number.isInteger(lb.port) && lb.port > 0);
    assert.equal(lb.redirectUri, `http://127.0.0.1:${lb.port}/callback`);
    assert.equal(await get(`http://127.0.0.1:${lb.port}/favicon.ico`), 404, "other paths are 404");
    assert.equal(await get(`${lb.redirectUri}?code=4%2Fabc&state=good-state`), 200);
    assert.deepEqual(await lb.result, { code: "4/abc" });
  } finally {
    lb.close();
  }
});

test("loopback: stops listening after the callback", async () => {
  const lb = await O.startLoopback({ state: "s", timeoutMs: 10_000 });
  await get(`${lb.redirectUri}?code=c&state=s`);
  await lb.result;
  await new Promise((r) => setTimeout(r, 50));
  const refused = await new Promise((resolve) => {
    const socket = net.connect(lb.port, "127.0.0.1");
    socket.once("connect", () => {
      socket.destroy();
      resolve(false);
    });
    socket.once("error", () => resolve(true));
  });
  assert.equal(refused, true);
  lb.close();
});

test("loopback: a state mismatch rejects with E_STATE and answers 400", async () => {
  const lb = await O.startLoopback({ state: "expected", timeoutMs: 10_000 });
  const outcome = lb.result.then(
    () => "resolved",
    (e) => e.code
  );
  assert.equal(await get(`${lb.redirectUri}?code=c&state=forged`), 400);
  assert.equal(await outcome, "E_STATE");
  lb.close();
});

test("loopback: a missing state is a mismatch too", async () => {
  const lb = await O.startLoopback({ state: "expected", timeoutMs: 10_000 });
  const outcome = lb.result.then(
    () => "resolved",
    (e) => e.code
  );
  await get(`${lb.redirectUri}?code=c`);
  assert.equal(await outcome, "E_STATE");
  lb.close();
});

test("loopback: the user denying access rejects with E_DENIED", async () => {
  const lb = await O.startLoopback({ state: "s", timeoutMs: 10_000 });
  const outcome = lb.result.then(
    () => "resolved",
    (e) => e.code
  );
  await get(`${lb.redirectUri}?error=access_denied&state=s`);
  assert.equal(await outcome, "E_DENIED");
  lb.close();
});

test("loopback: no callback in time rejects with E_TIMEOUT", async () => {
  const lb = await O.startLoopback({ state: "s", timeoutMs: 50 });
  await assert.rejects(lb.result, (e) => e.code === "E_TIMEOUT");
  lb.close();
});

test("exchangeCode posts the PKCE form to the token endpoint and returns only the access token", async () => {
  const calls = [];
  const fakeFetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return new Response(JSON.stringify({ access_token: "ya29.tok", expires_in: 3599, token_type: "Bearer", refresh_token: "1//secret", scope: "x" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  const out = await O.exchangeCode({
    fetch: fakeFetch,
    clientId: "cid",
    clientSecret: "csecret",
    code: "4/abc",
    verifier: "v".repeat(43),
    redirectUri: "http://127.0.0.1:5555/callback",
  });
  assert.deepEqual(out, { accessToken: "ya29.tok", expiresIn: 3599, tokenType: "Bearer" });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://oauth2.googleapis.com/token");
  assert.equal(calls[0].init.method, "POST");
  const headers = new Headers(calls[0].init.headers);
  assert.match(headers.get("content-type"), /^application\/x-www-form-urlencoded/);
  const body = new URLSearchParams(String(calls[0].init.body));
  assert.equal(body.get("grant_type"), "authorization_code");
  assert.equal(body.get("code"), "4/abc");
  assert.equal(body.get("code_verifier"), "v".repeat(43));
  assert.equal(body.get("client_id"), "cid");
  assert.equal(body.get("client_secret"), "csecret");
  assert.equal(body.get("redirect_uri"), "http://127.0.0.1:5555/callback");
});

test("exchangeCode rejects with E_TOKEN on an error response or a missing token", async () => {
  const args = { clientId: "c", clientSecret: "s", code: "x", verifier: "v".repeat(43), redirectUri: "http://127.0.0.1:1/callback" };
  const bad = async () => new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 });
  await assert.rejects(O.exchangeCode({ ...args, fetch: bad }), (e) => e.code === "E_TOKEN");
  const empty = async () => new Response(JSON.stringify({ token_type: "Bearer" }), { status: 200 });
  await assert.rejects(O.exchangeCode({ ...args, fetch: empty }), (e) => e.code === "E_TOKEN");
});

// ---------------------------------------------------------------------------
// createSignInManager: one sign-in at a time; a new one cancels the pending one
// ---------------------------------------------------------------------------

function manager() {
  const opened = [];
  const tokens = [];
  const fakeFetch = async (_url, init) => {
    tokens.push(new URLSearchParams(String(init.body)).get("code"));
    return new Response(JSON.stringify({ access_token: "tok-" + tokens.length, expires_in: 3600, token_type: "Bearer" }), { status: 200 });
  };
  const m = O.createSignInManager({
    getConfig: () => ({ driveClientId: "cid", driveClientSecret: "sec" }),
    openExternal: async (url) => {
      opened.push(url);
      return true;
    },
    fetch: fakeFetch,
  });
  return { m, opened };
}

async function waitFor(fn) {
  for (let k = 0; k < 200 && !fn(); k++) await new Promise((r) => setTimeout(r, 5));
  assert.ok(fn(), "condition reached");
}

test("signIn: opens the auth URL and resolves the token after the loopback callback", async () => {
  const { m, opened } = manager();
  const pending = m.signIn();
  await waitFor(() => opened.length === 1);
  const url = new URL(opened[0]);
  const redirect = url.searchParams.get("redirect_uri");
  await get(`${redirect}?code=abc&state=${url.searchParams.get("state")}`);
  assert.deepEqual(await pending, { ok: true, accessToken: "tok-1", expiresIn: 3600 });
});

test("signIn: a second sign-in cancels the first (no 'busy'), closes its loopback, and completes", async () => {
  const { m, opened } = manager();
  const first = m.signIn();
  await waitFor(() => opened.length === 1);
  const firstRedirect = new URL(new URL(opened[0]).searchParams.get("redirect_uri"));
  const second = m.signIn();
  assert.deepEqual(await first, { ok: false, error: "cancelled" });
  await waitFor(() => opened.length === 2);
  const refused = await new Promise((resolve) => {
    const socket = net.connect(Number(firstRedirect.port), "127.0.0.1");
    socket.once("connect", () => {
      socket.destroy();
      resolve(false);
    });
    socket.once("error", () => resolve(true));
  });
  assert.equal(refused, true, "the first loopback no longer listens");
  const url = new URL(opened[1]);
  await get(`${url.searchParams.get("redirect_uri")}?code=xyz&state=${url.searchParams.get("state")}`);
  const result = await second;
  assert.equal(result.ok, true);
});

test("signIn: not configured → not-configured, without opening anything", async () => {
  const opened = [];
  const m = O.createSignInManager({ getConfig: () => ({ driveClientId: "", driveClientSecret: "" }), openExternal: async (u) => opened.push(u), fetch: async () => {} });
  assert.deepEqual(await m.signIn(), { ok: false, error: "not-configured" });
  assert.deepEqual(opened, []);
});

test("cancel(): ends a pending sign-in (used on quit)", async () => {
  const { m, opened } = manager();
  const pending = m.signIn();
  await waitFor(() => opened.length === 1);
  m.cancel();
  assert.deepEqual(await pending, { ok: false, error: "cancelled" });
});
