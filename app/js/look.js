// The look of the page (theme, accent, font), applied before the first paint. No text and no state: it runs before the
// language file is loaded, so it imports only pure core modules.
import { effectiveAccent, fontById, resolveAppearance, resolveTheme } from "./core/appearance.js";
import { DEFAULT_SETTINGS, THEME_COLORS } from "./core/constants.js";
import { readSettings, readWorkingCopy } from "./core/storage.js";

/** Sets the theme, accent and font on <html> and the theme-color meta. `look` = { theme (the setting), accent, font }. Returns the effective theme. */
export function applyAppearance(look) {
  const dark = matchMedia("(prefers-color-scheme: dark)").matches;
  const theme = resolveTheme(look.theme, dark);
  const font = fontById(look.font);
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.dataset.themeSetting = look.theme;
  root.dataset.font = font.id;
  root.style.setProperty("--accent", effectiveAccent(look, theme));
  root.style.setProperty("--font-sermon", font.sermon);
  root.style.setProperty("--font-reading", font.reading);
  document.querySelector('meta[name="theme-color"]').setAttribute("content", THEME_COLORS[theme].themeColor);
  return theme;
}

/** The stored look: the working copy's own appearance, then the legacy device settings, then the defaults (even when storage cannot be read at all). */
function storedLook() {
  try {
    const settings = readSettings(localStorage);
    const working = readWorkingCopy(localStorage);
    return { theme: settings.theme, ...resolveAppearance(working ? working.sermon : null, settings) };
  } catch (e) {
    return { theme: DEFAULT_SETTINGS.theme, ...resolveAppearance(null, null) };
  }
}

/**
 * Applied before the first paint: the page stays hidden (index.html's data-booting) until the app has rendered in its language,
 * so it never flashes the wrong theme, accent, font or language. If the media query itself fails, the CSS defaults (the dark theme) stay.
 */
export function applyStoredAppearance() {
  try {
    applyAppearance(storedLook());
  } catch (e) {
    // media queries unavailable: keep the CSS defaults
  }
}
