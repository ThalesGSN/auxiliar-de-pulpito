// Lighthouse app core: constants. Pure logic (no DOM). Split from the former single-file core.
import { deepFreeze } from "./helpers.js";

export const SCHEMA_VERSION = 1;
// Written only by sermons whose items have context or a link to a note (older apps cannot read those).
export const ITEM_EXTRAS_SCHEMA_VERSION = 2;
export const EXAMPLE_ID = "sermao-exemplo";
// The English example (shown when the app is in English) is an example too: same rules, its own id.
export const EXAMPLE_ID_EN = "sermon-example";
export const MIN_CONTRAST = 4.5;

export const LIMITS = deepFreeze({
  maxTextChars: 1000000, maxFileBytes: 1048576, maxDepth: 32, maxSlides: 200, maxPoints: 20,
  recommendedPoints: 3, maxBlocks: 50, maxBlockEntries: 100, maxVerses: 1000, maxVerseNumber: 999,
  maxMinutes: 600, maxIdLength: 64, maxIssues: 100,
  len: {
    title: 300, passage: 200, reference: 200, version: 50, label: 200, slideTitle: 300, point: 500, pointContext: 600, noteId: 32,
    blockLabel: 200, blockText: 10000, verseText: 100000, libraryName: 200,
  },
});

export const STORAGE_KEYS = deepFreeze({
  settings: "pulpito-app:settings",
  current: "pulpito-app:current",
  library: "pulpito-app:library",
});

export const DEFAULT_SETTINGS = deepFreeze({ theme: "system", accent: "#e3b35b", font: "padrao" });
/** The optional per-sermon timer options (see `timers` in the file format). */
export const DEFAULT_TIMERS = deepFreeze({ enabled: true, showTotal: true, showItem: true, totalMode: "up", itemMode: "down", totalWarn: true, totalLate: true, itemWarn: true, itemLate: true, warnPercent: 20, colorMode: "abrupt" });
export const TIMER_LIMITS = deepFreeze({ warnPercentMin: 5, warnPercentMax: 50 });
export const TIMER_MODES = ["up", "down"];
export const TIMER_COLOR_MODES = ["abrupt", "gradual"];
export const isWarnPercent = (n) => Number.isInteger(n) && n >= TIMER_LIMITS.warnPercentMin && n <= TIMER_LIMITS.warnPercentMax;
export const TIMER_CHECKS = {
  enabled: (v) => typeof v === "boolean",
  showTotal: (v) => typeof v === "boolean",
  showItem: (v) => typeof v === "boolean",
  totalMode: (v) => TIMER_MODES.includes(v),
  itemMode: (v) => TIMER_MODES.includes(v),
  totalWarn: (v) => typeof v === "boolean",
  totalLate: (v) => typeof v === "boolean",
  itemWarn: (v) => typeof v === "boolean",
  itemLate: (v) => typeof v === "boolean",
  warnPercent: isWarnPercent,
  colorMode: (v) => TIMER_COLOR_MODES.includes(v),
};
export const THEMES = ["system", "light", "dark"];

export const THEME_COLORS = deepFreeze({
  dark: { bg: "#0e0f11", panel: "#16171a", themeColor: "#0e0f11" },
  light: { bg: "#f7f5f0", panel: "#ffffff", themeColor: "#f7f5f0" },
});

export const ACCENT_PRESETS = deepFreeze([
  { id: "dourado", label: "design.accent.gold", hex: "#e3b35b" },
  { id: "azul", label: "design.accent.blue", hex: "#6ea8fe" },
  { id: "verde", label: "design.accent.green", hex: "#5cc08a" },
  { id: "coral", label: "design.accent.coral", hex: "#f08a6c" },
  { id: "lilas", label: "design.accent.lilac", hex: "#b59cf0" },
]);

export const CHARTER_STACK = 'Charter, "Bitstream Charter", "Sitka Text", Cambria, Georgia, serif';
export const GEORGIA_STACK = 'Georgia, "Times New Roman", Times, "Noto Serif", serif';
export const HUMANIST_STACK = 'Seravek, "Gill Sans Nova", Ubuntu, Calibri, "DejaVu Sans", "Noto Sans", sans-serif';
export const VERDANA_STACK = 'Verdana, Geneva, Tahoma, "DejaVu Sans", "Noto Sans", sans-serif';
export const DYSLEXIC_STACK = '"OpenDyslexic", Verdana, "DejaVu Sans", sans-serif';

// System-installed families, plus OpenDyslexic served from fonts/ next to the page (same origin only).
export const FONTS = deepFreeze([
  {
    id: "padrao", label: "design.font.default",
    sermon: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Inter, Roboto, sans-serif',
    reading: '"Iowan Old Style", "Palatino", Georgia, serif',
  },
  { id: "charter", label: "design.font.charter", sermon: CHARTER_STACK, reading: CHARTER_STACK },
  { id: "georgia", label: "design.font.georgia", sermon: GEORGIA_STACK, reading: GEORGIA_STACK },
  { id: "humanista", label: "design.font.humanist", sermon: HUMANIST_STACK, reading: HUMANIST_STACK },
  { id: "verdana", label: "design.font.verdana", sermon: VERDANA_STACK, reading: VERDANA_STACK },
  { id: "opendyslexic", label: "design.font.dyslexic", sermon: DYSLEXIC_STACK, reading: DYSLEXIC_STACK },
]);

/* ---------- 17. Google Drive (pure: URLs, queries and request bodies) ---------- */

// The OAuth Client ID of the Google Cloud project (README, "Google Drive"). Empty hides the Drive buttons.
export const DRIVE = deepFreeze({
  clientId: "499595816391-qe7ndvkioorgj9u3kmqc8hcvs8qb2408.apps.googleusercontent.com",
  folderName: "Lighthouse app",
  scope: "https://www.googleapis.com/auth/drive.file",
  authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
  apiBase: "https://www.googleapis.com/",
  fileMime: "application/json",
  folderMime: "application/vnd.google-apps.folder",
});

export const DRIVE_PROPERTY_BYTES = 124;
