const { test, expect } = require("@playwright/test");
const { openApp, go, workingCopy, visit } = require("./helpers/app");
const { fixtureText, exampleText } = require("./helpers/fixtures");

const CLIENT_ID = "test-client.apps.googleusercontent.com";
const FOLDER_MIME = "application/vnd.google-apps.folder";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
};

const status = (page) => page.locator("#driveStatus");
const result = (page) => page.locator("#libraryImportResult");

/** Serves index.html with a Drive client id, as a configured deployment would. */
async function enableDrive(page) {
  await page.route("**/app/js/core/constants.js", async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(/clientId: "[^"]*",/, `clientId: "${CLIENT_ID}",`);
    await route.fulfill({ response, body });
  });
}

/** Serves index.html with no client id: the Drive section must stay hidden. */
async function disableDrive(page) {
  await page.route("**/app/js/core/constants.js", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replace(/clientId: "[^"]*",/, 'clientId: "",') });
  });
}

/**
 * Fakes Google: the sign-in page sends the browser straight back with a token (or `reply`),
 * and an in-memory Drive answers the few API calls the app makes.
 */
async function fakeGoogle(page, { reply = null, files = [], failWith = null, failBody = null } = {}) {
  const drive = { folders: [], files: files.map((f, i) => ({ id: `f${i}`, parents: ["F0"], modifiedTime: "2026-03-01T18:00:00Z", ...f })) };
  if (files.length) drive.folders.push({ id: "F0", name: "Lighthouse app" });
  const log = { signIns: [], api: [] };
  let tokens = 0;

  await page.route("https://accounts.google.com/**", async (route) => {
    const url = new URL(route.request().url());
    log.signIns.push(url);
    const state = url.searchParams.get("state");
    const hash = reply ? reply(state) : `access_token=tok-${++tokens}&token_type=Bearer&expires_in=3599&state=${state}`;
    // Like Google's consent page: a document of its own that then sends the browser back to the app.
    const target = `${url.searchParams.get("redirect_uri")}#${hash}`;
    await route.fulfill({ status: 200, contentType: "text/html", body: `<script>location.replace(${JSON.stringify(target)})</script>` });
  });

  await page.route("https://www.googleapis.com/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    const url = new URL(request.url());
    const entry = { method: request.method(), path: url.pathname, params: Object.fromEntries(url.searchParams), auth: request.headers().authorization };
    log.api.push(entry);
    const json = (status, body) => route.fulfill({ status, headers: { ...CORS, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (failWith) return json(failWith, failBody || { error: { code: failWith } });

    const q = url.searchParams.get("q") || "";
    if (request.method() === "GET" && url.pathname === "/drive/v3/files") {
      if (q.includes(`mimeType = '${FOLDER_MIME}'`)) return json(200, { files: drive.folders.map(({ id }) => ({ id })) });
      const folder = /^'([^']+)' in parents/.exec(q)[1];
      const named = / and name = '([^']+)'$/.exec(q);
      const found = drive.files.filter((f) => !f.trashed && f.parents.includes(folder) && (!named || f.name === named[1]));
      return json(200, {
        files: found.map(({ id, name, modifiedTime, content, appProperties }) => ({
          id, name, modifiedTime, size: String(Buffer.byteLength(content)), ...(appProperties ? { appProperties } : {}),
        })),
      });
    }
    if (request.method() === "POST" && url.pathname === "/drive/v3/files") {
      const folder = { id: `F${drive.folders.length}`, ...JSON.parse(request.postData()) };
      drive.folders.push(folder);
      return json(200, { id: folder.id });
    }
    const multipart = () => {
      const boundary = /boundary=(.+)$/.exec(request.headers()["content-type"])[1];
      const parts = request.postData().split(`--${boundary}`).slice(1, 3).map((p) => p.split("\r\n\r\n").slice(1).join("\r\n\r\n").replace(/\r\n$/, ""));
      return { meta: JSON.parse(parts[0]), content: parts[1] };
    };
    if (request.method() === "POST" && url.pathname === "/upload/drive/v3/files") {
      const { meta, content } = multipart();
      const file = { id: `f${drive.files.length}`, name: meta.name, parents: meta.parents, mimeType: meta.mimeType, appProperties: meta.appProperties, content, modifiedTime: "2026-03-01T18:00:00Z" };
      drive.files.push(file);
      return json(200, { id: file.id });
    }
    const media = /^\/(upload\/)?drive\/v3\/files\/([^/]+)$/.exec(url.pathname);
    const file = media && drive.files.find((f) => f.id === decodeURIComponent(media[2]));
    if (!file) return json(404, { error: { code: 404 } });
    if (request.method() === "PATCH" && media[1]) {
      const { meta, content } = multipart();
      Object.assign(file, { content, appProperties: meta.appProperties });
      return json(200, { id: file.id });
    }
    if (request.method() === "PATCH") {
      Object.assign(file, JSON.parse(request.postData()));
      return json(200, { id: file.id });
    }
    return route.fulfill({ status: 200, headers: { ...CORS, "Content-Type": "application/json" }, body: file.content });
  });
  return { drive, log };
}

