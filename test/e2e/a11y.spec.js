const { test, expect } = require("@playwright/test");
const { openApp, go, toSlide } = require("./helpers/app");
const { colorInfo, nameInfo } = require("./helpers/snippets");
const { contrast } = require("./helpers/style");
const { sermon, cover, item, emptyReadingExample } = require("./helpers/sermons");

const VIEWS = [
  ["#/prompt", "prompt", "promptHeading"],
  ["#/editar", "editor", "editorHeading"],
]; // PLAN-editor 4.3: #/aparencia is gone. PLAN-home H-2.8: Sermões salvos is a panel, checked below and in sidepanel.spec.js
const LIBRARY = {
  version: 1,
  entries: [
    {
      id: "estudo-a",
      name: "Estudo A",
      savedAt: "2026-02-02T10:00:00.000Z",
      sermon: sermon({ id: "estudo-a", title: "Estudo A", slides: [cover(), item("A1")] }),
    },
  ],
};

test("[N-14.1] every visible input, select, textarea and button in each view has an accessible name", async ({ page }) => {
  await openApp(page, { seed: { "pulpito-app:library": LIBRARY } });
  for (const [hash, view] of VIEWS) {
    await go(page, hash);
    await expect(page.locator("body")).toHaveAttribute("data-view", view);
    const infos = await page.locator(`#view-${view} :is(input, select, textarea, button)`).evaluateAll(nameInfo);
    expect(infos.length, `${hash} has controls`).toBeGreaterThan(0);
    expect(infos.filter((i) => !i.name), `${hash}: controls without a name`).toEqual([]);
  }
  // PLAN-home: the library panel and the cover's action bar.
  await go(page, "#/biblioteca");
  await expect(page.locator("#libraryPanel")).toBeVisible();
  const panel = await page.locator("#libraryPanel :is(input, select, textarea, button)").evaluateAll(nameInfo);
  expect(panel.length, "the library panel has controls").toBeGreaterThan(0);
  expect(panel.filter((i) => !i.name), "library panel: controls without a name").toEqual([]);
  await page.keyboard.press("Escape");
  await go(page, "#/");
  await expect(page.locator("#homeBar")).toBeVisible();
  const bar = await page.locator("#homeBar :is(button, a)").evaluateAll((els) =>
    els.map((el) => ({ id: el.id, name: (el.getAttribute("aria-label") || el.textContent || "").trim() }))
  );
  expect(bar.length, "the home bar has controls").toBe(5);
  expect(bar.filter((i) => !i.name), "home bar: controls without a name").toEqual([]);
});

test("[N-14.1] the presenter's own new controls are named too: the cover links and the paste area", async ({ page }) => {
  await openApp(page);
  const links = await page.locator("#coverNav a").evaluateAll((els) => els.map((e) => e.textContent.trim()));
  expect(links).toHaveLength(1); // PLAN-home H-1.5
  expect(links.every(Boolean)).toBe(true);
  await openApp(page, { sermon: emptyReadingExample() });
  await toSlide(page, 3);
  await page.locator("#btnEdit").click();
  await expect(page.locator("#txtIn")).toHaveAttribute("placeholder", /.+/);
});

test("[N-14.1] groups of options are fieldsets with legends, and every view has exactly one h1", async ({ page }) => {
  await openApp(page);
  for (const [hash, view, h1] of VIEWS) {
    await go(page, hash);
    await expect(page.locator("body")).toHaveAttribute("data-view", view);
    await expect(page.locator(`#view-${view} h1:visible`)).toHaveCount(1);
    await expect(page.locator(`#${h1}`)).toBeVisible();
    const missing = await page
      .locator(`#view-${view} fieldset`)
      .evaluateAll((sets) => sets.filter((f) => !f.querySelector(":scope > legend")).map((f) => f.id || f.className));
    expect(missing, `${hash}: fieldsets without a legend`).toEqual([]);
  }
  // PLAN-editor 5.5: the groups live in the editor's Design popover.
  await go(page, "#/editar");
  await page.locator("#btnDesign").click();
  await expect(page.locator("#edDesign")).toBeVisible();
  for (const id of ["accentGroup", "fontGroup"]) {
    await expect(page.locator(`#edDesign #${id}`)).toHaveJSProperty("tagName", "FIELDSET");
    await expect(page.locator(`#${id} > legend`)).toHaveCount(1);
  }
  await expect(page.locator("#edSermon")).toHaveCount(0);
});

