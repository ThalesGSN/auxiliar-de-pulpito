// Captures the README screenshots with Playwright: `npm run screenshots`.
//
// Starts the local static server, drives the app with a fake clock (so the
// timers show realistic values) and writes PNG files to docs/screenshots/.
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "docs", "screenshots");
const PORT = process.env.PORT || "4183";
const BASE = `http://127.0.0.1:${PORT}/app/index.html`;
const T0 = new Date("2026-03-01T09:30:00-03:00");

const DESKTOP = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 };
const PHONE = { viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

// Seconds spent on each slide of the example before moving on, so the total
// timer and the item countdown look like a real sermon in progress.
const PACE = [115, 200, 125, 55, 62, 170];

async function startServer() {
  const server = spawn(process.execPath, [path.join(root, "scripts", "serve.mjs")], {
    env: { ...process.env, PORT },
    stdio: "ignore",
  });
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(BASE)).ok) return server;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  server.kill();
  throw new Error("The static server did not start.");
}

// Starts the presentation and walks to `slide` (1-based), then stays `seconds` on it.
async function presentTo(page, slide, seconds) {
  await page.click("#btnStart");
  for (let i = 1; i < slide; i++) {
    await page.clock.runFor(PACE[i - 1] * 1000);
    await page.keyboard.press("ArrowRight");
  }
  await page.clock.runFor(seconds * 1000);
}

async function openView(page, hash) {
  await page.evaluate((h) => { location.hash = h; }, hash);
  await page.locator('body[data-view]:not([data-view="presenter"])').waitFor();
}

async function shot(browser, name, { device = DESKTOP, colorScheme = "dark", locale = "pt-BR", settings, run }) {
  const context = await browser.newContext({ ...device, colorScheme, locale, timezoneId: "America/Sao_Paulo" });
  const page = await context.newPage();
  await page.clock.install({ time: T0 });
  if (settings) {
    await page.addInitScript((s) => localStorage.setItem("pulpito-app:settings", s), JSON.stringify(settings));
  }
  await page.goto(BASE);
  if (run) await run(page);
  // Opening a view focuses its heading for keyboard users; a mouse user never sees that ring.
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.waitForTimeout(500); // let the slide fade-in finish (CSS runs on real time)
  await page.screenshot({ path: path.join(outDir, `${name}.png`) });
  await context.close();
  console.log(`wrote docs/screenshots/${name}.png`);
}

// ---- Animated demo ----------------------------------------------------------
// An APNG (animated PNG) plays in every modern browser, GitHub included, and can
// be assembled from Playwright's PNG screenshots without any extra dependency:
// each frame's compressed image data is reused as is.

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunks(png) {
  const out = [];
  for (let p = 8; p < png.length; ) {
    const len = png.readUInt32BE(p);
    out.push({ type: png.toString("latin1", p + 4, p + 8), data: png.subarray(p + 8, p + 8 + len) });
    p += 12 + len;
  }
  return out;
}
function pngChunk(type, data) {
  const typeAndData = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData));
  return Buffer.concat([len, typeAndData, crc]);
}
/** frames: [{ png: Buffer, ms: number }], all the same size and PNG format. */
function assembleApng(frames) {
  const parsed = frames.map((f) => pngChunks(f.png));
  const ihdr = parsed[0].find((c) => c.type === "IHDR").data;
  for (const p of parsed) {
    if (!p.find((c) => c.type === "IHDR").data.equals(ihdr)) throw new Error("APNG frames must share one PNG header.");
  }
  const actl = Buffer.alloc(8);
  actl.writeUInt32BE(frames.length, 0); // number of frames
  actl.writeUInt32BE(0, 4); // loop forever
  const parts = [Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk("IHDR", ihdr), pngChunk("acTL", actl)];
  let seq = 0;
  parsed.forEach((p, i) => {
    const fctl = Buffer.alloc(26); // offsets 0 and blend/dispose 0 stay zero
    fctl.writeUInt32BE(seq++, 0);
    fctl.writeUInt32BE(ihdr.readUInt32BE(0), 4);
    fctl.writeUInt32BE(ihdr.readUInt32BE(4), 8);
    fctl.writeUInt16BE(frames[i].ms, 20);
    fctl.writeUInt16BE(1000, 22);
    parts.push(pngChunk("fcTL", fctl));
    for (const c of p.filter((c) => c.type === "IDAT")) {
      if (i === 0) {
        parts.push(pngChunk("IDAT", c.data));
      } else {
        const s = Buffer.alloc(4);
        s.writeUInt32BE(seq++);
        parts.push(pngChunk("fdAT", Buffer.concat([s, c.data])));
      }
    }
  });
  parts.push(pngChunk("IEND", Buffer.alloc(0)));
  return Buffer.concat(parts);
}