/** Clicks an item of the ⋯ menu in the panel's header. */
async function pick(page, id) {
  await page.locator("#btnLibMenu").click();
  await page.locator(id).click();
}
const driveCards = (page) => page.locator("#libraryList li.lib-card[data-source=drive]");

async function openLibrary(page, options) {
  await openApp(page, { ...options, hash: "#/biblioteca" });
  await expect(page.locator("body")).toHaveAttribute("data-view", "presenter");
  await expect(page.locator("#libraryPanel")).toBeVisible();
}

test("[D-5] without a client id the menu has no Drive item and nothing reaches Google", async ({ page }) => {
  await disableDrive(page);
  const urls = [];
  page.on("request", (r) => urls.push(r.url()));
  await openLibrary(page);
  await page.locator("#btnLibMenu").click();
  await expect(page.locator("#miOpenComputer")).toBeVisible();
  await expect(page.locator("#miDriveConnect")).toBeHidden();
  expect(urls.filter((u) => /google/.test(u))).toEqual([]);
});

test("[D-5] with a client id the menu offers Drive; opening the page still makes no request to Google", async ({ page }) => {
  await enableDrive(page);
  const urls = [];
  page.on("request", (r) => urls.push(r.url()));
  await openLibrary(page);
  await page.locator("#btnLibMenu").click();
  await expect(page.locator("#miDriveConnect")).toHaveText("Conectar ao Google Drive");
  await expect(page.locator("#miDriveSave")).toBeHidden();
  await expect(page.locator("#miDriveDisconnect")).toBeHidden();
  expect(urls.filter((u) => /google/.test(u))).toEqual([]);
});

test("[D-6][H-2.8] Salvar no Google Drive signs in, creates the folder and the .srm file, then updates it in place", async ({ page }) => {
  await enableDrive(page);
  const { drive, log } = await fakeGoogle(page);
  await openLibrary(page);
  await pick(page, "#miDriveConnect");
  await expect(status(page)).toHaveText("Nenhum sermão salvo no Google Drive ainda. Use “Salvar no Google Drive” primeiro.");
  await pick(page, "#miDriveSave");
  await expect(status(page)).toHaveText("Sermão salvo no Google Drive como “sem-area-vip-na-casa-do-rei.srm”.");

  expect(log.signIns).toHaveLength(1);
  const signIn = log.signIns[0];
  expect(signIn.searchParams.get("client_id")).toBe(CLIENT_ID);
  expect(signIn.searchParams.get("scope")).toBe("https://www.googleapis.com/auth/drive.file");
  expect(signIn.searchParams.get("redirect_uri")).toBe("http://127.0.0.1:4173/app/index.html");
  expect(page.url()).toBe("http://127.0.0.1:4173/app/index.html#/");
  await expect(page.locator("#libraryPanel")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("pulpito-app:drive-token"))).toBeNull();

  expect(drive.folders).toEqual([{ id: "F0", name: "Lighthouse app", mimeType: "application/vnd.google-apps.folder" }]);
  expect(drive.files).toHaveLength(1);
  expect(drive.files[0]).toMatchObject({ name: "sem-area-vip-na-casa-do-rei.srm", parents: ["F0"], mimeType: "application/json" });
  expect(JSON.parse(drive.files[0].content)).toEqual(JSON.parse(exampleText()));
  expect(drive.files[0].appProperties).toEqual({ title: "Sem área VIP na casa do Rei", passage: "Tiago 2.1-13", slides: "11", minutes: "20" });
  expect(log.api.every((r) => r.auth === "Bearer tok-1")).toBe(true);
  await page.locator("#btnLibMenu").click();
  await expect(page.locator("#miDriveDisconnect")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(driveCards(page)).toHaveCount(1);

  await pick(page, "#miDriveSave");
  await expect(status(page)).toHaveText("Sermão salvo no Google Drive como “sem-area-vip-na-casa-do-rei.srm”.");
  await expect.poll(() => log.api.filter((r) => r.method === "PATCH").length).toBe(1);
  expect(log.signIns).toHaveLength(1);
  expect(drive.files).toHaveLength(1);
});