test("[N-14.3] live regions: status and polite regions, and alerts for errors", async ({ page }) => {
  await openApp(page);
  const polite = {
    "#promptMinutesHint": "prompt", "#jsonResult": "prompt", "#libraryImportResult": "library", "#editorLive": "editor", "#accentNote": "editor",
  };
  const status = { "#promptCopyStatus": "prompt", "#editorStatus": "editor", "#libraryStatus": "library", "#edToast": "editor" };
  const alerts = { "#storageUnavailable": "library", "#editorStorageUnavailable": "editor" };
  const attr = (sel, name) => page.locator(sel).getAttribute(name);

  for (const sel of Object.keys(polite)) {
    expect(await attr(sel, "aria-live"), sel).toBe("polite");
  }
  for (const sel of Object.keys(status)) {
    const role = await attr(sel, "role");
    const live = await attr(sel, "aria-live");
    expect(role === "status" || live === "polite", `${sel} is role=status or aria-live=polite`).toBe(true);
  }
  for (const sel of Object.keys(alerts)) expect(await attr(sel, "role"), sel).toBe("alert");
  expect(await attr("#storageNotice", "role")).toBe("note");
});

test("[N-14.2][N-14.3] on entering a view the h1 gets focus; Tab reaches the first control, which shows a focus ring", async ({ page }) => {
  await openApp(page);
  for (const [hash, view, h1] of VIEWS) {
    await go(page, hash);
    await expect(page.locator(`#${h1}`)).toBeFocused();
    await page.keyboard.press("Tab");
    const info = await page.evaluate((v) => {
      const el = document.activeElement;
      const cs = getComputedStyle(el);
      return {
        inView: !!document.getElementById("view-" + v)?.contains(el),
        tag: el.tagName,
        outlineStyle: cs.outlineStyle,
        outlineWidth: parseFloat(cs.outlineWidth),
        visible: el.checkVisibility(),
      };
    }, view);
    expect(info.inView, `${hash}: focus stays in the view`).toBe(true);
    expect(["A", "BUTTON", "INPUT", "SELECT", "TEXTAREA"], hash).toContain(info.tag);
    expect(info.visible).toBe(true);
    expect(info.outlineStyle, `${hash}: outline-style`).not.toBe("none");
    expect(info.outlineWidth, `${hash}: outline-width`).toBeGreaterThan(0);
  }
});

test("[N-14.2][E-8.1][H-1.7] the editor's keyboard path: from the heading, Tab reaches the top bar, the selected thumbnail, Novo slide, then the canvas, all with a focus ring", async ({ page }) => {
  await openApp(page, { hash: "#/editar" });
  await expect(page.locator("#editorHeading")).toBeFocused();
  const seen = [];
  for (let k = 0; k < 30; k++) {
    await page.keyboard.press("Tab");
    const info = await page.evaluate(() => {
      const el = document.activeElement;
      const cs = getComputedStyle(el);
      const key = el.id || (el.classList.contains("ed-thumb") ? `thumb:${el.dataset.index}` : el.getAttribute("aria-label") || el.tagName);
      return { key, inView: !!el.closest("#view-editor"), outline: cs.outlineStyle };
    });
    if (!info.inView || seen.includes(info.key)) break;
    expect(info.outline, `focus ring on ${info.key}`).not.toBe("none");
    seen.push(info.key);
  }
  // #btnUndo and #btnRedo are disabled at first, so Tab skips them (PLAN-editor 5.5).
  // timer-spec-v2 3: the Timer button follows Design.
  expect(seen.slice(0, 8)).toEqual(["edTitle", "btnDesign", "btnTimers", "edMore", "btnEditorPresent", "btnEditorSaveMenu", "thumb:0", "btnAddSlide"]);
  for (const id of ["edPassage", "edCoverTitle"]) expect(seen, `${id} is reached`).toContain(id);
  expect(seen.indexOf("edPassage")).toBeGreaterThan(seen.indexOf("btnAddSlide"));
  expect(new Set(seen).size).toBeGreaterThanOrEqual(10);
});

