// Lighthouse app core: appearance. Pure logic (no DOM). Split from the former single-file core.
import { ACCENT_PRESETS, DEFAULT_SETTINGS, FONTS, MIN_CONTRAST, THEME_COLORS } from "./constants.js";
import { isObject, isString } from "./helpers.js";

/* ---------- 13. Colors, theme and fonts ---------- */

export function normalizeHex(value) {
  if (!isString(value) || !/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(value)) return null;
  const digits = value.slice(1).toLowerCase();
  return "#" + (digits.length === 3 ? digits.replace(/./g, "$&$&") : digits);
}

export const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

export function relativeLuminance(hex) {
  const [r, g, b] = channels(normalizeHex(hex)).map((c) => {
    const x = c / 255;
    return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a, b) {
  const [la, lb] = [relativeLuminance(a), relativeLuminance(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** The color closest to `hex` that reads at 4.5:1 on both backgrounds of the theme (blends toward white or black). */
export function adjustAccent(hex, theme) {
  const base = normalizeHex(hex) || DEFAULT_SETTINGS.accent;
  const colors = THEME_COLORS[theme] || THEME_COLORS.dark;
  const target = theme === "light" ? 0 : 255;
  let candidate = base;
  for (let step = 0; step <= 100; step++) {
    const t = step / 100;
    candidate = "#" + channels(base).map((c) => Math.round(c * (1 - t) + target * t).toString(16).padStart(2, "0")).join("");
    if (contrastRatio(candidate, colors.bg) >= MIN_CONTRAST && contrastRatio(candidate, colors.panel) >= MIN_CONTRAST) break;
  }
  return candidate;
}

export const effectiveAccent = (settings, theme) => adjustAccent(settings.accent, theme);
export const resolveTheme = (setting, prefersDark) => (setting === "light" || setting === "dark" ? setting : prefersDark ? "dark" : "light");

export function accentPresetId(hex) {
  const normalized = normalizeHex(hex);
  const preset = ACCENT_PRESETS.find((p) => p.hex === normalized);
  return preset ? preset.id : "custom";
}

export const fontById = (id) => FONTS.find((font) => font.id === id) || FONTS[0];

/** Appearance resolution: the sermon's own value, then the legacy device settings, then the defaults. Never throws. */
export function resolveAppearance(sermon, legacySettings) {
  const own = isObject(sermon) && isObject(sermon.appearance) ? sermon.appearance : {};
  const legacy = isObject(legacySettings) ? legacySettings : {};
  const knownFont = (id) => FONTS.some((font) => font.id === id);
  return {
    accent: normalizeHex(own.accent) || normalizeHex(legacy.accent) || DEFAULT_SETTINGS.accent,
    font: [own.font, legacy.font].find(knownFont) || "padrao",
    hideCounter: own.hideCounter === true,
  };
}
