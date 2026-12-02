const { test, expect } = require("@playwright/test");

// Landing page desktop download section (test/desktop/CONTRACT.md, "Landing page").

const BASE = "https://github.com/ThalesGSN/lighthouse-app/releases/download/v2.1.3/";
const HREFS = {
  dlMacArm: BASE + "Lighthouse-Sermons-mac-arm64.dmg",
  dlMacIntel: BASE + "Lighthouse-Sermons-mac-x64.dmg",
  dlWindows: BASE + "Lighthouse-Sermons-win-x64.exe",
  dlLinux: BASE + "Lighthouse-Sermons-linux-x86_64.AppImage",
};
const ALL = "https://github.com/ThalesGSN/lighthouse-app/releases";
const DEFAULT_ORDER = ["dlMacArm", "dlMacIntel", "dlWindows", "dlLinux"];

const UA = {
  mac: {
    userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    uaData: { platform: "macOS", mobile: false },
  },
  windows: {
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    uaData: { platform: "Windows", mobile: false },
  },
  linux: {
    userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    uaData: { platform: "Linux", mobile: false },
  },
  android: {
    userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
    uaData: { platform: "Android", mobile: true },
    isMobile: true,
    viewport: { width: 412, height: 915 },
  },
  iphone: {
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
    uaData: null, // Safari has no userAgentData
    isMobile: true,
    viewport: { width: 390, height: 844 },
  },
  ipad: {
    // iPadOS asks for the desktop site: a Mac user agent, but a touch device
    userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
    uaData: null,
    hasTouch: true,
    maxTouchPoints: 5,
    viewport: { width: 820, height: 1180 },
  },
};

/** A page whose userAgent and userAgentData agree, so either detection path sees the same OS. */
async function pageFor(browser, kind, { locale = "pt-BR" } = {}) {
  const ua = UA[kind];
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    locale,
    userAgent: ua.userAgent,
    isMobile: ua.isMobile || false,
    hasTouch: ua.isMobile || ua.hasTouch || false,
    viewport: ua.viewport || { width: 1366, height: 900 },
  });
  await context.addInitScript(({ uaData, maxTouchPoints }) => {
    Object.defineProperty(Navigator.prototype, "userAgentData", {
      configurable: true,
      get: () => (uaData ? { ...uaData, brands: [{ brand: "Chromium", version: "131" }], getHighEntropyValues: async () => ({ ...uaData }) } : undefined),
    });
    if (maxTouchPoints) Object.defineProperty(Navigator.prototype, "maxTouchPoints", { configurable: true, get: () => maxTouchPoints });
  }, { uaData: ua.uaData, maxTouchPoints: ua.maxTouchPoints || 0 });
  const page = await context.newPage();
  return { context, page };
}

const order = (page) => page.locator("#downloadButtons > [data-os]").evaluateAll((els) => els.map((e) => e.id));
const primaries = (page) => page.locator('#downloadButtons > [data-primary="true"]').evaluateAll((els) => els.map((e) => e.id));

async function expectLinks(page) {
  await expect(page.locator("section#download")).toHaveCount(1);
  for (const [id, href] of Object.entries(HREFS)) {
    await expect(page.locator(`#${id}`), id).toHaveAttribute("href", href);
  }
  await expect(page.locator("#dlMacArm")).toHaveAttribute("data-os", "mac");
  await expect(page.locator("#dlMacIntel")).toHaveAttribute("data-os", "mac");
  await expect(page.locator("#dlWindows")).toHaveAttribute("data-os", "windows");
  await expect(page.locator("#dlLinux")).toHaveAttribute("data-os", "linux");
  await expect(page.locator("#dlAll")).toHaveAttribute("href", ALL);
}