test.describe("light theme contrast", () => {
  test.use({ colorScheme: "light" });

  const check = async (page, selector, where) => {
    const infos = await page.locator(selector).evaluateAll(colorInfo);
    for (const info of infos) {
      if (info.disabled) continue;
      const large = info.fontSize >= 24 || (info.fontWeight >= 700 && info.fontSize >= 18.66);
      const ratio = contrast(info.color, info.background);
      expect(ratio, `${where}: ${info.label} "${info.text}" ${info.color} on ${info.background}`).toBeGreaterThanOrEqual(large ? 3 : 4.5);
    }
    return infos.length;
  };

  test("[N-14.4][N-6.1] in the light theme the presenter's text meets 4.5:1: body, counter, hint, notes, reading text and labels", async ({ page }) => {
    await openApp(page);
    expect(await check(page, "body, #stage .dica, #stage .capa .rotulo, #stage .capa h1", "cover")).toBeGreaterThan(2);

    await toSlide(page, 2);
    expect(await check(page, "#count, #stage .rotulo, #stage h1, #stage .topicos li, #btnDet, #timer", "item slide")).toBeGreaterThan(3);
    await page.keyboard.press("d");
    await expect(page.locator("body")).toHaveClass(/panel-open/);
    expect(await check(page, "#panelTitle, #panelBody, #panelBody h3, #panelBody p, #panelBody li, #btnPin, #btnClose", "panel")).toBeGreaterThan(3);
    await page.keyboard.press("Escape");

    await page.keyboard.press("ArrowRight");
    await expect(page.locator("#count")).toHaveText("3 / 10");
    expect(await check(page, "#texto, #stage .leitura .rotulo, #stage .leitura h1", "reading slide")).toBeGreaterThan(2);
  });

  test("[N-14.4] in the light theme the text of every new view meets 4.5:1 (3:1 for large text)", async ({ page }) => {
    await openApp(page, { seed: { "pulpito-app:library": LIBRARY } });
    for (const [hash, view] of VIEWS) {
      await go(page, hash);
      await expect(page.locator("body")).toHaveAttribute("data-view", view);
      const n = await check(page, `#view-${view} :is(p, label, legend, h1, h2, h3, a, li, button, span.lib-meta, .hint)`, hash);
      expect(n, `${hash} has text`).toBeGreaterThan(3);
    }
    // PLAN-home H-2.5: the library is a panel over the presenter.
    await go(page, "#/biblioteca");
    await expect(page.locator("#libraryPanel")).toBeVisible();
    await expect(page.locator("#libraryList .lib-frame .titulo")).toHaveText("Estudo A"); // card covers are painted lazily
    expect(await check(page, "#libraryPanel :is(p, h2, h3, a, li, button, span.lib-meta, .hint)", "library panel")).toBeGreaterThan(3);
    await page.keyboard.press("Escape");
    // PLAN-editor 5.5: the editor's canvas and thumbnails are included above; then a pass with #edDesign open.
    await go(page, "#/editar");
    await page.locator('#edThumbs > li.ed-thumb[data-index="2"]').click();
    expect(await check(page, "#edCanvas :is(.rotulo, .titulo, li), #edThumbs .ed-thumb-caption span, #edSlideBar :is(span, button), #edNotesBody :is(h3, p, li)", "editor canvas")).toBeGreaterThan(5);
    await page.locator("#btnDesign").click();
    await expect(page.locator("#edDesign")).toBeVisible();
    expect(await check(page, "#edDesign :is(h2, p, label, legend, button, span)", "Design popover")).toBeGreaterThan(5);
  });

  test("[N-14.4] the import result and the status messages are readable in the light theme", async ({ page }) => {
    await openApp(page, { hash: "#/prompt" });
    await page.locator("#jsonInput").fill('{"title": "T", "slides": [{"type":"item"}], "oops": 1}');
    await page.locator("#btnLoadJson").click();
    await expect(page.locator("#jsonResult")).toHaveAttribute("data-state", "success");
    expect(await check(page, "#jsonResult :is(p, li, button)", "success with warnings")).toBeGreaterThan(2);
    await page.locator("#jsonInput").fill('{"title": ');
    await page.locator("#btnLoadJson").click();
    await expect(page.locator("#jsonResult")).toHaveAttribute("data-state", "error");
    expect(await check(page, "#jsonResult :is(p, li)", "error")).toBeGreaterThan(1);
    await go(page, "#/novo");
    expect(await check(page, "#newDialog :is(h2, p, button, span)", "new sermon window")).toBeGreaterThan(3);
  });
});

