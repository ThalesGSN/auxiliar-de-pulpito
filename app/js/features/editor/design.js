// Lighthouse app UI: features/editor/design.
import { applyLook, lookOf } from "../../appearance.js";
import { accentPresetId, effectiveAccent, resolveAppearance } from "../../core/appearance.js";
import { ACCENT_PRESETS, FONTS, TIMER_LIMITS } from "../../core/constants.js";
import { changeAppearance } from "../../core/editor-ops.js";
import { t } from "../../core/locale.js";
import { estimatedMinutes, formatClock } from "../../core/time.js";
import { changeTimers, resolveTimers, timerVisibility } from "../../core/timers.js";
import { $, appendNodes, el, on } from "../../dom.js";
import { hooks } from "../../lazy.js";
import { MSG } from "../../messages.js";
import { S, slides } from "../../state.js";
import { edit, thumbEl } from "./index.js";
import { closeMenu } from "./menu.js";
import { focusSelectedThumb, selectSlide } from "./thumbs.js";

function radioChoice(name, value, text, ...extra) {
  return el("label", { class: "choice" }, el("input", { type: "radio", name, value }), ...extra, el("span", null, text));
}

function buildDesign() {
  const swatch = (hex) => {
    const node = el("span", { class: "swatch" });
    node.style.backgroundColor = hex;
    return node;
  };
  const accents = $("accentChoices");
  appendNodes(accents, ACCENT_PRESETS.map((preset) => radioChoice("accent", preset.id, t(preset.label), swatch(preset.hex))));
  appendNodes(accents, [radioChoice("accent", "custom", t("Personalizada"))]);
  const fonts = $("fontGroup");
  for (const font of FONTS) {
    const label = radioChoice("font", font.id, t(font.label));
    label.style.fontFamily = font.sermon;
    fonts.appendChild(label);
  }
}

function checkRadio(name, value) {
  const radio = document.querySelector(`input[name="${name}"][value="${value}"]`);
  if (radio) radio.checked = true;
}

export function refreshDesign() {
  const look = lookOf(S.working.sermon);
  checkRadio("accent", S.customAccent ? "custom" : accentPresetId(look.accent));
  checkRadio("font", look.font);
  $("accentCustom").value = look.accent;
  $("btnAppearanceReset").hidden = !S.working.sermon.appearance;
  $("showCounter").checked = !look.hideCounter;
  fillBarPreview();
  refreshTimerControls();
  const theme = document.documentElement.dataset.theme;
  const shown = effectiveAccent(look, theme);
  $("accentNote").textContent = shown === look.accent ? "" : MSG.accentAdjusted(theme, shown);
}

export const designOpen = () => !$("edDesign").hidden;

export function setDesign(open, { focus = false } = {}) {
  if (open === designOpen()) return;
  if (open) setTimers(false);
  $("edDesign").hidden = !open;
  $("btnDesign").setAttribute("aria-expanded", String(open));
  if (open) {
    closeMenu();
    refreshDesign();
    const checked = $("edDesign").querySelector('input[name="accent"]:checked');
    if (checked) checked.focus({ preventScroll: true });
  } else if (focus) {
    $("btnDesign").focus();
  }
}

export const timersOpen = () => !$("edTimers").hidden;
let timersReturn = null; // the slide that was selected when the Timer dialog opened (it shows the cover meanwhile)

export function setTimers(open, { focus = false } = {}) {
  if (open === timersOpen()) return;
  if (open) setDesign(false);
  $("edTimers").hidden = !open;
  $("btnTimers").setAttribute("aria-expanded", String(open));
  if (open) {
    closeMenu();
    timersReturn = S.selected;
    refreshTimerControls();
    showCover(); // the preview of the presentation bar is on the cover
    $("timersEnabled").focus({ preventScroll: true });
  } else {
    if (timersReturn !== null && timersReturn !== S.selected && timersReturn < slides().length) {
      selectSlide(timersReturn);
      focusSelectedThumb(false);
    }
    timersReturn = null;
    if (focus) $("btnTimers").focus();
  }
}

