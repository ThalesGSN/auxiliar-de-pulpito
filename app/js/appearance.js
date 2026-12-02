// Lighthouse app UI: appearance.
import { resolveAppearance } from "./core/appearance.js";
import { normalizeSettings, writeSettings } from "./core/storage.js";
import { $ } from "./dom.js";
import { applyAppearance } from "./look.js";
import { hooks } from "./lazy.js";
import { S } from "./state.js";

/* ---------- 13. Appearance: the look of the working sermon, and the Design popover ---------- */

/** The look in force: this sermon's own accent and font, else the legacy device choice, else the defaults; the theme is per device. */
export const lookOf = (sermon) => ({ theme: S.settings.theme, ...resolveAppearance(sermon, S.settings) });

export function applyLook() {
  applyAppearance(lookOf(S.working.sermon));
  hooks.refreshDesign?.();
  refreshThemeSwitches();
}

/** The theme switches show the effective theme (dark = on), whatever the setting (system, light, dark). */
function refreshThemeSwitches() {
  const dark = document.documentElement.dataset.theme === "dark";
  for (const id of ["btnTheme", "edTheme"]) $(id).setAttribute("aria-checked", String(dark));
}

/** A click on a theme switch sets the device theme explicitly to the other one. */
export const toggleTheme = () => changeTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");

function changeTheme(theme) {
  S.settings = normalizeSettings({ ...S.settings, theme });
  writeSettings(S.storage, S.settings);
  applyLook();
}
