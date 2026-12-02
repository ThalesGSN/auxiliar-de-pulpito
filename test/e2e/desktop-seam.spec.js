const { test, expect } = require("@playwright/test");
const { openApp, go, trackErrors, libMenu } = require("./helpers/app");
const { sermon } = require("./helpers/sermons");

// The desktop build (test/desktop/CONTRACT.md) adds hidden markup to app/index.html and branches on
// window.lighthouseDesktop. On the web nothing of it may show or change.

const NOTICE =
  "Atenção: os sermões salvos aqui ficam guardados apenas neste navegador, neste aparelho. Eles não são permanentes: limpar os dados de navegação, usar uma janela privada (anônima) ou trocar de navegador ou de aparelho pode apagá-los. Para não perder nada, use “Salvar arquivo no computador” e guarde os arquivos em uma pasta fácil de encontrar.";
const EDITOR_NOTICE = "Os dados ficam apenas neste navegador. Use “Salvar arquivo” para guardar uma cópia segura no seu computador.";

const DESKTOP_ONLY = ["#desktopFolderNotice", "#desktopFolderError", "#desktopMigrate", "#desktopUpdateBanner", "#desktopDndTip", "#desktopVersion"];
const DESKTOP_CONTROLS = ["#desktopFolderPath", "#btnOpenFolder", "#btnFolderRetry", "#btnDesktopMigrate", "#desktopUpdateText", "#btnUpdateDownload", "#btnUpdateOpenPage", "#btnUpdateLater", "#btnUpdateInstall", "#btnDndTipDismiss"];

test("[desktop-seam] the desktop-only elements are in the web page, hidden by the hidden attribute", { tag: ["@mobile"] }, async ({ page }) => {
  const errors = trackErrors(page);
  await openApp(page, { hash: "#/biblioteca" });
  await expect(page.locator("#libraryPanel")).toBeVisible();
  for (const id of DESKTOP_ONLY) {
    await expect(page.locator(id), id).toHaveCount(1);
    await expect(page.locator(id), id).toHaveJSProperty("hidden", true);
    await expect(page.locator(id), id).toBeHidden();
  }
  for (const id of DESKTOP_CONTROLS) {
    await expect(page.locator(id), id).toHaveCount(1);
    await expect(page.locator(id), id).toBeHidden();
  }
  errors.assertNone();
});

test("[desktop-seam] window.lighthouseDesktop is undefined and the browser storage warnings show as before", async ({ page }) => {
  await openApp(page, { sermon: sermon(), hash: "#/biblioteca" });
  expect(await page.evaluate(() => typeof window.lighthouseDesktop)).toBe("undefined");
  await libMenu(page, "#miSaveLibrary");
  await expect(page.locator("#storageNotice")).toBeVisible();
  await expect(page.locator("#storageNotice")).toHaveText(NOTICE);
  await page.locator("#btnLibSaveCancel").click();
  await go(page, "#/editar");
  await expect(page.locator("#editorStorageNotice")).toBeVisible();
  await expect(page.locator("#editorStorageNotice")).toHaveText(EDITOR_NOTICE);
  // the presenter cover shows no DND tip, before or after Start
  await go(page, "#/");
  await expect(page.locator("#desktopDndTip")).toBeHidden();
  await page.locator("#btnStart").click();
  await expect(page.locator("#desktopDndTip")).toBeHidden();
  await expect(page.locator("#desktopUpdateBanner")).toBeHidden();
});

test("[desktop-seam] the web still uses the file input and the download link for files", async ({ page }) => {
  await openApp(page, { sermon: sermon({ id: "web-file", title: "Arquivo web" }), hash: "#/biblioteca" });
  await page.locator("#btnLibMenu").click();
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator("#miOpenComputer").click()]);
  expect(chooser.isMultiple()).toBe(false);
  const [download] = await Promise.all([page.waitForEvent("download"), libMenu(page, "#miSaveFile")]);
  expect(download.suggestedFilename()).toBe("arquivo-web.srm");
});

test("[desktop-seam] the web page makes no new requests: only the page, its manifest, worker, icons and fonts", async ({ page }) => {
  const ORIGIN = "http://127.0.0.1:4173/";
  const urls = [];
  page.on("request", (r) => urls.push(r.url()));
  await openApp(page, { sermon: sermon(), hash: "#/biblioteca" });
  await go(page, "#/editar");
  await expect(page.locator("body")).toHaveAttribute("data-view", "editor");
  await go(page, "#/");
  await page.locator("#btnStart").click();
  await page.waitForLoadState("networkidle");
  const PWA = /^app\/(index\.html|manifest\.webmanifest|sw\.js|css\/index\.css|js\/[a-z0-9\/.-]+\.js|i18n\/(en|pt-BR)\.json|assets\/examples\/(en|pt-BR)\.json|icons\/icon-[a-z0-9-]+\.png|fonts\/opendyslexic-(400|700)\.woff2)$/;
  const offenders = urls.filter((u) => !/^(data|blob|about):/.test(u) && !(u.startsWith(ORIGIN) && PWA.test(u.slice(ORIGIN.length).split(/[?#]/)[0])));
  expect(offenders).toEqual([]);
});