/** Selects the cover (the selection only: not an edit), where the presentation bar preview is. */
function showCover() {
  if (S.selected !== 0) selectSlide(0);
  const li = thumbEl(0);
  if (li) li.scrollIntoView({ block: "nearest", inline: "nearest" });
}

/** The Cronômetro controls show the sermon's timer options, with the ones that do not apply switched off. */
function refreshTimerControls() {
  const timers = resolveTimers(S.working.sermon);
  const gradual = timers.colorMode === "gradual";
  const warns = (timers.showTotal && timers.totalWarn) || (timers.showItem && timers.itemWarn); // a visible timer uses the warn colour
  const off = !timers.enabled;
  $("timersEnabled").checked = timers.enabled;
  $("timerShowTotal").checked = timers.showTotal;
  $("timerShowItem").checked = timers.showItem;
  $("timerTotalMode").value = timers.totalMode;
  $("timerItemMode").value = timers.itemMode;
  $("timerWarnPercent").value = String(timers.warnPercent);
  $("timerGradual").checked = gradual;
  $("timerShowTotal").disabled = $("timerShowItem").disabled = off;
  $("timerTotalMode").disabled = off || !timers.showTotal;
  $("timerItemMode").disabled = off || !timers.showItem;
  for (const [id, key, shown] of [["timerTotalWarn", "totalWarn", "showTotal"], ["timerTotalLate", "totalLate", "showTotal"], ["timerItemWarn", "itemWarn", "showItem"], ["timerItemLate", "itemLate", "showItem"]]) {
    $(id).checked = timers[key];
    $(id).disabled = off || !timers[shown];
  }
  $("timerWarnPercent").disabled = off || !warns || gradual;
  $("timerGradual").disabled = off || !warns;
  $("timersOffNote").hidden = !off;
  $("timerWarnNote").textContent = gradual ? t("No modo gradual, o limite do aviso não se aplica.") : "";
  $("timerWarnNote").hidden = !gradual || off;
  $("timerColorNote").hidden = off || warns;
  fillBarPreview();
  $("btnTimersReset").hidden = !S.working.sermon.timers;
}

/** Sets this sermon's timer options (an edit: forks the example, can be undone). */
function changeTimerOptions(patch, options = {}) {
  edit((sermon) => changeTimers(sermon, patch), options);
  refreshTimerControls();
}

/** A sample of the presentation's top bar for the cover: which timers show, and what they would read. */
export function fillBarPreview() {
  for (const node of document.querySelectorAll(".ed-bar-preview")) fillOnePreview(node);
}

function fillOnePreview(node) {
  const sermon = S.working.sermon;
  const timers = resolveTimers(sermon);
  const shown = timerVisibility(timers);
  const firstItem = sermon.slides.find((slide) => slide.type === "item" && slide.minutes > 0);
  const itemMs = timers.itemMode === "down" && firstItem ? firstItem.minutes * 60000 : 0;
  const totalMs = timers.totalMode === "down" ? estimatedMinutes(sermon) * 60000 : 0;
  const part = (name) => node.querySelector(`[data-preview="${name}"]`);
  part("item").hidden = !shown.item;
  part("item").querySelector("strong").textContent = formatClock(itemMs);
  part("total").hidden = !shown.total;
  part("total").textContent = formatClock(totalMs);
  part("count").hidden = resolveAppearance(sermon).hideCounter;
  part("count").textContent = `1 / ${sermon.slides.length - 1}`;
}

export function barPreviewNode(copy = false) {
  const node = el(
    "div", copy ? { class: "ed-bar-preview", "aria-hidden": "true" } : { id: "edBarPreview", class: "ed-bar-preview", role: "group", "aria-label": t("Prévia da barra da apresentação") },
    el("div", { class: "slide-timer", "data-preview": "item" }, el("span", null, "item"), el("strong")),
    el("div", { class: "count", "data-preview": "count" }),
    el("div", { class: "timer", "data-preview": "total" })
  );
  fillOnePreview(node);
  return node;
}