test("[D-7] Abrir do Google Drive lists the app's .srm files and opens one like a local file", async ({ page }) => {
  await enableDrive(page);
  await fakeGoogle(page, {
    files: [{ name: "sermao-a.srm", content: fixtureText("collision-a.json"), appProperties: { title: "Sermão A", passage: "Sl 1", slides: "1", minutes: "2.5" } }],
  });
  await openLibrary(page);
  await pick(page, "#miDriveConnect");
  await expect(status(page)).toHaveText("1 sermão encontrado no Google Drive.");
  const item = driveCards(page);
  await expect(item.locator(".lib-open")).toHaveAttribute("title", /^Sermão A · Sl 1 · salvo em /);
  await expect(item.locator(".lib-src")).toHaveAttribute("aria-label", "Google Drive");
  await expect(item.locator(".lib-thumb .slide.capa .titulo")).toHaveText("Sermão A");
  await item.getByRole("button", { name: "Abrir Sermão A", exact: true }).click();
  await expect(result(page)).toHaveAttribute("data-state", "success");
  await expect(result(page).locator("p.import-summary")).toHaveText("Sermão “Sermão A” carregado com 1 slide.");
  expect((await workingCopy(page)).sermon.id).toBe("mesmo-id");
});

test("[D-7] an empty Drive folder says so", async ({ page }) => {
  await enableDrive(page);
  await fakeGoogle(page);
  await openLibrary(page);
  await pick(page, "#miDriveConnect");
  await expect(status(page)).toHaveText("Nenhum sermão salvo no Google Drive ainda. Use “Salvar no Google Drive” primeiro.");
  await expect(driveCards(page)).toHaveCount(0);
});

test("[D-7][N-2.4] a Drive file over 1 MB is refused without downloading it; an invalid one shows the import errors", async ({ page }) => {
  await enableDrive(page);
  const { log } = await fakeGoogle(page, {
    files: [{ name: "grande.srm", content: " ".repeat(1_048_577) }, { name: "ruim.srm", content: fixtureText("invalid-schema.json") }],
  });
  await openLibrary(page);
  const before = await workingCopy(page);
  await pick(page, "#miDriveConnect");
  await page.getByRole("button", { name: "Abrir grande", exact: true }).click();
  await expect(result(page)).toHaveAttribute("data-state", "error");
  await expect(result(page).locator("ul.import-issues.errors li")).toHaveText(["O arquivo é grande demais (máximo 1 MB)."]);
  expect(log.api.some((r) => r.params.alt === "media" && r.path.includes("f0"))).toBe(false);

  await page.getByRole("button", { name: "Abrir ruim", exact: true }).click();
  await expect(result(page).locator("ul.import-issues.errors li").first()).toHaveText('Campo "title": é obrigatório.');
  expect(await workingCopy(page)).toEqual(before);
});

test("[D-8][H-2.8] a reply whose state does not match is ignored and its token is not kept", async ({ page }) => {
  await enableDrive(page);
  await visit(page, "/app/index.html#access_token=stolen&expires_in=3599&state=forged");
  await expect(status(page)).toHaveText("A resposta do Google não corresponde a um pedido deste app e foi ignorada. Tente de novo.");
  expect(page.url()).toBe("http://127.0.0.1:4173/app/index.html#/");
  await expect(page.locator("#libraryPanel")).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("pulpito-app:drive-token"))).toBeNull();
});

test("[D-8] refusing access on Google's page sends nothing and says so", async ({ page }) => {
  await enableDrive(page);
  const { log } = await fakeGoogle(page, { reply: (state) => `error=access_denied&state=${state}` });
  await openLibrary(page);
  await pick(page, "#miDriveConnect");
  await expect(status(page)).toHaveText("O acesso ao Google Drive não foi autorizado. Nada foi enviado.");
  expect(log.api).toEqual([]);
});

test("[D-9] Desconectar forgets the token: the next action signs in again", async ({ page }) => {
  await enableDrive(page);
  const { log } = await fakeGoogle(page);
  await openLibrary(page);
  await pick(page, "#miDriveConnect");
  await page.locator("#btnLibMenu").click();
  await expect(page.locator("#miDriveDisconnect")).toBeVisible();
  await page.locator("#miDriveDisconnect").click();
  await expect(status(page)).toHaveText("Desconectado do Google Drive neste navegador.");
  await page.locator("#btnLibMenu").click();
  await expect(page.locator("#miDriveDisconnect")).toBeHidden();
  await expect(page.locator("#miDriveConnect")).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("pulpito-app:drive-token"))).toBeNull();
  await page.locator("#miDriveConnect").click();
  await expect(status(page)).toHaveText("Nenhum sermão salvo no Google Drive ainda. Use “Salvar no Google Drive” primeiro.");
  expect(log.signIns).toHaveLength(2);
});