// ---------------------------------------------------------------------------
// 14.9 The closed panel is inert
// ---------------------------------------------------------------------------

const hasInert = (page) => page.locator("#panel").evaluate((el) => el.hasAttribute("inert"));

async function tabbedIds(page, steps) {
  const seen = [];
  for (let k = 0; k < steps; k++) {
    await page.keyboard.press("Tab");
    seen.push(await page.evaluate(() => document.activeElement && (document.activeElement.id || document.activeElement.tagName)));
  }
  return seen;
}

test("[14.9][N-14.2] #panel is inert while closed, also on the cover; the attribute goes when it opens (and when pinned)", async ({ page }) => {
  await openApp(page);
  expect(await hasInert(page), "on the cover").toBe(true);
  await toSlide(page, 1);
  expect(await hasInert(page), "closed on a slide").toBe(true);
  await page.keyboard.press("d");
  await expect(page.locator("body")).toHaveClass(/panel-open/);
  await expect.poll(() => hasInert(page)).toBe(false);
  await page.keyboard.press("Escape");
  await expect(page.locator("body")).not.toHaveClass(/panel-open/);
  await expect.poll(() => hasInert(page)).toBe(true);
  await page.keyboard.press("f");
  await expect(page.locator("body")).toHaveClass(/pinned/);
  await expect.poll(() => hasInert(page)).toBe(false);
  await page.keyboard.press("f");
  await page.keyboard.press("Escape");
  await expect.poll(() => hasInert(page)).toBe(true);
});

test("[14.9][N-14.2] with the panel closed, repeated Tab from the top bar never reaches the pin or close buttons; open, it does", async ({ page }) => {
  await openApp(page);
  await toSlide(page, 1);
  await page.locator("#btnDet").focus();
  const closed = await tabbedIds(page, 12);
  expect(closed).not.toContain("btnPin");
  expect(closed).not.toContain("btnClose");

  await page.keyboard.press("d");
  await expect(page.locator("body")).toHaveClass(/panel-open/);
  await page.locator("#btnDet").focus();
  const open = await tabbedIds(page, 12);
  expect(open).toContain("btnPin");
  expect(open).toContain("btnClose");
});

// ---------------------------------------------------------------------------
// 14.12 Live regions stay in the accessibility tree
// ---------------------------------------------------------------------------

const LIVE_REGIONS = [
  ["prompt", ["#promptMinutesHint", "#promptCopyStatus", "#jsonResult"]],
  ["library", ["#libraryImportResult", "#libraryStatus"]],
  ["editor", ["#editorStatus", "#editorLive", "#edToast"]],
  ["editor-design", ["#accentNote"]], // PLAN-editor 4.4: checked with #edDesign open
];