test("[landing-download] Portuguese: the four buttons and 'Todas as versões' point at the fixed release assets", async ({ browser }) => {
  const { context, page } = await pageFor(browser, "windows");
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  await expectLinks(page);
  await expect(page.locator("#dlAll")).toHaveText("Todas as versões");
  await page.locator("section#download").scrollIntoViewIfNeeded();
  for (const id of Object.keys(HREFS)) await expect(page.locator(`#${id}`), id).toBeVisible();
  await expect(page.locator("#downloadMobileNote")).toBeHidden();
  await context.close();
});

test("[landing-download] English (through the page's switch): same links, 'All releases'", async ({ browser }) => {
  const { context, page } = await pageFor(browser, "windows");
  await page.goto("/");
  await page.locator("#langSwitch").click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expectLinks(page);
  await expect(page.locator("#dlAll")).toHaveText("All releases");
  const text = await page.locator("section#download").innerText();
  expect(text).not.toMatch(/Baixar|versões|computador|Todas/);
  await context.close();
});

test("[landing-download] an English browser gets the English section", async ({ browser }) => {
  const { context, page } = await pageFor(browser, "linux", { locale: "en-US" });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("#dlAll")).toHaveText("All releases");
  await context.close();
});

for (const [kind, first] of [
  ["mac", ["dlMacArm", "dlMacIntel"]],
  ["windows", ["dlWindows"]],
  ["linux", ["dlLinux"]],
]) {
  test(`[landing-download] on ${kind} the matching button is primary and comes first`, async ({ browser }) => {
    const { context, page } = await pageFor(browser, kind);
    await page.goto("/");
    await expect.poll(() => primaries(page)).toEqual(first);
    const ids = await order(page);
    expect(ids.slice(0, first.length)).toEqual(first);
    expect([...ids].sort()).toEqual([...DEFAULT_ORDER].sort());
    for (const id of DEFAULT_ORDER.filter((x) => !first.includes(x))) {
      await expect(page.locator(`#${id}`)).not.toHaveAttribute("data-primary", "true");
    }
    await expectLinks(page);
    await expect(page.locator("#downloadMobileNote")).toBeHidden();
    await context.close();
  });
}

test("[landing-download] without JavaScript all buttons show, in the default order, none primary", async ({ browser }) => {
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, javaScriptEnabled: false, userAgent: UA.mac.userAgent });
  const page = await context.newPage();
  await page.goto("/");
  expect(await order(page)).toEqual(DEFAULT_ORDER);
  expect(await primaries(page)).toEqual([]);
  for (const id of DEFAULT_ORDER) await expect(page.locator(`#${id}`)).toBeVisible();
  await context.close();
});

for (const [kind, locale, word] of [
  ["android", "pt-BR", "computador"],
  ["iphone", "pt-BR", "computador"],
  ["ipad", "pt-BR", "computador"],
  ["android", "en-US", "computer"],
]) {
  test(`[landing-download] on ${kind} (${locale}) the section says the desktop app is for computers; nothing is primary`, async ({ browser }) => {
    const { context, page } = await pageFor(browser, kind, { locale });
    await page.goto("/");
    await expect(page.locator("#downloadMobileNote")).toBeVisible();
    await expect(page.locator("#downloadMobileNote")).toContainText(word);
    expect(await primaries(page)).toEqual([]);
    await expect(page.locator("#dlAll")).toHaveAttribute("href", ALL);
    await context.close();
  });
}

test("[landing-download] OS detection makes no network request", async ({ browser }) => {
  const origin = new URL(test.info().project.use.baseURL).origin;
  for (const kind of ["mac", "windows", "linux", "android"]) {
    const { context, page } = await pageFor(browser, kind);
    const foreign = [];
    page.on("request", (r) => {
      if (new URL(r.url()).origin !== origin && !r.url().startsWith("data:")) foreign.push(r.url());
    });
    await page.goto("/");
    await page.locator("section#download").scrollIntoViewIfNeeded();
    await page.waitForLoadState("networkidle");
    expect(foreign, kind).toEqual([]);
    await context.close();
  }
});
