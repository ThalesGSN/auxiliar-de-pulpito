const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");
const { launch, lh, seed, go, openLibrary, sermon, workingCopy, srmFiles, readJson, cleanupTmp, KEYS, PKG } = require("./helpers/electron");

let ctx;
test.afterEach(async () => {
  if (ctx) await ctx.app.close().catch(() => {});
  ctx = null;
  cleanupTmp();
});

const blocker = (app) => lh(app, () => globalThis.__lighthouse.powerBlockerActive());
const presenting = (app) => lh(app, () => globalThis.__lighthouse.presentationActive());

// ---------------------------------------------------------------------------
// Window security
// ---------------------------------------------------------------------------

test("the page runs at app://lighthouse with context isolation: no require, no process, only window.lighthouseDesktop", async () => {
  ctx = await launch();
  const { win } = ctx;
  expect(win.url()).toMatch(/^app:\/\/lighthouse\/index\.html/);
  const probe = await win.evaluate(() => ({
    require: typeof window.require,
    process: typeof window.process,
    module: typeof window.module,
    Buffer: typeof window.Buffer,
    desktop: typeof window.lighthouseDesktop,
    ipc: window.lighthouseDesktop && "ipcRenderer" in window.lighthouseDesktop,
    version: window.lighthouseDesktop && window.lighthouseDesktop.version,
    platform: window.lighthouseDesktop && window.lighthouseDesktop.platform,
  }));
  expect(probe).toEqual({
    require: "undefined",
    process: "undefined",
    module: "undefined",
    Buffer: "undefined",
    desktop: "object",
    ipc: false,
    version: PKG.version,
    platform: process.platform,
  });
});

