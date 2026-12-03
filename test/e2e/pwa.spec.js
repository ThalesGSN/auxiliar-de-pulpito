const { test, expect } = require("@playwright/test");
const { visit } = require("./helpers/app");

// The rest of the suite blocks service workers (playwright.config.js); this file turns them on.
test.use({ serviceWorkers: "allow" });

test("[N-1.7] the service worker installs, and the app then opens with no network", async ({ page, context }) => {
  await page.goto("/app/");
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  expect(scope).toBe("http://127.0.0.1:4173/app/");
  // Wait until the worker controls the page, so the shell is in the cache.
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

  await context.setOffline(true);
  await page.goto("/app/#/exemplo");
  await expect(page.locator("#stage .capa h1.titulo")).toBeVisible();
  await visit(page, "/app/index.html");
  await expect(page.locator("#btnStart")).toBeVisible();
  await context.setOffline(false);
});

test("[N-1.7] the manifest is served as a web app manifest and its icons load", async ({ request }) => {
  const res = await request.get("/app/manifest.webmanifest");
  expect(res.ok()).toBe(true);
  expect(res.headers()["content-type"]).toContain("application/manifest+json");
  const manifest = await res.json();
  for (const icon of manifest.icons) {
    const img = await request.get("/app/" + icon.src);
    expect(img.ok(), icon.src).toBe(true);
    expect(img.headers()["content-type"]).toBe("image/png");
  }
});