// The core flow: present the example, open the notes, generate the prompt,
// paste a chatbot's JSON reply, present it, then switch to the light theme.
async function demo(browser) {
  const context = await browser.newContext({ viewport: { width: 1024, height: 640 }, deviceScaleFactor: 1, colorScheme: "dark", locale: "pt-BR", timezoneId: "America/Sao_Paulo" });
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await context.newPage();
  await page.clock.install({ time: T0 });
  await page.goto(BASE);
  const frames = [];
  const frame = async (ms) => {
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.waitForTimeout(450); // CSS transitions run on real time
    frames.push({ png: await page.screenshot(), ms });
  };
  const toView = async (hash) => {
    await page.evaluate((h) => { location.hash = h; }, hash);
    await page.waitForFunction((h) => location.hash === h, hash);
  };

  await frame(1800);
  await page.click("#btnStart");
  await page.clock.runFor(70_000);
  await frame(1300);
  for (let i = 0; i < 4; i++) {
    await page.clock.runFor(PACE[i] * 1000);
    await page.keyboard.press("ArrowRight");
  }
  await page.clock.runFor(100_000);
  await frame(1500);
  await page.keyboard.press("d");
  await frame(2000);
  await page.keyboard.press("Escape");

  await toView("#/prompt");
  await frame(2000);
  await page.locator("#btnCopyPrompt").scrollIntoViewIfNeeded();
  await page.click("#btnCopyPrompt");
  await frame(1600);
  const reply = await page.evaluate(async () => "```json\n" + JSON.stringify((await import(new URL("js/core/index.js", document.baseURI).href)).core.PROMPT_EXAMPLE, null, 2) + "\n```");
  await page.fill("#jsonInput", reply);
  await page.locator("#jsonInput").scrollIntoViewIfNeeded();
  await frame(1500);
  await page.click("#btnLoadJson");
  await page.locator("#jsonResult").scrollIntoViewIfNeeded();
  await frame(2200);
  await page.locator("#jsonResult .import-go").click();
  await frame(1600);
  await page.click("#btnStart");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.clock.runFor(150_000);
  await frame(1600);

  await toView("#/editar");
  await page.locator("#edThumbs > li.ed-thumb").nth(4).click();
  await frame(2000);
  await page.click("#btnDesign");
  await page.locator('input[name="theme"][value="light"]').check();
  await frame(1600);
  await page.keyboard.press("Escape");
  await toView("#/");
  await frame(2600);

  await writeFile(path.join(outDir, "demo.png"), assembleApng(frames));
  await context.close();
  console.log(`wrote docs/screenshots/demo.png (${frames.length} frames)`);
}

// Two saved sermons (the prompt's example and a copy of the built-in example) and the panel opened over the cover.
async function openPanelWithSermons(page) {
  await page.evaluate(async () => {
    const core = (await import(new URL("js/core/index.js", document.baseURI).href)).core;
    const english = core.getLocale() === "en";
    const first = structuredClone(english ? core.PROMPT_EXAMPLE_EN : core.PROMPT_EXAMPLE);
    const second = await (await fetch(new URL(`i18n/${english ? "en" : "pt-BR"}.json`, document.baseURI))).json().then((file) => file.example);
    second.id = english ? "copy-of-the-example" : "copia-do-exemplo";
    second.title = english ? "Copy of the example sermon" : "Cópia do sermão de exemplo";
    const entries = [
      { id: first.id, name: first.title, savedAt: "2026-02-22T18:40:00-03:00", sermon: first },
      { id: second.id, name: second.title, savedAt: "2026-02-15T10:05:00-03:00", sermon: second },
    ];
    localStorage.setItem("pulpito-app:library", JSON.stringify({ version: 1, entries }));
  });
  await page.reload();
  await page.click("#btnLibrary");
  await page.waitForTimeout(400); // the slide-in (CSS runs on real time)
}

const invalidSermon = await readFile(path.join(root, "test", "fixtures", "invalid-schema.json"), "utf8");

await mkdir(outDir, { recursive: true });
const server = await startServer();
const browser = await chromium.launch();
try {
  await shot(browser, "slide-pinned-dark", {
    run: async (page) => {
      await presentTo(page, 6, 95);
      await page.keyboard.press("f");
    },
  });

  await shot(browser, "slide-light-custom", {
    colorScheme: "light",
    settings: { theme: "system", accent: "#6ea8fe", font: "charter" },
    run: (page) => presentTo(page, 7, 125),
  });

  await shot(browser, "mobile-slide", {
    device: PHONE,
    run: (page) => presentTo(page, 6, 40),
  });

  await shot(browser, "reading-dark", {
    run: (page) => presentTo(page, 3, 45),
  });

  await shot(browser, "prompt", {
    run: async (page) => {
      await openView(page, "#/prompt");
      await page.fill("#promptMinutes", "30");
    },
  });

  await shot(browser, "import-errors", {
    run: async (page) => {
      await openView(page, "#/prompt");
      await page.fill("#jsonInput", invalidSermon);
      await page.click("#btnLoadJson");
      await page.locator("#jsonResult").scrollIntoViewIfNeeded();
    },
  });

  // The WYSIWYG editor on an item slide of the example, with its notes.
  const editorOn = (k) => async (page) => {
    await openView(page, "#/editar");
    await page.locator("#edThumbs > li.ed-thumb").nth(k).click();
  };

  await shot(browser, "editor", { run: editorOn(4) });

  await shot(browser, "editor-mobile", { device: PHONE, run: editorOn(4) });

  // Appearance now lives in each sermon: the editor's Design popover.
  await shot(browser, "appearance", {
    run: async (page) => {
      await editorOn(4)(page);
      await page.click("#btnDesign");
      await page.locator("#edDesign").waitFor();
    },
  });

  // The cover with its action bar, and the Sermões salvos side panel, in both languages and themes, on desktop and phone.
  for (const [lang, locale] of [["pt", "pt-BR"], ["en", "en-US"]]) {
    for (const theme of ["dark", "light"]) {
      for (const [kind, device] of [["desktop", DESKTOP], ["mobile", PHONE]]) {
        const common = { device, colorScheme: theme, locale };
        await shot(browser, `home-${lang}-${theme}-${kind}`, common);
        await shot(browser, `panel-${lang}-${theme}-${kind}`, { ...common, run: openPanelWithSermons });
      }
    }
  }

  // Still used by the landing page, its social preview and the PWA manifest: the same two shots, Portuguese, dark, desktop.
  await shot(browser, "cover-dark", {});
  await shot(browser, "library", { run: openPanelWithSermons });

  await demo(browser);
} finally {
  await browser.close();
  server.kill();
}
