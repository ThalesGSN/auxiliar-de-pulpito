"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadCore } = require("./helpers/load-core");
const { exampleText } = require("./helpers/fixtures");

const C = loadCore();

test("[D-1] DRIVE: the drive.file scope, Google's hosts, no client ID committed by default, deep-frozen", () => {
  assert.equal(C.DRIVE.scope, "https://www.googleapis.com/auth/drive.file");
  assert.equal(C.DRIVE.authUrl, "https://accounts.google.com/o/oauth2/v2/auth");
  assert.equal(C.DRIVE.apiBase, "https://www.googleapis.com/");
  assert.equal(typeof C.DRIVE.clientId, "string");
  assert.equal(C.DRIVE.folderName, "Lighthouse app");
  assert.ok(Object.isFrozen(C.DRIVE));
  assert.equal(C.SERMON_FILE_EXT, ".srm");
});

test("[D-1] buildOAuthUrl: token flow with the client id, redirect, scope and state", () => {
  const url = new URL(C.buildOAuthUrl({ clientId: "abc.apps.googleusercontent.com", redirectUri: "http://127.0.0.1:4173/index.html", state: "n0nce" }));
  assert.equal(url.origin + url.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  assert.equal(url.searchParams.get("client_id"), "abc.apps.googleusercontent.com");
  assert.equal(url.searchParams.get("redirect_uri"), "http://127.0.0.1:4173/index.html");
  assert.equal(url.searchParams.get("response_type"), "token");
  assert.equal(url.searchParams.get("scope"), "https://www.googleapis.com/auth/drive.file");
  assert.equal(url.searchParams.get("state"), "n0nce");
});

test("[D-2] parseOAuthRedirect: success, errors, and the app's own routes", () => {
  assert.deepEqual(C.parseOAuthRedirect("#access_token=ya29.x&token_type=Bearer&expires_in=3599&state=s1&scope=x"), {
    ok: true, token: "ya29.x", expiresIn: 3599, state: "s1",
  });
  assert.deepEqual(C.parseOAuthRedirect("#state=s2&error=access_denied"), { ok: false, error: "access_denied", state: "s2" });
  assert.deepEqual(C.parseOAuthRedirect("#access_token=&state=s3"), { ok: false, error: "missing-token", state: "s3" });
  assert.equal(C.parseOAuthRedirect("#access_token=t&expires_in=bad&state=s").expiresIn, 3600);
  for (const hash of ["", "#", "#/", "#/biblioteca", "#/editar", "#foo=bar", null, undefined, 42]) {
    assert.equal(C.parseOAuthRedirect(hash), null, String(hash));
  }
});

test("[D-3] Drive queries escape quotes and backslashes and stay inside the app folder", () => {
  assert.equal(
    C.driveFolderQuery(),
    "name = 'Lighthouse app' and mimeType = 'application/vnd.google-apps.folder' and trashed = false"
  );
  assert.equal(C.driveFolderQuery("it's \\ here"), "name = 'it\\'s \\\\ here' and mimeType = 'application/vnd.google-apps.folder' and trashed = false");
  assert.equal(
    C.driveFilesQuery("F1"),
    "'F1' in parents and trashed = false and mimeType != 'application/vnd.google-apps.folder' and name contains '.srm'"
  );
  assert.equal(
    C.driveFilesQuery("F1", "o'bom.srm"),
    "'F1' in parents and trashed = false and mimeType != 'application/vnd.google-apps.folder' and name = 'o\\'bom.srm'"
  );
});

test("[D-4] buildMultipartBody: metadata part, then the content part, then the closing boundary", () => {
  const body = C.buildMultipartBody({ name: "a.srm", parents: ["F"] }, '{"x":1}\n', "B0");
  assert.equal(
    body,
    '--B0\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{"name":"a.srm","parents":["F"]}\r\n' +
      '--B0\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{"x":1}\n\r\n--B0--\r\n'
  );
});

test("[D-10] driveErrorKind reads Google's error reasons, in both error shapes, and never throws", () => {
  const legacy = (reason, code = 403) => ({ error: { code, errors: [{ domain: "global", reason }] } });
  const modern = (reason, code = 403) => ({ error: { code, status: "PERMISSION_DENIED", details: [{ "@type": "type.googleapis.com/google.rpc.ErrorInfo", reason }] } });
  assert.equal(C.driveErrorKind(401, null), "expired");
  assert.equal(C.driveErrorKind(403, legacy("insufficientPermissions")), "scope");
  assert.equal(C.driveErrorKind(403, modern("ACCESS_TOKEN_SCOPE_INSUFFICIENT")), "scope");
  assert.equal(C.driveErrorKind(403, legacy("accessNotConfigured")), "api-disabled");
  assert.equal(C.driveErrorKind(403, modern("SERVICE_DISABLED")), "api-disabled");
  assert.equal(C.driveErrorKind(403, legacy("storageQuotaExceeded")), "storage-full");
  assert.equal(C.driveErrorKind(403, legacy("userRateLimitExceeded")), "rate-limit");
  assert.equal(C.driveErrorKind(429, null), "rate-limit");
  assert.equal(C.driveErrorKind(403, legacy("forbidden")), "forbidden");
  assert.equal(C.driveErrorKind(404, legacy("notFound", 404)), "not-found");
  assert.equal(C.driveErrorKind(500, null), "server");
  for (const body of [null, undefined, "x", 42, [], { error: null }, { error: { errors: "x", details: [null, 3] } }]) {
    assert.equal(C.driveErrorKind(403, body), "forbidden", JSON.stringify(body));
  }
});

test("[D-11] driveAppProperties: title, passage, slide count and minutes, each key plus value within 124 UTF-8 bytes", () => {
  const example = C.readSermonText(exampleText()).sermon;
  assert.deepEqual(C.driveAppProperties(example), { title: "Sem área VIP na casa do Rei", passage: "Tiago 2.1-13", slides: "11", minutes: "20" });
  const long = C.driveAppProperties({ title: "ã".repeat(300), passage: "x".repeat(200), slides: [] });
  for (const [key, value] of Object.entries(long)) {
    assert.ok(Buffer.byteLength(key + value) <= 124, key);
  }
  assert.ok(long.title.endsWith("…") && long.title.startsWith("ããã"));
  assert.equal(long.slides, "0");
  assert.equal(long.minutes, "0");
});

test("[D-11] driveFileSummary: the stored summary, else the file name; damaged values become null", () => {
  assert.deepEqual(
    C.driveFileSummary({ name: "o-bom-pastor.srm", appProperties: { title: "O Bom Pastor", passage: "Jo 10", slides: "4", minutes: "22.5" } }),
    { title: "O Bom Pastor", fileName: "o-bom-pastor.srm", passage: "Jo 10", slides: 4, minutes: 22.5 }
  );
  assert.deepEqual(C.driveFileSummary({ name: "antigo.srm" }), { title: "antigo", fileName: "antigo.srm", passage: "", slides: null, minutes: null });
  assert.deepEqual(
    C.driveFileSummary({ name: "x.srm", appProperties: { title: "  ", slides: "2.5", minutes: "-1" } }),
    { title: "x", fileName: "x.srm", passage: "", slides: null, minutes: null }
  );
  for (const file of [null, undefined, 3, {}, { appProperties: null }]) {
    assert.equal(typeof C.driveFileSummary(file).title, "string");
  }
});