test.describe("live regions are rendered (dark: the accent note is empty)", () => {
  test.use({ colorScheme: "dark" });

  test("[14.12][N-14.3] every listed region is rendered in its shown view, and an empty one takes no space", async ({ page }) => {
    await openApp(page);
    for (const [view, selectors] of LIVE_REGIONS) {
      await go(page, `#/${{ prompt: "prompt", library: "biblioteca", editor: "editar", "editor-design": "editar" }[view]}`);
      await expect(page.locator("body")).toHaveAttribute("data-view", ({ "editor-design": "editor", library: "presenter" })[view] || view);
      if (view === "library") await expect(page.locator("#libraryPanel")).toBeVisible();
      if (view === "editor-design") {
        await page.locator("#btnDesign").click();
        await expect(page.locator("#edDesign")).toBeVisible();
      }
      for (const selector of selectors) {
        const info = await page.locator(selector).evaluate((el) => {
          const cs = getComputedStyle(el);
          const box = el.getBoundingClientRect();
          const px = (v) => parseFloat(v) || 0;
          return {
            display: cs.display,
            visibility: cs.visibility,
            hiddenAttr: !!el.closest("[hidden]"),
            empty: (el.textContent || "").trim() === "",
            srOnly: el.classList.contains("sr-only"),
            height: box.height,
            spacing: ["marginTop", "marginBottom", "paddingTop", "paddingBottom", "borderTopWidth", "borderBottomWidth"].map((p) => px(cs[p])),
          };
        });
        expect(info.display, `${selector}: display`).not.toBe("none");
        expect(info.visibility, `${selector}: visibility`).not.toBe("hidden");
        expect(info.hiddenAttr, `${selector}: inside a [hidden] element`).toBe(false);
        if (info.empty) {
          expect(info.height, `${selector}: empty height`).toBeLessThanOrEqual(info.srOnly ? 1 : 0);
          if (!info.srOnly) expect(info.spacing, `${selector}: empty spacing (margin, padding, border)`).toEqual([0, 0, 0, 0, 0, 0]);
        }
      }
    }
  });

  test("[14.12][N-14.3] the import results are rendered while empty, and still render their content", async ({ page }) => {
    await openApp(page, { hash: "#/prompt" });
    await expect(page.locator("#jsonResult")).toBeAttached();
    expect(await page.locator("#jsonResult").evaluate((el) => getComputedStyle(el).display)).not.toBe("none");
    await page.locator("#jsonInput").fill('{"title": ');
    await page.locator("#btnLoadJson").click();
    await expect(page.locator("#jsonResult")).toHaveAttribute("data-state", "error");
    await expect(page.locator("#jsonResult p.import-summary")).toBeVisible();
  });
});

// ---------------------------------------------------------------------------
// 14.14 No focus ring on programmatically focused headings
// ---------------------------------------------------------------------------

test("[14.14][N-14.2] opening #/editar with the keyboard: the h1 is focused with no outline; the next Tab lands on a control with a solid ring", async ({ page }) => {
  await openApp(page);
  await page.locator("#linkEdit").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("body")).toHaveAttribute("data-view", "editor");
  await expect(page.locator("#editorHeading")).toBeFocused();
  const heading = await page.evaluate(() => ({ id: document.activeElement.id, outline: getComputedStyle(document.activeElement).outlineStyle }));
  expect(heading).toEqual({ id: "editorHeading", outline: "none" });

  await page.keyboard.press("Tab");
  const control = await page.evaluate(() => {
    const el = document.activeElement;
    const cs = getComputedStyle(el);
    return { tag: el.tagName, inView: !!el.closest("#view-editor"), outlineStyle: cs.outlineStyle, outlineWidth: parseFloat(cs.outlineWidth) };
  });
  expect(["A", "BUTTON", "INPUT", "SELECT", "TEXTAREA"]).toContain(control.tag);
  expect(control.inView).toBe(true);
  expect(control.outlineStyle).toBe("solid");
  expect(control.outlineWidth).toBeGreaterThan(0);
});

test("[14.14] every view's heading shows no ring when it takes focus", async ({ page }) => {
  await openApp(page);
  for (const [hash, , h1] of VIEWS) {
    await go(page, hash);
    await expect(page.locator(`#${h1}`)).toBeFocused();
    expect(await page.locator(`#${h1}`).evaluate((el) => getComputedStyle(el).outlineStyle), hash).toBe("none");
  }
});