test("navigation away from the app and new windows are blocked", async () => {
  ctx = await launch();
  const { app, win } = ctx;
  await win.evaluate(() => {
    location.href = "https://example.com/";
  });
  await win.waitForTimeout(800);
  expect(win.url()).toMatch(/^app:\/\/lighthouse\//);
  const opened = await win.evaluate(() => window.open("https://example.com/") === null);
  expect(opened).toBe(true);
  await win.waitForTimeout(300);
  expect(app.windows()).toHaveLength(1);
  const external = await lh(app, () => globalThis.__lighthouse.opened);
  expect(external, "a non-allow-listed URL is not handed to the OS either").not.toContain("https://example.com/");
});

test("the CSP header drops 'unsafe-inline' for scripts: an injected inline script does not run", async () => {
  ctx = await launch();
  const { win } = ctx;
  const ran = await win.evaluate(async () => {
    window.__injected = false;
    const s = document.createElement("script");
    s.textContent = "window.__injected = true;";
    document.head.append(s);
    await new Promise((r) => setTimeout(r, 100));
    return window.__injected;
  });
  expect(ran).toBe(false);
  await expect(win.locator("#stage")).toBeVisible(); // the app's own scripts did run
});

// ---------------------------------------------------------------------------
// Presentation: power blocker and DND tip
// ---------------------------------------------------------------------------

test("starting a presentation activates the power blocker; leaving the presenter releases it", async () => {
  ctx = await launch();
  const { app, win } = ctx;
  await seed(win, workingCopy(sermon()));
  expect(await blocker(app)).toBe(false);
  await win.locator("#btnStart").click();
  await expect(win.locator("#count")).toHaveText(/^1 \/ \d+$/);
  await expect.poll(() => blocker(app)).toBe(true);
  await expect.poll(() => presenting(app)).toBe(true);
  await go(win, "#/editar");
  await expect(win.locator("body")).toHaveAttribute("data-view", "editor");
  await expect.poll(() => blocker(app)).toBe(false);
  await expect.poll(() => presenting(app)).toBe(false);
});

test("in tip mode the DND tip shows on the presenter cover once and stays dismissed after a relaunch", async () => {
  ctx = await launch();
  const { win, docs, userData } = ctx;
  await seed(win, workingCopy(sermon()));
  await expect(win.locator("#desktopDndTip")).toBeVisible();
  await win.locator("#btnDndTipDismiss").click();
  await expect(win.locator("#desktopDndTip")).toBeHidden();
  await ctx.app.close();
  ctx = await launch({ docs, userData });
  await expect(ctx.win.locator("#stage")).toBeVisible();
  await expect(ctx.win.locator("#desktopDndTip")).toBeHidden();
});

// ---------------------------------------------------------------------------
// Version and updates
// ---------------------------------------------------------------------------

test("the app version is shown in the library panel", async () => {
  ctx = await launch();
  const { win } = ctx;
  await openLibrary(win);
  await expect(win.locator("#desktopVersion")).toBeVisible();
  await expect(win.locator("#desktopVersion")).toContainText(PKG.version);
});

test("an available update shows a non-modal banner with the version; held back while presenting", async () => {
  ctx = await launch();
  const { app, win } = ctx;
  await seed(win, workingCopy(sermon()));
  await win.locator("#btnStart").click();
  await expect.poll(() => presenting(app)).toBe(true);
  await lh(app, () => globalThis.__lighthouse.emitUpdate("update-available", { version: "9.9.9" }));
  await win.waitForTimeout(500);
  await expect(win.locator("#desktopUpdateBanner")).toBeHidden();
  await go(win, "#/editar");
  await expect.poll(() => presenting(app)).toBe(false);
  await expect(win.locator("#desktopUpdateBanner")).toBeVisible();
  await expect(win.locator("#desktopUpdateText")).toContainText("9.9.9");
  const install = process.platform === "win32";
  await expect(win.locator(install ? "#btnUpdateDownload" : "#btnUpdateOpenPage")).toBeVisible();
  await expect(win.locator(install ? "#btnUpdateOpenPage" : "#btnUpdateDownload")).toBeHidden();
  await expect(win.locator("#btnUpdateLater")).toBeVisible();
  if (!install) {
    await win.locator("#btnUpdateOpenPage").click();
    await expect.poll(() => lh(app, () => globalThis.__lighthouse.opened)).toContain("https://github.com/ThalesGSN/lighthouse-app/releases/latest");
  }
  await win.locator("#btnUpdateLater").click();
  await expect(win.locator("#desktopUpdateBanner")).toBeHidden();
});

// ---------------------------------------------------------------------------
// Migration from Electron's localStorage
// ---------------------------------------------------------------------------

test("a localStorage library is offered for import; importing writes the files once", async () => {
  ctx = await launch();
  const { win, root, docs, userData } = ctx;
  const a = sermon({ id: "mig-a", title: "Migrado A" });
  const b = sermon({ id: "mig-b", title: "Migrado B" });
  await seed(win, {
    [KEYS.library]: {
      version: 1,
      entries: [
        { id: "mig-a", name: "Migrado A", savedAt: "2026-02-02T10:00:00.000Z", sermon: a },
        { id: "mig-b", name: "Migrado B", savedAt: "2026-02-01T10:00:00.000Z", sermon: b },
      ],
    },
  });
  await openLibrary(win);
  await expect(win.locator("#desktopMigrate")).toBeVisible();
  await expect(win.locator("#btnDesktopMigrate")).toContainText("2");
  await win.locator("#btnDesktopMigrate").click();
  await expect.poll(() => srmFiles(root)).toEqual(["Migrado A.srm", "Migrado B.srm"]);
  expect(readJson(path.join(root, "Migrado A.srm")).id).toBe("mig-a");
  await expect(win.locator("#desktopMigrate")).toBeHidden();
  await expect(win.locator('#libraryList li.lib-card[data-key="Migrado A.srm"]')).toBeVisible();

  await ctx.app.close();
  ctx = await launch({ docs, userData });
  await openLibrary(ctx.win);
  await expect(ctx.win.locator("#libraryList li.lib-card")).toHaveCount(2);
  await expect(ctx.win.locator("#desktopMigrate"), "not offered again").toBeHidden();
  expect(srmFiles(root)).toEqual(["Migrado A.srm", "Migrado B.srm"]);
});

test("no offer when the localStorage library is empty", async () => {
  ctx = await launch();
  const { win } = ctx;
  await openLibrary(win);
  await expect(win.locator("#desktopMigrate")).toBeHidden();
  expect(fs.existsSync(ctx.root)).toBe(true);
});

test("the room for the macOS traffic lights goes away in full screen, also after a reload; other systems never have it", async () => {
  const { app, win } = await launch();
  const classes = () => win.evaluate(() => [...document.documentElement.classList].filter((name) => name.startsWith("mac-")));
  if (process.platform !== "darwin") {
    expect(await classes()).toEqual([]);
    await app.close();
    return;
  }
  await expect.poll(classes).toEqual(["mac-titlebar"]);
  await lh(app, ({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setFullScreen(true));
  await expect.poll(classes).toEqual(["mac-titlebar", "mac-fullscreen"]);
  await win.reload();
  await expect.poll(classes).toEqual(["mac-titlebar", "mac-fullscreen"]);
  await lh(app, ({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setFullScreen(false));
  await expect.poll(classes).toEqual(["mac-titlebar"]);
  await app.close();
});
