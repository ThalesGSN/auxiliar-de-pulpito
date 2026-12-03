const { test, expect } = require("@playwright/test");
const { openApp, readKey, trackErrors, go, T0, reload, visit } = require("./helpers/app");
const { fixtureJson } = require("./helpers/fixtures");
const { sessionState } = require("./helpers/sermons");

const count = (page) => page.locator("#count");
const timerSermon = fixtureJson("timer-sermon.json");
const toSeconds = (text) => text.split(":").map(Number).reduce((acc, n) => acc * 60 + n, 0);

test("[R-8.3][R-8.4] pulpito:<id> holds i, started, acc, runSince, mark, sAcc and pinned; a reload resumes the same slide", async ({ page }) => {
  await openApp(page, { sermon: timerSermon, clock: true });
  const S = T0 + 10_000;
  await page.keyboard.press("ArrowRight");
  await page.clock.runFor(3000);
  await page.keyboard.press("ArrowRight");
  await expect(count(page)).toHaveText("2 / 5");

  const stored = await readKey(page, "pulpito:timer-teste");
  expect(Object.keys(stored).sort()).toEqual(["acc", "i", "mark", "pinned", "runSince", "sAcc", "started"]);
  expect(stored).toEqual({ i: 2, started: true, acc: 0, runSince: S, mark: S + 3000, sAcc: { 0: 0, 1: 3000 }, pinned: false });

  await page.keyboard.press("t");
  expect(await readKey(page, "pulpito:timer-teste")).toMatchObject({ runSince: null, acc: 3000, i: 2, started: true });

  await reload(page);
  await expect(count(page)).toHaveText("2 / 5");
  await expect(page.locator("#slideTimer")).toHaveText("00:30");
});

test("[R-8.4] a running timer keeps counting through a reload (wall-clock based)", async ({ page }) => {
  const now = Date.now();
  await openApp(page, {
    seed: { "pulpito:sermao-exemplo": sessionState({ i: 2, started: true, runSince: now - 125_000, mark: now - 125_000 }) },
  });
  await expect(count(page)).toHaveText("2 / 10");
  await expect.poll(async () => toSeconds(await page.locator("#timer").textContent())).toBeGreaterThanOrEqual(125);
  await expect.poll(async () => toSeconds(await page.locator("#timer").textContent())).toBeLessThan(130);
});

test("[R-8.3][R-8.4] a paused session resumes paused, with the accumulated time", async ({ page }) => {
  await openApp(page, {
    seed: { "pulpito:sermao-exemplo": sessionState({ i: 3, started: true, acc: 61_000, runSince: null, mark: null, sAcc: { 1: 1000 } }) },
  });
  await expect(count(page)).toHaveText("3 / 10");
  await expect(page.locator("#timer")).toHaveText("01:01");
  await expect(page.locator("#timer")).toHaveClass(/paused/);
});

test("[R-8.1][R-8.2] Start requests full screen and the wake lock; becoming visible again requests the wake lock again", async ({ page }) => {
  await page.addInitScript(() => {
    window.__calls = { fullscreen: 0, wakeLock: 0 };
    Element.prototype.requestFullscreen = function () {
      window.__calls.fullscreen += 1;
      return Promise.resolve();
    };
    Object.defineProperty(navigator, "wakeLock", {
      configurable: true,
      value: {
        request() {
          window.__calls.wakeLock += 1;
          return Promise.resolve({ release() {}, addEventListener() {} });
        },
      },
    });
  });
  await openApp(page);
  await page.locator("#btnStart").click();
  await expect(count(page)).toHaveText("1 / 10");
  const afterStart = await page.evaluate(() => ({ ...window.__calls }));
  expect(afterStart.fullscreen).toBeGreaterThanOrEqual(1);
  expect(afterStart.wakeLock).toBeGreaterThanOrEqual(1);

  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => page.evaluate(() => window.__calls.wakeLock)).toBeGreaterThan(afterStart.wakeLock);
});

test("[R-8.1][R-8.2] the wake lock is not requested on visibility change before the session has started", async ({ page }) => {
  await page.addInitScript(() => {
    window.__wl = 0;
    Object.defineProperty(navigator, "wakeLock", {
      configurable: true,
      value: { request() { window.__wl += 1; return Promise.resolve({ release() {} }); } },
    });
  });
  await openApp(page);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.locator("#btnStart")).toHaveText("Start");
  expect(await page.evaluate(() => window.__wl)).toBe(0);
});

test("[R-8.6][R-8.1][R-8.2] full screen and wake lock failures are silent: navigation keeps working", async ({ page }) => {
  const errors = trackErrors(page);
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = () => {
      throw new Error("fullscreen blocked");
    };
    Object.defineProperty(navigator, "wakeLock", {
      configurable: true,
      value: { request: () => Promise.reject(new Error("wake lock denied")) },
    });
  });
  await openApp(page);
  await page.locator("#btnStart").click();
  await expect(count(page)).toHaveText("1 / 10");
  await page.keyboard.press("ArrowRight");
  await expect(count(page)).toHaveText("2 / 10");
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.keyboard.press("ArrowRight");
  await expect(count(page)).toHaveText("3 / 10");
  errors.assertNone();
});

test("[R-8.6][N-12.3] with a localStorage getter that throws, the app loads, the presenter works and the storage warnings show", async ({ page }) => {
  const errors = trackErrors(page);
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new DOMException("The operation is insecure.", "SecurityError");
      },
    });
  });
  await visit(page, "/app/index.html");
  await expect(page.locator("#stage .capa h1.titulo")).toHaveText("Sem área VIP na casa do Rei");
  await page.locator("#btnStart").click();
  await expect(count(page)).toHaveText("1 / 10");
  await page.keyboard.press("ArrowRight");
  await expect(count(page)).toHaveText("2 / 10");

  const message =
    "O armazenamento deste navegador está indisponível (por exemplo, em uma janela privada). Nada será guardado depois que a página for fechada: use “Salvar arquivo” para não perder o trabalho.";
  await go(page, "#/biblioteca");
  await expect(page.locator("#storageUnavailable")).toBeVisible();
  await expect(page.locator("#storageUnavailable")).toHaveText(message);
  await expect(page.locator("#storageUnavailable")).toHaveAttribute("role", "alert");
  await go(page, "#/editar");
  await expect(page.locator("#editorStorageUnavailable")).toBeVisible();
  await expect(page.locator("#editorStorageUnavailable")).toHaveText(message);
  await expect(page.locator("#editorStorageUnavailable")).toHaveAttribute("role", "alert");
  await go(page, "#/");
  await expect(count(page)).toHaveText("2 / 10");
  errors.assertNone();
});

test("[N-12.3] with working storage the unavailable warnings are hidden", async ({ page }) => {
  await openApp(page);
  await go(page, "#/biblioteca");
  await expect(page.locator("#storageUnavailable")).toBeAttached();
  await expect(page.locator("#storageUnavailable")).toBeHidden();
  await go(page, "#/editar");
  await expect(page.locator("#editorStorageUnavailable")).toBeAttached();
  await expect(page.locator("#editorStorageUnavailable")).toBeHidden();
});