/** Sets this sermon's accent or font (an edit: forks the example, can be undone). */
function changeLook(patch, options = {}) {
  edit((sermon) => changeAppearance(sermon, patch), options);
}

export function bindDesign() {
  buildDesign();
  on($("btnDesign"), "click", () => setDesign(!designOpen()));
  on($("btnDesignClose"), "click", () => setDesign(false, { focus: true }));
  on($("fontGroup"), "change", (e) => changeLook({ font: e.target.value }));
  on($("accentChoices"), "change", (e) => {
    const preset = ACCENT_PRESETS.find((p) => p.id === e.target.value);
    S.customAccent = !preset;
    changeLook({ accent: preset ? preset.hex : $("accentCustom").value });
  });
  on($("accentCustom"), "input", (e) => {
    S.customAccent = true;
    changeLook({ accent: e.target.value }, { key: "appearance:accent" });
  });
  on($("showCounter"), "change", (e) => {
    changeLook({ hideCounter: !e.target.checked });
    showCover();
  });
  on($("btnTimers"), "click", () => setTimers(!timersOpen()));
  on($("btnTimersClose"), "click", () => setTimers(false, { focus: true }));
  on($("btnTimersReset"), "click", () => {
    changeTimerOptions(null);
    $("btnTimersClose").focus(); // the reset button hides itself: keep focus inside the dialog
  });
  on($("timersEnabled"), "change", (e) => changeTimerOptions({ enabled: e.target.checked }));
  on($("timerShowTotal"), "change", (e) => changeTimerOptions({ showTotal: e.target.checked }));
  on($("timerShowItem"), "change", (e) => changeTimerOptions({ showItem: e.target.checked }));
  on($("timerTotalMode"), "change", (e) => changeTimerOptions({ totalMode: e.target.value }));
  on($("timerItemMode"), "change", (e) => changeTimerOptions({ itemMode: e.target.value }));
  for (const [id, key] of [["timerTotalWarn", "totalWarn"], ["timerTotalLate", "totalLate"], ["timerItemWarn", "itemWarn"], ["timerItemLate", "itemLate"]]) {
    on($(id), "change", (e) => changeTimerOptions({ [key]: e.target.checked }));
  }
  on($("timerGradual"), "change", (e) => changeTimerOptions({ colorMode: e.target.checked ? "gradual" : "abrupt" }));
  on($("timerWarnPercent"), "change", (e) => {
    const typed = Number(e.target.value);
    if (e.target.value.trim() === "" || !Number.isFinite(typed)) return refreshTimerControls();
    const { warnPercentMin, warnPercentMax } = TIMER_LIMITS;
    changeTimerOptions({ warnPercent: Math.min(Math.max(Math.round(typed), warnPercentMin), warnPercentMax) }, { key: "timers:warn-percent" });
  });
  on($("btnAppearanceReset"), "click", () => {
    S.customAccent = false;
    changeLook({ accent: null, font: null, hideCounter: null });
    $("btnDesignClose").focus(); // the reset button hides itself: keep focus inside the dialog
  });
  on($("edDesign"), "focusout", (e) => {
    if (e.relatedTarget && !$("edDesign").contains(e.relatedTarget) && e.relatedTarget !== $("btnDesign")) setDesign(false);
  });
  on(document, "pointerdown", (e) => {
    if (designOpen() && !e.target.closest("#edDesign, #btnDesign")) setDesign(false);
    if (timersOpen() && !e.target.closest("#edTimers, #btnTimers")) setTimers(false);
  });
  on($("edTimers"), "focusout", (e) => {
    if (e.relatedTarget && !$("edTimers").contains(e.relatedTarget) && e.relatedTarget !== $("btnTimers")) setTimers(false);
  });
  on(matchMedia("(prefers-color-scheme: dark)"), "change", () => {
    if (S.settings.theme === "system") applyLook();
  });
}

// Other chunks reach these through the hooks registry (lazy.js).
Object.assign(hooks, { refreshDesign, setDesign, setTimers });

