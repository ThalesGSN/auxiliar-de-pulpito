const { test, expect } = require("@playwright/test");
const { openApp, reload } = require("./helpers/app");

const KEY = "pulpito-app:download-hint";

test("the web app offers the desktop app and links to the latest release", async ({ page }) => {
  await openApp(page, { hintAllowed: true });
  const hint = page.locator("#downloadHint");
  await expect(hint).toBeVisible();
  await expect(page.locator("#downloadHintLink")).toHaveAttribute("href", "https://github.com/ThalesGSN/lighthouse-app/releases/latest");
});

test("closing it once brings it back on the next visit", async ({ page }) => {
  await openApp(page, { hintAllowed: true });
  await page.locator("#btnDownloadHintOnce").click();
  await expect(page.locator("#downloadHint")).toBeHidden();
  expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBeNull();
  await reload(page);
  await expect(page.locator("#downloadHint")).toBeVisible();
});

test("closing it forever keeps it away", async ({ page }) => {
  await openApp(page, { hintAllowed: true });
  await page.locator("#btnDownloadHintForever").click();
  await expect(page.locator("#downloadHint")).toBeHidden();
  await reload(page);
  await page.waitForTimeout(2000);
  await expect(page.locator("#downloadHint")).toBeHidden();
});