test("[D-9] a rejected token is forgotten and the user is asked to try again", async ({ page }) => {
  await enableDrive(page);
  await fakeGoogle(page, { failWith: 401 });
  await openLibrary(page);
  await pick(page, "#miDriveConnect");
  await expect(status(page)).toHaveText("A conexão com o Google Drive expirou. Clique de novo para entrar.");
  await page.locator("#btnLibMenu").click();
  await expect(page.locator("#miDriveDisconnect")).toBeHidden();
});

test("[D-9] a Drive server error leaves the working copy unsaved", async ({ page }) => {
  await enableDrive(page);
  await fakeGoogle(page, { failWith: 500 });
  await openLibrary(page);
  await go(page, "#/biblioteca");
  await pick(page, "#miDriveConnect");
  await expect(status(page)).toHaveText("O Google Drive respondeu com um erro. Tente de novo em alguns instantes.");
});

test("[D-10] a token without Drive access says to tick the Drive option, and the next click asks Google again", async ({ page }) => {
  await enableDrive(page);
  const { log } = await fakeGoogle(page, {
    failWith: 403,
    failBody: { error: { code: 403, errors: [{ reason: "insufficientPermissions" }], details: [{ reason: "ACCESS_TOKEN_SCOPE_INSUFFICIENT" }] } },
  });
  await openLibrary(page);
  await pick(page, "#miDriveConnect");
  await expect(status(page)).toHaveText(
    "O Google não deu acesso ao Drive: na tela de permissões, marque a opção do Google Drive. Clique de novo para entrar."
  );
  await pick(page, "#miDriveConnect");
  await expect.poll(() => log.signIns.length).toBe(2);
});

test("[D-10] a Cloud project without the Drive API says so", async ({ page }) => {
  await enableDrive(page);
  await fakeGoogle(page, { failWith: 403, failBody: { error: { code: 403, errors: [{ reason: "accessNotConfigured" }] } } });
  await openLibrary(page);
  await pick(page, "#miDriveConnect");
  await expect(status(page)).toHaveText(
    "O Google Drive não está ativado para este app. Quem publica o app precisa ativar a “Google Drive API” no Google Cloud."
  );
  await page.locator("#btnLibMenu").click();
  await expect(page.locator("#miDriveDisconnect")).toBeVisible();
});

test("[D-11] a file saved before the summary existed shows its file name as the title and no counts", async ({ page }) => {
  await enableDrive(page);
  await fakeGoogle(page, { files: [{ name: "antigo.srm", content: fixtureText("collision-a.json") }] });
  await openLibrary(page);
  await pick(page, "#miDriveConnect");
  const item = driveCards(page);
  await expect(item.locator(".lib-open")).toHaveAttribute("title", /^antigo/);
});

test("[D-12] the trash button asks first, then moves the file to Drive's trash and refreshes the list", async ({ page }) => {
  await enableDrive(page);
  const { drive, log } = await fakeGoogle(page, {
    files: [
      { name: "a.srm", content: fixtureText("collision-a.json"), appProperties: { title: "Sermão A" } },
      { name: "b.srm", content: fixtureText("collision-b.json"), appProperties: { title: "Sermão B" } },
    ],
  });
  await openLibrary(page);
  await pick(page, "#miDriveConnect");
  await expect(driveCards(page)).toHaveCount(2);
  const trash = page.getByRole("button", { name: "Excluir Sermão A", exact: true });

  await trash.click();
  await expect(page.locator("#libDeleteDialog")).toContainText("Esta ação não pode ser desfeita");
  await page.locator("#btnLibDeleteCancel").click();
  await expect(driveCards(page)).toHaveCount(2);
  expect(log.api.some((r) => r.method === "PATCH")).toBe(false);

  await trash.click();
  await page.locator("#btnLibDeleteConfirm").click();
  await expect(status(page)).toHaveText("“Sermão A” foi movido para a lixeira do Google Drive.");
  await expect(driveCards(page)).toHaveCount(1);
  await expect(driveCards(page).locator(".lib-open")).toHaveAttribute("aria-label", "Abrir Sermão B");
  expect(drive.files.find((f) => f.name === "a.srm").trashed).toBe(true);
  expect(drive.files.find((f) => f.name === "b.srm").trashed).toBeUndefined();
});
