const { test, expect } = require("@playwright/test");
const { openApp, go, importText } = require("./helpers/app");
const { promptExampleText } = require("./helpers/fixtures");
const { emptyReadingExample } = require("./helpers/sermons");

const ORIGIN = "http://127.0.0.1:4173/";
const ALLOWED_SCHEMES = ["data:", "blob:", "about:"];

test(
  "[N-1.3][N-1.4] a full flow (load, Start, navigate, panel, paste, every view, import, export, appearance) makes no request outside the page itself",
  { tag: ["@mobile"] },
  async ({ page }) => {
    const urls = [];
    page.on("request", (r) => urls.push(r.url()));
    await openApp(page, { sermon: emptyReadingExample() }); // the paste box only shows while the reading has no text

    await page.locator("#btnStart").click();
    await expect(page.locator("#count")).toHaveText("1 / 10");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(page.locator("#count")).toHaveText("3 / 10");
    await page.keyboard.press("d");
    await page.keyboard.press("Escape");
    await page.locator("#btnEdit").click();
    await page.locator("#txtIn").fill("1 Texto de teste um. 2 Texto de teste dois.");
    await page.locator("#btnOk").click();
    await expect(page.locator("#texto")).toBeVisible();
    await page.keyboard.press("Home");

    // PLAN-home H-2.8: #/biblioteca opens the #libraryPanel over the presenter.
    const shown = { "#/prompt": "view-prompt", "#/editar": "view-editor", "#/novo": "view-new", "#/biblioteca": "libraryPanel" };
    for (const hash of ["#/prompt", "#/editar", "#/novo", "#/biblioteca"]) {
      await go(page, hash);
      await expect(page.locator(`#${shown[hash]}`)).toBeVisible();
    }

    await importText(page, promptExampleText());
    await expect(page.locator("#jsonResult")).toHaveAttribute("data-state", "success");
    await expect(page.locator("body")).toHaveAttribute("data-view", "presenter");
    await go(page, "#/biblioteca");
    const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#btnLibExport").click()]);
    expect(download.suggestedFilename()).toBe("o-bom-pastor.srm");
    await page.locator("#btnLibSave").click();
    await expect(page.locator("#libraryStatus")).toHaveText("Sermão salvo na biblioteca.");

    // PLAN-editor 5.5: the appearance controls live in the editor's Design popover.
    await go(page, "#/editar");
    await page.locator("#edTheme").click();
    await page.locator("#btnDesign").click();
    await page.locator("#accentGroup").getByText("Azul", { exact: true }).click();
    await page.locator("#fontGroup").getByText("Georgia (serifada)", { exact: true }).click();
    await go(page, "#/");
    await expect(page.locator("#stage .capa h1.titulo")).toHaveText("O Bom Pastor");

    expect(urls.length).toBeGreaterThan(0);
    const offenders = urls.filter((u) => !u.startsWith(ORIGIN) && !ALLOWED_SCHEMES.some((s) => u.startsWith(s)));
    expect(offenders, "requests to other origins").toEqual([]);
    // Besides the page, the browser may fetch the app's own manifest and icons (N-1.7).
    // The Design dialog shows each font in itself, so opening it fetches the OpenDyslexic file (same origin).
    const PWA = /^app\/(manifest\.webmanifest|sw\.js|css\/index\.css|js\/[a-z0-9\/.-]+\.js|i18n\/(en|pt-BR)\.json|icons\/icon-[a-z0-9-]+\.png|fonts\/opendyslexic-(400|700)\.woff2)$/;
    const sameOrigin = [...new Set(urls.filter((u) => u.startsWith(ORIGIN)))];
    expect(sameOrigin, "the page itself is requested").toContain(ORIGIN + "app/index.html");
    const others = sameOrigin.filter((u) => u !== ORIGIN + "app/index.html" && !PWA.test(u.slice(ORIGIN.length)));
    expect(others, "the only other same-origin requests are the app's manifest, worker, icons and OpenDyslexic").toEqual([]);
  }
);

test("[N-13.4] the Content Security Policy blocks every network request type and eval", async ({ page }) => {
  await openApp(page);
  const result = await page.evaluate(async () => {
    const seen = [];
    document.addEventListener("securitypolicyviolation", (e) => seen.push(e.effectiveDirective));
    fetch("https://blocked.invalid/data.json").catch(() => {});
    new Image().src = "https://blocked.invalid/pixel.png";
    const frame = document.createElement("iframe");
    frame.src = "https://blocked.invalid/";
    document.body.append(frame);
    const script = document.createElement("script");
    script.src = "https://blocked.invalid/x.js";
    document.head.append(script);
    // page.evaluate runs over the DevTools protocol, which is exempt from the CSP eval check:
    // run eval and new Function from a timer callback, which is subject to it
    const fromPage = await new Promise((resolve) => {
      setTimeout(() => {
        const out = {};
        try {
          out.evalResult = "ran:" + eval("1 + 1");
        } catch (e) {
          out.evalResult = e.name;
        }
        try {
          out.fnResult = "ran:" + new Function("return 2")();
        } catch (e) {
          out.fnResult = e.name;
        }
        resolve(out);
      }, 0);
    });
    await new Promise((resolve) => setTimeout(resolve, 800));
    return { seen, evalResult: fromPage.evalResult, fnResult: fromPage.fnResult };
  });
  expect(result.evalResult).toBe("EvalError");
  expect(result.fnResult).toBe("EvalError");
  for (const directive of ["connect-src", "img-src", "frame-src", "script-src-elem"]) {
    expect(result.seen, directive).toContain(directive);
  }
});

test("[N-13.4][N-1.3] the page declares the exact policy and a data: favicon (no favicon request)", async ({ page }) => {
  const urls = [];
  page.on("request", (r) => urls.push(r.url()));
  await openApp(page);
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute(
    "content",
    "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src data: 'self'; connect-src 'self' https://www.googleapis.com; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'"
  );
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute("href", /^data:image\/png;base64,/);
  expect(urls.some((u) => u.endsWith("/favicon.ico"))).toBe(false);
});
